import { DecimalPipe } from '@angular/common';
import { Component, computed, ElementRef, HostListener, OnDestroy, signal, viewChild } from '@angular/core';
import { Capacitor, PluginListenerHandle } from '@capacitor/core';
import { Geolocation, Position } from '@capacitor/geolocation';
import { Motion, Acceleration } from '@capacitor/motion';
import { IonButtons, IonContent, IonHeader, IonMenuButton, IonToolbar } from '@ionic/angular';
import * as L from 'leaflet';
import { IdentidadEncabezadoComponent, NetworkIndicatorComponent, OfflineBannerComponent } from '../shared/network-header.component';

function distanciaMetros(a: L.LatLng, b: L.LatLng): number {
  const rad = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(Math.min(1, h)));
}

function errorUbicacion(error: unknown): string {
  switch ((error as { code?: string | number })?.code) {
    case 1:
    case 'OS-PLUG-GLOC-0003':
    case 'OS-PLUG-GLOC-0008':
      return 'Permiso denegado. Permite la ubicación en los ajustes del sitio o de la aplicación.';
    case 'OS-PLUG-GLOC-0007':
    case 'OS-PLUG-GLOC-0009':
    case 'OS-PLUG-GLOC-0016':
    case 'OS-PLUG-GLOC-0017':
      return 'Activa los servicios de ubicación del dispositivo e inténtalo de nuevo.';
    case 3:
    case 'OS-PLUG-GLOC-0010':
      return 'Se agotó el tiempo de espera. Busca mejor señal y vuelve a intentarlo.';
    default:
      return 'No se pudo determinar la posición. Comprueba que la ubicación esté activada y haya señal.';
  }
}

@Component({
  selector: 'app-ubicacion-sensores',
  standalone: true,
  imports: [DecimalPipe, IonButtons, IonContent, IonHeader, IonMenuButton, IonToolbar,
    IdentidadEncabezadoComponent, NetworkIndicatorComponent, OfflineBannerComponent],
  templateUrl: './ubicacion.page.html',
  styleUrl: './ubicacion.page.scss',
})
export class UbicacionPage implements OnDestroy {
  private readonly contenedor = viewChild.required<ElementRef<HTMLElement>>('mapa');
  private mapa?: L.Map;
  private marcador?: L.CircleMarker;
  private zona?: L.Circle;
  private observador?: ResizeObserver;
  readonly posicion = signal<Position['coords'] | null>(null);
  readonly referencia = signal<L.LatLng | null>(null);
  readonly radio = signal(100);
  readonly distancia = computed(() => {
    const p = this.posicion();
    const r = this.referencia();
    return p && r ? distanciaMetros(L.latLng(p.latitude, p.longitude), r) : null;
  });
  readonly buscando = signal(false);
  private readonly vigilancia = signal<string | null>(null);
  readonly siguiendo = computed(() => this.vigilancia() !== null);
  readonly errorGeo = signal('');
  private readonly sensor = signal<PluginListenerHandle | 'iniciando' | null>(null);
  readonly leyendo = computed(() => this.sensor() !== null);
  readonly nombresEjes = ['x', 'y', 'z'] as const;
  readonly ejes = signal<Acceleration | null>(null);
  readonly conGravedad = signal(false);
  readonly errorMotion = signal('');
  private espera?: ReturnType<typeof setTimeout>;
  // Invalidan callbacks y registros que terminan después de detener la lectura.
  private solicitudGeo = 0;
  private solicitudMotion = 0;

  ionViewDidEnter() {
    const elemento = this.contenedor().nativeElement;
    const mapa = this.mapa = L.map(elemento).fitWorld();
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(mapa);
    mapa.on('click', e => {
      if (Math.abs(e.latlng.lat) <= 90) this.fijar(e.latlng.wrap());
    });
    this.observador = new ResizeObserver(() => mapa.invalidateSize());
    this.observador.observe(elemento);
    this.dibujarZona();
    const centro = this.referencia();
    if (centro) mapa.setView(centro, 16);
  }

  usarPosicion() {
    const p = this.posicion();
    if (p) this.fijar(L.latLng(p.latitude, p.longitude));
  }

  private fijar(punto: L.LatLng) {
    this.referencia.set(punto);
    this.dibujarZona();
  }

  cambiarRadio(input: HTMLInputElement) {
    this.radio.set(input.validity.valid ? input.valueAsNumber : 0);
    this.dibujarZona();
  }

  private dibujarZona() {
    this.zona?.remove();
    const centro = this.referencia();
    if (this.mapa && centro && this.radio()) {
      this.zona = L.circle(centro, {
        radius: this.radio(), color: '#087563', weight: 2, fillColor: '#4de1c5', fillOpacity: .24,
        interactive: false,
      }).addTo(this.mapa).bringToBack();
    }
  }

  async localizar(continuo: boolean) {
    if (this.buscando() || this.siguiendo()) return;
    this.errorGeo.set('');
    if (!Capacitor.isNativePlatform() && (!window.isSecureContext || !navigator.geolocation)) {
      this.errorGeo.set('La ubicación requiere un navegador compatible y HTTPS o localhost.');
      return;
    }
    const turno = ++this.solicitudGeo;
    this.buscando.set(true);
    const opciones = { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 };
    const recibir = (p: Position | null, error?: unknown) => {
      if (turno !== this.solicitudGeo) return;
      if (!p || error) {
        this.errorGeo.set(errorUbicacion(error));
        this.detenerGeo();
        return;
      }
      const c = p.coords;
      if (!c || ![c.latitude, c.longitude, c.accuracy].every(Number.isFinite) ||
          Math.abs(c.latitude) > 90 || Math.abs(c.longitude) > 180 || c.accuracy < 0) {
        this.errorGeo.set('La ubicación recibida no tiene coordenadas o precisión válidas.');
        this.detenerGeo();
        return;
      }
      if (!continuo || this.siguiendo()) this.buscando.set(false);
      this.posicion.set(c);
      const punto = L.latLng(c.latitude, c.longitude);
      if (!this.mapa) return;
      if (!this.marcador) {
        this.marcador = L.circleMarker(punto, {
          color: '#fff', weight: 3, fillColor: '#155ad4', fillOpacity: 1, radius: 9, interactive: false,
        }).addTo(this.mapa);
      }
      this.marcador.setLatLng(punto);
      this.mapa.setView(punto, Math.max(16, this.mapa.getZoom()));
    };
    try {
      if (Capacitor.isNativePlatform()) {
        let permisos = await Geolocation.checkPermissions();
        if (turno !== this.solicitudGeo) return;
        if (permisos.location !== 'granted' && permisos.coarseLocation !== 'granted') {
          permisos = await Geolocation.requestPermissions();
          if (turno !== this.solicitudGeo) return;
          if (permisos.location !== 'granted' && permisos.coarseLocation !== 'granted') {
            recibir(null, { code: 1 });
            return;
          }
        }
      }
      if (continuo) {
        const id = await Geolocation.watchPosition(opciones, recibir);
        if (!id?.trim() || (!Capacitor.isNativePlatform() && !/^[1-9]\d*$/.test(id))) {
          if (turno !== this.solicitudGeo) return;
          this.errorGeo.set('No se pudo registrar el seguimiento de ubicación.');
          this.detenerGeo();
          return;
        }
        if (turno !== this.solicitudGeo) {
          await Geolocation.clearWatch({ id });
          return;
        }
        this.vigilancia.set(id);
        this.buscando.set(false);
      } else {
        recibir(await Geolocation.getCurrentPosition(opciones));
      }
    } catch (error) {
      if (turno !== this.solicitudGeo) return;
      this.errorGeo.set((continuo ? 'No se pudo iniciar el seguimiento. ' : '') + errorUbicacion(error));
      this.detenerGeo();
    }
  }

  detenerGeo() {
    this.solicitudGeo++;
    const id = this.vigilancia();
    this.vigilancia.set(null);
    this.buscando.set(false);
    if (id !== null) void Geolocation.clearWatch({ id }).catch(() =>
      this.errorGeo.set('No se pudo confirmar la detención del seguimiento.'));
  }

  async iniciarMotion() {
    if (this.leyendo()) return;
    this.errorMotion.set('');
    const api = window.DeviceMotionEvent as typeof DeviceMotionEvent & {
      requestPermission?: () => Promise<PermissionState>;
    };
    if (!window.isSecureContext || !api) {
      this.errorMotion.set('Se necesita un dispositivo compatible con movimiento y HTTPS o localhost.');
      return;
    }
    const turno = ++this.solicitudMotion;
    this.sensor.set('iniciando');
    try {
      if (api.requestPermission && await api.requestPermission() !== 'granted') {
        if (turno !== this.solicitudMotion) return;
        this.detenerMotion();
        this.errorMotion.set('Permiso de movimiento denegado. Revisa los permisos del sitio.');
        return;
      }
      if (turno !== this.solicitudMotion) return;
      const renovarEspera = () => {
        clearTimeout(this.espera);
        this.espera = setTimeout(() => {
          if (turno !== this.solicitudMotion) return;
          this.detenerMotion();
          this.errorMotion.set('Sin datos del acelerómetro. Comprueba el sensor y el permiso de movimiento.');
        }, 5000);
      };
      renovarEspera();
      const sensor = await Motion.addListener('accel', ({ acceleration, accelerationIncludingGravity }) => {
        if (turno !== this.solicitudMotion) return;
        // La aceleración lineal puede ser cero incluso al inclinar el teléfono.
        const a = [accelerationIncludingGravity, acceleration].find(
          dato => dato && [dato.x, dato.y, dato.z].every(Number.isFinite)
        );
        if (!a) return;
        renovarEspera();
        this.conGravedad.set(a === accelerationIncludingGravity);
        this.ejes.set({ x: a.x, y: a.y, z: a.z });
      });
      if (turno === this.solicitudMotion) this.sensor.set(sensor);
      else await sensor.remove();
    } catch (error) {
      if (turno !== this.solicitudMotion) return;
      this.detenerMotion();
      this.errorMotion.set(error instanceof Error && error.message
        ? `No se pudo iniciar el acelerómetro: ${error.message}`
        : 'No se pudo acceder al acelerómetro. Revisa el permiso de movimiento.');
    }
  }

  detenerMotion() {
    this.solicitudMotion++;
    clearTimeout(this.espera);
    const sensor = this.sensor();
    this.sensor.set(null);
    this.ejes.set(null);
    if (sensor && sensor !== 'iniciando') {
      void sensor.remove().catch(() => this.errorMotion.set('No se pudo desconectar el sensor.'));
    }
  }

  @HostListener('document:visibilitychange')
  visibilidad() {
    if (document.hidden) {
      this.detenerGeo();
      this.detenerMotion();
    }
  }

  ionViewWillLeave() {
    this.detenerGeo();
    this.detenerMotion();
    this.observador?.disconnect();
    this.mapa?.remove();
    this.mapa = undefined;
    this.marcador = undefined;
    this.posicion.set(null);
  }

  ngOnDestroy() {
    this.ionViewWillLeave();
  }
}

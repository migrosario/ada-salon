import { Component, inject, signal, type OnDestroy } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  ActionSheetController,
  AlertController,
  IonButtons,
  IonCard,
  IonCardHeader,
  IonCardSubtitle,
  IonCardTitle,
  IonContent,
  IonFab,
  IonFabButton,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonMenuButton,
  IonToolbar,
} from '@ionic/angular';
import {
  cashOutline,
  closeOutline,
  cutOutline,
  ellipsisHorizontal,
  informationCircleOutline,
  peopleOutline,
  personAddOutline,
  star,
  starOutline,
} from 'ionicons/icons';

import {
  IdentidadEncabezadoComponent,
  NetworkIndicatorComponent,
  OfflineBannerComponent,
} from '../shared/network-header.component';

const INDICADORES = [
  { titulo: 'Clientes registrados', valor: '128', icono: peopleOutline },
  { titulo: 'Servicios disponibles', valor: '18', icono: cutOutline },
  { titulo: 'Ventas del día', valor: 'RD$ 8,450', icono: cashOutline },
] as const;

const ACTIVIDADES = [
  { titulo: 'Cliente registrado', descripcion: 'Laura Méndez se incorporó al registro de clientes.' },
  { titulo: 'Servicio reservado', descripcion: 'Ana Reyes reservó un corte y secado para las 3:00 p. m.' },
  { titulo: 'Venta registrada', descripcion: 'Se registró una manicura en gel por RD$ 1,250.' },
] as const;

type Actividad = (typeof ACTIVIDADES)[number];

const DURACION_PULSACION_MS = 600;
const TOLERANCIA_MOVIMIENTO_PX = 8;

@Component({
  selector: 'app-home',
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'],
  host: { '(window:blur)': 'cancelarPulsacion()' },
  imports: [
    IonButtons,
    IonCard,
    IonCardHeader,
    IonCardSubtitle,
    IonCardTitle,
    IonContent,
    IonFab,
    IonFabButton,
    IonHeader,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonMenuButton,
    IonToolbar,
    IdentidadEncabezadoComponent,
    NetworkIndicatorComponent,
    OfflineBannerComponent,
    RouterLink,
  ],
})
export class HomePage implements OnDestroy {
  private readonly actionSheet = inject(ActionSheetController);
  private readonly alert = inject(AlertController);
  protected readonly actividades = ACTIVIDADES;
  protected readonly indicadores = INDICADORES;
  protected readonly favoritas = signal<Partial<Record<Actividad['titulo'], boolean>>>({});
  protected readonly iconoOpciones = ellipsisHorizontal;
  protected readonly iconoFavorita = star;
  protected readonly iconoNuevoCliente = personAddOutline;

  private pulsacion?: { id: number; x: number; y: number; temporizador: ReturnType<typeof setTimeout> };
  private opcionesAbiertas = false;

  protected iniciarPulsacion(evento: PointerEvent, actividad: Actividad): void {
    if (!evento.isPrimary) {
      this.cancelarPulsacion();
      return;
    }

    if (evento.button !== 0 || (evento.target as Element).closest('.activity-options')) return;

    this.cancelarPulsacion();
    this.pulsacion = {
      id: evento.pointerId,
      x: evento.clientX,
      y: evento.clientY,
      temporizador: setTimeout(() => {
        this.pulsacion = undefined;
        void this.abrirOpciones(actividad);
      }, DURACION_PULSACION_MS),
    };
  }

  protected verificarMovimiento(evento: PointerEvent): void {
    const pulsacion = this.pulsacion;
    if (pulsacion?.id !== evento.pointerId) return;

    const { clientX: x, clientY: y } = evento;
    const distancia = Math.hypot(x - pulsacion.x, y - pulsacion.y);
    const limites = (evento.currentTarget as HTMLElement).getBoundingClientRect();
    if (
      distancia >= TOLERANCIA_MOVIMIENTO_PX ||
      x < limites.left || x > limites.right || y < limites.top || y > limites.bottom
    ) {
      this.cancelarPulsacion(evento);
    }
  }

  protected cancelarPulsacion(evento?: PointerEvent): void {
    const pulsacion = this.pulsacion;
    if (!pulsacion || (evento && pulsacion.id !== evento.pointerId)) return;

    clearTimeout(pulsacion.temporizador);
    this.pulsacion = undefined;
  }

  protected async abrirOpciones(actividad: Actividad): Promise<void> {
    this.cancelarPulsacion();
    if (this.opcionesAbiertas) return;

    this.opcionesAbiertas = true;
    try {
      const favorita = this.favoritas()[actividad.titulo];
      const opciones = await this.actionSheet.create({
        header: actividad.titulo,
        cssClass: 'adasalon-activity-sheet',
        buttons: [
          { text: 'Ver detalles', role: 'detalles', icon: informationCircleOutline },
          {
            text: favorita ? 'Quitar de favoritas' : 'Marcar como favorita',
            role: 'favorita',
            icon: favorita ? star : starOutline,
          },
          { text: 'Cancelar', role: 'cancel', icon: closeOutline },
        ],
      });
      await opciones.present();
      const { role } = await opciones.onDidDismiss();

      if (role === 'favorita') {
        this.favoritas.update((estado) => ({ ...estado, [actividad.titulo]: !favorita }));
      }
      if (role === 'detalles') {
        const detalles = await this.alert.create({
          header: actividad.titulo,
          message: actividad.descripcion,
          cssClass: 'adasalon-activity-alert',
          buttons: ['Cerrar'],
        });
        await detalles.present();
        await detalles.onDidDismiss();
      }
    } finally {
      this.opcionesAbiertas = false;
    }
  }

  ionViewWillLeave(): void {
    this.cancelarPulsacion();
  }

  ngOnDestroy(): void {
    this.cancelarPulsacion();
  }
}

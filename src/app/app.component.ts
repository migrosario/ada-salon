import { Component, effect, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import {
  IonApp,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonMenu,
  IonMenuToggle,
  IonRouterLink,
  IonRouterOutlet,
  NavController,
} from '@ionic/angular';
import { bluetoothOutline, cutOutline, homeOutline, locationOutline, peopleOutline } from 'ionicons/icons';
import { AuthService } from './services/auth.service';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  styleUrl: 'app.component.scss',
  imports: [
    IonApp,
    IonContent,
    IonHeader,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonMenu,
    IonMenuToggle,
    IonRouterLink,
    IonRouterOutlet,
    RouterLink,
    RouterLinkActive,
  ],
})
export class AppComponent {
  protected readonly auth = inject(AuthService);
  private readonly nav = inject(NavController);
  protected readonly errorSalida = signal('');
  protected readonly cerrando = signal(false);
  protected readonly iconoSalon = cutOutline;
  protected readonly opciones = [
    { ruta: '/home', titulo: 'Inicio', icono: homeOutline },
    { ruta: '/clientes', titulo: 'Clientes', icono: peopleOutline },
    { ruta: '/servicios', titulo: 'Servicios', icono: cutOutline },
    {
      ruta: '/check-in-bluetooth',
      titulo: 'Check-in Bluetooth',
      icono: bluetoothOutline,
    },
    { ruta: '/ubicacion-sensores', titulo: 'Ubicación y sensores', icono: locationOutline },
  ];


  constructor() {
    let huboSesion = false;
    effect(() => {
      const activa = this.auth.sesion() !== null;
      if (huboSesion && !activa) void this.nav.navigateRoot('/login', { replaceUrl: true });
      huboSesion = activa;
    });
  }

  protected async cerrarSesion(): Promise<void> {
    if (this.cerrando()) return;
    this.cerrando.set(true);
    this.errorSalida.set('');
    try {
      await this.auth.cerrar();
    } catch {
      this.errorSalida.set('No se pudo cerrar la sesión. Intenta de nuevo con conexión.');
    } finally {
      this.cerrando.set(false);
    }
  }
}

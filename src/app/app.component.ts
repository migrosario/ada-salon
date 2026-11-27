import { Component } from '@angular/core';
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
} from '@ionic/angular';
import { cutOutline, homeOutline, peopleOutline } from 'ionicons/icons';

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
  protected readonly iconoSalon = cutOutline;
  protected readonly opciones = [
    { ruta: '/home', titulo: 'Inicio', icono: homeOutline },
    { ruta: '/clientes', titulo: 'Clientes', icono: peopleOutline },
    { ruta: '/servicios', titulo: 'Servicios', icono: cutOutline },
  ];
}

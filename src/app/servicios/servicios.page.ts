import { Component, signal, type WritableSignal } from '@angular/core';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonContent,
  IonFab,
  IonFabButton,
  IonHeader,
  IonIcon,
  IonList,
  IonMenuButton,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addOutline } from 'ionicons/icons';

interface Servicio {
  archivo: string;
  titulo: string;
  descripcion: string;
  alt: string;
  precio: string;
  escala: WritableSignal<number>;
}

@Component({
  selector: 'app-servicios',
  templateUrl: './servicios.page.html',
  styleUrl: './servicios.page.scss',
  imports: [
    IonBackButton, IonButton, IonButtons, IonCard, IonCardContent, IonCardHeader,
    IonCardTitle, IonContent, IonFab, IonFabButton, IonHeader, IonIcon, IonList,
    IonMenuButton, IonTitle, IonToolbar,
  ],
})
export class ServiciosPage {
  protected readonly iconoNuevoServicio = addOutline;
  protected readonly servicios: Servicio[] = [
    {
      archivo: 'corte-secado.jpg',
      titulo: 'Corte y secado',
      descripcion: 'Corte personalizado y acabado con cepillo y secador.',
      alt: 'Estilista secando el cabello con un cepillo redondo',
      precio: 'RD$ 1,500',
      escala: signal(1),
    },
    {
      archivo: 'manicura-gel.jpg',
      titulo: 'Manicura en gel',
      descripcion: 'Preparación de uñas y aplicación de esmalte en gel.',
      alt: 'Aplicación de esmalte en gel con un pincel de manicura',
      precio: 'RD$ 1,250',
      escala: signal(1),
    },
    {
      archivo: 'hidratacion-capilar.jpg',
      titulo: 'Hidratación capilar',
      descripcion: 'Tratamiento acondicionador para suavizar el cabello y aportar brillo.',
      alt: 'Aplicación de una mascarilla hidratante en el cabello',
      precio: 'RD$ 1,800',
      escala: signal(1),
    },
    {
      archivo: 'peinado-eventos.jpg',
      titulo: 'Peinado para eventos',
      descripcion: 'Recogido u ondas con un acabado adaptado a la ocasión.',
      alt: 'Vista posterior de un recogido con ondas para un evento',
      precio: 'RD$ 2,500',
      escala: signal(1),
    },
  ];

  private gesto?: { foto: Servicio; distancia: number; escala: number };

  protected iniciarZoom(evento: TouchEvent, foto: Servicio): void {
    this.terminarZoom(foto);
    if (evento.targetTouches.length !== 2) return;

    const distancia = this.distanciaEntreDedos(evento.targetTouches);
    if (distancia > 0) this.gesto = { foto, distancia, escala: foto.escala() };
  }

  protected aplicarZoom(evento: TouchEvent, foto: Servicio): void {
    const gesto = this.gesto;
    if (gesto?.foto !== foto || evento.targetTouches.length !== 2) return;

    if (evento.cancelable) evento.preventDefault();

    const escala = gesto.escala * this.distanciaEntreDedos(evento.targetTouches) / gesto.distancia;
    this.fijarEscala(foto, escala);
  }

  protected terminarZoom(foto: Servicio): void {
    if (this.gesto?.foto === foto) this.gesto = undefined;
  }

  protected restablecerZoom(foto: Servicio): void {
    this.terminarZoom(foto);
    this.fijarEscala(foto, 1);
  }

  protected ajustarZoom(foto: Servicio, incremento: number): void {
    this.terminarZoom(foto);
    this.fijarEscala(foto, foto.escala() + incremento);
  }

  private fijarEscala(foto: Servicio, escala: number): void {
    foto.escala.set(Math.min(3, Math.max(1, escala)));
  }

  private distanciaEntreDedos(dedos: TouchList): number {
    const [primero, segundo] = [dedos[0], dedos[1]];
    return Math.hypot(primero.clientX - segundo.clientX, primero.clientY - segundo.clientY);
  }
}

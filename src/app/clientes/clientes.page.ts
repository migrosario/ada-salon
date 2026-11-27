import { Component, signal } from '@angular/core';
import {
  IonBackButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonContent,
  IonHeader,
  IonItem,
  IonItemOption,
  IonItemOptions,
  IonItemSliding,
  IonList,
  IonMenuButton,
  IonRefresher,
  IonRefresherContent,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';

const CLIENTES_DEMO = [
  {
    id: 1,
    nombre: 'Laura Méndez',
    telefono: '809-555-0101',
    ultimoServicio: 'Manicura en gel',
  },
  {
    id: 2,
    nombre: 'Ana Reyes',
    telefono: '809-555-0102',
    ultimoServicio: 'Corte y secado',
  },
  {
    id: 3,
    nombre: 'Camila Santos',
    telefono: '809-555-0103',
    ultimoServicio: 'Hidratación capilar',
  },
] as const;

@Component({
  selector: 'app-clientes',
  templateUrl: './clientes.page.html',
  styleUrl: './clientes.page.scss',
  imports: [
    IonBackButton,
    IonButtons,
    IonCard,
    IonCardContent,
    IonCardHeader,
    IonCardTitle,
    IonContent,
    IonHeader,
    IonItem,
    IonItemOption,
    IonItemOptions,
    IonItemSliding,
    IonList,
    IonMenuButton,
    IonRefresher,
    IonRefresherContent,
    IonTitle,
    IonToolbar,
  ],
})
export class ClientesPage {
  protected readonly clientes = signal([...CLIENTES_DEMO]);

  protected eliminar(id: number): void {
    this.clientes.update((lista) => lista.filter((cliente) => cliente.id !== id));
  }

  protected async actualizar(refresher: IonRefresher): Promise<void> {
    try {
      this.clientes.set([...CLIENTES_DEMO]);
    } finally {
      await refresher.complete();
    }
  }
}

import { Component, ViewContainerRef, effect, inject, untracked, viewChild } from '@angular/core';
import { IonButton, IonContent } from '@ionic/angular';
import { ClientesPage } from './clientes.page';
import { ClientesPorUsuarioService } from './clientes-por-usuario.service';

@Component({
  imports: [IonButton, IonContent],
  template: `
    <ng-container #contenido />
    @if (!espacios.actual()) {
      <ion-content class="ion-padding">
        @if (espacios.error(); as error) {
          <p role="alert">{{ error }}</p>
          <ion-button (click)="espacios.reintentar()">Reintentar</ion-button>
        } @else {
          <p role="status">Abriendo Clientes…</p>
        }
      </ion-content>
    }
  `,
})
export class ClientesAmbitoPage {
  protected readonly espacios = inject(ClientesPorUsuarioService);
  private readonly contenido = viewChild('contenido', { read: ViewContainerRef });
  private pagina?: ClientesPage;
  private visible = false;

  constructor() {
    effect(() => {
      const espacio = this.espacios.actual();
      const contenido = this.contenido();
      if (!contenido) return;
      contenido.clear();
      this.pagina = undefined;
      if (!espacio) return;
      const componente = untracked(() => contenido.createComponent(ClientesPage, {
        injector: contenido.injector,
        environmentInjector: espacio.injector,
      }));
      componente.location.nativeElement.classList.add('ion-page');
      this.pagina = componente.instance;
      if (this.visible) this.pagina.ionViewDidEnter();
    });
  }

  ionViewWillEnter(): void {
    this.pagina?.ionViewWillEnter();
  }

  ionViewDidEnter(): void {
    this.visible = true;
    this.pagina?.ionViewDidEnter();
  }

  ionViewWillLeave(): void {
    this.visible = false;
  }
}

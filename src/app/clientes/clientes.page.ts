import { Component, inject, signal, type OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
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
  IonItem,
  IonItemOption,
  IonItemOptions,
  IonItemSliding,
  IonList,
  IonMenuButton,
  IonModal,
  IonRefresher,
  IonRefresherContent,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addOutline } from 'ionicons/icons';

import { CATALOGO_SERVICIOS } from '../servicios/catalogo-servicios';
import {
  IdentidadEncabezadoComponent,
  NetworkIndicatorComponent,
  OfflineBannerComponent,
} from '../shared/network-header.component';
import { ClientesSyncService } from './clientes-sync.service';
import { ClientesService, type Cliente } from './clientes.service';
import { SesionApiComponent } from './sesion-api.component';

@Component({
  selector: 'app-clientes',
  templateUrl: './clientes.page.html',
  styleUrl: './clientes.page.scss',
  imports: [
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
    IonItem,
    IonItemOption,
    IonItemOptions,
    IonItemSliding,
    IonList,
    IonMenuButton,
    IonModal,
    IonRefresher,
    IonRefresherContent,
    IonTitle,
    IonToolbar,
    IdentidadEncabezadoComponent,
    NetworkIndicatorComponent,
    OfflineBannerComponent,
    ReactiveFormsModule,
    SesionApiComponent,
  ],
})
export class ClientesPage implements OnInit {
  private readonly servicio = inject(ClientesService);
  private readonly sincronizacion = inject(ClientesSyncService);
  private readonly formulario = inject(FormBuilder).nonNullable;
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private omitirVerificacionDeArranque = this.router.lastSuccessfulNavigation() === null;
  protected readonly clientes = this.servicio.clientes;
  protected readonly catalogo = CATALOGO_SERVICIOS;
  protected readonly iconoAgregar = addOutline;
  protected readonly modalAbierto = signal(false);
  protected readonly clienteEditado = signal<Cliente | null>(null);
  protected readonly permitirCerrar = async () => !this.guardando();
  protected readonly cargando = signal(true);
  protected readonly guardando = signal(false);
  protected readonly mensaje = signal('');
  protected readonly error = signal('');
  protected readonly errorFormulario = signal('');
  protected readonly registro = this.formulario.group({
    nombre: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(100)]],
    telefono: ['', [Validators.required, Validators.pattern(/^\+?(?:[ ()-]*\d){7,15}[ ()-]*$/)]],
    ultimoServicio: [''],
  });

  async ngOnInit(): Promise<void> {
    try {
      await this.servicio.cargar();
    } catch {
      this.error.set('No se pudieron cargar los clientes locales.');
    } finally {
      this.cargando.set(false);
    }
  }

  ionViewWillEnter(): void {
    if (this.omitirVerificacionDeArranque) {
      this.omitirVerificacionDeArranque = false;
      return;
    }
    this.sincronizacion.verificar();
  }

  ionViewDidEnter(): void {
    if (this.ruta.snapshot.queryParamMap.get('registro') === '1') {
      this.abrirFormulario();
      void this.router.navigate([], {
        relativeTo: this.ruta,
        queryParams: { registro: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
  }

  protected abrirFormulario(cliente: Cliente | null = null): void {
    this.clienteEditado.set(cliente);
    this.registro.reset({
      nombre: cliente?.nombre ?? '',
      telefono: cliente?.telefono ?? '',
      ultimoServicio: cliente?.ultimoServicio ?? '',
    });
    this.errorFormulario.set('');
    this.modalAbierto.set(true);
  }

  protected servicioAnterior(cliente: Cliente): string | undefined {
    const titulo = cliente.ultimoServicio;
    return titulo && !this.catalogo.some((servicio) => servicio.titulo === titulo) ? titulo : undefined;
  }

  protected async guardarCliente(): Promise<void> {
    if (this.guardando()) return;
    this.mensaje.set('');
    this.errorFormulario.set('');
    if (this.registro.invalid) {
      this.registro.markAllAsTouched();
      return;
    }

    const { nombre, telefono, ultimoServicio } = this.registro.getRawValue();
    const cliente = this.clienteEditado();
    this.guardando.set(true);
    try {
      if (cliente) {
        await this.servicio.editar(cliente.id, nombre.trim(), telefono.trim(), ultimoServicio || undefined);
      } else {
        await this.servicio.registrar(nombre.trim(), telefono.trim(), ultimoServicio || undefined);
      }
    } catch {
      this.errorFormulario.set('No se pudo guardar el cliente. Intenta de nuevo.');
      return;
    } finally {
      this.guardando.set(false);
    }
    this.error.set('');
    this.mensaje.set(cliente ? 'Cambios guardados localmente.' : 'Cliente guardado localmente.');
    this.modalAbierto.set(false);
    this.sincronizacion.verificar();
  }

  protected async eliminar(id: number | string): Promise<void> {
    this.mensaje.set('');
    this.error.set('');
    try {
      await this.servicio.eliminar(id);
      this.mensaje.set('Cliente eliminado del dispositivo.');
    } catch {
      this.error.set('No se pudo eliminar el cliente. Intenta de nuevo.');
    }
  }

  protected async actualizar(refresher: IonRefresher): Promise<void> {
    try {
      await this.servicio.actualizar();
      this.error.set('');
    } catch {
      this.error.set('No se pudo actualizar el listado local.');
    } finally {
      await refresher.complete();
    }
  }
}

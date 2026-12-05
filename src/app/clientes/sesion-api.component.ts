import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import {
  alertCircleOutline,
  checkmarkCircleOutline,
  helpCircleOutline,
  syncOutline,
  timeOutline,
} from 'ionicons/icons';
import { firstValueFrom } from 'rxjs';
import { AMBITO_API_CLIENTES, ClientesApiService } from './clientes-api.service';
import { ClientesSyncService } from './clientes-sync.service';

@Component({
  selector: 'app-sesion-api',
  imports: [IonIcon],
  template: `
    <section aria-label="Sesión de AdaSalon">
      @let estado = sync.estado();
      @let estadoVisual = indicador();
      <div class="session-heading">
        <p>{{ sesionGeneral || api.autenticada() ? 'Sesión iniciada' : 'Sesión' }}</p>
        <div class="sync-status" role="status">
          @if (estado.tipo === 'error') {
            <details>
              <summary class="sync-badge error-sync">
                <ion-icon [icon]="estadoVisual.icono" aria-hidden="true"></ion-icon>
                {{ estadoVisual.texto }}
              </summary>
              <div class="sync-detail">
                <p>{{ estado.mensaje }}</p>
                @if (sync.pendientes(); as cantidad) {
                  <p>{{ cantidad }} pendientes</p>
                }
                @if (api.autenticada()) {
                  <button type="button" (click)="sync.reintentar()">Reintentar sincronización</button>
                }
              </div>
            </details>
          } @else {
            <span class="sync-badge" [class]="estadoVisual.clase">
              <ion-icon [icon]="estadoVisual.icono" aria-hidden="true"></ion-icon>
              {{ estadoVisual.texto }}
            </span>
          }
        </div>
      </div>
      @if (!sesionGeneral && api.autenticada()) {
        <button type="button" [disabled]="ocupada()" (click)="cerrar()">Cerrar sesión</button>
      } @else if (!sesionGeneral) {
        <form (submit)="entrar($event, clave)">
          <label for="clave-api">Clave de acceso</label>
          <input #clave id="clave-api" type="password" autocomplete="current-password" required />
          <button [disabled]="ocupada()">Iniciar sesión</button>
        </form>
      }
      <div role="alert">{{ error() }}</div>
    </section>
  `,
  styles: `
    section {
      margin-block-end: 1rem;
      padding: 0.75rem;
      border: 1px solid var(--border);
      border-radius: 0.75rem;
      background: var(--surface);
    }
    form {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
    }
    input,
    button {
      min-height: 44px;
      border-radius: 0.5rem;
      padding-inline: 0.75rem;
    }
    input {
      max-width: 100%;
      background: #14191f;
      color: var(--ink);
      border: 1px solid var(--muted);
    }
    button {
      background: var(--accent);
      color: #14191f;
    }
    button:disabled {
      opacity: 0.65;
    }
    [role='alert'] {
      color: #f8c76d;
    }
    .session-heading {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      margin-block-end: 0.5rem;
    }
    .session-heading p {
      margin: 0;
    }
    .sync-badge {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      font-size: 0.75rem;
      font-weight: 600;
    }
    .sync-badge ion-icon {
      flex: none;
      font-size: 0.9375rem;
    }
    .sync-status summary {
      cursor: pointer;
    }
    .sync-status summary::-webkit-details-marker {
      display: none;
    }
    .sync-detail {
      position: absolute;
      z-index: 1;
      inset-inline-end: 0;
      width: min(18rem, 100%);
      padding: 0.75rem;
      border: 1px solid var(--border);
      border-radius: 0.5rem;
      background: var(--surface);
      box-shadow: 0 0.25rem 1rem #0006;
    }
    .sync-detail > * + * {
      margin-block-start: 0.5rem;
    }
    .confirmada {
      color: var(--accent);
    }
    .enviando {
      color: var(--blue);
    }
    .pendiente {
      color: #f8c76d;
    }
    .error-sync {
      color: #f0a1a9;
    }
    .desconocida {
      color: var(--muted);
    }
  `,
})
export class SesionApiComponent {
  protected readonly sesionGeneral = !!inject(AMBITO_API_CLIENTES, { optional: true });
  protected readonly api = inject(ClientesApiService);
  protected readonly sync = inject(ClientesSyncService);
  protected readonly ocupada = signal(false);
  protected readonly error = signal('');
  protected readonly indicador = computed(() => {
    const { tipo } = this.sync.estado();
    const pendientes = this.sync.pendientes();
    if (tipo === 'error') return { texto: 'Error al sincronizar', icono: alertCircleOutline, clase: 'error-sync' };
    if (tipo === 'enviando') return { texto: 'Sincronizando', icono: syncOutline, clase: 'enviando' };
    if (pendientes) return { texto: `${pendientes} pendientes`, icono: timeOutline, clase: 'pendiente' };
    if (tipo === 'completada') {
      return {
        texto: this.sesionGeneral ? 'Clientes al día' : 'Sincronizado',
        icono: checkmarkCircleOutline,
        clase: 'confirmada',
      };
    }
    return { texto: 'Sin verificar', icono: helpCircleOutline, clase: 'desconocida' };
  });

  protected async entrar(evento: Event, campo: HTMLInputElement): Promise<void> {
    evento.preventDefault();
    if (this.ocupada()) return;
    const solicitud = this.api.iniciarSesion(campo.value);
    campo.value = '';
    this.ocupada.set(true);
    this.error.set('');
    try {
      await firstValueFrom(solicitud);
    } catch (error) {
      this.error.set(
        error instanceof HttpErrorResponse && error.status === 401
          ? 'La clave de acceso no es válida.'
          : 'No se pudo iniciar sesión.',
      );
    } finally {
      this.ocupada.set(false);
    }
  }

  protected async cerrar(): Promise<void> {
    if (this.ocupada()) return;
    this.ocupada.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.api.cerrarSesion());
    } catch {
      this.error.set('No se pudo cerrar la sesión. Intenta de nuevo al recuperar la conexión.');
    } finally {
      this.ocupada.set(false);
    }
  }
}

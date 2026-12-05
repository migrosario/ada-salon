import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { personOutline, wifiOutline } from 'ionicons/icons';

import { AuthService } from '../services/auth.service';
import { NetworkService } from '../services/network.service';

@Component({
  selector: 'app-identidad-encabezado',
  imports: [IonIcon],
  template: `
    <span class="marca" role="heading" aria-level="1" [attr.aria-label]="seccion() ? 'AdaSalon, ' + seccion() : null">
      AdaSalon
    </span>
    @if (nombre(); as alias) {
      <span class="usuario" [title]="alias">
        <ion-icon [icon]="iconoUsuario" aria-hidden="true"></ion-icon>
        <span class="nombre">{{ alias }}</span>
      </span>
    }
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      min-width: 0;
      gap: 0.375rem;
      padding-inline: 0.5rem 0.25rem;
      white-space: nowrap;
    }
    .marca {
      flex: none;
      font-size: clamp(1rem, 4vw, 1.25rem);
      font-weight: 700;
    }
    .usuario {
      display: inline-flex;
      align-items: center;
      min-width: 0;
      max-width: 8rem;
      gap: 0.25rem;
      padding: 0.1875rem 0.375rem;
      border-radius: 0.5rem;
      color: var(--ink, #f0f5fa);
      background: #303e4b;
      font-size: 0.75rem;
      line-height: 1.2;
    }
    ion-icon {
      flex: none;
      font-size: 0.875rem;
      color: var(--muted, #afbfcd);
    }
    .nombre {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  `,
})
export class IdentidadEncabezadoComponent {
  private readonly auth = inject(AuthService);
  readonly seccion = input('');
  protected readonly iconoUsuario = personOutline;
  protected readonly nombre = computed(() => {
    const nombre = this.auth.sesion()?.usuario.nombre;
    return typeof nombre === 'string' ? nombre.trim() : '';
  });
}

@Component({
  selector: 'app-network-indicator',
  imports: [IonIcon],
  template: `
    <span role="status">
      @if (status(); as red) {
        <span
          class="indicator"
          [class.online]="red.connected"
          [class.reconnected]="reconnected()"
          [title]="red.connected ? 'En línea' : 'Sin conexión'"
        >
          <ion-icon [icon]="wifi" aria-hidden="true"></ion-icon>
          <span class="connection-label">{{ red.connected ? 'En línea' : 'Sin conexión' }}</span>
        </span>
      }
    </span>
  `,
  styles: `
    .indicator {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      margin-inline: 0.25rem;
      color: #f8c76d;
      font-size: 0.75rem;
      font-weight: 600;
      white-space: nowrap;
      transition: color 160ms ease;
    }

    .indicator.online {
      color: var(--accent, #4de1c5);
    }

    ion-icon {
      font-size: 1rem;
    }

    @media (max-width: 350px) {
      .indicator {
        position: relative;
      }

      .connection-label {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
      }
    }

    .reconnected ion-icon {
      animation: reconnect 500ms ease-out;
    }

    @keyframes reconnect {
      from {
        opacity: 0.55;
      }
      to {
        opacity: 1;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .indicator {
        transition: none;
      }

      .reconnected ion-icon {
        animation: none;
      }
    }
  `,
})
export class NetworkIndicatorComponent {
  protected readonly status = inject(NetworkService).status;
  protected readonly wifi = wifiOutline;
  protected readonly reconnected = linkedSignal({
    source: () => this.status()?.connected,
    computation: (connected, previous) => connected === true && previous?.source === false,
  }).asReadonly();
}

@Component({
  selector: 'app-offline-banner',
  template: `
    <div role="status">
      @if (status()?.connected === false) {
        <p class="banner">Estás sin conexión. Tus datos se guardarán localmente</p>
      }
    </div>
  `,
  styles: `
    .banner {
      margin: 0;
      padding: 0.5rem 1rem;
      border-block-start: 1px solid #75531f;
      background: #392a17;
      color: #ffe0a3;
      font-size: 0.8125rem;
      line-height: 1.4;
      text-align: center;
    }
  `,
})
export class OfflineBannerComponent {
  protected readonly status = inject(NetworkService).status;
}

import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import type { PluginListenerHandle } from '@capacitor/core';
import { Network, type ConnectionStatus } from '@capacitor/network';

@Injectable({ providedIn: 'root' })
export class NetworkService {
  private readonly destroyRef = inject(DestroyRef);
  private readonly estado = signal<ConnectionStatus | null>(null);
  readonly status = this.estado.asReadonly();

  constructor() {
    void this.monitorizar();
  }

  private async monitorizar(): Promise<void> {
    let recibioCambio = false;
    let listener: PluginListenerHandle | undefined;

    try {
      listener = await Network.addListener('networkStatusChange', (estado) => {
        if (this.destroyRef.destroyed) return;
        recibioCambio = true;
        this.estado.set(estado);
      });
    } catch (error) {
      console.warn('No se pudo escuchar el estado de conectividad.', error);
    }

    if (listener) {
      const handle = listener;
      const limpiar = () => {
        void handle.remove().catch((error: unknown) => {
          console.warn('No se pudo retirar el listener de conectividad.', error);
        });
      };

      if (this.destroyRef.destroyed) {
        limpiar();
      } else {
        this.destroyRef.onDestroy(limpiar);
      }
    }

    if (this.destroyRef.destroyed) return;

    try {
      const estadoInicial = await Network.getStatus();
      // Un evento recibido durante la consulta refleja un cambio más reciente.
      if (!this.destroyRef.destroyed && !recibioCambio) this.estado.set(estadoInicial);
    } catch (error) {
      console.warn('No se pudo consultar el estado inicial de conectividad.', error);
    }
  }
}

import { InjectionToken, signal, type WritableSignal } from '@angular/core';

export const loginUnicoClientes = true;

export const TITULAR_VERIFICADO_CLIENTES = new InjectionToken<WritableSignal<string | null>>(
  'Titular verificado de Clientes',
  { providedIn: 'root', factory: () => signal(null) },
);

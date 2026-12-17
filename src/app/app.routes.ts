
import type { Routes } from '@angular/router';
import { sesionRequerida, soloSinSesion, titularVerificado } from './auth.guard';
import { ClientesPage } from './clientes/clientes.page';
import { loginUnicoClientes } from './clientes/clientes-config';
import {
  ClientesPorUsuarioService,
  INICIAR_CLIENTES_SIN_HISTORIAL,
  SOLO_TITULAR_CLIENTES,
  TITULAR_HISTORICO_CLIENTES,
} from './clientes/clientes-por-usuario.service';

export const routes: Routes = [
  {
    path: 'login',
    canActivate: [soloSinSesion],
    loadComponent: () => import('./login/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'home',
    canActivate: [sesionRequerida],
    loadComponent: () => import('./home/home.page').then((m) => m.HomePage),
  },
  {
    path: 'clientes',
    canActivate: loginUnicoClientes ? [titularVerificado] : [sesionRequerida],
    data: { accesoLocal: true },
    ...(loginUnicoClientes
      ? {
          providers: [
            ClientesPorUsuarioService,
            { provide: SOLO_TITULAR_CLIENTES, useValue: true },
            { provide: TITULAR_HISTORICO_CLIENTES, useValue: null },
            { provide: INICIAR_CLIENTES_SIN_HISTORIAL, useValue: true },
          ],
          loadComponent: () => import('./clientes/clientes-ambito.page').then((m) => m.ClientesAmbitoPage),
        }
      : { component: ClientesPage }),
  },
  {
    path: 'servicios',
    canActivate: [sesionRequerida],
    loadComponent: () => import('./servicios/servicios.page').then((m) => m.ServiciosPage),
  },

  // AP5 - Check-in mediante Bluetooth Low Energy
  {
    path: 'check-in-bluetooth',
    canActivate: [sesionRequerida],
    loadComponent: () =>
      import('./check-in-bluetooth/check-in-bluetooth.page')
        .then((m) => m.CheckInBluetoothPage),
  },

  {
    path: 'ubicacion-sensores',
    canActivate: [sesionRequerida],
    loadComponent: () => import('./ubicacion-sensores/ubicacion.page').then((m) => m.UbicacionPage),
  },
  {
    path: '',
    redirectTo: 'home',
    pathMatch: 'full',
  },
];

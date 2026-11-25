import type { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: 'home',
    loadComponent: () => import('./home/home.page').then((m) => m.HomePage),
  },
  {
    path: 'clientes',
    loadComponent: () => import('./clientes/clientes.page').then((m) => m.ClientesPage),
  },
  {
    path: 'servicios',
    loadComponent: () => import('./servicios/servicios.page').then((m) => m.ServiciosPage),
  },
  {
    path: '',
    redirectTo: 'home',
    pathMatch: 'full',
  },
];

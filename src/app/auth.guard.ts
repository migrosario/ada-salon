import { HttpClient } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TITULAR_VERIFICADO_CLIENTES } from './clientes/clientes-config';
import { AuthService } from './services/auth.service';

export const sesionRequerida: CanActivateFn = async (ruta) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const sesion = await auth.consultar();
  if (!sesion) return router.createUrlTree(['/login']);
  if (ruta.data['accesoLocal'] && !sesion.usuario.accesoLocal) return router.createUrlTree(['/home']);
  return true;
};

const CLAVE_TITULAR_CLIENTES = 'adasalon:clientes:titular-verificado';

export const titularVerificado: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const http = inject(HttpClient);
  const titular = inject(TITULAR_VERIFICADO_CLIENTES);
  const sesion = await auth.consultar();
  if (!sesion) return router.createUrlTree(['/login']);
  const { id, accesoLocal } = sesion.usuario;
  if (!accesoLocal) return router.createUrlTree(['/home']);
  if (auth.sinConexion()) {
    try {
      if (localStorage.getItem(CLAVE_TITULAR_CLIENTES) !== id) return router.createUrlTree(['/home']);
      titular.set(id);
      return true;
    } catch {
      return router.createUrlTree(['/home']);
    }
  }
  try {
    const ambito = await firstValueFrom(http.get<{ version: number; usuarioId: string; titularHistorico: boolean }>(
      '/api/clientes/ambito', { headers: { 'X-AdaSalon-Usuario': id }, timeout: 5000 },
    ));
    if (ambito?.version !== 1 || ambito.usuarioId !== id || ambito.titularHistorico !== true ||
        auth.sesion()?.usuario.id !== id) return router.createUrlTree(['/home']);
  } catch {
    return router.createUrlTree(['/home']);
  }
  titular.set(id);
  try {
    localStorage.setItem(CLAVE_TITULAR_CLIENTES, id);
  } catch {
    // La verificación en línea sigue siendo válida durante esta navegación.
  }
  return true;
};

export const soloSinSesion: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return (await auth.consultar()) ? router.createUrlTree(['/home']) : true;
};

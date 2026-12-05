import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { titularVerificado } from './auth.guard';
import { TITULAR_VERIFICADO_CLIENTES } from './clientes/clientes-config';
import { AuthService } from './services/auth.service';

describe('titularVerificado', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const clave = 'adasalon:ensayo:titular-verificado';
  const claveOperativa = 'adasalon:clientes:titular-verificado';
  const sesion = { usuario: { id, accesoLocal: true } };
  let offline: boolean;

  const acceder = () => TestBed.runInInjectionContext(() => {
    const ruta = new ActivatedRouteSnapshot();
    return titularVerificado(ruta, {} as RouterStateSnapshot);
  });

  beforeEach(() => {
    localStorage.removeItem(clave);
    localStorage.removeItem(claveOperativa);
    offline = false;
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: {
          consultar: async () => sesion,
          sesion: () => sesion,
          sinConexion: () => offline,
        } },
      ],
    });
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    localStorage.removeItem(clave);
    localStorage.removeItem(claveOperativa);
  });

  it('autoriza al administrador mediante su sesión y permite reabrir offline', async () => {
    const acceso = acceder();
    await Promise.resolve();
    const req = TestBed.inject(HttpTestingController).expectOne('/api/clientes/ambito');
    expect(req.request.headers.get('X-AdaSalon-Usuario')).toBe(id);
    req.flush({ version: 1, usuarioId: id, titularHistorico: true });
    expect(await acceso).toBe(true);
    expect(TestBed.inject(TITULAR_VERIFICADO_CLIENTES)()).toBe(id);
    expect(localStorage.getItem(claveOperativa)).toBe(id);
    expect(localStorage.getItem(clave)).toBeNull();
    offline = true;
    expect(await acceder()).toBe(true);
  });

  it('mantiene cerrado Clientes cuando el servidor deniega el ámbito', async () => {
    const acceso = acceder();
    await Promise.resolve();
    TestBed.inject(HttpTestingController).expectOne('/api/clientes/ambito')
      .flush(null, { status: 403, statusText: 'Forbidden' });
    const destino = await acceso;
    expect(String(destino)).toBe(TestBed.inject(Router).createUrlTree(['/home']).toString());
    expect(TestBed.inject(TITULAR_VERIFICADO_CLIENTES)()).toBeNull();
    expect(localStorage.getItem(clave)).toBeNull();
  });
});

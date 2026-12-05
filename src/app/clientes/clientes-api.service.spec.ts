import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { expect, it } from 'vitest';
import { ClientesApiService } from './clientes-api.service';

it('abre y cierra una sesión sin añadir credenciales privadas a las peticiones de Clientes', async () => {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const api = TestBed.inject(ClientesApiService);
  const http = TestBed.inject(HttpTestingController);
  const inicio = firstValueFrom(api.iniciarSesion('clave-ficticia'));
  const login = http.expectOne({ method: 'POST', url: '/api/session' });
  expect(login.request.body).toEqual({ clave: 'clave-ficticia' });
  login.flush(null, { status: 204, statusText: 'No Content' });
  await inicio;
  expect(api.autenticada()).toBe(true);
  const consulta = firstValueFrom(api.listar());
  const solicitud = http.expectOne({ method: 'GET', url: '/api/clientes' });
  expect(solicitud.request.headers.has('Authorization')).toBe(false);
  solicitud.flush([]);
  await expect(consulta).resolves.toEqual([]);
  const cierre = firstValueFrom(api.cerrarSesion());
  http.expectOne({ method: 'DELETE', url: '/api/session' }).flush(null, { status: 204, statusText: 'No Content' });
  await cierre;
  expect(api.autenticada()).toBe(false);
  http.verify();
});

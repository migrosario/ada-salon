import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { EnvironmentInjector, createEnvironmentInjector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type FormGroup } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { Storage } from '@ionic/storage-angular';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../services/auth.service';
import { NetworkService } from '../services/network.service';
import { ClientesAmbitoPage } from './clientes-ambito.page';
import { ClientesPage } from './clientes.page';
import { TITULAR_VERIFICADO_CLIENTES } from './clientes-config';
import {
  BLOQUEOS_CLIENTES,
  ClientesPorUsuarioService,
  INICIAR_CLIENTES_SIN_HISTORIAL,
  SOLO_TITULAR_CLIENTES,
  TITULAR_HISTORICO_CLIENTES,
} from './clientes-por-usuario.service';
import { CLAVE_CLIENTES, type EstadoClientes } from './clientes.service';

const admin = '00000000-0000-4000-8000-000000000001';
const otraCuenta = '00000000-0000-4000-8000-000000000002';
const clave = (id: string) => `adasalon:clientes:v2:${id}`;
const sesion = (id: string, accesoLocal = id === admin) => ({
  usuario: { id, accesoLocal },
  vence: Date.now() + 60_000,
});

async function hasta(condicion: () => boolean): Promise<void> {
  for (let intento = 0; intento < 60; intento++) {
    TestBed.tick();
    if (condicion()) return;
    await Promise.resolve();
  }
  throw new Error('El estado de prueba no cambió.');
}

describe('ClientesPorUsuarioService', () => {
  let datos: Map<string, EstadoClientes>;
  let servicio: ClientesPorUsuarioService;
  let http: HttpTestingController;
  let usuario: ReturnType<typeof signal<ReturnType<typeof sesion> | null>>;
  let red: ReturnType<typeof signal<{ connected: boolean }>>;
  let offline: boolean;
  let storage: { get: ReturnType<typeof vi.fn> };
  let bloqueadas: Set<string>;

  async function peticion(url: string) {
    let request: ReturnType<HttpTestingController['expectOne']> | undefined;
    await hasta(() => {
      request = http.match(url)[0];
      return !!request;
    });
    return request!;
  }

  beforeEach(() => {
    datos = new Map();
    bloqueadas = new Set();
    usuario = signal(null);
    red = signal({ connected: false });
    offline = true;
    const persistencia = {
      create: async () => persistencia,
      get: vi.fn(async (k: string) => structuredClone(datos.get(k) ?? null)),
      set: async (k: string, valor: EstadoClientes) => datos.set(k, structuredClone(valor)),
    };
    storage = persistencia;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        ClientesPorUsuarioService,
        { provide: AuthService, useValue: { sesion: usuario, sinConexion: () => offline } },
        { provide: NetworkService, useValue: { status: red } },
        { provide: Storage, useValue: persistencia },
        { provide: TITULAR_HISTORICO_CLIENTES, useValue: admin },
        {
          provide: BLOQUEOS_CLIENTES,
          useValue: {
            request: async (k: string, _opciones: unknown, ejecutar: (lock: object | null) => Promise<void>) => {
              if (bloqueadas.has(k)) return ejecutar(null);
              bloqueadas.add(k);
              try {
                await ejecutar({});
              } finally {
                bloqueadas.delete(k);
              }
            },
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    servicio = TestBed.inject(ClientesPorUsuarioService);
  });

  afterEach(() => http.verify());

  it('envía el alta guardada desde Clientes sin volver a entrar en la pantalla', async () => {
    datos.set(clave(admin), { usuarioId: admin, clientes: [], pendientes: [], inicialPreparada: true });
    const fixture = TestBed.createComponent(ClientesAmbitoPage);
    usuario.set(sesion(admin));
    await hasta(() => servicio.actual()?.usuarioId === admin);
    fixture.detectChanges();
    const { sincronizacion } = servicio.actual()!;
    offline = false;
    red.set({ connected: true });
    (await peticion('/api/auth/session')).flush(sesion(admin));
    (await peticion('/api/clientes/ambito')).flush({ version: 1, usuarioId: admin, titularHistorico: true });
    (await peticion('/api/clientes')).flush([]);
    await hasta(() => sincronizacion.estado().tipo === 'completada');

    const pagina = fixture.debugElement.query(By.directive(ClientesPage)).componentInstance as {
      registro: FormGroup;
      guardarCliente(): Promise<void>;
    };
    const verificar = vi.spyOn(sincronizacion, 'verificar');
    pagina.registro.patchValue({ nombre: 'Alta ficticia inmediata', telefono: '202-555-0100' });
    await pagina.guardarCliente();

    expect(verificar).toHaveBeenCalledTimes(1);
    const [pendiente] = datos.get(clave(admin))!.pendientes;
    expect(pendiente.tipo).toBe('alta');
    const envio = await peticion('/api/sync');
    expect(envio.request.headers.get('X-AdaSalon-Usuario')).toBe(admin);
    expect(envio.request.body.operaciones.map(({ id }: { id: string }) => id)).toEqual([pendiente.id]);
    expect(sincronizacion.estado().tipo).toBe('enviando');
    http.expectNone('/api/sync');
    envio.flush({ confirmadas: [pendiente.id] });
    (await peticion('/api/clientes')).flush(datos.get(clave(admin))!.clientes);
    await hasta(() => sincronizacion.estado().tipo === 'completada');
    expect(datos.get(clave(admin))?.pendientes).toEqual([]);
    expect(storage.get).not.toHaveBeenCalledWith(CLAVE_CLIENTES);
  });

  it('inicia v2 sin leer ni copiar las diez operaciones de v1 y conserva sus propios cambios', async () => {
    const cliente = { id: 23, nombre: 'Histórico ficticio', telefono: '202-555-0100' };
    const historial: EstadoClientes = {
      clientes: [cliente],
      pendientes: Array.from({ length: 10 }, (_, i) => ({ id: `antigua-${i}`, tipo: 'alta', cliente })),
    };
    datos.set(CLAVE_CLIENTES, structuredClone(historial));
    const sesionUnica = signal<ReturnType<typeof sesion> | null>(sesion(admin));
    const verificado = signal<string | null>(null);
    const ambito = createEnvironmentInjector([
      ClientesPorUsuarioService,
      { provide: AuthService, useValue: { sesion: sesionUnica, sinConexion: () => offline } },
      { provide: TITULAR_HISTORICO_CLIENTES, useValue: null },
      { provide: TITULAR_VERIFICADO_CLIENTES, useValue: verificado },
      { provide: SOLO_TITULAR_CLIENTES, useValue: true },
      { provide: INICIAR_CLIENTES_SIN_HISTORIAL, useValue: true },
    ], TestBed.inject(EnvironmentInjector));
    try {
      const servicioUnico = ambito.get(ClientesPorUsuarioService);
      TestBed.tick();
      expect(servicioUnico.actual()).toBeNull();
      verificado.set(admin);
      await hasta(() => servicioUnico.actual()?.usuarioId === admin);
      expect(datos.get(clave(admin))).toEqual({
        usuarioId: admin, clientes: [], pendientes: [], inicialPreparada: true,
      });
      await servicioUnico.actual()!.clientes.registrar('Nuevo ficticio', '202-555-0101');
      const guardado = structuredClone(datos.get(clave(admin)));
      sesionUnica.set(null);
      await hasta(() => !bloqueadas.has(clave(admin)));
      sesionUnica.set(sesion(admin));
      await hasta(() => servicioUnico.actual()?.usuarioId === admin);
      expect(datos.get(clave(admin))).toEqual(guardado);
      expect(datos.get(CLAVE_CLIENTES)).toEqual(historial);
      expect(storage.get).not.toHaveBeenCalledWith(CLAVE_CLIENTES);
      sesionUnica.set(null);
      await hasta(() => !bloqueadas.has(clave(admin)));
      const legado = { ...historial, usuarioId: admin, adopcionHistorica: true } as const;
      datos.set(clave(admin), legado);
      sesionUnica.set(sesion(admin));
      await hasta(() => !!servicioUnico.error());
      expect(servicioUnico.actual()).toBeNull();
      expect(datos.get(clave(admin))).toEqual(legado);
      http.expectNone('/api/sync');
      http.expectNone('/api/session');
    } finally {
      ambito.destroy();
    }
  });

  it('renderiza la página con el espacio del administrador y sin clave provisional', async () => {
    datos.set(clave(admin), {
      usuarioId: admin,
      clientes: [{ id: 1, nombre: 'Cliente del espacio de prueba', telefono: '202-555-0100' }],
      pendientes: [],
    });
    const fixture = TestBed.createComponent(ClientesAmbitoPage);
    usuario.set(sesion(admin));
    await hasta(() => servicio.actual()?.usuarioId === admin);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Cliente del espacio de prueba');
    expect(fixture.nativeElement.querySelector('#clave-api')).toBeNull();
    usuario.set(null);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Cliente del espacio de prueba');
  });

  it('adopta una sola vez al validar en línea al titular y conserva la cola al salir', async () => {
    const cliente = { id: 1, nombre: 'Registro ficticio histórico', telefono: '202-555-0100' };
    const historial: EstadoClientes = {
      clientes: [cliente],
      pendientes: [{ id: 'op-ficticia', tipo: 'alta', cliente }],
      inicialPreparada: true,
      ultimaConfirmacion: '2026-01-01T12:00:00.000Z',
    };
    datos.set(CLAVE_CLIENTES, structuredClone(historial));

    usuario.set(sesion(otraCuenta, true));
    await hasta(() => servicio.actual()?.usuarioId === otraCuenta);
    expect(servicio.actual()?.clientes.clientes()).toEqual([]);
    expect(storage.get).not.toHaveBeenCalledWith(CLAVE_CLIENTES);

    usuario.set(sesion(admin));
    await hasta(() => !!servicio.error());
    expect(datos.has(clave(admin))).toBe(false);
    expect(servicio.actual()).toBeNull();
    offline = false;
    servicio.reintentar();
    (await peticion('/api/auth/session')).flush(sesion(admin, false));
    await hasta(() => !!servicio.error());
    expect(datos.has(clave(admin))).toBe(false);
    servicio.reintentar();
    (await peticion('/api/auth/session')).flush(sesion(admin));
    (await peticion('/api/clientes/ambito')).flush(null, { status: 404, statusText: 'Not Found' });
    await hasta(() => !!servicio.error());
    expect(datos.has(clave(admin))).toBe(false);
    servicio.reintentar();
    (await peticion('/api/auth/session')).flush(sesion(admin));
    (await peticion('/api/clientes/ambito')).flush({ version: 1, usuarioId: admin, titularHistorico: true });
    await hasta(() => servicio.actual()?.usuarioId === admin);
    expect(servicio.actual()?.clientes.ultimaConfirmacion()).toBe(historial.ultimaConfirmacion);
    expect(datos.get(CLAVE_CLIENTES)).toEqual(historial);
  });

  it('ata la copia y las confirmaciones a la cuenta y deja el original intacto', async () => {
    const cliente = { id: 1, nombre: 'Cliente ficticio', telefono: '202-555-0101' };
    const original: EstadoClientes = { clientes: [cliente], pendientes: [{ id: 'local-id', tipo: 'alta', cliente }] };
    datos.set(CLAVE_CLIENTES, structuredClone(original));
    offline = false;
    usuario.set(sesion(admin));
    (await peticion('/api/auth/session')).flush(sesion(admin));
    (await peticion('/api/clientes/ambito')).flush({ version: 1, usuarioId: admin, titularHistorico: true });
    await hasta(() => servicio.actual()?.usuarioId === admin);
    const clientes = servicio.actual()!.clientes;
    expect(clientes.pendientes()).toEqual(original.pendientes);
    await clientes.registrar('Alta offline ficticia', '202-555-0102');
    const ids = clientes.pendientes().map(({ id }) => id);
    usuario.set(null);
    expect(servicio.actual()).toBeNull();
    await hasta(() => clientes.clientes().length === 0);
    expect(datos.get(CLAVE_CLIENTES)).toEqual(original);
    offline = true;
    usuario.set(sesion(otraCuenta));
    await hasta(() => servicio.actual()?.usuarioId === otraCuenta);
    expect(servicio.actual()?.clientes.pendientes()).toEqual([]);
    usuario.set(sesion(admin));
    await hasta(() => servicio.actual()?.usuarioId === admin);
    expect(
      servicio
        .actual()
        ?.clientes.pendientes()
        .map(({ id }) => id),
    ).toEqual(ids);
    expect(datos.get(clave(admin))?.adopcionHistorica).toBe(true);
    expect(datos.get(CLAVE_CLIENTES)).toEqual(original);
  });

  it('envía la cola del UUID activo y conserva una confirmación tardía fuera de otra cuenta', async () => {
    usuario.set(sesion(admin));
    await hasta(() => servicio.actual()?.usuarioId === admin);
    const datosAdmin = servicio.actual()!.clientes;
    await datosAdmin.registrar('Ficticio del titular', '202-555-0102');

    usuario.set(sesion(otraCuenta));
    await hasta(() => servicio.actual()?.usuarioId === otraCuenta);
    const datosOtra = servicio.actual()!.clientes;
    await datosOtra.registrar('Ficticio de otra cuenta', '202-555-0103');
    const cliente = datosOtra.clientes()[0];
    const id = datosOtra.pendientes()[0].id;

    offline = false;
    red.set({ connected: true });
    (await peticion('/api/auth/session')).flush(sesion(otraCuenta));
    (await peticion('/api/clientes/ambito')).flush({ version: 1, usuarioId: otraCuenta });
    const listado = await peticion('/api/clientes');
    expect(listado.request.headers.get('X-AdaSalon-Usuario')).toBe(otraCuenta);
    listado.flush([]);
    const envio = await peticion('/api/sync');
    expect(envio.request.headers.get('X-AdaSalon-Usuario')).toBe(otraCuenta);
    expect(envio.request.body.operaciones).toEqual([{ id, tipo: 'create', cliente }]);
    http.expectNone('/api/session');
    offline = true;
    red.set({ connected: false });
    usuario.set(sesion(admin));
    envio.flush({ confirmadas: [id] });
    await hasta(() => servicio.actual()?.usuarioId === admin);
    expect(servicio.actual()?.clientes.clientes()[0].nombre).toBe('Ficticio del titular');
    expect(servicio.actual()?.clientes.pendientes()).toHaveLength(1);
    expect(datos.get(clave(otraCuenta))?.pendientes.map(({ id }) => id)).toEqual([id]);

    usuario.set(sesion(otraCuenta));
    await hasta(() => servicio.actual()?.usuarioId === otraCuenta);
    offline = false;
    red.set({ connected: true });
    (await peticion('/api/auth/session')).flush(sesion(otraCuenta));
    (await peticion('/api/clientes/ambito')).flush({ version: 1, usuarioId: otraCuenta });
    const reenvio = await peticion('/api/sync');
    expect(reenvio.request.body).toEqual(envio.request.body);
    reenvio.flush({ confirmadas: [id] });
    (await peticion('/api/clientes')).flush([cliente]);
    await hasta(() => servicio.actual()?.sincronizacion.estado().tipo === 'completada');
    expect(datos.get(clave(otraCuenta))?.pendientes).toEqual([]);
    expect(datos.get(clave(admin))?.pendientes).toHaveLength(1);
  });

  it('descarga seis históricos, conserva cambios pendientes y reabre desde Ionic Storage', async () => {
    const historicos = Array.from({ length: 6 }, (_, i) => ({
      id: i + 1,
      nombre: `Cliente ficticio ${i + 1}`,
      telefono: '202-555-0100',
      creadoEn: new Date(Date.UTC(2026, 0, i + 1)).toISOString(),
    }));
    usuario.set(sesion(admin));
    await hasta(() => servicio.actual()?.usuarioId === admin);
    const { clientes, sincronizacion } = servicio.actual()!;
    const conectar = async () => {
      offline = false;
      red.set({ connected: true });
      (await peticion('/api/auth/session')).flush(sesion(admin));
      const ambito = await peticion('/api/clientes/ambito');
      expect(ambito.request.headers.get('X-AdaSalon-Usuario')).toBe(admin);
      ambito.flush({ version: 1, usuarioId: admin, titularHistorico: true });
    };
    await conectar();
    const listado = await peticion('/api/clientes');
    expect(listado.request.headers.get('X-AdaSalon-Usuario')).toBe(admin);
    listado.flush(historicos);
    await hasta(() => sincronizacion.estado().tipo === 'completada');
    expect(clientes.clientes().map(({ id }) => id)).toEqual([6, 5, 4, 3, 2, 1]);
    expect(datos.get(clave(admin))?.clientes).toEqual(historicos);
    http.expectNone('/api/sync');
    http.expectNone('/api/session');

    offline = true;
    red.set({ connected: false });
    TestBed.tick();
    await clientes.editar(1, 'Edición offline', historicos[0].telefono);
    await clientes.eliminar(2);
    const ids = clientes.pendientes().map(({ id }) => id);
    await expect(clientes.verificarRemotos(historicos)).resolves.toBe(false);
    expect(clientes.clientes().find(({ id }) => id === 1)?.nombre).toBe('Edición offline');
    expect(clientes.clientes().some(({ id }) => id === 2)).toBe(false);

    offline = false;
    red.set({ connected: true });
    const envio = await peticion('/api/sync');
    expect(envio.request.body.operaciones.map(({ id }: { id: string }) => id)).toEqual(ids);
    envio.flush({ confirmadas: ids });
    const conciliados = [{ ...historicos[0], nombre: 'Edición offline' }, ...historicos.slice(2)];
    (await peticion('/api/clientes')).flush(conciliados);
    await hasta(() => sincronizacion.estado().tipo === 'completada');
    expect(clientes.pendientes()).toEqual([]);
    expect(clientes.clientes().map(({ id }) => id)).toEqual([6, 5, 4, 3, 1]);
    await expect(clientes.verificarRemotos([historicos[0], ...historicos.slice(2)]))
      .rejects.toMatchObject({ clienteId: 1 });
    expect(clientes.clientes().find(({ id }) => id === 1)?.nombre).toBe('Edición offline');

    offline = true;
    red.set({ connected: false });
    usuario.set(null);
    await hasta(() => !bloqueadas.has(clave(admin)));
    usuario.set(sesion(admin));
    await hasta(() => servicio.actual()?.usuarioId === admin);
    expect(servicio.actual()?.clientes.clientes()).toEqual([...conciliados].reverse());
  });

  it('conserva la secuencia de alta, edición y baja offline al cerrar y reabrir', async () => {
    usuario.set(sesion(otraCuenta));
    await hasta(() => servicio.actual()?.usuarioId === otraCuenta);
    const clientes = servicio.actual()!.clientes;
    await clientes.registrar('Alta ficticia', '202-555-0105');
    const id = clientes.clientes()[0].id;
    await clientes.editar(id, 'Edición ficticia', '202-555-0105');
    await clientes.eliminar(id);
    const cola = structuredClone(clientes.pendientes());

    expect(cola.map(({ tipo }) => tipo)).toEqual(['alta', 'edicion', 'eliminacion']);
    expect(cola[1]).toMatchObject({
      cliente: { id, nombre: 'Edición ficticia' },
      anterior: { id, nombre: 'Alta ficticia' },
    });
    expect(cola[2]).toMatchObject({ clienteId: id, anterior: { id, nombre: 'Edición ficticia' } });
    usuario.set(null);
    expect(servicio.actual()).toBeNull();
    await hasta(() => !bloqueadas.has(clave(otraCuenta)));
    expect(clientes.pendientes()).toEqual([]);
    usuario.set(sesion(otraCuenta));
    await hasta(() => servicio.actual()?.usuarioId === otraCuenta);
    expect(servicio.actual()?.clientes.clientes()).toEqual([]);
    expect(servicio.actual()?.clientes.pendientes()).toEqual(cola);
    expect(datos.has(CLAVE_CLIENTES)).toBe(false);
    expect(datos.has(clave(admin))).toBe(false);
  });

  it('respeta un bloqueo de otra pestaña y rechaza un destino con propietario distinto', async () => {
    const destino = {
      usuarioId: admin,
      clientes: [{ id: 1, nombre: 'Ejemplo ajeno', telefono: '202-555-0110' }],
      pendientes: [],
    };
    datos.set(clave(otraCuenta), structuredClone(destino));
    bloqueadas.add(clave(otraCuenta));
    usuario.set(sesion(otraCuenta));
    await hasta(() => servicio.error().includes('otra pestaña'));
    expect(storage.get).not.toHaveBeenCalledWith(clave(otraCuenta));
    expect(servicio.actual()).toBeNull();

    bloqueadas.delete(clave(otraCuenta));
    servicio.reintentar();
    await hasta(() => servicio.error().includes('pertenece a otra cuenta'));
    expect(servicio.actual()).toBeNull();
    expect(datos.get(clave(otraCuenta))).toEqual(destino);
  });
});

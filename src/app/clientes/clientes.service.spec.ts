import { TestBed } from '@angular/core/testing';
import { Storage } from '@ionic/storage-angular';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ClientesService } from './clientes.service';

describe('ClientesService', () => {
  let datos: Map<string, unknown>;
  let storage: { create: ReturnType<typeof vi.fn>; get: ReturnType<typeof vi.fn>; set: ReturnType<typeof vi.fn> };

  function abrir(): ClientesService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: Storage, useValue: storage }] });
    return TestBed.inject(ClientesService);
  }

  beforeEach(() => {
    datos = new Map();
    storage = {
      create: vi.fn(async () => storage),
      get: vi.fn(async (clave: string) => structuredClone(datos.get(clave) ?? null)),
      set: vi.fn(async (clave: string, valor: unknown) => {
        datos.set(clave, structuredClone(valor));
      }),
    };
  });

  it('siembra una sola vez y conserva clientes, identificadores y cola al reiniciar', async () => {
    const servicio = abrir();
    await Promise.all([
      servicio.cargar(),
      servicio.registrar('Ana Torres', '809-555-0123'),
      servicio.registrar('Luis Torres', '809-555-0124'),
      servicio.eliminar(1),
    ]);

    expect(storage.create).toHaveBeenCalledTimes(1);
    expect(storage.set).toHaveBeenCalledTimes(4);
    expect(servicio.clientes().map((cliente) => cliente.nombre)).toEqual([
      'Luis Torres',
      'Ana Torres',
      'Camila Santos',
      'Ana Reyes',
    ]);
    const estado = storage.set.mock.calls.at(-1)?.[1];
    expect(estado.pendientes.map(({ tipo }: { tipo: string }) => tipo)).toEqual(['alta', 'alta', 'eliminacion']);
    expect(servicio.pendientes().map((operacion) => operacion.tipo === 'alta' && operacion.cliente.nombre)).toEqual([
      'Ana Torres',
      'Luis Torres',
      false,
    ]);
    expect(new Set(estado.pendientes.map(({ id }: { id: string }) => id)).size).toBe(3);
    expect(new Set(servicio.clientes().map(({ id }) => id)).size).toBe(4);
    expect(datos.size).toBe(1);

    const reiniciado = abrir();
    await reiniciado.cargar();
    expect(reiniciado.clientes()).toEqual(servicio.clientes());
    expect(reiniciado.cantidadPendientes()).toBe(3);
    expect(storage.set).toHaveBeenCalledTimes(4);
  });

  it('incorpora una edición sin reescribir operaciones previas ni cambiar IDs', async () => {
    const anterior = abrir();
    await anterior.registrar('Marta Torres', '809-555-0123');
    await anterior.eliminar(1);
    const cliente = anterior.clientes().find(({ nombre }) => nombre === 'Marta Torres')!;
    const [clave, guardado] = Array.from(datos.entries())[0];

    const servicio = abrir();
    await servicio.editar(cliente.id, 'Marta Pérez', cliente.telefono, 'Peinado para eventos');
    const actualizado = storage.set.mock.calls.at(-1)?.[1];
    expect(datos.has(clave)).toBe(true);
    expect(actualizado.pendientes.slice(0, 2)).toEqual((guardado as { pendientes: unknown[] }).pendientes);
    expect(actualizado.pendientes[2]).toMatchObject({
      tipo: 'edicion',
      cliente: { id: cliente.id, nombre: 'Marta Pérez', ultimoServicio: 'Peinado para eventos' },
    });

    const reiniciado = abrir();
    await reiniciado.cargar();
    expect(reiniciado.clientes()).toEqual(servicio.clientes());
    expect(reiniciado.cantidadPendientes()).toBe(3);
  });

  it('mantiene las fechas y el orden de presentación al editar, recargar y reabrir', async () => {
    vi.useFakeTimers();
    try {
      const servicio = abrir();
      await servicio.cargar();
      expect(servicio.clientes().map(({ id }) => id)).toEqual([3, 2, 1]);
      expect(servicio.clientes().every(({ creadoEn }) => creadoEn === undefined)).toBe(true);
      vi.setSystemTime(new Date('2026-01-01T12:00:00Z'));
      await servicio.registrar('Primer registro ficticio', '202-555-0100');
      const anterior = servicio.clientes()[0];
      vi.setSystemTime(new Date('2026-01-02T12:00:00Z'));
      await servicio.registrar('Segundo registro ficticio', '202-555-0101');
      vi.setSystemTime(new Date('2026-01-03T12:00:00Z'));
      await servicio.editar(anterior.id, 'Registro ficticio editado', anterior.telefono);
      await servicio.editar(1, 'Registro antiguo editado', '202-555-0102');
      const orden = servicio.clientes().map(({ id }) => id);
      expect(orden).toEqual([servicio.clientes()[0].id, anterior.id, 3, 2, 1]);
      expect(servicio.clientes()[1].creadoEn).toBe('2026-01-01T12:00:00.000Z');
      expect(servicio.clientes().at(-1)?.creadoEn).toBeUndefined();

      await servicio.actualizar();
      expect(servicio.clientes().map(({ id }) => id)).toEqual(orden);
      const reiniciado = abrir();
      await reiniciado.cargar();
      expect(reiniciado.clientes().map(({ id }) => id)).toEqual(orden);
    } finally {
      vi.useRealTimers();
    }
  });

  it('conserva una lista vacía al refrescar y reiniciar', async () => {
    const servicio = abrir();
    await servicio.cargar();
    await Promise.all(servicio.clientes().map(({ id }) => servicio.eliminar(id)));
    await servicio.actualizar();
    expect(servicio.clientes()).toEqual([]);

    const reiniciado = abrir();
    await reiniciado.cargar();
    expect(reiniciado.clientes()).toEqual([]);
    expect(reiniciado.cantidadPendientes()).toBe(3);
    expect(storage.set).toHaveBeenCalledTimes(4);
  });

  it('publica solo las escrituras exitosas y permite reintentar', async () => {
    const servicio = abrir();
    await servicio.cargar();
    storage.set.mockRejectedValueOnce(new Error('almacenamiento no disponible'));
    await expect(servicio.eliminar(1)).rejects.toThrow();
    expect(servicio.clientes()).toHaveLength(3);
    expect(servicio.cantidadPendientes()).toBe(0);

    await servicio.eliminar(1);
    expect(servicio.clientes()).toHaveLength(2);
    expect(servicio.cantidadPendientes()).toBe(1);
  });

  it('prepara la importación una sola vez y conserva bajas e IDs tras reiniciar', async () => {
    const servicio = abrir();
    await servicio.cargar();
    const [primero, eliminado, identico] = servicio.clientes();
    await servicio.editar(primero.id, 'Nombre Ficticio Editado', primero.telefono);
    await servicio.eliminar(eliminado.id);
    const originales = servicio.pendientes().map(({ id }) => id);
    await servicio.prepararInicial([
      identico,
      { id: 'solo-remoto', nombre: 'Ficticio Remoto', telefono: '202-555-0100' },
    ]);
    const plan = servicio.pendientes();
    expect(plan).toHaveLength(3);
    expect(plan[0]).toMatchObject({ tipo: 'alta', cliente: primero });
    expect(plan.slice(1).map(({ id }) => id)).toEqual(originales);

    const reiniciado = abrir();
    await reiniciado.prepararInicial([]);
    expect(reiniciado.pendientes()).toEqual(plan);
    await expect(reiniciado.confirmar([originales[0]])).rejects.toThrow();
    expect(reiniciado.pendientes()).toEqual(plan);
    await reiniciado.confirmar(plan.map(({ id }) => id));
    expect(reiniciado.cantidadPendientes()).toBe(0);
    expect(reiniciado.ultimaConfirmacion()).toBeDefined();
    expect(reiniciado.clientes().map(({ id }) => id)).toEqual([primero.id, identico.id]);

    const conciliado = abrir();
    expect(conciliado.ultimaConfirmacion()).toBeUndefined();
    await conciliado.cargar();
    expect(conciliado.ultimaConfirmacion()).toBe(reiniciado.ultimaConfirmacion());
    await conciliado.registrar('Alta posterior ficticia', '202-555-0100');
    await expect(conciliado.verificarRemotos(conciliado.clientes())).resolves.toBe(false);
  });

  it('verifica por ID y campos de negocio sin modificar el almacenamiento', async () => {
    const servicio = abrir();
    await servicio.cargar();
    const [primero, ...resto] = servicio.clientes();
    await expect(
      servicio.verificarRemotos([
        ...resto,
        { ...primero, id: String(primero.id), nombre: ` ${primero.nombre} `, creadoEn: '2026-01-01' },
        { id: 'remoto', nombre: 'Solo remoto ficticio', telefono: '202-555-0100' },
      ]),
    ).resolves.toBe(true);
    await expect(servicio.verificarRemotos(resto)).rejects.toMatchObject({ clienteId: primero.id });
    await expect(
      servicio.verificarRemotos([...resto, { ...primero, ultimoServicio: 'Otro servicio' }]),
    ).rejects.toMatchObject({ clienteId: primero.id });
    expect(servicio.ultimaConfirmacion()).toBeUndefined();
    expect(storage.set).toHaveBeenCalledTimes(1);
  });

  it('conserva el estado si un cliente local tiene datos distintos bajo el mismo ID remoto', async () => {
    const servicio = abrir();
    await servicio.cargar();
    const primero = servicio.clientes()[0];
    await servicio.eliminar(primero.id);
    const cola = servicio.pendientes();
    await expect(servicio.prepararInicial([{ ...primero, nombre: 'Ficticio Distinto' }])).rejects.toMatchObject({
      clienteId: primero.id,
    });
    expect(servicio.inicialPreparada()).toBe(false);
    expect(servicio.pendientes()).toEqual(cola);
    expect(servicio.clientes()).not.toContainEqual(primero);
  });
});

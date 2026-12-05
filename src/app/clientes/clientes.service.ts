import { Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import { Storage } from '@ionic/storage-angular';

export interface Cliente {
  readonly id: number | string;
  readonly nombre: string;
  readonly telefono: string;
  readonly ultimoServicio?: string;
  readonly creadoEn?: string;
}

export type OperacionPendiente =
  | { readonly id: string; readonly tipo: 'alta'; readonly cliente: Cliente }
  | { readonly id: string; readonly tipo: 'edicion'; readonly cliente: Cliente; readonly anterior?: Cliente }
  | {
      readonly id: string;
      readonly tipo: 'eliminacion';
      readonly clienteId: Cliente['id'];
      readonly anterior?: Cliente | null;
    };

export interface EstadoClientes {
  readonly clientes: readonly Cliente[];
  readonly pendientes: readonly OperacionPendiente[];
  readonly inicialPreparada?: boolean;
  readonly ultimaConfirmacion?: string;
  readonly usuarioId?: string;
  readonly adopcionHistorica?: true;
}

export const CLAVE_CLIENTES = 'adasalon:clientes:v1';
export const AMBITO_CLIENTES = new InjectionToken<{ clave: string; usuarioId: string; vigente(): boolean }>(
  'Ámbito offline de Clientes',
);
const CLIENTES_DEMO: readonly Cliente[] = [
  { id: 1, nombre: 'Laura Méndez', telefono: '809-555-0101', ultimoServicio: 'Manicura en gel' },
  { id: 2, nombre: 'Ana Reyes', telefono: '809-555-0102', ultimoServicio: 'Corte y secado' },
  { id: 3, nombre: 'Camila Santos', telefono: '809-555-0103', ultimoServicio: 'Hidratación capilar' },
];

function generarId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function fechaCreacion(cliente: Cliente): number {
  const fecha = Date.parse(cliente.creadoEn ?? '');
  return Number.isFinite(fecha) ? fecha : Number.NEGATIVE_INFINITY;
}

function mismosDatos(a: Cliente, b: Cliente): boolean {
  return (
    a.nombre.trim() === b.nombre.trim() &&
    a.telefono.trim() === b.telefono.trim() &&
    (a.ultimoServicio?.trim() || '') === (b.ultimoServicio?.trim() || '')
  );
}

export class ConflictoInicial extends Error {
  constructor(readonly clienteId: Cliente['id']) {
    super('El cliente local y el remoto tienen datos diferentes.');
  }
}

@Injectable({ providedIn: 'root' })
export class ClientesService {
  private readonly storage = inject(Storage);
  private readonly ambito = inject(AMBITO_CLIENTES, { optional: true });
  private readonly clave = this.ambito?.clave ?? CLAVE_CLIENTES;
  private listo?: Promise<Storage>;
  private readonly estado = signal<EstadoClientes>({ clientes: [], pendientes: [] });
  private ultimaOperacion = Promise.resolve();
  private inicializado = false;

  readonly clientes = computed(() =>
    // Los registros sin fecha conservan el orden de incorporación, del último al primero.
    [...this.estado().clientes].reverse().sort((a, b) => {
      const fechaA = fechaCreacion(a);
      const fechaB = fechaCreacion(b);
      return fechaA === fechaB ? 0 : fechaB - fechaA;
    }),
  );
  readonly cantidadPendientes = computed(() => this.estado().pendientes.length);
  readonly inicialPreparada = computed(() => this.estado().inicialPreparada === true);
  readonly pendientes = computed(() => this.estado().pendientes);
  readonly ultimaConfirmacion = computed(() => this.estado().ultimaConfirmacion);

  cargar(): Promise<void> {
    return this.encolar();
  }

  esperarOperaciones(): Promise<void> {
    return this.ultimaOperacion;
  }

  descartarAmbito(): void {
    if (this.ambito) this.estado.set({ clientes: [], pendientes: [] });
  }

  actualizar(): Promise<void> {
    return this.encolar(async () => {
      const guardado: EstadoClientes | null = await this.storage.get(this.clave);
      this.verificarAmbito();
      if (guardado === null) throw new Error('No se encontró el estado local de Clientes.');
      this.verificarPropietario(guardado);
      this.estado.set(guardado);
    });
  }

  registrar(nombre: string, telefono: string, ultimoServicio?: string): Promise<void> {
    return this.encolar(async () => {
      const cliente: Cliente = {
        id: generarId(),
        nombre,
        telefono,
        ultimoServicio,
        creadoEn: new Date().toISOString(),
      };
      const { clientes, pendientes } = this.estado();
      await this.guardar({
        ...this.estado(),
        clientes: [...clientes, cliente],
        pendientes: [...pendientes, { id: generarId(), tipo: 'alta', cliente }],
      });
    });
  }

  editar(id: Cliente['id'], nombre: string, telefono: string, ultimoServicio?: string): Promise<void> {
    return this.encolar(async () => {
      const { clientes, pendientes } = this.estado();
      const anterior = clientes.find((cliente) => cliente.id === id);
      if (!anterior) throw new Error('El cliente ya no está en el listado local.');
      if (anterior.nombre === nombre && anterior.telefono === telefono && anterior.ultimoServicio === ultimoServicio)
        return;

      const cliente: Cliente = { ...anterior, nombre, telefono, ultimoServicio };
      await this.guardar({
        ...this.estado(),
        clientes: clientes.map((registro) => (registro.id === id ? cliente : registro)),
        pendientes: [...pendientes, { id: generarId(), tipo: 'edicion', cliente, anterior }],
      });
    });
  }

  eliminar(id: Cliente['id']): Promise<void> {
    return this.encolar(async () => {
      const { clientes, pendientes } = this.estado();
      const anterior = clientes.find((cliente) => cliente.id === id);
      if (!anterior) return;
      await this.guardar({
        ...this.estado(),
        clientes: clientes.filter((cliente) => cliente.id !== id),
        pendientes: [...pendientes, { id: generarId(), tipo: 'eliminacion', clienteId: id, anterior }],
      });
    });
  }

  prepararInicial(remotos: readonly Cliente[]): Promise<void> {
    return this.encolar(async () => {
      const estado = this.estado();
      if (estado.inicialPreparada) return;
      const remoto = new Map(remotos.map((cliente) => [String(cliente.id), cliente]));
      const anterior = new Map<string, Cliente | undefined>();
      const altas: OperacionPendiente[] = [];

      const pendientes = estado.pendientes.map((operacion): OperacionPendiente => {
        const id = operacion.tipo === 'eliminacion' ? operacion.clienteId : operacion.cliente.id;
        const clave = String(id);
        if (operacion.tipo === 'alta') {
          anterior.set(clave, operacion.cliente);
          return operacion;
        }
        let base = anterior.get(clave);
        if (!anterior.has(clave)) {
          const admiteBaseHistorica = !this.ambito || estado.adopcionHistorica === true;
          base =
            operacion.anterior ??
            (admiteBaseHistorica ? CLIENTES_DEMO.find((cliente) => cliente.id === id) : undefined);
          const existente = remoto.get(clave);
          if (existente && (!base || !mismosDatos(base, existente))) throw new ConflictoInicial(id);
          if (!existente && operacion.tipo === 'edicion') {
            base ??= operacion.cliente;
            altas.push({ id: generarId(), tipo: 'alta', cliente: base });
          }
        }
        anterior.set(clave, operacion.tipo === 'edicion' ? operacion.cliente : undefined);
        return operacion.tipo === 'eliminacion'
          ? { ...operacion, anterior: base ?? null }
          : { ...operacion, anterior: base };
      });

      for (const cliente of estado.clientes) {
        const clave = String(cliente.id);
        if (anterior.has(clave)) continue;
        const existente = remoto.get(clave);
        if (existente && !mismosDatos(cliente, existente)) throw new ConflictoInicial(cliente.id);
        if (!existente) altas.push({ id: generarId(), tipo: 'alta', cliente });
      }

      await this.guardar({ ...estado, inicialPreparada: true, pendientes: [...altas, ...pendientes] });
    });
  }

  async verificarRemotos(remotos: readonly Cliente[], vigente = () => true): Promise<boolean> {
    let verificados = false;
    await this.encolar(async () => {
      const { clientes, pendientes } = this.estado();
      if (pendientes.length || !vigente()) return;
      const porId = new Map(remotos.map((cliente) => [String(cliente.id), cliente]));
      for (const cliente of clientes) {
        const remoto = porId.get(String(cliente.id));
        if (!remoto || !mismosDatos(cliente, remoto)) throw new ConflictoInicial(cliente.id);
        porId.delete(String(cliente.id));
      }
      // Solo el espacio autenticado por UUID incorpora registros exclusivos del servidor.
      if (this.ambito && (porId.size || !this.inicialPreparada())) {
        await this.guardar({
          ...this.estado(),
          clientes: [...clientes, ...porId.values()],
          inicialPreparada: true,
        });
      }
      verificados = true;
    });
    return verificados;
  }

  confirmar(ids: readonly string[]): Promise<void> {
    return this.encolar(async () => {
      const estado = this.estado();
      if (!ids.length || !ids.every((id, indice) => estado.pendientes[indice]?.id === id)) {
        throw new Error('La confirmación no corresponde al inicio de la cola.');
      }
      await this.guardar({
        ...estado,
        pendientes: estado.pendientes.slice(ids.length),
        ultimaConfirmacion: new Date().toISOString(),
      });
    });
  }

  private encolar(accion?: () => Promise<void>): Promise<void> {
    const operacion = this.ultimaOperacion.then(async () => {
      this.verificarAmbito();
      if (!this.ambito) await (this.listo ??= this.storage.create());
      if (!this.inicializado) {
        const guardado: EstadoClientes | null = await this.storage.get(this.clave);
        this.verificarAmbito();
        if (guardado === null) {
          if (this.ambito) throw new Error('No se encontró el espacio de Clientes de la cuenta.');
          await this.guardar({ clientes: CLIENTES_DEMO, pendientes: [] });
        } else {
          this.verificarPropietario(guardado);
          this.estado.set(guardado);
        }
        this.inicializado = true;
      }
      this.verificarAmbito();
      await accion?.();
    });
    // Una escritura fallida no debe bloquear las siguientes operaciones.
    this.ultimaOperacion = operacion.catch(() => undefined);
    return operacion;
  }

  private async guardar(estado: EstadoClientes): Promise<void> {
    this.verificarAmbito();
    this.verificarPropietario(estado);
    await this.storage.set(this.clave, estado);
    if (!this.ambito || this.ambito.vigente()) this.estado.set(estado);
  }

  private verificarAmbito(): void {
    if (this.ambito && !this.ambito.vigente()) throw new Error('La cuenta de Clientes cambió.');
  }

  private verificarPropietario(estado: EstadoClientes): void {
    if (this.ambito && estado.usuarioId !== this.ambito.usuarioId) {
      throw new Error('El almacenamiento no corresponde a la cuenta.');
    }
  }
}

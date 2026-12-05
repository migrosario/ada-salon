export class RequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export interface DatosCliente {
  nombre: string;
  telefono: string;
  ultimoServicio: string | null;
}

export type Operacion = (
  | { id: string; tipo: 'create' | 'update'; clienteId: string; cliente: DatosCliente }
  | { id: string; tipo: 'delete'; clienteId: string }
) & { anterior?: DatosCliente | null };

function objeto(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new RequestError(400, 'Se esperaba un objeto JSON.');
  }
  return value as Record<string, unknown>;
}

export function clienteId(value: unknown): string {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return String(value);
  if (typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value)) return value;
  throw new RequestError(400, 'Identificador de cliente inválido.');
}

export function datosCliente(value: unknown): DatosCliente {
  const { nombre, telefono, ultimoServicio } = objeto(value);
  if (typeof nombre !== 'string' || !nombre.trim() || nombre.trim().length > 100 || nombre.includes('\0')) {
    throw new RequestError(400, 'Nombre inválido.');
  }
  if (typeof telefono !== 'string' || telefono.length > 40 || !/^\+?(?:[ ()-]*\d){7,15}[ ()-]*$/.test(telefono.trim())) {
    throw new RequestError(400, 'Teléfono inválido.');
  }
  if (ultimoServicio != null && (typeof ultimoServicio !== 'string' ||
      ultimoServicio.trim().length > 150 || ultimoServicio.includes('\0'))) {
    throw new RequestError(400, 'Último servicio inválido.');
  }
  return { nombre: nombre.trim(), telefono: telefono.trim(), ultimoServicio: ultimoServicio?.trim() || null };
}

export function nuevoCliente(value: unknown): { id: string; cliente: DatosCliente } {
  const body = objeto(value);
  return { id: clienteId(body.id), cliente: datosCliente(body) };
}

export function operaciones(value: unknown): Operacion[] {
  const { operaciones: lote } = objeto(value);
  if (!Array.isArray(lote) || lote.length < 1 || lote.length > 100) {
    throw new RequestError(400, 'Envía entre 1 y 100 operaciones.');
  }
  return lote.map((item: unknown): Operacion => {
    const { id, tipo, clienteId: objetivo, cliente, anterior } = objeto(item);
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) {
      throw new RequestError(400, 'Identificador de operación inválido.');
    }
    if (tipo === 'create' || tipo === 'update') {
      const datos = nuevoCliente(cliente);
      return {
        id, tipo, clienteId: datos.id, cliente: datos.cliente,
        ...(tipo === 'update' && anterior !== undefined ? { anterior: datosCliente(anterior) } : {}),
      };
    }
    if (tipo === 'delete') return {
      id, tipo, clienteId: clienteId(objetivo),
      ...(anterior !== undefined ? { anterior: anterior === null ? null : datosCliente(anterior) } : {}),
    };
    throw new RequestError(400, 'Tipo de operación inválido.');
  });
}

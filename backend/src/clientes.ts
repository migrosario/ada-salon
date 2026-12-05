import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { RequestError, type DatosCliente, type Operacion } from './client-validation.js';

type Consulta = Pick<Pool, 'query'>;
export interface FilaCliente extends DatosCliente {
  id: string;
  creadoEn: Date;
  actualizadoEn: Date;
}

export const CAMPOS = 'id, nombre, telefono, ultimo_servicio_id AS "ultimoServicio", creado_en AS "creadoEn", actualizado_en AS "actualizadoEn"';

export function representar(fila: FilaCliente) {
  const numero = Number(fila.id);
  const id = Number.isSafeInteger(numero) && numero > 0 && String(numero) === fila.id ? numero : fila.id;
  return { ...fila, id };
}

export async function listar(db: Consulta) {
  const resultado = await db.query<FilaCliente>(`SELECT ${CAMPOS} FROM clientes ORDER BY creado_en, id`);
  return resultado.rows.map(representar);
}

export function mismosDatos(a: DatosCliente, b: DatosCliente): boolean {
  return a.nombre === b.nombre && a.telefono === b.telefono && a.ultimoServicio === b.ultimoServicio;
}

async function bloquear(db: Consulta, id: string) {
  const { rows } = await db.query<FilaCliente>(`SELECT ${CAMPOS} FROM clientes WHERE id = $1 FOR UPDATE`, [id]);
  return rows[0];
}

export async function crear(db: Consulta, id: string, cliente: DatosCliente, aceptarExistente = false) {
  const { rows } = await db.query<FilaCliente>(
    `INSERT INTO clientes (id, nombre, telefono, ultimo_servicio_id) VALUES ($1, $2, $3, $4)
     ON CONFLICT (id) DO NOTHING RETURNING ${CAMPOS}`,
    [id, cliente.nombre, cliente.telefono, cliente.ultimoServicio],
  );
  if (rows.length) return representar(rows[0]);
  const existente = aceptarExistente ? await bloquear(db, id) : undefined;
  if (existente && mismosDatos(existente, cliente)) return representar(existente);
  throw new RequestError(409, 'El cliente ya existe con ese identificador.');
}

export async function editar(db: Consulta, id: string, cliente: DatosCliente) {
  const { rows } = await db.query<FilaCliente>(
    `UPDATE clientes SET nombre = $2, telefono = $3, ultimo_servicio_id = $4, actualizado_en = clock_timestamp()
     WHERE id = $1 RETURNING ${CAMPOS}`,
    [id, cliente.nombre, cliente.telefono, cliente.ultimoServicio],
  );
  if (!rows.length) throw new RequestError(404, 'El cliente no existe.');
  return representar(rows[0]);
}

export async function eliminar(db: Consulta, id: string) {
  const resultado = await db.query('DELETE FROM clientes WHERE id = $1', [id]);
  return resultado.rowCount === 1;
}

export async function sincronizar(pool: Pick<Pool, 'connect'>, operaciones: Operacion[]) {
  const db = await pool.connect();
  const confirmadas: string[] = [];
  try {
    await db.query('BEGIN');
    for (const operacion of operaciones) {
      const { id, tipo, clienteId } = operacion;
      const huella = createHash('sha256').update(JSON.stringify(operacion)).digest('hex');
      const registro = await db.query(
        `INSERT INTO operaciones_procesadas (id, tipo, cliente_id, huella)
         VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING`,
        [id, tipo, clienteId, huella],
      );
      if (!registro.rowCount) {
        const anterior = await db.query<{ huella: string }>(
          'SELECT huella FROM operaciones_procesadas WHERE id = $1',
          [id],
        );
        if (anterior.rows[0]?.huella !== huella) {
          throw new RequestError(409, 'El identificador de operación ya corresponde a otra solicitud.');
        }
      } else {
        await aplicar(db, operacion);
      }
      confirmadas.push(id);
    }
    await db.query('COMMIT');
    return { confirmadas };
  } catch (error) {
    await db.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    db.release();
  }
}

async function aplicar(db: Consulta, operacion: Operacion): Promise<void> {
  const { tipo, clienteId, anterior } = operacion;
  if (tipo === 'create') {
    await crear(db, clienteId, operacion.cliente, true);
    return;
  }
  if (anterior !== undefined) {
    const actual = await bloquear(db, clienteId);
    if (!actual && tipo === 'delete') return;
    if (!actual || !anterior || !mismosDatos(actual, anterior)) {
      throw new RequestError(409, 'El cliente remoto cambió desde la última versión local.');
    }
  }
  if (tipo === 'update') await editar(db, clienteId, operacion.cliente);
  else await eliminar(db, clienteId);
}

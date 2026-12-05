import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { RequestError, type DatosCliente, type Operacion } from './client-validation.js';
import { CAMPOS, mismosDatos, representar, type FilaCliente } from './clientes.js';

type Consulta = Pick<Pool, 'query'>;

function clientesDe(db: Consulta, usuario: string) {
  async function bloquear(id: string) {
    const { rows } = await db.query<FilaCliente>(
      `SELECT ${CAMPOS} FROM public.clientes WHERE usuario_id = $1 AND id = $2 FOR UPDATE`, [usuario, id],
    );
    return rows[0];
  }

  return {
    bloquear,
    async listar() {
      const { rows } = await db.query<FilaCliente>(
        `SELECT ${CAMPOS} FROM public.clientes WHERE usuario_id = $1 ORDER BY creado_en, id`, [usuario],
      );
      return rows.map(representar);
    },
    async crear(id: string, cliente: DatosCliente, aceptarExistente = false) {
      const { rows } = await db.query<FilaCliente>(
        `INSERT INTO public.clientes (usuario_id, id, nombre, telefono, ultimo_servicio_id)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (usuario_id, id) DO NOTHING RETURNING ${CAMPOS}`,
        [usuario, id, cliente.nombre, cliente.telefono, cliente.ultimoServicio],
      );
      if (rows.length) return representar(rows[0]);
      const existente = aceptarExistente ? await bloquear(id) : undefined;
      if (existente && mismosDatos(existente, cliente)) return representar(existente);
      throw new RequestError(409, 'El cliente ya existe con ese identificador.');
    },
    async editar(id: string, cliente: DatosCliente) {
      const { rows } = await db.query<FilaCliente>(
        `UPDATE public.clientes
         SET nombre = $3, telefono = $4, ultimo_servicio_id = $5, actualizado_en = clock_timestamp()
         WHERE usuario_id = $1 AND id = $2 RETURNING ${CAMPOS}`,
        [usuario, id, cliente.nombre, cliente.telefono, cliente.ultimoServicio],
      );
      if (!rows.length) throw new RequestError(404, 'El cliente no existe.');
      return representar(rows[0]);
    },
    async eliminar(id: string) {
      const resultado = await db.query('DELETE FROM public.clientes WHERE usuario_id = $1 AND id = $2', [usuario, id]);
      return resultado.rowCount === 1;
    },
  };
}

async function aplicar(clientes: ReturnType<typeof clientesDe>, operacion: Operacion): Promise<void> {
  const { tipo, clienteId, anterior } = operacion;
  if (tipo === 'create') {
    await clientes.crear(clienteId, operacion.cliente, true);
    return;
  }
  if (anterior !== undefined) {
    const actual = await clientes.bloquear(clienteId);
    if (!actual && tipo === 'delete') return;
    if (!actual) throw new RequestError(404, 'El cliente no existe.');
    if (!anterior || !mismosDatos(actual, anterior)) {
      throw new RequestError(409, 'El cliente remoto cambió desde la última versión local.');
    }
  }
  if (tipo === 'update') await clientes.editar(clienteId, operacion.cliente);
  else await clientes.eliminar(clienteId);
}

export function repositorioPropietario(pool: Pick<Pool, 'query' | 'connect'>, usuario: string) {
  return {
    ...clientesDe(pool, usuario),
    async sincronizar(operaciones: Operacion[]) {
      const db = await pool.connect();
      try {
        await db.query('BEGIN');
        const clientes = clientesDe(db, usuario);
        const confirmadas: string[] = [];
        for (const operacion of operaciones) {
          const { id, tipo, clienteId } = operacion;
          // La identidad queda en la clave de deduplicación y fuera de la huella histórica.
          const huella = createHash('sha256').update(JSON.stringify(operacion)).digest('hex');
          const registro = await db.query(
            `INSERT INTO public.operaciones_procesadas (usuario_id, id, tipo, cliente_id, huella)
             VALUES ($1, $2, $3, $4, $5) ON CONFLICT (usuario_id, id) DO NOTHING`,
            [usuario, id, tipo, clienteId, huella],
          );
          if (!registro.rowCount) {
            const anterior = await db.query<{ huella: string }>(
              'SELECT huella FROM public.operaciones_procesadas WHERE usuario_id = $1 AND id = $2', [usuario, id],
            );
            if (anterior.rows[0]?.huella !== huella) {
              throw new RequestError(409, 'El identificador de operación ya corresponde a otra solicitud.');
            }
          } else {
            await aplicar(clientes, operacion);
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
    },
  };
}

import express from 'express';
import type { Pool } from 'pg';
import { clientRoutes } from './client-routes.js';
import { crearSesiones } from './session.js';
import { crearAuth, rutasAuth } from './auth.js';
import { rutasClientesPorPropietario } from './client-routes-propietario.js';

function crearAppBase(pool?: Pool) {
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/health', (_request, response) => {
    response.json({ status: 'ok' });
  });

  app.get('/api/health/db', async (_request, response) => {
    response.set('Cache-Control', 'no-store');
    try {
      if (pool) {
        await pool.query('SELECT 1');
        response.json({ status: 'ok' });
        return;
      }
    } catch {
      // El estado público no incluye detalles de la conexión.
    }
    response.status(503).json({ status: 'unavailable' });
  });

  return app;
}

export function createApp(pool?: Pool, token = process.env.API_TOKEN, tokenIonic = process.env.IONIC_API_TOKEN) {
  const app = crearAppBase(pool);
  const sesiones = crearSesiones(tokenIonic === token ? undefined : tokenIonic);
  app.use('/api/auth/session', rutasAuth(pool, sesiones.revocar));
  app.use('/api/session', sesiones.router);
  app.use('/api', clientRoutes(pool, token, sesiones.autorizada));
  return app;
}

export async function crearAppOperativa(pool?: Pool, modo = process.env.ADASALON_CLIENTES_POR_PROPIETARIO ?? '0') {
  if (modo === '0') {
    if (pool) {
      const { rows: [estado] } = await pool.query<{ propietarios: boolean }>(`
        SELECT EXISTS (
          SELECT 1 FROM pg_catalog.pg_attribute
          WHERE attrelid IN (to_regclass('public.clientes'), to_regclass('public.operaciones_procesadas'))
            AND attname = 'usuario_id' AND NOT attisdropped
        ) AS propietarios
      `);
      if (estado?.propietarios !== false) {
        throw new Error('El modo provisional no puede abrir un esquema por propietario.');
      }
    }
    return createApp(pool);
  }
  if (modo !== '1' || !pool) throw new Error('Modo de Clientes inválido o base de datos ausente.');

  const app = crearAppBase(pool);
  const auth = crearAuth(pool, () => undefined);
  const clientes = await rutasClientesPorPropietario(pool, req => auth.resolverUsuario(req,
    usuario => usuario.correo === 'admin@adasalon.test' && usuario.accesoLocal,
  ));
  app.use('/api/auth/session', auth.router);
  app.use('/api', clientes);
  return app;
}

import { createHash, timingSafeEqual } from 'node:crypto';
import express, { type ErrorRequestHandler, type Request } from 'express';
import type { Pool } from 'pg';
import { clienteId, datosCliente, nuevoCliente, operaciones, RequestError } from './client-validation.js';
import { crear, editar, eliminar, listar, sincronizar } from './clientes.js';

function hash(value: string) {
  return createHash('sha256').update(value).digest();
}

export function clientRoutes(pool: Pool | undefined, token: string | undefined, sesion: (req: Request) => boolean) {
  const router = express.Router();
  const esperado = token?.trim() ? hash(`Bearer ${token}`) : undefined;
  router.use(['/clientes', '/sync'], (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const credencial = req.get('authorization');
    const recibido = credencial ? hash(credencial) : undefined;
    const coincide = esperado && recibido && timingSafeEqual(esperado, recibido);
    if (!coincide && !sesion(req)) {
      res.set('WWW-Authenticate', 'Bearer').status(401).json({ error: 'Autenticación requerida.' });
      return;
    }
    next();
  });
  router.use(['/clientes', '/sync'], express.json({ limit: '128kb' }));

  function db(): Pool {
    if (!pool) throw new RequestError(503, 'Base de datos no disponible.');
    return pool;
  }

  router.get('/clientes', async (_req, res) => {
    res.json(await listar(db()));
  });
  router.post('/clientes', async (req, res) => {
    const { id, cliente } = nuevoCliente(req.body);
    res.status(201).location(`/api/clientes/${encodeURIComponent(id)}`).json(await crear(db(), id, cliente));
  });
  router.put('/clientes/:id', async (req, res) => {
    const id = clienteId(req.params.id);
    if (req.body?.id !== undefined && clienteId(req.body.id) !== id) {
      throw new RequestError(400, 'El identificador del cliente no se puede cambiar.');
    }
    res.json(await editar(db(), id, datosCliente(req.body)));
  });
  router.delete('/clientes/:id', async (req, res) => {
    if (!await eliminar(db(), clienteId(req.params.id))) throw new RequestError(404, 'El cliente no existe.');
    res.status(204).end();
  });
  router.post('/sync', async (req, res) => {
    res.json(await sincronizar(db(), operaciones(req.body)));
  });

  const responderError: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof RequestError) {
      res.status(error.status).json({ error: error.message });
    } else if (error.status === 400 || error.status === 413 || error.status === 415) {
      res.status(error.status).json({ error: 'Cuerpo JSON no válido o fuera de los límites admitidos.' });
    } else if (['40001', '40P01'].includes(error.code)) {
      res.status(503).json({ error: 'Conflicto temporal. Reintenta la operación.' });
    } else {
      res.status(500).json({ error: 'No se pudo completar la solicitud.' });
    }
  };
  router.use(responderError);
  return router;
}

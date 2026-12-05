import express, { type ErrorRequestHandler, type Request } from 'express';
import type { Pool } from 'pg';
import { clienteId, datosCliente, nuevoCliente, operaciones, RequestError } from './client-validation.js';
import { repositorioPropietario } from './clientes-propietario.js';
import { protegerSesion } from './session-store.js';
import { usuarioActivo } from './usuarios.js';

// Factory desconectada del servidor activo hasta el corte de migración.
export async function rutasClientesPorPropietario(
  pool: Pool,
  resolverUsuario: (req: Request) => Promise<string | undefined>,
) {
  const { rows: [estado] } = await pool.query<{ preparado: boolean }>(`
    SELECT
      (SELECT count(*) FROM public.migraciones_adasalon
       WHERE version IN ('003_propietarios.sql', '004_aislamiento_clientes.sql')) = 2
      AND
      (SELECT count(*) FROM pg_catalog.pg_constraint
       WHERE conrelid IN ('public.clientes'::regclass, 'public.operaciones_procesadas'::regclass)
         AND contype = 'p' AND pg_get_constraintdef(oid) = 'PRIMARY KEY (usuario_id, id)') = 2
      AND
      (SELECT count(DISTINCT conrelid) FROM pg_catalog.pg_constraint
       WHERE conrelid IN ('public.clientes'::regclass, 'public.operaciones_procesadas'::regclass)
         AND contype = 'f' AND convalidated AND confrelid = 'public.usuarios'::regclass
         AND pg_get_constraintdef(oid) LIKE 'FOREIGN KEY (usuario_id) REFERENCES %') = 2 AS preparado
  `);
  if (!estado?.preparado) throw new Error('El esquema con aislamiento de propietarios todavía no está disponible.');

  const router = express.Router();
  const protegidas = ['/clientes', '/sync'];
  router.use(protegidas, protegerSesion, async (req, res, next) => {
    const usuario = await resolverUsuario(req);
    if (!usuario) {
      res.status(401).json({ error: 'Inicia sesión.' });
      return;
    }
    if (req.get('X-AdaSalon-Usuario') !== usuario) {
      res.status(403).json({ error: 'El espacio local no corresponde a la sesión.' });
      return;
    }
    res.locals.usuarioId = usuario;
    res.locals.clientes = repositorioPropietario(pool, usuario);
    next();
  });
  router.use(protegidas, express.json({ limit: '128kb' }));

  router.get('/clientes/ambito', async (_req, res) => {
    const usuario = await usuarioActivo(pool, res.locals.usuarioId);
    if (!usuario) {
      res.status(401).json({ error: 'Inicia sesión.' });
      return;
    }
    res.json({
      version: 1,
      usuarioId: usuario.id,
      titularHistorico: usuario.accesoLocal && usuario.correo === 'admin@adasalon.test',
    });
  });

  router.get('/clientes', async (_req, res) => {
    res.json(await res.locals.clientes.listar());
  });
  router.post('/clientes', async (req, res) => {
    const { id, cliente } = nuevoCliente(req.body);
    const creado = await res.locals.clientes.crear(id, cliente);
    res.status(201).location(`/api/clientes/${encodeURIComponent(id)}`).json(creado);
  });
  router.put('/clientes/:id', async (req, res) => {
    const id = clienteId(req.params.id);
    if (req.body?.id !== undefined && clienteId(req.body.id) !== id) {
      throw new RequestError(400, 'El identificador del cliente no se puede cambiar.');
    }
    res.json(await res.locals.clientes.editar(id, datosCliente(req.body)));
  });
  router.delete('/clientes/:id', async (req, res) => {
    if (!await res.locals.clientes.eliminar(clienteId(req.params.id))) {
      throw new RequestError(404, 'El cliente no existe.');
    }
    res.status(204).end();
  });
  router.post('/sync', async (req, res) => {
    res.json(await res.locals.clientes.sincronizar(operaciones(req.body)));
  });

  const manejarError: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof RequestError) {
      res.status(error.status).json({ error: error.message });
    } else if ([400, 413, 415].includes(error?.status)) {
      res.status(error.status).json({ error: 'Cuerpo JSON no válido o fuera de los límites admitidos.' });
    } else if (['40001', '40P01'].includes(error?.code)) {
      res.status(503).json({ error: 'Conflicto temporal. Reintenta la operación.' });
    } else {
      res.status(500).json({ error: 'No se pudo completar la solicitud.' });
    }
  };
  router.use(manejarError);
  return router;
}

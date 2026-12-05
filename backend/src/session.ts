import { createHash, timingSafeEqual } from 'node:crypto';
import { Router, json } from 'express';
import { almacenarSesiones, manejarErrorSesion, protegerSesion } from './session-store.js';

function hash(value: string) {
  return createHash('sha256').update(value).digest();
}

export function crearSesiones(clave?: string) {
  const router = Router();
  const sesiones = almacenarSesiones<true>('adasalon_session');
  const esperada = clave?.trim() ? hash(clave) : undefined;

  router.use(protegerSesion);
  router.post('/', json({ limit: '2kb' }), (req, res) => {
    const recibida = req.body?.clave;
    if (!esperada || typeof recibida !== 'string' || !timingSafeEqual(esperada, hash(recibida))) {
      res.status(401).json({ error: 'Credencial inválida.' });
      return;
    }
    if (!sesiones.emitir(req, res, true)) {
      res.status(503).json({ error: 'No se pudo iniciar la sesión. Intenta más tarde.' });
      return;
    }
    res.status(204).end();
  });

  router.get('/', (req, res) => {
    res.json({ autenticada: sesiones.obtener(req) === true });
  });
  router.delete('/', (req, res) => {
    sesiones.revocar(req, res);
    res.status(204).end();
  });
  router.use(manejarErrorSesion);
  return { router, revocar: sesiones.revocar, autorizada: (req: Parameters<typeof sesiones.obtener>[0]) => sesiones.obtener(req) === true };
}

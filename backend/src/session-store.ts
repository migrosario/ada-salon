import { randomBytes } from 'node:crypto';
import type { ErrorRequestHandler, Request, RequestHandler, Response } from 'express';

const DURACION = 30 * 60 * 1000;
const MAXIMO = 8 * 60 * 60 * 1000;
const opciones = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  path: '/api',
};

function mismoOrigen(req: Request): boolean {
  const sitio = req.get('sec-fetch-site');
  if (sitio && sitio !== 'same-origin' && sitio !== 'none') return false;
  const origen = req.get('origin');
  if (!origen) return true;
  const host = req.get('host');
  if (!host) return false;
  try {
    return origen === new URL(`${opciones.secure || req.secure ? 'https' : 'http'}://${host}`).origin;
  } catch {
    return false;
  }
}

export const protegerSesion: RequestHandler = (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (!mismoOrigen(req)) {
    res.status(403).json({ error: 'Origen no permitido.' });
    return;
  }
  next();
};

export const manejarErrorSesion: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  const estado = [400, 413, 415].includes(error?.status) ? error.status : 503;
  res.status(estado).json({ error: 'No se pudo completar la solicitud de sesión.' });
};

export function almacenarSesiones<T>(cookie: string) {
  const sesiones = new Map<string, { valor: T; vence: number; limite: number }>();
  const patron = new RegExp(`(?:^|;\\s*)${cookie}=([a-f0-9]{64})(?=;|$)`);
  const id = (req: Request) => patron.exec(req.get('cookie') ?? '')?.[1];

  function vigente(req: Request) {
    const clave = id(req);
    if (!clave || !mismoOrigen(req)) return;
    const sesion = sesiones.get(clave);
    if (!sesion || sesion.vence <= Date.now()) {
      sesiones.delete(clave);
      return;
    }
    return { clave, sesion };
  }

  function revocar(req: Request, res: Response): void {
    const clave = id(req);
    if (clave) sesiones.delete(clave);
    res.clearCookie(cookie, opciones);
  }

  function emitir(req: Request, res: Response, valor: T): number | undefined {
    const ahora = Date.now();
    for (const [clave, sesion] of sesiones) if (sesion.vence <= ahora) sesiones.delete(clave);
    const anterior = id(req);
    if (anterior) sesiones.delete(anterior);
    if (sesiones.size >= 128) return;
    const clave = randomBytes(32).toString('hex');
    const vence = ahora + DURACION;
    sesiones.set(clave, { valor, vence, limite: ahora + MAXIMO });
    res.cookie(cookie, clave, { ...opciones, maxAge: DURACION });
    return vence;
  }

  function renovar(req: Request, res: Response): number | undefined {
    const actual = vigente(req);
    if (!actual) return;
    const ahora = Date.now();
    const vence = Math.min(ahora + DURACION, actual.sesion.limite);
    actual.sesion.vence = vence;
    res.cookie(cookie, actual.clave, { ...opciones, maxAge: vence - ahora });
    return vence;
  }

  return { emitir, renovar, revocar, obtener: (req: Request) => vigente(req)?.sesion.valor };
}

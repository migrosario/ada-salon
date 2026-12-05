import { randomBytes } from 'node:crypto';
import { verify } from 'argon2';
import { Router, json, type Request, type Response } from 'express';
import type { Pool } from 'pg';
import { almacenarSesiones, manejarErrorSesion, protegerSesion } from './session-store.js';
import { hashContrasena, normalizarCorreo, usuarioActivo, usuarioPorCorreo, type Usuario } from './usuarios.js';

const VENTANA = 60_000;
const MAX_INTENTOS = 8;

export function rutasAuth(db: Pool | undefined, revocarAnterior: (req: Request, res: Response) => void) {
  return crearAuth(db, revocarAnterior).router;
}

export function crearAuth(
  db: Pool | undefined,
  revocarAnterior: (req: Request, res: Response) => void,
  cookie = 'adasalon_usuario',
) {
  const router = Router();
  const sesiones = almacenarSesiones<string>(cookie);
  const intentos = new Map<string, { cantidad: number; vence: number }>();
  let enCurso = 0;
  let hashSuplente: Promise<string> | undefined;

  function permitir(ip: string): boolean {
    const ahora = Date.now();
    for (const [clave, ventana] of intentos) if (ventana.vence <= ahora) intentos.delete(clave);
    const ventana = intentos.get(ip);
    if (!ventana && intentos.size >= 2048) return false;
    if (!ventana) intentos.set(ip, { cantidad: 1, vence: ahora + VENTANA });
    else if (ventana.cantidad >= MAX_INTENTOS) return false;
    else ventana.cantidad++;
    return enCurso < 4;
  }

  function responder(res: Response, usuario: Usuario, vence: number): void {
    res.json({
      usuario: {
        id: usuario.id,
        accesoLocal: usuario.accesoLocal,
        nombre: usuario.correo.split('@', 1)[0],
      },
      vence,
    });
  }

  router.use(protegerSesion);
  router.post('/', json({ limit: '4kb' }), async (req, res) => {
    const ip = req.ip ?? 'desconocida';
    if (!permitir(ip)) {
      res.set('Retry-After', '60').status(429).json({ error: 'Demasiados intentos. Intenta más tarde.' });
      return;
    }
    const correo = normalizarCorreo(req.body?.correo);
    const contrasena = req.body?.contrasena;
    if (!correo || typeof contrasena !== 'string' || !contrasena || Buffer.byteLength(contrasena) > 256) {
      res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
      return;
    }
    if (!db) {
      res.status(503).json({ error: 'No se pudo iniciar la sesión.' });
      return;
    }
    enCurso++;
    try {
      const suplente = await (hashSuplente ??= hashContrasena(randomBytes(32).toString('hex')));
      const usuario = await usuarioPorCorreo(db, correo);
      const correcta = await verify(usuario?.hash ?? suplente, contrasena);
      if (!usuario || !correcta) {
        res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
        return;
      }
      // La sesión anterior nunca se transfiere a una identidad recién autenticada.
      revocarAnterior(req, res);
      const vence = sesiones.emitir(req, res, usuario.id);
      if (!vence) {
        res.status(503).json({ error: 'No se pudo iniciar la sesión.' });
        return;
      }
      intentos.delete(ip);
      responder(res, usuario, vence);
    } finally {
      enCurso--;
    }
  });

  router.get('/', async (req, res) => {
    const id = sesiones.obtener(req);
    if (!id) {
      res.status(401).json({ error: 'Inicia sesión.' });
      return;
    }
    const usuario = db && await usuarioActivo(db, id);
    const vence = usuario && sesiones.renovar(req, res);
    if (!usuario || !vence) {
      sesiones.revocar(req, res);
      res.status(401).json({ error: 'Inicia sesión.' });
      return;
    }
    responder(res, usuario, vence);
  });
  router.delete('/', (req, res) => {
    sesiones.revocar(req, res);
    revocarAnterior(req, res);
    res.status(204).end();
  });
  router.use(manejarErrorSesion);
  async function resolverUsuario(req: Request, permite: (usuario: Usuario) => boolean = () => true): Promise<string | undefined> {
    const id = sesiones.obtener(req);
    if (!id || !db) return undefined;
    const usuario = await usuarioActivo(db, id);
    return usuario && sesiones.obtener(req) === id && permite(usuario) ? usuario.id : undefined;
  }

  return { router, resolverUsuario };
}

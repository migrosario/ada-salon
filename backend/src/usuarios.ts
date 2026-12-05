import { argon2id, hash } from 'argon2';
import type { Pool } from 'pg';

export interface Usuario {
  id: string;
  correo: string;
  accesoLocal: boolean;
}

interface UsuarioConHash extends Usuario {
  hash: string;
}

export function normalizarCorreo(value: unknown): string | undefined {
  if (typeof value !== 'string') return;
  const correo = value.trim().toLowerCase();
  return correo.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) && !correo.includes('\0')
    ? correo
    : undefined;
}

export function hashContrasena(contrasena: string): Promise<string> {
  return hash(contrasena, { type: argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
}

export async function usuarioPorCorreo(db: Pick<Pool, 'query'>, correo: string): Promise<UsuarioConHash | undefined> {
  const { rows } = await db.query<UsuarioConHash>(
    'SELECT id, correo, acceso_local AS "accesoLocal", contrasena_hash AS hash FROM usuarios WHERE correo = $1 AND activo',
    [correo],
  );
  return rows[0];
}

export async function usuarioActivo(db: Pick<Pool, 'query'>, id: string): Promise<Usuario | undefined> {
  const { rows } = await db.query<Usuario>(
    'SELECT id, correo, acceso_local AS "accesoLocal" FROM usuarios WHERE id = $1 AND activo',
    [id],
  );
  return rows[0];
}

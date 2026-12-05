import { randomUUID } from 'node:crypto';
import { createPostgresPool } from './database.js';
import { hashContrasena, normalizarCorreo } from './usuarios.js';

async function main(): Promise<void> {
  const [correoIngresado, permiso, ...extras] = process.argv.slice(2);
  const correo = normalizarCorreo(correoIngresado);
  if (!correo || (permiso !== undefined && permiso !== '--acceso-local') || extras.length || process.stdin.isTTY) {
    throw new Error('Indica un correo y suministra la contraseña mediante la entrada estándar sin eco.');
  }
  process.stdin.setEncoding('utf8');
  let contrasena = '';
  for await (const fragmento of process.stdin) {
    contrasena += fragmento;
    if (Buffer.byteLength(contrasena) > 258) throw new Error('Contraseña demasiado larga.');
  }
  contrasena = contrasena.replace(/\r?\n$/, '');
  if (contrasena.length < 12 || Buffer.byteLength(contrasena) > 256 || /[\r\n]/.test(contrasena)) {
    throw new Error('La contraseña debe tener al menos 12 caracteres y un máximo de 256 bytes, en una sola línea.');
  }
  const hash = await hashContrasena(contrasena);
  const pool = createPostgresPool();
  try {
    const resultado = await pool.query(
      `INSERT INTO usuarios (id, correo, contrasena_hash, acceso_local) VALUES ($1, $2, $3, $4)
       ON CONFLICT DO NOTHING`,
      [randomUUID(), correo, hash, permiso === '--acceso-local'],
    );
    if (resultado.rowCount !== 1) throw new Error('La cuenta o el permiso de acceso local ya existen.');
    console.log('Cuenta creada.');
  } finally {
    await pool.end();
  }
}

void main().catch(() => {
  console.error('No se creó la cuenta. Revisa los argumentos, la política de contraseña y el estado de la migración.');
  process.exitCode = 1;
});

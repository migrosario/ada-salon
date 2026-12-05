import { crearAppOperativa } from './app.js';
import { createPostgresPool } from './database.js';

const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? 3000);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT debe ser un entero entre 1 y 65535.');
}

const pool = process.env.DATABASE_URL?.trim() ? createPostgresPool() : undefined;
void crearAppOperativa(pool).then(app => {
  app.listen(port, host, () => {
    console.log(`Backend AdaSalon en http://${host}:${port}`);
  });
}).catch(async () => {
  console.error('No se pudo iniciar AdaSalon. Revisa el modo de Clientes y el estado del esquema.');
  await pool?.end().catch(() => undefined);
  process.exitCode = 1;
});

import { createPostgresPool } from './database.js';
import { migrate } from './migrations.js';

async function main(): Promise<void> {
  const pool = createPostgresPool();
  try {
    const aplicadas = await migrate(pool);
    console.log(aplicadas.length ? `Migraciones aplicadas: ${aplicadas.join(', ')}` : 'Las migraciones ya están aplicadas.');
  } finally {
    await pool.end();
  }
}

void main().catch(() => {
  console.error('No se pudo aplicar la migración de AdaSalon.');
  process.exitCode = 1;
});

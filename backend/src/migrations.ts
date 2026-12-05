import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Pool } from 'pg';

export async function migrate(pool: Pick<Pool, 'connect'>): Promise<string[]> {
  const directorio = resolve(__dirname, '../migrations');
  const archivos = (await readdir(directorio)).filter((nombre) => /^\d+_[a-z_]+\.sql$/.test(nombre)).sort();
  const client = await pool.connect();
  const aplicadas: string[] = [];
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL search_path TO public');
    await client.query('SELECT pg_advisory_xact_lock($1)', [761309204]);
    await client.query('CREATE TABLE IF NOT EXISTS migraciones_adasalon (version text PRIMARY KEY)');
    for (const archivo of archivos) {
      const existe = await client.query('SELECT 1 FROM migraciones_adasalon WHERE version = $1', [archivo]);
      if (existe.rowCount) continue;
      await client.query(await readFile(resolve(directorio, archivo), 'utf8'));
      await client.query('INSERT INTO migraciones_adasalon (version) VALUES ($1)', [archivo]);
      aplicadas.push(archivo);
    }
    await client.query('COMMIT');
    return aplicadas;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

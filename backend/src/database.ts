import { Pool } from 'pg';

export function createPostgresPool(connectionString = process.env.DATABASE_URL): Pool {
  if (!connectionString?.trim()) {
    throw new Error('Configura DATABASE_URL antes de usar PostgreSQL.');
  }

  const pool = new Pool({ connectionString, connectionTimeoutMillis: 5000, query_timeout: 5000 });
  pool.on('error', () => console.error('Se perdió una conexión inactiva de PostgreSQL.'));
  return pool;
}

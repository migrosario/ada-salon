const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');
const { createApp } = require('../dist/app.js');
const { createPostgresPool } = require('../dist/database.js');

test('GET /api/health/db consulta PostgreSQL con la configuración privada', async () => {
  assert.ok(process.env.ADASALON_TEST_DATABASE_URL, 'Falta la URL exclusiva de PostgreSQL de pruebas.');
  const pool = createPostgresPool(process.env.ADASALON_TEST_DATABASE_URL);
  const server = createApp(pool).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const { port } = server.address();
    const response = await fetch(`http://127.0.0.1:${port}/api/health/db`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ok' });
  } finally {
    try {
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    } finally {
      await pool.end();
    }
  }
});

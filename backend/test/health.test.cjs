const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');
const { createApp } = require('../dist/app.js');
const { createPostgresPool } = require('../dist/database.js');

async function levantar(context, app) {
  const server = app.listen(0, '127.0.0.1');
  context.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  await once(server, 'listening');

  const { port } = server.address();
  return `http://127.0.0.1:${port}`;
}

test('GET /api/health responde con el estado del servidor', async (context) => {
  const url = await levantar(context, createApp());
  const response = await fetch(`${url}/api/health`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^application\/json\b/);
  assert.deepEqual(await response.json(), { status: 'ok' });
});

test('GET /api/health/db ejecuta SELECT 1', async (context) => {
  const consultas = [];
  const url = await levantar(context, createApp({
    async query(sql) {
      consultas.push(sql);
    },
  }));
  const response = await fetch(`${url}/api/health/db`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok' });
  assert.deepEqual(consultas, ['SELECT 1']);
});

test('GET /api/health/db devuelve 503 si la consulta falla, sin divulgar el error', async (context) => {
  const url = await levantar(context, createApp({
    async query() {
      throw new Error('Detalle privado de conexión');
    },
  }));
  const response = await fetch(`${url}/api/health/db`);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { status: 'unavailable' });
});

test('el servidor HTTP sigue disponible sin configuración de base de datos', async (context) => {
  const url = await levantar(context, createApp());
  const response = await fetch(`${url}/api/health/db`);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { status: 'unavailable' });
});

test('el pool requiere una URL de PostgreSQL antes de crearse', () => {
  assert.throws(() => createPostgresPool(''), /DATABASE_URL/);
});

test('una sesión autoriza Clientes y sincronización hasta que se revoca', async (context) => {
  const url = await levantar(context, createApp({ query: async () => ({ rows: [] }) }, 'privado', 'sesion'));
  function iniciar(clave) {
    return fetch(`${url}/api/session`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ clave }),
    });
  }
  assert.equal((await iniciar('privado')).status, 401);
  const login = await iniciar('sesion');
  assert.equal(login.status, 204);
  const cookie = login.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  const headers = { cookie: cookie.split(';')[0] };
  const respuesta = await fetch(`${url}/api/clientes`, { headers });
  assert.equal(respuesta.status, 200);
  assert.deepEqual(await respuesta.json(), []);
  // Un lote inválido llega al validador, sin ejecutar ninguna transacción.
  assert.equal((await fetch(`${url}/api/sync`, {
    method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: '{}',
  })).status, 400);
  assert.equal((await fetch(`${url}/api/clientes`, {
    headers: { ...headers, 'sec-fetch-site': 'cross-site' },
  })).status, 401);
  assert.deepEqual(await (await fetch(`${url}/api/session`, { headers })).json(), { autenticada: true });
  assert.equal((await fetch(`${url}/api/session`, { method: 'DELETE', headers })).status, 204);
  assert.equal((await fetch(`${url}/api/clientes`, { headers })).status, 401);
});

test('Clientes y sincronización requieren un token configurado y válido', async (context) => {
  const url = await levantar(context, createApp(undefined, 'token-ficticio'));
  for (const [method, ruta] of [
    ['GET', 'clientes'], ['POST', 'clientes'], ['PUT', 'clientes/1'],
    ['DELETE', 'clientes/1'], ['POST', 'sync'],
  ]) {
    assert.equal((await fetch(`${url}/api/${ruta}`, { method })).status, 401);
  }
  assert.equal((await fetch(`${url}/api/clientes`, {
    headers: { authorization: 'Bearer incorrecto' },
  })).status, 401);
  const cerrado = await levantar(context, createApp(undefined, ''));
  assert.equal((await fetch(`${cerrado}/api/clientes`, {
    headers: { authorization: 'Bearer token-ficticio' },
  })).status, 401);
});

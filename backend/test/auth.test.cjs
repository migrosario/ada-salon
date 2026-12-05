const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');
const { createApp } = require('../dist/app.js');
const { hashContrasena } = require('../dist/usuarios.js');

async function levantar(context, db) {
  const server = createApp(db, 'servidor-ficticio', 'transicion-ficticia').listen(0, '127.0.0.1');
  context.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  return (method, ruta, body, headers) => fetch(base + ruta, {
    method, headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
  });
}

test('autentica con Argon2id, renueva, revoca y mantiene separada la autorización de Clientes', async (context) => {
  const contrasena = 'Contrasena ficticia segura';
  const hash = await hashContrasena(contrasena);
  assert.match(hash, /^\$argon2id\$/);
  const usuario = { id: 'usuario-ficticio', accesoLocal: true };
  const correo = 'dueno@example.test';
  const db = { query: async (sql, [valor]) => ({
    rows: sql.includes('WHERE correo') ? (valor === correo ? [{ ...usuario, correo, hash }] : []) :
      (valor === usuario.id ? [{ ...usuario, correo }] : []),
  }) };
  const pedir = await levantar(context, db);
  const login = (correo, contrasena) => pedir('POST', '/api/auth/session', { correo, contrasena });

  const incorrecta = await login(correo, 'ficticia incorrecta');
  const inexistente = await login('ausente@example.test', contrasena);
  assert.equal(incorrecta.status, 401);
  assert.equal(inexistente.status, 401);
  assert.deepEqual(await incorrecta.json(), await inexistente.json());
  const inicio = await login(' DUENO@example.test ', contrasena);
  assert.equal(inicio.status, 200);
  const confirmacion = await inicio.json();
  assert.deepEqual(confirmacion.usuario, { ...usuario, nombre: 'dueno' });
  const cookie = inicio.headers.getSetCookie().find((value) => value.startsWith('adasalon_usuario='));
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  const headers = { cookie: cookie.split(';')[0] };
  assert.equal((await pedir('GET', '/api/clientes', undefined, headers)).status, 401);
  assert.equal((await pedir('POST', '/api/sync', {}, headers)).status, 401);
  const ahora = Date.now();
  let reloj = ahora + 60_000;
  context.mock.method(Date, 'now', () => reloj);
  const renovada = await pedir('GET', '/api/auth/session', undefined, headers);
  assert.equal(renovada.status, 200);
  const actual = await renovada.json();
  assert.ok(actual.vence > confirmacion.vence);
  assert.deepEqual(actual.usuario, { ...usuario, nombre: 'dueno' });
  assert.equal((await pedir('DELETE', '/api/auth/session', undefined, { ...headers, origin: 'https://otro.example.test' })).status, 403);
  assert.equal((await pedir('DELETE', '/api/auth/session', undefined, headers)).status, 204);
  assert.equal((await pedir('GET', '/api/auth/session', undefined, headers)).status, 401);

  const nueva = await login(correo, contrasena);
  const nuevaCookie = nueva.headers.getSetCookie().find((value) => value.startsWith('adasalon_usuario=')).split(';')[0];
  reloj = ahora + 32 * 60_000;
  assert.equal((await pedir('GET', '/api/auth/session', undefined, { cookie: nuevaCookie })).status, 401);
});

test('limita intentos repetidos y bloquea un origen ajeno antes de autenticar', async (context) => {
  const pedir = await levantar(context, undefined);
  assert.equal((await pedir('POST', '/api/auth/session', {}, { 'sec-fetch-site': 'cross-site' })).status, 403);
  for (let intento = 0; intento < 8; intento++) {
    assert.equal((await pedir('POST', '/api/auth/session', {})).status, 401);
  }
  assert.equal((await pedir('POST', '/api/auth/session', {})).status, 429);
});

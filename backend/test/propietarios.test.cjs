const assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const express = require('express');
const { PGlite } = require('@electric-sql/pglite');
const { crearAuth } = require('../dist/auth.js');
const { rutasClientesPorPropietario } = require('../dist/client-routes-propietario.js');
const { operaciones } = require('../dist/client-validation.js');
const { hashContrasena } = require('../dist/usuarios.js');

const sql = (archivo) => fs.readFileSync(path.join(__dirname, '..', archivo), 'utf8');

test('aísla cuentas, clientes, idempotencia y transacciones en PostgreSQL en memoria', async (t) => {
  const db = await PGlite.create();
  t.after(() => db.close());
  const query = async (texto, valores) => {
    const resultado = await db.query(texto, valores);
    return { ...resultado, rowCount: resultado.affectedRows ?? resultado.rows.length };
  };
  const pool = { query, connect: async () => ({ query, release() {} }) };
  const usuarioA = randomUUID();
  const usuarioB = randomUUID();
  const contrasena = 'Cuenta ficticia segura de pruebas';
  const hash = await hashContrasena(contrasena);

  await db.exec(sql('migrations/001_clientes.sql'));
  await db.exec(sql('migrations/002_usuarios.sql'));
  await db.exec('CREATE TABLE public.migraciones_adasalon (version text PRIMARY KEY)');
  await assert.rejects(rutasClientesPorPropietario(pool, async () => usuarioA), /aislamiento/);
  for (const [id, correo, acceso] of [[usuarioA, 'admin@adasalon.test', true], [usuarioB, 'b@example.test', false]]) {
    await query('INSERT INTO usuarios (id, correo, contrasena_hash, acceso_local) VALUES ($1,$2,$3,$4)', [id, correo, hash, acceso]);
  }

  // Estado de una fixture compatible con 003. El borrador 003 no se ejecuta.
  await db.exec(`
    ALTER TABLE clientes ADD COLUMN usuario_id uuid REFERENCES usuarios(id) ON DELETE RESTRICT;
    ALTER TABLE operaciones_procesadas ADD COLUMN usuario_id uuid REFERENCES usuarios(id) ON DELETE RESTRICT;
    INSERT INTO migraciones_adasalon VALUES ('003_propietarios.sql');
  `);
  const historico = { id: 1, nombre: 'Titular ficticio', telefono: '202-555-0101' };
  const vieja = { id: 'operacion-antigua', tipo: 'create', cliente: historico };
  const huella = createHash('sha256').update(JSON.stringify(operaciones({ operaciones: [vieja] })[0])).digest('hex');
  await query('INSERT INTO clientes(id,nombre,telefono) VALUES ($1,$2,$3)', ['1', historico.nombre, historico.telefono]);
  const aplicar004 = () => db.transaction((tx) => tx.exec(sql('migrations/004_aislamiento_clientes.sql')));
  await assert.rejects(aplicar004(), /filas sin propietario/);
  await query('UPDATE clientes SET usuario_id=$1 WHERE id=$2', [usuarioA, '1']);
  await query('INSERT INTO operaciones_procesadas(id,tipo,cliente_id,huella,usuario_id) VALUES ($1,$2,$3,$4,$5)',
    [vieja.id, 'create', '1', huella, usuarioA]);
  await aplicar004();
  await assert.rejects(rutasClientesPorPropietario(pool, async () => usuarioA), /aislamiento/);
  await db.exec("INSERT INTO migraciones_adasalon VALUES ('004_aislamiento_clientes.sql')");
  await assert.rejects(query("INSERT INTO clientes(id,nombre,telefono) VALUES ('sin-dueno','Ficticio','202-555-0102')"),
    { code: '23502' });
  await assert.rejects(query('INSERT INTO operaciones_procesadas(id,tipo,cliente_id,huella) VALUES ($1,$2,$3,$4)',
    ['sin-dueno', 'create', '1', huella]), { code: '23502' });

  const auth = crearAuth(pool, () => {});
  const app = express();
  app.use('/api/auth/session', auth.router);
  app.use('/api', await rutasClientesPorPropietario(pool, auth.resolverUsuario));
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const url = `http://127.0.0.1:${server.address().port}/api`;
    const propietarios = new Map();
    async function pedir(method, ruta, datos, cookie = '', extras = {}) {
      return fetch(url + ruta, {
        method, headers: { cookie, 'content-type': 'application/json',
          ...(propietarios.has(cookie) ? { 'X-AdaSalon-Usuario': propietarios.get(cookie) } : {}),
          ...extras }, body: JSON.stringify(datos),
      });
    }
    async function sesion(correo) {
      const respuesta = await pedir('POST', '/auth/session', { correo, contrasena });
      assert.equal(respuesta.status, 200);
      const cookie = respuesta.headers.getSetCookie().find((valor) => valor.startsWith('adasalon_usuario=')).split(';')[0];
      propietarios.set(cookie, (await respuesta.json()).usuario.id);
      return cookie;
    }
    const a = await sesion('admin@adasalon.test');
    const b = await sesion('b@example.test');
    assert.equal((await pedir('GET', '/clientes')).status, 401);
    assert.equal((await pedir('GET', '/clientes', undefined, 'adasalon_session=' + 'a'.repeat(64),
      { authorization: 'Bearer ficticio' })).status, 401);
    assert.equal((await pedir('GET', '/clientes', undefined, a, { origin: 'https://ajeno.example.test' })).status, 403);
    assert.equal((await pedir('GET', '/clientes', undefined, a, { 'X-AdaSalon-Usuario': usuarioB })).status, 403);
    assert.equal((await pedir('POST', '/sync', { operaciones: [vieja] }, b, { 'X-AdaSalon-Usuario': usuarioA })).status, 403);
    assert.deepEqual(await (await pedir('GET', '/clientes/ambito', undefined, a)).json(), {
      version: 1, usuarioId: usuarioA, titularHistorico: true,
    });
    assert.deepEqual(await (await pedir('GET', '/clientes', undefined, b)).json(), []);
    assert.equal((await pedir('PUT', '/clientes/1', historico, b)).status, 404);
    assert.equal((await pedir('DELETE', '/clientes/1', undefined, b)).status, 404);

    const cancelar = { id: 'debe-revertirse', tipo: 'create', cliente: { ...historico, id: 'temporal' } };
    const ajena = { id: 'edicion-ajena', tipo: 'update', cliente: historico };
    assert.equal((await pedir('POST', '/sync', { operaciones: [cancelar, ajena] }, b)).status, 404);
    assert.deepEqual(await (await pedir('GET', '/clientes', undefined, b)).json(), []);
    assert.equal((await query('SELECT count(*)::int AS cantidad FROM operaciones_procesadas WHERE usuario_id=$1',
      [usuarioB])).rows[0].cantidad, 0);

    async function enviar(operacion, cookie, status = 200) {
      const respuesta = await pedir('POST', '/sync', { operaciones: [operacion] }, cookie);
      assert.equal(respuesta.status, status);
      if (status === 200) assert.deepEqual(await respuesta.json(), { confirmadas: [operacion.id] });
    }
    await enviar(vieja, a);
    const propioB = { ...historico, nombre: 'Otra titular ficticia', usuario_id: usuarioA };
    await enviar({ ...vieja, cliente: propioB }, b);
    await enviar({ ...vieja, cliente: propioB }, b);
    await enviar(vieja, b, 409);
    assert.deepEqual((await (await pedir('GET', '/clientes', undefined, b)).json()).map(({ nombre }) => nombre),
      [propioB.nombre]);
    const guardada = await query('SELECT huella FROM operaciones_procesadas WHERE usuario_id=$1 AND id=$2',
      [usuarioA, vieja.id]);
    assert.ok(guardada.rows[0].huella === huella);
    assert.equal((await pedir('POST', '/clientes', { ...historico, id: 'extra', usuario_id: usuarioB }, a)).status, 201);
    assert.equal((await pedir('PUT', '/clientes/extra', historico, a)).status, 400);
    assert.equal((await pedir('PUT', '/clientes/extra',
      { ...historico, id: 'extra', usuario_id: usuarioB }, a)).status, 200);
    assert.equal((await pedir('DELETE', '/clientes/extra', undefined, b)).status, 404);
    assert.equal((await pedir('DELETE', '/clientes/extra', undefined, a)).status, 204);
    await enviar({ id: 'baja-b', tipo: 'delete', clienteId: 1 }, b);
    assert.deepEqual(await (await pedir('GET', '/clientes', undefined, b)).json(), []);
    assert.deepEqual((await (await pedir('GET', '/clientes', undefined, a)).json()).map(({ nombre }) => nombre),
      [historico.nombre]);

    await query('UPDATE usuarios SET activo=false WHERE id=$1', [usuarioA]);
    assert.equal((await pedir('GET', '/clientes', undefined, a)).status, 401);
    assert.equal((await pedir('DELETE', '/auth/session', undefined, b)).status, 204);
    assert.equal((await pedir('POST', '/sync', { operaciones: [vieja] }, b)).status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

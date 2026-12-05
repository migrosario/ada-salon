const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createApp } = require('../dist/app.js');
const { createPostgresPool } = require('../dist/database.js');
const { hashContrasena } = require('../dist/usuarios.js');

test('CRUD, idempotencia y rollback en un esquema ficticio aislado', async () => {
  assert.ok(process.env.ADASALON_TEST_DATABASE_URL, 'Falta la URL exclusiva de PostgreSQL de pruebas.');
  const pool = createPostgresPool(process.env.ADASALON_TEST_DATABASE_URL);
  const client = await pool.connect();
  const esquema = `adasalon_test_${randomUUID().replaceAll('-', '')}`;
  let esquemaCreado = false;
  let server;
  const db = {
    query: client.query.bind(client),
    connect: async () => ({ query: client.query.bind(client), release: () => {} }),
  };
  try {
    await client.query(`CREATE SCHEMA "${esquema}"`);
    esquemaCreado = true;
    await client.query("SELECT set_config('search_path', $1, false)", [esquema]);
    // El router provisional se prueba con su esquema original y aislado.
    for (const archivo of ['001_clientes.sql', '002_usuarios.sql']) {
      await client.query(readFileSync(join(__dirname, '../migrations', archivo), 'utf8'));
    }

    const token = randomUUID();
    server = createApp(db, token).listen(0, '127.0.0.1');
    await once(server, 'listening');
    const url = `http://127.0.0.1:${server.address().port}/api`;
    const usuario = randomUUID();
    const contrasena = 'Clave ficticia de integración';
    const correo = 'titular@example.test';
    await db.query('INSERT INTO usuarios (id, correo, contrasena_hash, acceso_local) VALUES ($1, $2, $3, $4)',
      [usuario, correo, await hashContrasena(contrasena), true]);
    const login = await fetch(url + '/auth/session', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ correo, contrasena }),
    });
    assert.equal(login.status, 200);
    assert.deepEqual((await login.json()).usuario, { id: usuario, accesoLocal: true, nombre: 'titular' });
    async function pedir(method, ruta, datos, status) {
      const response = await fetch(url + ruta, {
        method,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(datos),
      });
      assert.equal(response.status, status, `${method} ${ruta}`);
      return status === 204 ? undefined : response.json();
    }
    const cliente = { id: 1, nombre: 'Cliente Prueba Uno', telefono: '202-555-0101' };
    await pedir('POST', '/clientes', { ...cliente, telefono: 'inválido' }, 400);
    const alta = await pedir('POST', '/clientes', cliente, 201);
    assert.equal(alta.id, 1);
    await pedir('POST', '/clientes', cliente, 409);
    assert.deepEqual(await pedir('GET', '/clientes', undefined, 200), [alta]);
    await pedir('PUT', '/clientes/1', { ...cliente, id: 2 }, 400);
    const editado = await pedir('PUT', '/clientes/1', { ...cliente, ultimoServicio: 'Corte y secado' }, 200);
    assert.equal(editado.ultimoServicio, 'Corte y secado');
    assert.equal(editado.creadoEn, alta.creadoEn);
    await pedir('DELETE', '/clientes/1', undefined, 204);
    await pedir('DELETE', '/clientes/1', undefined, 404);
    assert.deepEqual(await pedir('GET', '/clientes', undefined, 200), []);

    const remoto = { ...cliente, id: 'a1234567890b1234567890c123456789' };
    const crear = { id: 'op-alta', tipo: 'create', cliente: remoto };
    const editar = { id: 'op-edicion', tipo: 'update', cliente: { ...remoto, nombre: 'Cliente Prueba Dos' } };
    const fallida = { id: 'op-fallida', tipo: 'update', cliente: { ...remoto, id: 'ausente' } };
    const eliminar = { id: 'op-baja', tipo: 'delete', clienteId: remoto.id };
    const error = await pedir('POST', '/sync', { operaciones: [crear, fallida] }, 404);
    assert.equal(error.confirmadas, undefined);
    assert.deepEqual(await pedir('GET', '/clientes', undefined, 200), []);
    assert.equal((await db.query('SELECT id FROM operaciones_procesadas')).rowCount, 0);

    const lote = { operaciones: [crear, editar, eliminar] };
    const confirmado = { confirmadas: ['op-alta', 'op-edicion', 'op-baja'] };
    assert.deepEqual(await pedir('POST', '/sync', lote, 200), confirmado);
    assert.deepEqual(await pedir('POST', '/sync', lote, 200), confirmado);
    await pedir('POST', '/sync', { operaciones: [{ ...crear, cliente: { ...remoto, telefono: '202-555-0102' } }] }, 409);
    assert.deepEqual(await pedir('GET', '/clientes', undefined, 200), []);
    const auditoria = await db.query('SELECT tipo, cliente_id FROM operaciones_procesadas ORDER BY id');
    assert.deepEqual(auditoria.rows.map(({ tipo }) => tipo), ['create', 'delete', 'update']);
    assert.ok(auditoria.rows.every(({ cliente_id }) => cliente_id === remoto.id));

    const inicial = { ...cliente, id: 'inicial-ficticio' };
    await pedir('POST', '/clientes', inicial, 201);
    const importacion = { id: 'importacion-igual', tipo: 'create', cliente: inicial };
    assert.deepEqual(await pedir('POST', '/sync', { operaciones: [importacion] }, 200), {
      confirmadas: [importacion.id],
    });
    const cambioRemoto = { ...inicial, nombre: 'Cambio Remoto Ficticio' };
    await pedir('PUT', '/clientes/inicial-ficticio', cambioRemoto, 200);
    await pedir('POST', '/sync', { operaciones: [
      { id: 'edicion-conflicto', tipo: 'update', cliente: { ...inicial, nombre: 'Cambio Local Ficticio' }, anterior: inicial },
    ] }, 409);
    await pedir('POST', '/sync', { operaciones: [
      { id: 'baja-conflicto', tipo: 'delete', clienteId: inicial.id, anterior: inicial },
    ] }, 409);
    const protegidos = await pedir('GET', '/clientes', undefined, 200);
    assert.equal(protegidos[0].nombre, cambioRemoto.nombre);
    assert.equal((await db.query('SELECT 1 FROM operaciones_procesadas WHERE id = $1', ['edicion-conflicto'])).rowCount, 0);
  } finally {
    try {
      if (server?.listening) await new Promise((resolve) => server.close(resolve));
      if (esquemaCreado) {
        await client.query('RESET search_path');
        await client.query(`DROP SCHEMA "${esquema}" CASCADE`);
      }
    } finally {
      client.release();
      await pool.end();
    }
  }
});

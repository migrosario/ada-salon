const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { PGlite } = require('@electric-sql/pglite');
const { migrate } = require('../dist/migrations.js');
const { crearAppOperativa } = require('../dist/app.js');
const { hashContrasena } = require('../dist/usuarios.js');

const versiones = ['001_clientes.sql', '002_usuarios.sql', '003_propietarios.sql', '004_aislamiento_clientes.sql'];

function poolEnMemoria(db, antesDeMigrar = () => {}) {
  const query = async (texto, valores) => {
    if (texto.includes('CREATE TABLE clientes') || texto.includes('CREATE TABLE usuarios') ||
        texto.includes('LOCK TABLE public.')) {
      antesDeMigrar(texto);
      return db.exec(texto);
    }
    const resultado = await db.query(texto, valores);
    return { ...resultado, rowCount: resultado.rows.length || resultado.affectedRows || 0 };
  };
  return { query, connect: async () => ({ query, release() {} }) };
}

test('prepara el esquema por propietario en una instalación vacía y no repite versiones', async context => {
  const db = await PGlite.create();
  context.after(() => db.close());
  const pool = poolEnMemoria(db);
  assert.deepEqual(await migrate(pool), versiones);
  assert.deepEqual(await migrate(pool), []);
  assert.ok(await crearAppOperativa(pool, '1'));
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.clientes')).rows[0].n, 0);
});

test('preserva el historial, revierte un fallo y levanta solo el router por propietario', async (context) => {
  const db = await PGlite.create();
  context.after(() => db.close());
  const sql = (archivo) => fs.readFileSync(path.join(__dirname, '..', archivo), 'utf8');
  await db.exec(sql('migrations/001_clientes.sql'));
  await db.exec(sql('migrations/002_usuarios.sql'));
  await db.exec(`
    CREATE TABLE public.migraciones_adasalon (version text PRIMARY KEY);
    INSERT INTO public.migraciones_adasalon VALUES ('001_clientes.sql'), ('002_usuarios.sql');
  `);
  const admin = randomUUID();
  const contrasena = 'Clave ficticia para el ensayo';
  await db.query('INSERT INTO public.usuarios (id, correo, contrasena_hash, acceso_local) VALUES ($1,$2,$3,true)',
    [admin, 'admin@adasalon.test', await hashContrasena(contrasena)]);
  for (let id = 1; id <= 6; id++) {
    await db.query('INSERT INTO public.clientes (id, nombre, telefono) VALUES ($1,$2,$3)',
      [String(id), `Cliente ficticio ${id}`, '202-555-0100']);
    if (id <= 5) {
      await db.query("INSERT INTO public.operaciones_procesadas (id,tipo,cliente_id,huella) VALUES ($1,'create',$2,$3)",
        [`op-${id}`, String(id), String(id).repeat(64)]);
    }
  }
  const historial = (await db.query('SELECT id, huella FROM public.operaciones_procesadas ORDER BY id')).rows;
  let fallo = true;
  const pool = poolEnMemoria(db, texto => {
    if (fallo && texto.includes('ALTER COLUMN usuario_id SET NOT NULL')) throw new Error('Fallo ficticio en 004.');
  });

  await crearAppOperativa(pool, '0');
  await assert.rejects(crearAppOperativa(pool, '1'), /aislamiento/);
  await assert.rejects(migrate(pool), /Fallo ficticio/);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM information_schema.columns WHERE column_name='usuario_id'")).rows[0].n, 0);
  fallo = false;
  assert.deepEqual(await migrate(pool), versiones.slice(2));
  assert.deepEqual(await migrate(pool), []);
  await assert.rejects(crearAppOperativa(pool, '0'), /provisional/);
  assert.deepEqual((await db.query('SELECT id, huella FROM public.operaciones_procesadas ORDER BY id')).rows, historial);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.clientes WHERE usuario_id=$1', [admin])).rows[0].n, 6);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.operaciones_procesadas WHERE usuario_id=$1', [admin])).rows[0].n, 5);

  {
    const app = await crearAppOperativa(pool, '1');
    const server = app.listen(0, '127.0.0.1');
    try {
      await once(server, 'listening');
      const url = `http://127.0.0.1:${server.address().port}/api`;
      assert.equal((await fetch(url + '/session')).status, 404);
      assert.equal((await fetch(url + '/clientes', {
        headers: { authorization: 'Bearer clave-provisional-ficticia' },
      })).status, 401);
      const login = await fetch(url + '/auth/session', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ correo: 'admin@adasalon.test', contrasena }),
      });
      assert.equal(login.status, 200);
      const cookie = login.headers.getSetCookie()[0].split(';')[0];
      assert.match(cookie, /^adasalon_usuario=/);
      const lista = await fetch(url + '/clientes', { headers: { cookie, 'X-AdaSalon-Usuario': admin } });
      assert.equal(lista.status, 200);
      assert.equal((await lista.json()).length, 6);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }
});

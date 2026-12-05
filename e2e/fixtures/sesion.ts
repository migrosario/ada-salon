import { expect, test as base } from '@playwright/test';

export const titular = '00000000-0000-4000-8000-000000000001';
export const correo = 'admin@adasalon.test';
export const contrasena = 'Clave ficticia válida';
export const clientesBase = [
  { id: 1, nombre: 'Laura Méndez', telefono: '809-555-0101', ultimoServicio: 'Manicura en gel' },
  { id: 2, nombre: 'Ana Reyes', telefono: '809-555-0102', ultimoServicio: 'Corte y secado' },
  { id: 3, nombre: 'Camila Santos', telefono: '809-555-0103', ultimoServicio: 'Hidratación capilar' },
];

type Cliente = Omit<(typeof clientesBase)[number], 'id'> & { id: number | string };
export type Operacion =
  | { id: string; tipo: 'create' | 'update'; cliente: Cliente }
  | { id: string; tipo: 'delete'; clienteId: Cliente['id'] };
type Api = { activa: boolean; accesoLocal: boolean; nombre: string; intentos: number; clientes: Map<string, Cliente> };

export function aplicarLote(clientes: Api['clientes'], operaciones: Operacion[]) {
  for (const operacion of operaciones) {
    if (operacion.tipo === 'delete') clientes.delete(String(operacion.clienteId));
    else clientes.set(String(operacion.cliente.id), operacion.cliente);
  }
  return { confirmadas: operaciones.map(({ id }) => id) };
}

export const test = base.extend<{ api: Api }>({
  api: [
    async ({ context }, use) => {
      const api: Api = {
        activa: true, accesoLocal: true, nombre: 'admin', intentos: 0,
        clientes: new Map(clientesBase.map(cliente => [String(cliente.id), { ...cliente }])),
      };
      await context.route('**/api/**', async route => {
        const req = route.request();
        const ruta = new URL(req.url()).pathname;
        const metodo = req.method();
        if (ruta === '/api/auth/session') {
          if (metodo === 'DELETE') {
            api.activa = false;
            return route.fulfill({ status: 204 });
          }
          if (metodo === 'POST') {
            api.intentos++;
            const datos = req.postDataJSON();
            api.activa = datos.correo === correo && datos.contrasena === contrasena;
          }
          return api.activa ? route.fulfill({ json: {
            usuario: { id: titular, accesoLocal: api.accesoLocal, nombre: api.nombre },
            vence: Date.now() + 60_000,
          } }) : route.fulfill({ status: 401 });
        }
        if (!api.activa) return route.fulfill({ status: 401 });
        expect(req.headers()['x-adasalon-usuario']).toBe(titular);
        if (ruta === '/api/clientes/ambito' && metodo === 'GET') {
          return route.fulfill({ json: { version: 1, usuarioId: titular, titularHistorico: api.accesoLocal } });
        }
        if (ruta === '/api/clientes' && metodo === 'GET') {
          return route.fulfill({ json: [...api.clientes.values()] });
        }
        if (ruta === '/api/sync' && metodo === 'POST') {
          return route.fulfill({ json: aplicarLote(api.clientes, req.postDataJSON().operaciones) });
        }
        return route.fulfill({ status: 404 });
      });
      await use(api);
    },
    { auto: true },
  ],
});

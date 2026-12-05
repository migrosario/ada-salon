import { expect } from '@playwright/test';
import { aplicarLote, clientesBase, contrasena, correo, test, titular, type Operacion } from './fixtures/sesion';

test('persiste cambios offline y reintenta la cola al reconectar y renovar sesión', async ({ page, context, api }) => {
  let intentos = 0;
  let confirmarEnvio!: () => void;
  const esperarConfirmacion = new Promise<void>((resolve) => {
    confirmarEnvio = resolve;
  });
  const lotes: Operacion[][] = [];
  await context.route('**/api/sync', async (route) => {
    expect(route.request().method()).toBe('POST');
    expect(route.request().headers()['x-adasalon-usuario']).toBe(titular);
    expect(api.activa).toBe(true);
    const lote = route.request().postDataJSON().operaciones as Operacion[];
    lotes.push(lote);
    intentos++;
    if (intentos === 1) return route.abort('failed');
    if (intentos === 2) {
      api.activa = false;
      return route.fulfill({ status: 401, json: {} });
    }
    if (intentos === 5) return route.fulfill({ json: { confirmadas: ['confirmacion-incorrecta'] } });
    if (intentos === 3) await esperarConfirmacion;
    return route.fulfill({ json: aplicarLote(api.clientes, lote) });
  });

  await page.goto('/clientes');
  await expect(page.getByText('Laura Méndez', { exact: true })).toBeVisible();
  await expect(page.getByText('Clientes al día', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Clave de acceso')).toHaveCount(0);
  await context.setOffline(true);
  await expect(page.getByText('Sin conexión', { exact: true })).toBeVisible();
  await page.getByLabel('Registrar cliente').click();
  await page.getByLabel('Nombre completo').fill('Cliente Ficticio');
  await page.getByLabel('Número de teléfono').fill('202-555-0104');
  await page.getByRole('button', { name: 'Guardar cliente' }).click();
  await expect(page.getByText('1 pendientes', { exact: true })).toBeVisible();
  expect(lotes).toHaveLength(0);
  await page.getByLabel('Editar a Cliente Ficticio').click();
  await page.getByLabel('Nombre completo').fill('Cliente Ficticio Editado');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('2 pendientes', { exact: true })).toBeVisible();
  await context.setOffline(false);
  await expect.poll(() => intentos).toBe(2);
  await page.getByText('Error al sincronizar', { exact: true }).click();
  await expect(page.getByText('La sesión expiró.', { exact: false })).toBeVisible();
  await expect(page.getByText('2 pendientes', { exact: true })).toBeVisible();

  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(correo);
  await page.locator('#contrasena').fill(contrasena);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/\/home$/);
  await page.locator('app-home a[href="/clientes"]').click();
  try {
    await expect(page.getByText('Sincronizando', { exact: true })).toBeVisible();
    await expect(page.getByText('Clientes al día', { exact: true })).toHaveCount(0);
  } finally {
    confirmarEnvio();
  }
  await expect(page.getByText('Clientes al día', { exact: true })).toBeVisible();
  expect(lotes).toHaveLength(3);
  expect(lotes[1]).toEqual(lotes[0]);
  expect(lotes[2]).toEqual(lotes[0]);
  expect(lotes[2].map(({ tipo }) => tipo)).toEqual(['create', 'update']);
  expect(lotes[2].at(-1)).toMatchObject({ cliente: { nombre: 'Cliente Ficticio Editado' } });

  await context.setOffline(true);
  await page.getByLabel('Editar a Cliente Ficticio Editado').click();
  await page.getByLabel('Nombre completo').fill('Cliente Reconectado');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('1 pendientes', { exact: true })).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText('Clientes al día', { exact: true })).toBeVisible();
  expect(lotes[3].map(({ tipo }) => tipo)).toEqual(['update']);

  await page.getByLabel('Editar a Cliente Reconectado').click();
  await page.getByLabel('Nombre completo').fill('Cliente Actualizado En Línea');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await page.getByText('Error al sincronizar', { exact: true }).click();
  await expect(page.getByText('No se pudo sincronizar.', { exact: false })).toBeVisible();
  await expect(page.getByText('1 pendientes', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Reintentar sincronización' }).click();
  await expect(page.getByText('Clientes al día', { exact: true })).toBeVisible();
  expect(lotes[5]).toEqual(lotes[4]);

  await context.setOffline(true);
  await page.getByLabel('Editar a Cliente Actualizado En Línea').click();
  await page.getByLabel('Nombre completo').fill('Cliente Tras Reinicio');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('1 pendientes', { exact: true })).toBeVisible();
  await page.close();
  await context.setOffline(false);
  const reiniciada = await context.newPage();
  await reiniciada.goto('/clientes');
  await expect(reiniciada.getByText('Clientes al día', { exact: true })).toBeVisible();
  expect(lotes[6][0]).toMatchObject({ cliente: { nombre: 'Cliente Tras Reinicio' } });
  await reiniciada.reload();
  await expect(reiniciada.getByText('Sesión iniciada', { exact: true })).toBeVisible();
  await expect(reiniciada.getByText('Clientes al día', { exact: true })).toBeVisible();
  expect(lotes).toHaveLength(7);
});

test('verifica los datos al acceder, recargar y reconectar sin enviar operaciones', async ({ page, context }) => {
  let lecturas = 0;
  let lotes = 0;
  let liberar!: () => void;
  const esperarLectura = new Promise<void>((resolve) => {
    liberar = resolve;
  });
  await page.route('**/api/clientes', async (route) => {
    lecturas++;
    await esperarLectura;
    return route.fulfill({
      json: [
        ...clientesBase,
        { id: 'exclusivo-remoto', nombre: 'Cliente remoto ficticio', telefono: '202-555-0101', ultimoServicio: null },
      ],
    });
  });
  await page.route('**/api/sync', (route) => {
    lotes++;
    return route.abort();
  });
  await page.goto('/clientes');
  try {
    await expect(page.getByText('Sesión iniciada', { exact: true })).toBeVisible();
    await expect.poll(() => lecturas).toBe(1);
    await expect(page.getByText('Sin verificar', { exact: true })).toBeVisible();
  } finally {
    liberar();
  }
  await expect(page.getByText('Clientes al día', { exact: true })).toBeVisible();
  await expect(page.getByText('Cliente remoto ficticio')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Clientes al día', { exact: true })).toBeVisible();
  expect(lecturas).toBe(2);
  await context.setOffline(true);
  await expect(page.getByText('Sin verificar', { exact: true })).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText('Clientes al día', { exact: true })).toBeVisible();
  expect(lecturas).toBe(3);
  expect(lotes).toBe(0);
});

test('al volver a Clientes informa conflictos y errores de lectura sin sobrescribir datos', async ({ page }) => {
  let lecturas = 0;
  let lotes = 0;
  await page.route('**/api/clientes', (route) => {
    lecturas++;
    if (lecturas === 1) return route.fulfill({ json: clientesBase });
    if (lecturas === 2)
      return route.fulfill({
        json: clientesBase.map((cliente) => (cliente.id === 1 ? { ...cliente, nombre: 'Diferencia Remota' } : cliente)),
      });
    if (lecturas === 3) return route.abort('failed');
    return route.fulfill({ status: 401 });
  });
  await page.route('**/api/sync', (route) => {
    lotes++;
    return route.abort();
  });

  await page.goto('/clientes');
  await expect(page.getByText('Clientes al día', { exact: true })).toBeVisible();
  await page.locator('app-clientes ion-back-button').click();
  await page.locator('app-home a[href="/clientes"]').click();
  await page.getByText('Error al sincronizar', { exact: true }).click();
  await expect(page.getByText('conflicto con los datos remotos', { exact: false })).toBeVisible();
  await expect(page.getByText('Laura Méndez', { exact: true })).toBeVisible();
  await expect(page.getByText('Diferencia Remota', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Clientes al día', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Reintentar sincronización' }).click();
  await expect(page.getByText('Error al sincronizar', { exact: true })).toBeVisible();
  await expect(page.getByText('Clientes al día', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Clave de acceso')).toHaveCount(0);
  expect(lotes).toBe(0);
});

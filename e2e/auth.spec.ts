import { expect } from '@playwright/test';
import { contrasena, correo, test } from './fixtures/sesion';

test('protege rutas y permite entrar, recargar y cerrar sesión', async ({ page, context, api }) => {
  api.activa = false;

  await page.goto('/clientes');
  await expect(page).toHaveURL(/\/login$/);
  const entrar = page.getByRole('button', { name: 'Iniciar sesión' });
  await context.setOffline(true);
  await expect(entrar).toBeDisabled();
  await expect(page.getByText('Conéctate a internet para iniciar sesión.')).toBeVisible();
  expect(api.intentos).toBe(0);
  await context.setOffline(false);

  await entrar.click();
  await expect(page.getByText('Introduce un correo electrónico válido.')).toBeVisible();
  await page.getByLabel('Correo electrónico').fill(correo);
  await page.locator('#contrasena').fill('Clave incorrecta');
  await page.getByRole('button', { name: 'Mostrar contraseña' }).click();
  await expect(page.locator('#contrasena')).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Ocultar contraseña' }).click();
  await expect(page.locator('#contrasena')).toHaveAttribute('type', 'password');
  await entrar.click();
  await expect(page.getByRole('alert').filter({ hasText: 'Correo o contraseña incorrectos.' })).toBeVisible();
  await page.locator('#contrasena').fill(contrasena);
  await entrar.click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.locator('app-home app-identidad-encabezado .nombre')).toHaveText('admin');
  await page.reload();
  await expect(page.getByText('Bienvenido a AdaSalon')).toBeVisible();

  await page.locator('app-home a[href="/clientes"]').click();
  await expect(page.getByText('Laura Méndez', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Clave de acceso')).toHaveCount(0);
  await page.locator('app-clientes ion-back-button').click();
  await expect(page).toHaveURL(/\/home$/);
  await context.setOffline(true);
  await page.locator('app-home a[href="/clientes"]').click();
  await expect(page.getByText('Laura Méndez', { exact: true })).toBeVisible();
  await expect(page.locator('app-clientes').getByText('Sin conexión', { exact: true })).toBeVisible();
  await context.setOffline(false);
  await page.locator('app-clientes ion-menu-button').click();
  await page.getByRole('button', { name: 'Cerrar sesión de usuario' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator('app-identidad-encabezado .nombre')).toHaveCount(0);
  await page.goto('/servicios');
  await expect(page).toHaveURL(/\/login$/);
});

test('una sesión expirada o sin permiso local impide consultar Clientes', async ({ page, api }) => {
  api.accesoLocal = false;
  await page.goto('/clientes');
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByText('Laura Méndez', { exact: true })).toHaveCount(0);
  api.activa = false;
  await page.reload();
  await expect(page).toHaveURL(/\/login$/);
});

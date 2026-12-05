import { expect, type CDPSession } from '@playwright/test';
import { test } from './fixtures/sesion';

async function deslizar(
  sesion: CDPSession,
  inicio: { x: number; y: number },
  desplazamiento: { x: number; y: number },
): Promise<void> {
  await sesion.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [inicio] });
  for (let paso = 1; paso <= 8; paso++) {
    await sesion.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        {
          x: inicio.x + (desplazamiento.x * paso) / 8,
          y: inicio.y + (desplazamiento.y * paso) / 8,
        },
      ],
    });
  }
  await sesion.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test('registra, edita y elimina sin conexión y conserva los cambios al reabrir Clientes', async ({ context, page }) => {
  await page.goto('/home');
  await page.getByLabel('Registrar cliente').click();
  const dialogo = page.getByRole('dialog', { name: 'Formulario de cliente' });
  await expect(dialogo).toBeVisible();
  await expect(page.locator('ion-modal ion-title')).toHaveText('Registrar cliente');
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialogo).toBeHidden();
  const clientes = page.locator('app-clientes');
  await expect(clientes.getByText('Laura Méndez', { exact: true })).toBeVisible();
  await context.setOffline(true);
  await expect(clientes.getByText('Sin conexión', { exact: true })).toBeVisible();

  await clientes.locator('ion-fab-button').click();
  await page.getByRole('button', { name: 'Guardar cliente' }).click();
  await expect(page.getByText('Introduce el nombre completo.')).toBeVisible();
  await page.getByLabel('Nombre completo').fill('Marta Torres');
  await page.getByLabel('Número de teléfono').fill('809-555-0109');
  await page.getByLabel('Último servicio').selectOption({ label: 'Peinado para eventos' });
  await page.getByRole('button', { name: 'Guardar cliente' }).click();
  await expect(page.getByText('Cliente guardado localmente.')).toBeVisible();
  await expect(dialogo).toBeHidden();
  await expect(page.getByText('Peinado para eventos')).toBeVisible();
  await expect(clientes.locator('ion-item-sliding ion-card-title').first()).toHaveText('Marta Torres');
  await page.getByRole('button', { name: 'Editar a Marta Torres' }).click();
  await expect(dialogo).toBeVisible();
  await expect(page.locator('ion-modal ion-title')).toHaveText('Editar cliente');
  await expect(page.getByLabel('Nombre completo')).toHaveValue('Marta Torres');
  await expect(page.getByLabel('Último servicio')).toHaveValue('Peinado para eventos');
  await page.getByLabel('Nombre completo').fill('Marta Pérez');
  await page.getByLabel('Último servicio').selectOption({ label: 'Corte y secado' });
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('Cambios guardados localmente.')).toBeVisible();

  // El servidor de desarrollo sirve el documento inicial. El registro ya se hizo sin red.
  await context.setOffline(false);
  await page.close();
  const reinicio = await context.newPage();
  await reinicio.goto('/clientes');
  await expect(reinicio.getByText('Marta Pérez')).toBeVisible();
  await expect(reinicio.locator('ion-item-sliding ion-card-title').first()).toHaveText('Marta Pérez');
  await reinicio.getByRole('button', { name: 'Editar a Laura Méndez' }).click();
  await reinicio.getByLabel('Nombre completo').fill('Cliente Antiguo Editado');
  await reinicio.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(reinicio.getByRole('dialog', { name: 'Formulario de cliente' })).toBeHidden();
  await expect(reinicio.locator('ion-item-sliding ion-card-title').last()).toHaveText('Cliente Antiguo Editado');
  await context.setOffline(true);
  await expect(reinicio.getByText('Sin conexión', { exact: true })).toBeVisible();
  const tactil = await context.newCDPSession(reinicio);
  const fila = reinicio.locator('ion-item-sliding').filter({ hasText: 'Marta Pérez' });
  await expect(fila.getByText('Corte y secado')).toBeVisible();
  await fila.scrollIntoViewIfNeeded();
  const caja = await fila.boundingBox();
  if (!caja) throw new Error('La fila del cliente debe estar visible');
  await deslizar(tactil, { x: caja.x + caja.width * 0.8, y: caja.y + 24 }, { x: -145, y: 0 });
  await expect(fila).toHaveClass(/item-sliding-active-options-end/);
  await fila.getByText('Eliminar', { exact: true }).click();
  await expect(reinicio.getByText('Cliente eliminado del dispositivo.')).toBeVisible();
  await expect(fila).toHaveCount(0);

  const refresher = reinicio.locator('ion-refresher');
  await refresher.evaluate((elemento) => {
    elemento.addEventListener('ionRefresh', () => elemento.setAttribute('data-refreshed', ''), {
      once: true,
    });
  });
  await reinicio.locator('app-clientes ion-content .inner-scroll').evaluate((elemento) => {
    elemento.scrollTop = 0;
  });
  const encabezado = await reinicio.getByRole('heading', { name: 'Listado de clientes' }).boundingBox();
  if (!encabezado) throw new Error('El encabezado del listado debe estar visible');
  await deslizar(tactil, { x: encabezado.x + 20, y: encabezado.y + 5 }, { x: 0, y: 210 });
  await expect(refresher).toHaveAttribute('data-refreshed', '');
  await expect(reinicio.locator('ion-item-sliding ion-card-title')).toHaveText([
    'Camila Santos',
    'Ana Reyes',
    'Cliente Antiguo Editado',
  ]);
  await expect(fila).toHaveCount(0);
  await context.setOffline(false);
  await reinicio.reload();
  await expect(reinicio.locator('ion-item-sliding ion-card-title')).toHaveText([
    'Camila Santos',
    'Ana Reyes',
    'Cliente Antiguo Editado',
  ]);
  await expect(fila).toHaveCount(0);
});

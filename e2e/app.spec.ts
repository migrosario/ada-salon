import { expect } from '@playwright/test';
import { test } from './fixtures/sesion';

test('navigates AdaSalon from the side menu on all screens', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByText('Bienvenido a AdaSalon')).toBeVisible();

  const menu = page.locator('ion-menu[menuId="menu-adasalon"]');
  for (const [source, destination] of [
    ['home', 'clientes'],
    ['clientes', 'servicios'],
    ['servicios', 'home'],
  ]) {
    await page.locator(`app-${source} ion-menu-button`).click();
    await expect(menu).toHaveClass(/show-menu/);
    await expect(menu.locator('ion-header')).toHaveCSS('background-color', 'rgb(20, 26, 32)');
    await expect(menu.locator('ion-item[href]')).toHaveText(['Inicio', 'Clientes', 'Servicios']);
    const active = menu.locator('ion-item[aria-current="page"]');
    await expect(active).toHaveAttribute('href', `/${source}`);
    await expect(active).toHaveClass(/active-route/);
    await menu.locator(`ion-item[href="/${destination}"]`).click();
    await expect(page).toHaveURL(new RegExp(`/${destination}$`));
    await expect(menu).not.toHaveClass(/show-menu/);
  }
});

test('shows connectivity and recovery in each page header', async ({ context, page }) => {
  for (const route of ['home', 'clientes', 'servicios']) {
    await page.goto(`/${route}`);
    const header = page.locator(`app-${route} ion-header`);
    const indicator = header.locator('ion-buttons[slot="end"] app-network-indicator');
    const banner = header.locator('app-offline-banner');
    await expect(indicator.getByText('En línea')).toBeVisible();
    await expect(indicator.locator('ion-icon')).toBeVisible();
    await expect(banner.locator('p')).toHaveCount(0);

    await context.setOffline(true);
    await expect(indicator.getByText('Sin conexión')).toBeVisible();
    await expect(banner.getByText('Estás sin conexión. Tus datos se guardarán localmente')).toBeVisible();

    await context.setOffline(false);
    await expect(indicator.locator('.indicator')).toHaveClass(/reconnected/);
    await expect(banner.locator('p')).toHaveCount(0);
  }
});

test('mantiene el título, el usuario y los controles en una línea a 320, 375 y 412 px', async ({ context, page, api }) => {
  const nombre = 'titular-con-un-nombre-extraordinariamente-largo';
  api.nombre = nombre;

  for (const width of [320, 375, 412]) {
    await page.setViewportSize({ width, height: 780 });
    for (const ruta of ['home', 'clientes', 'servicios']) {
      await page.goto(`/${ruta}`);
      const toolbar = page.locator(`app-${ruta} ion-header > ion-toolbar`).first();
      const identidad = toolbar.locator('app-identidad-encabezado');
      await expect(identidad.locator('.marca')).toHaveText('AdaSalon');
      await expect(identidad.locator('.nombre')).toHaveText(nombre);
      await expect(toolbar.locator('app-network-indicator ion-icon')).toBeVisible();
      await expect(toolbar.locator('ion-menu-button')).toBeVisible();
      const altura = await toolbar.evaluate((el) => el.getBoundingClientRect().height);
      await context.setOffline(true);
      await expect(toolbar.locator('app-network-indicator .indicator')).toHaveAttribute('title', 'Sin conexión');
      const espacio = await toolbar.evaluate((el) => {
        const marca = el.querySelector('.marca')!.getBoundingClientRect();
        const alias = el.querySelector('.nombre') as HTMLElement;
        const etiqueta = el.querySelector('.usuario')!.getBoundingClientRect();
        const acciones = el.querySelector('ion-buttons[slot="end"]')!.getBoundingClientRect();
        return {
          truncado: alias.clientWidth > 0 && alias.scrollWidth > alias.clientWidth,
          mismaLinea: Math.abs(marca.top + marca.bottom - (etiqueta.top + etiqueta.bottom)) <= 4,
          sinSolapar: marca.right <= etiqueta.left && etiqueta.right <= acciones.left,
          altura: el.getBoundingClientRect().height,
          visibles: acciones.right <= window.innerWidth,
          geometria: [
            alias.clientWidth,
            alias.scrollWidth,
            marca.width,
            etiqueta.width,
            acciones.width,
            el.querySelector('ion-buttons[slot="start"]')?.getBoundingClientRect().width,
            el.getBoundingClientRect().width,
          ],
        };
      });
      const { geometria, ...resultado } = espacio;
      expect(resultado, `${ruta} en ${width}px (medidas: ${JSON.stringify(geometria)})`).toEqual({
        truncado: true,
        mismaLinea: true,
        sinSolapar: true,
        altura,
        visibles: true,
      });
      expect(altura).toBeLessThanOrEqual(56);
      await context.setOffline(false);
      await expect(toolbar.locator('app-network-indicator .indicator')).toHaveAttribute('title', 'En línea');
    }
  }
});

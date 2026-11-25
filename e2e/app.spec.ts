import { expect, test } from '@playwright/test';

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
    await expect(menu.locator('ion-item')).toHaveText(['Inicio', 'Clientes', 'Servicios']);
    const active = menu.locator('ion-item[aria-current="page"]');
    await expect(active).toHaveAttribute('href', `/${source}`);
    await expect(active).toHaveClass(/active-route/);
    await menu.locator(`ion-item[href="/${destination}"]`).click();
    await expect(page).toHaveURL(new RegExp(`/${destination}$`));
    await expect(menu).not.toHaveClass(/show-menu/);
  }
});

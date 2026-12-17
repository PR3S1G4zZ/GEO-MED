import { expect, test } from '@playwright/test';

for (const width of [390, 1440]) {
  test(`mantiene la navegación administrativa en su sitio a ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => localStorage.setItem('geo_auth_session', JSON.stringify({
      token: 'admin-nav-test',
      user: { id: 'admin', nombre: 'Administración QA', email: 'admin@example.invalid', rol: 'administrador' },
    })));
    await page.route('**/api/v1/**', (route) => route.fulfill({
      json: { items: [], total: 0, has_more: false, por_territorio: [] },
    }));
    await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
    await page.goto('/');
    if (width < 768) {
      await page.getByRole('button', { name: 'Abrir menú principal' }).click();
      await page.getByRole('button', { name: 'Panel administrativo' }).click();
    } else {
      await page.getByRole('button', { name: /Administración/i }).click();
    }
    const navigation = page.getByRole('tablist', { name: 'Secciones administrativas' });
    await expect(navigation).toBeVisible();
    const baseline = (await navigation.boundingBox())!;
    for (const name of [/Usuarios/, /Integración ArcGIS/, /Establecimientos/]) {
      const tab = navigation.getByRole('tab', { name });
      await tab.click();
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      expect((await navigation.boundingBox())!.y).toBeCloseTo(baseline.y, 0);
    }
  });
}

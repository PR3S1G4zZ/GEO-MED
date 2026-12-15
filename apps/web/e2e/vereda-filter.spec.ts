import { expect, test } from '@playwright/test';

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test('traza y filtra por GPS en el visor ' + viewport.width, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport);
    const rows = [
      { id: 'da3e0010-0000-4000-8000-000000000001', codigo: 'SEC-CUL-909', nombre: 'Ficha ficticia sector central', sector_codigo: 'SEC-CUL', latitud: 6.2089, longitud: -75.4995 },
      { id: 'da3e0010-0000-4000-8000-000000000002', codigo: 'SEC-CUL-910', nombre: 'Ficha ficticia fuera del sector', sector_codigo: 'SEC-CUL', latitud: 6.2689, longitud: -75.4995 },
      { id: 'da3e0010-0000-4000-8000-000000000003', codigo: '9099', nombre: 'Punto ficticio sector central', latitud: 6.209, longitud: -75.4995 },
    ].map((item) => ({ ...item, comuna_nombre: 'Santa Elena', comuna_codigo: '90', barrio_codigo: null, barrio_nombre: null, estado: 'activo', precision_gps: 8, fecha_captura: '2026-12-15T20:00:00Z', fecha_sincronizacion: '2026-12-15T20:00:00Z', tipo: 'Escenario' }));
    await page.route('**/api/v1/establishments*', (route) => route.fulfill({ json: { total: rows.length, items: rows } }));
    await page.goto('/');
    const mobile = viewport.width < 768;
    if (mobile) await page.getByRole('button', { name: 'Abrir filtros territoriales' }).first().click();
    const selectComuna = async (name: RegExp) => {
      await page.getByRole('combobox', { name: 'Filtrar por comuna o corregimiento' }).click();
      await page.getByRole('option', { name }).click();
    };
    await selectComuna(/Santa Elena/);
    const selectVereda = page.getByRole('combobox', { name: 'Filtrar por vereda' });
    await selectVereda.click();
    await page.getByRole('option', { name: 'Santa Elena Sector Central' }).click();
    if (mobile) await page.getByRole('button', { name: /Aplicar/ }).click();
    await expect(page.locator('path.geo-boundary--barrios-veredas.geo-boundary--selected')).toHaveCount(1);
    await expect(page.locator('[data-inventory-marker-id="' + rows[0]!.id + '"]')).toHaveCount(1);
    await expect(page.locator('[data-inventory-marker-id="' + rows[1]!.id + '"]')).toHaveCount(0);
    await expect(page.locator('[data-marker-id="' + rows[2]!.id + '"]')).toHaveCount(1);

    if (mobile) await page.getByRole('button', { name: 'Abrir filtros territoriales' }).first().click();
    await expect(page.getByText('2 fichas de inventario en esta vereda')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('filtro-veredas-' + viewport.width + '.png'), animations: 'disabled' });
    await selectComuna(/San Antonio de Prado/);
    await expect(selectVereda).toContainText('Todas las veredas');
    await selectVereda.click();
    await expect(page.getByRole('option', { name: 'El Salado', exact: true })).toBeVisible();
    await expect(page.getByRole('option', { name: 'Santa Elena Sector Central' })).toHaveCount(0);
    await page.getByRole('option', { name: 'Todas las veredas', exact: true }).click();
    await selectComuna(/San Cristóbal/);
    await selectVereda.click();
    await expect(page.getByRole('option', { name: 'Boquerón', exact: true })).toBeVisible();
  });
}

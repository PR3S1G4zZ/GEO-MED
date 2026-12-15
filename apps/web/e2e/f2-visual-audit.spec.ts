import { test, expect } from '@playwright/test';

const VIEWPORTS = [
  { name: 'mobile-390x844', width: 390, height: 844, isMobile: true },
  { name: 'tablet-768x1024', width: 768, height: 1024, isMobile: false },
  { name: 'desktop-1440x900', width: 1440, height: 900, isMobile: false },
  { name: 'desktop-1920x1080', width: 1920, height: 1080, isMobile: false },
];

test.describe('Auditoría visual F2 — Experiencia cartográfica', () => {
  for (const vp of VIEWPORTS) {
    test(`captura y verifica layout en ${vp.name}`, async ({ page }, testInfo) => {
      await page.route('**/api/v1/establishments*', async (route) => {
        if (route.request().method() === 'GET') {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              total: 1,
              items: [
                {
                  id: '9f8e7d6c-5b4a-4321-8901-abcdef012345',
                  codigo: '1001',
                  nombre: 'Café Mirador El Poblado',
                  comuna_codigo: '14',
                  comuna_nombre: 'El Poblado',
                  barrio_codigo: '1414',
                  barrio_nombre: 'El Poblado',
                  latitud: 6.2104,
                  longitud: -75.5712,
                  precision_gps: 10,
                  fecha_captura: '2026-12-10T10:00:00.000Z',
                  fecha_sincronizacion: '2026-12-10T10:05:00.000Z',
                  estado: 'activo',
                  fotografia_url: null,
                  miniatura_url: null,
                },
              ],
            }),
          });
          return;
        }
        await route.continue();
      });

      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/', { waitUntil: 'domcontentloaded' });

      // Wait for Leaflet map & markers/clusters to render
      await expect(page.locator('.leaflet-container')).toBeVisible();
      await page.waitForTimeout(1200);

      const territorialLimits = page.getByRole('button', { name: 'Límites territoriales' });
      const comunaBoundaries = page.locator('path.geo-boundary--comunas');
      await expect(territorialLimits).toHaveAttribute('aria-pressed', 'true');
      await expect(comunaBoundaries).toHaveCount(21);
      await territorialLimits.click();
      await expect(comunaBoundaries).toHaveCount(0);
      await territorialLimits.click();
      await expect(comunaBoundaries).toHaveCount(21);
      const legend = page.getByText('Leyenda', { exact: true });
      await legend.click();
      await expect(page.locator('details[open]').getByText('Límites territoriales', { exact: true })).toBeVisible();
      await legend.click();

      // Assert zero horizontal overflow
      const overflowX = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(overflowX).toBe(false);

      await page.screenshot({
        path: testInfo.outputPath(`${vp.name}-explore.png`),
        fullPage: false,
      });

      if (vp.isMobile) await expect(page.getByText('Filtros', { exact: true }).first()).toBeVisible();

      if (vp.isMobile) {
        await page.getByRole('button', { name: 'Abrir menú principal' }).click();
        const menu = page.getByRole('dialog', { name: 'GEO-MED' });
        await expect(menu.getByRole('button', { name: 'Acceso', exact: true })).toBeVisible();
        await menu.getByRole('button', { name: 'Cerrar menú' }).click();
      } else {
        const actions = page.getByRole('group', { name: 'Acciones del mapa' });
        await expect(actions.getByRole('button', { name: 'Acceso', exact: true })).toBeVisible();
      }

      await page.locator('button:has-text("Registrar punto"):visible').first().click();
      const form = page.getByRole('dialog', { name: /Nueva ficha de inventario/i });
      await expect(form.getByRole('button', { name: 'Guardar ficha' })).toBeVisible();
      await expect(form.getByRole('button', { name: 'Guardar borrador' })).toBeVisible();
      await expect(form.locator('canvas')).toHaveCount(0);
      await expect(form.getByText(/\b(DEP|SEC-CUL|SEC-SOC|SEC-DEP)\b/)).toHaveCount(0);
      const terms = form.getByRole('button', { name: 'Consultar texto provisional de autorización' });
      await terms.click();
      await expect(terms).toHaveCount(0);
      await expect(form.getByRole('button', { name: 'Ocultar texto provisional de autorización' })).toHaveAttribute('aria-expanded', 'true');
      await expect(form.getByText(/no constituye por sí sola una firma digital certificada/i)).toBeVisible();
      await form.getByRole('button', { name: 'Ocultar texto provisional de autorización' }).click();
      await expect(form.getByText(/no constituye por sí sola una firma digital certificada/i)).toHaveCount(0);
      await form.getByRole('button', { name: 'Cerrar ficha de inventario' }).click();

      // Verify selection opens contextual detail and highlights marker
      if (vp.isMobile) {
        // Expand mobile bottom sheet and select an item
        const expandBtn = page.getByRole('button', { name: /Expandir panel/i });
        await expandBtn.click();
        await page.waitForTimeout(350);
        await page.getByText('Café Mirador El Poblado').first().click();
        await page.waitForTimeout(700);
        await expect(page.getByRole('heading', { name: 'Acceso institucional' })).toBeVisible();
        await page.screenshot({
          path: testInfo.outputPath(`${vp.name}-detail.png`),
          fullPage: false,
        });
      } else {
        await page.getByText('Café Mirador El Poblado').first().click();
        await page.waitForTimeout(700);
        await expect(page.getByRole('heading', { name: 'Acceso institucional' })).toBeVisible();
        await page.screenshot({
          path: testInfo.outputPath(`${vp.name}-detail.png`),
          fullPage: false,
        });
      }
    });
  }
});

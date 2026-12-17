import { expect, test } from '@playwright/test';

const picture = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64',
);
const primary = '11111111-1111-4111-8111-111111111111';
const photo = '33333333-3333-4333-8333-333333333333';
const photos = [photo, ...[4, 5, 6, 7].map((n) => `${n}3333333-3333-4333-8333-333333333333`)];
const records = Array.from({ length: 20 }, (_, i) => ({
  id: i === 17 ? primary : `fixture-${i}`, codigo: `DEP-${i + 1}`, nombre: `Sitio de prueba ${i + 1}`,
  estado: 'inactivo', sector_codigo: 'DEP', responsable: '', comuna_codigo: '90',
  comuna_nombre: 'Santa Elena', barrio_codigo: null, barrio_nombre: null, sync_state: 'synced',
  fecha_captura: '2026-12-12T10:00:00Z', actualizado_en: '2026-12-12T10:00:00Z',
  latitud: 6.2, longitud: -75.5, fotografia_url: null, miniatura_url: null,
}));

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`inspección administrativa accesible y sin mutaciones en ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const writes: string[] = [];
    const signatureRequests: string[] = [];
    const photoRequests: Array<{ path: string; authorization?: string }> = [];
    await page.addInitScript(() => localStorage.setItem('geo_auth_session', JSON.stringify({
      token: 'admin-layout-test-only',
      user: { id: 'admin-test', nombre: 'Administración QA', email: 'admin@example.invalid', rol: 'administrador' },
    })));
    await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
    await page.route('**/api/v1/**', async (route) => {
      const { pathname } = new URL(route.request().url());
      if (route.request().method() !== 'GET') {
        writes.push(pathname);
        await route.fulfill({ status: 403, json: {} });
      } else if (pathname.endsWith('/admin/metrics')) {
        await route.fulfill({ json: { total_activos: 0, total_inactivos: 20, recientes_7_dias: 1, pendientes_arcgis: 0, errores_sync: 0, por_territorio: [] } });
      } else if (pathname.endsWith('/admin/establishments')) {
        await route.fulfill({ json: { items: records, total: records.length } });
      } else if (pathname.endsWith(`/admin/establishments/${primary}`)) {
        await route.fulfill({ json: { establishment: {
          ...records[17], fotografias: photos.map((id, i) => ({ id, orden: i + 1 })),
          ficha: { tipo: 'Escenario', direccion: 'Referencia de prueba' },
        }, audit: [] } });
      } else if (photos.some((id) => pathname.endsWith(`/inventory/${primary}/photos/${id}`))) {
        photoRequests.push({ path: pathname, authorization: route.request().headers().authorization });
        await route.fulfill({ contentType: 'image/png', body: picture });
      } else if (pathname.endsWith('/actor-survey/signature')) {
        signatureRequests.push(pathname);
        await route.fulfill({ contentType: 'image/png', body: picture });
      } else if (pathname.endsWith('actor-survey')) {
        await route.fulfill({ json: {
          tipo_actor: 'Guía', nombre: 'Persona ficticia', tipo_documento: 'CC',
          numero_documento: 'QA-909', respuestas: Array(8).fill(4), promedio: 4,
          valoracion_global: 4, recomendacion: 4, autoriza_datos: true, autoriza_imagen: false,
          tiene_firma: true,
        } });
      } else {
        await route.fulfill({ json: { items: [], total: 0 } });
      }
    });
    await page.goto('/');
    if (viewport.width < 768) {
      await page.getByRole('button', { name: 'Abrir menú principal' }).click();
      await page.getByRole('button', { name: 'Panel administrativo' }).click();
    } else {
      await page.getByRole('button', { name: /Administración/i }).click();
    }
    const state = page.getByLabel('Filtrar por estado');
    await state.selectOption('inactivo');
    const search = page.getByPlaceholder('Ej. 1001 o Café...');
    await search.fill('Sitio de prueba');
    const inspect = page.getByRole('button', { name: /Inspeccionar/ }).nth(17);
    await inspect.scrollIntoViewIfNeeded();
    const topBefore = await page.evaluate(() => window.scrollY);
    expect(topBefore).toBeGreaterThan(0);
    await inspect.click();

    const modal = page.getByRole('dialog', { name: 'Sitio de prueba 18' });
    await expect(modal).toBeVisible();
    const bounds = (await modal.boundingBox())!;
    if (viewport.width < 768) {
      expect(bounds).toEqual({ x: 0, y: 0, ...viewport });
    } else {
      expect(bounds.width).toBeGreaterThan(1000);
      expect(bounds.x).toBeCloseTo((viewport.width - bounds.width) / 2);
      expect(bounds.y).toBeCloseTo((viewport.height - bounds.height) / 2);
    }
    await expect(modal.getByText('Inactivo')).toBeVisible();
    await expect(modal.getByText('Referencia de prueba')).toBeVisible();
    await expect(modal.getByRole('heading', { name: 'Operación' })).toHaveCount(0);
    await expect(modal.getByRole('heading', { name: 'Servicios' })).toHaveCount(0);
    await expect(modal.getByRole('img', { name: 'Portada privada del establecimiento' })).toBeVisible();
    await page.screenshot({ path: test.info().outputPath(`detalle-${viewport.width}.png`) });
    expect(photoRequests).toEqual([{ path: `/api/v1/inventory/${primary}/photos/${photo}`, authorization: 'Bearer admin-layout-test-only' }]);
    await modal.getByRole('tab', { name: 'Evidencias' }).click();
    for (let i = 1; i <= 5; i++) {
      const photoImage = modal.getByRole('img', { name: `Foto ${i}`, exact: true });
      await expect(photoImage).toBeVisible();
      await expect.poll(() => photoImage.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    }
    const cover = (await modal.getByRole('img', { name: 'Foto 1' }).boundingBox())!;
    const thumbnail = (await modal.getByRole('img', { name: 'Foto 2' }).boundingBox())!;
    expect(cover.width).toBeGreaterThan(thumbnail.width);
    if (viewport.width < 768) expect(cover.y + cover.height).toBeLessThan(thumbnail.y);
    else expect(cover.x + cover.width).toBeLessThan(thumbnail.x);
    await expect(modal.getByRole('button', { name: 'Editar fotos' })).toBeVisible();
    await expect(modal.getByText('Firma histórica (restringida)')).toHaveCount(0);
    const surveyHeading = modal.getByRole('heading', { name: 'Encuesta del actor' });
    expect((await surveyHeading.boundingBox())!.y).toBeLessThan((await modal.getByRole('img', { name: 'Foto 1' }).boundingBox())!.y);
    await expect(modal.getByText('Firma registrada')).toBeVisible();
    await expect(modal.getByRole('button', { name: 'Ver encuesta guardada' })).toHaveAttribute('aria-expanded', 'false');
    const viewSignature = modal.getByRole('button', { name: 'Ver firma de la encuesta' });
    await expect(viewSignature).toBeVisible();
    await expect(modal.getByText('Tipo de actor', { exact: true })).toHaveCount(0);
    expect(signatureRequests).toEqual([]);
    await modal.getByRole('button', { name: 'Ver encuesta guardada' }).click();
    await expect(modal.getByText('Tipo de actor', { exact: true })).toBeVisible();
    expect((await viewSignature.boundingBox())!.y).toBeLessThan((await modal.getByText('Tipo de actor', { exact: true }).boundingBox())!.y);
    expect(signatureRequests).toEqual([]);
    await viewSignature.click();
    await expect(modal.getByRole('img', { name: /firma de la encuesta/i })).toBeVisible();
    expect(signatureRequests).toHaveLength(1);
    await modal.getByRole('button', { name: 'Ocultar firma de la encuesta' }).click();
    await modal.getByRole('button', { name: 'Ocultar encuesta' }).click();
    await page.screenshot({ path: test.info().outputPath(`evidencias-${viewport.width}.png`) });
    await modal.getByRole('button', { name: 'Editar fotos' }).click();
    await modal.getByLabel('Reemplazar foto 1', { exact: true }).setInputFiles({ name: 'portada-nueva.png', mimeType: 'image/png', buffer: picture });
    const proposal = modal.getByRole('img', { name: 'Vista previa del reemplazo de la foto 1' });
    await expect(proposal).toBeVisible();
    await expect.poll(() => proposal.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    const proposalRect = (await proposal.boundingBox())!;
    expect(proposalRect.x).toBeGreaterThanOrEqual(0);
    expect(proposalRect.x + proposalRect.width).toBeLessThanOrEqual(viewport.width);
    await expect(modal.getByRole('img', { name: 'Foto 1', exact: true })).toBeVisible();
    expect(writes).toEqual([]);
    await modal.getByRole('button', { name: 'Descartar reemplazo' }).click();
    await expect(proposal).toHaveCount(0);
    await modal.getByRole('button', { name: 'Cerrar edición de fotos' }).click();
    await expect(modal.getByText('Referencia de prueba')).toHaveCount(0);
    await modal.getByRole('tab', { name: 'Evidencias' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(modal.getByRole('tabpanel', { name: 'Historial' })).toBeVisible();
    await expect(modal.getByText('Aún no hay movimientos registrados.')).toBeVisible();
    expect(photoRequests).toHaveLength(5);
    expect(new Set(photoRequests.map(({ authorization }) => authorization))).toEqual(new Set(['Bearer admin-layout-test-only']));
    await expect(modal.getByRole('button', { name: /reactivar|desactivar|eliminar/i })).toHaveCount(0);
    await modal.getByRole('button', { name: 'Volver al listado' }).click();

    await expect(modal).toHaveCount(0);
    await expect(inspect).toBeFocused();
    await expect(search).toHaveValue('Sitio de prueba');
    await expect(state).toHaveValue('inactivo');
    const topAfter = await page.evaluate(() => window.scrollY);
    expect(topAfter).toBeCloseTo(topBefore, 0);
    expect(writes).toEqual([]);
  });
}

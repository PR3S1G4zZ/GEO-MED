import { test, expect, type Page } from '@playwright/test';

// Minimal valid 1x1 PNG bytes for reliable camera/gallery upload tests
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

async function drawSignature(page: Page) {
  const canvas = page.getByTestId('signature-canvas');
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('Signature canvas missing bounding box');
  await page.mouse.move(box.x + 30, box.y + 50);
  await page.mouse.down();
  await page.mouse.move(box.x + 140, box.y + 90);
  await page.mouse.move(box.x + 210, box.y + 45);
  await page.mouse.up();
}

async function loginThroughDialog(page: Page, email: string, password: string) {
  await page.getByRole('button', { name: /Acceso institucional|Acceso/i }).click();
  await page.getByLabel(/Correo electrónico institucional/i).fill(email);
  await page.getByLabel(/Contraseña/i).fill(password);
  await page.getByRole('button', { name: /^Ingresar$/i }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });
}

test.describe('Suite E2E Full-Stack (PWA + Go API + Offline + Admin)', () => {
  test('flujo completo online, offline Santa Elena, recarga, privacidad, administración y auditoría visual', async ({
    browser,
  }, testInfo) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      geolocation: { latitude: 6.2104, longitude: -75.5712 },
      permissions: ['geolocation'],
    });

    const page = await context.newPage();
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.leaflet-container')).toBeVisible();

    // 1. Verify PWA manifest & Service Worker activation
    const manifestRes = await page.request.get('/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifestJson = (await manifestRes.json()) as { name?: string };
    expect(manifestJson.name).toContain('GeoEstablecimientos');

    await page.evaluate(async () => {
      if ('serviceWorker' in navigator) {
        await navigator.serviceWorker.ready;
      }
    });

    // 2. Authenticate as Recolector
    await loginThroughDialog(page, 'recolector.demo@medellin.local', 'Recolector2026!');

    // 3. Online registration in El Poblado -> Manila (code 1001)
    await page.getByRole('button', { name: /Registrar establecimiento/i }).click();
    await page.getByLabel(/Nombre del establecimiento/i).fill('Café Poblado E2E');
    await page.getByLabel(/Persona responsable/i).fill('Lucía Restrepo Privada');

    await page.getByTestId('photo-gallery-input').setInputFiles({
      name: 'fachada.png',
      mimeType: 'image/png',
      buffer: Buffer.from(TINY_PNG_BASE64, 'base64'),
    });

    await page.getByRole('combobox', { name: /Seleccionar comuna o corregimiento/i }).click();
    await page.getByRole('option', { name: /14 · El Poblado/i }).click();
    await page.getByRole('combobox', { name: /Seleccionar barrio/i }).click();
    await page.getByRole('option', { name: /Manila/i }).click();

    await page.getByRole('button', { name: /Capturar ubicación GPS/i }).click();
    await expect(page.getByText('6.210400°')).toBeVisible();
    await expect(page.getByText('-75.571200°')).toBeVisible();

    await page.locator('#derechos-checkbox').click();
    await drawSignature(page);

    await page.screenshot({ path: testInfo.outputPath('form-desktop-1440x900.png') });
    await page.getByRole('button', { name: /Guardar registro/i }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Wait for server assignment of 1001 in detail panel and synced state before reload
    await expect(page.getByText('Código 1001')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Sincronizado').first()).toBeVisible({ timeout: 15_000 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(
      page.getByRole('button', { name: /Café Poblado E2E.*1001.*Sincronizado/i })
    ).toBeVisible({ timeout: 10_000 });

    // 4. Go OFFLINE -> Register in Santa Elena (90, no invented barrio) -> Survive reload + reopen
    await context.setGeolocation({ latitude: 6.2089, longitude: -75.4995 });
    await context.setOffline(true);
    await expect(page.getByText(/Sin conexión/i).first()).toBeVisible();

    await page.getByRole('button', { name: /Registrar establecimiento/i }).click();
    await expect(page.getByText(/Pendiente de asignación \(sin conexión\)/i)).toBeVisible();

    await page.getByLabel(/Nombre del establecimiento/i).fill('Finca Café Santa Elena');
    await page.getByLabel(/Persona responsable/i).fill('Pedro Ospina Privado');
    await page.getByTestId('photo-gallery-input').setInputFiles({
      name: 'santa-elena.png',
      mimeType: 'image/png',
      buffer: Buffer.from(TINY_PNG_BASE64, 'base64'),
    });

    await page.getByRole('combobox', { name: /Seleccionar comuna o corregimiento/i }).click();
    await page.getByRole('option', { name: /90 · Corregimiento de Santa Elena/i }).click();
    await expect(page.getByText(/no tiene barrios urbanos oficiales en el catálogo base/i)).toBeVisible();

    await page.getByRole('button', { name: /Capturar ubicación GPS/i }).click();
    await expect(page.getByText('6.208900°')).toBeVisible();
    await expect(page.getByText('-75.499500°')).toBeVisible();

    await page.locator('#derechos-checkbox').click();
    await drawSignature(page);
    await page.getByRole('button', { name: /Guardar registro/i }).click();

    await expect(page.getByText('Finca Café Santa Elena').first()).toBeVisible();

    // Reload while STILL OFFLINE (tests Workbox SW + IndexedDB survival)
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Finca Café Santa Elena').first()).toBeVisible({ timeout: 10_000 });

    // Close tab & open new tab (simulates close/reopen app while offline)
    await page.close();
    const reopenedPage = await context.newPage();
    await reopenedPage.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(reopenedPage.getByText('Finca Café Santa Elena').first()).toBeVisible({
      timeout: 10_000,
    });

    // Capture Sync Queue drawer screenshot
    await reopenedPage.getByRole('button', { name: 'Mis registros', exact: true }).click();
    const myRecords = reopenedPage.getByRole('dialog', { name: 'Mis registros' });
    await expect(myRecords).toBeVisible();
    await myRecords.getByRole('button', { name: 'Por sincronizar', exact: true }).click();
    await expect(myRecords.getByText('Finca Café Santa Elena')).toBeVisible();
    await myRecords.getByRole('button', { name: 'Borradores', exact: true }).click();
    await expect(myRecords.getByText('No hay registros con este estado.')).toBeVisible();
    await myRecords.getByRole('button', { name: 'Todos', exact: true }).click();
    await reopenedPage.screenshot({ path: testInfo.outputPath('sync-queue-drawer.png') });
    await reopenedPage.getByRole('button', { name: /Cerrar cola de sincronización/i }).click();

    // 5. Restore network -> Sync assigns 1002 without duplicates
    await context.setOffline(false);
    await reopenedPage.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(
      reopenedPage.getByRole('button', { name: /Finca Café Santa Elena.*1002.*Sincronizado/i })
    ).toBeVisible({ timeout: 15_000 });

    // Verify no duplicates on public API
    const apiList = await reopenedPage.request.get('http://127.0.0.1:8080/api/v1/establishments');
    const apiBody = (await apiList.json()) as {
      items: Array<{ codigo: string; nombre: string }>;
      total: number;
    };
    expect(apiBody.total).toBe(2);
    expect(JSON.stringify(apiBody)).not.toContain('Lucía Restrepo Privada');
    expect(JSON.stringify(apiBody)).not.toContain('Pedro Ospina Privado');

    // 6. Anonymous public context cannot see responsable or signatures
    const publicCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pubPage = await publicCtx.newPage();
    await pubPage.goto('/', { waitUntil: 'domcontentloaded' });
    await pubPage.getByText('Finca Café Santa Elena').first().click({ timeout: 10_000 });
    await expect(pubPage.getByRole('heading', { name: 'Acceso institucional' })).toBeVisible();
    await expect(pubPage.getByText('Pedro Ospina Privado')).toHaveCount(0);
    await publicCtx.close();

    // 7. Mobile Form visual check (390x844)
    await reopenedPage.setViewportSize({ width: 390, height: 844 });
    await reopenedPage.waitForTimeout(300);
    await reopenedPage.getByRole('button', { name: /Registrar establecimiento/i }).click();
    await reopenedPage.waitForTimeout(300);
    await reopenedPage.screenshot({ path: testInfo.outputPath('form-mobile-390x844.png') });
    await reopenedPage.getByRole('button', { name: /Cerrar formulario/i }).click();

    // 8. Login as Administrator -> Open Admin Module -> Inspect, Edit, Deactivate, Export & Capture 4 viewports
    await reopenedPage.setViewportSize({ width: 1440, height: 900 });
    await reopenedPage.evaluate(() => window.localStorage.removeItem('geo_auth_session'));
    await reopenedPage.reload({ waitUntil: 'domcontentloaded' });
    await loginThroughDialog(reopenedPage, 'admin.demo@medellin.local', 'AdminGeo2026!');

    await reopenedPage.getByRole('button', { name: /Administración/i }).click();
    await expect(reopenedPage.getByText('Inventario territorial')).toBeVisible();
    await expect(reopenedPage.getByText('Pedro Ospina Privado')).toBeVisible();

    await reopenedPage.screenshot({ path: testInfo.outputPath('admin-desktop-1440x900.png') });

    await reopenedPage.setViewportSize({ width: 1920, height: 1080 });
    await reopenedPage.waitForTimeout(200);
    await reopenedPage.screenshot({ path: testInfo.outputPath('admin-desktop-1920x1080.png') });

    await reopenedPage.setViewportSize({ width: 768, height: 1024 });
    await reopenedPage.waitForTimeout(200);
    await reopenedPage.screenshot({ path: testInfo.outputPath('admin-tablet-768x1024.png') });

    await reopenedPage.setViewportSize({ width: 390, height: 844 });
    await reopenedPage.waitForTimeout(200);
    await reopenedPage.screenshot({ path: testInfo.outputPath('admin-mobile-390x844.png') });

    await reopenedPage.setViewportSize({ width: 1440, height: 900 });

    // Inspect Finca Café Santa Elena -> check private signature img loaded + audit log + edit + deactivate
    await reopenedPage
      .locator('tr', { hasText: 'Finca Café Santa Elena' })
      .getByRole('button', { name: /Inspeccionar/i })
      .click();
    await expect(reopenedPage.getByText('Firma manuscrita (restringida)')).toBeVisible();
    await expect(reopenedPage.getByText('CREACION_SINCRONIZACION')).toBeVisible();
    const sigImg = reopenedPage.getByAltText(/Firma de Pedro Ospina Privado/i);
    await expect(sigImg).toBeVisible();
    const sigLoaded = await sigImg.evaluate(
      (el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0
    );
    expect(sigLoaded).toBe(true);

    // Deactivate record 1002 and verify audit + public exclusion
    await reopenedPage.getByRole('button', { name: /^Desactivar$/i }).click();
    await reopenedPage.getByRole('button', { name: /Confirmar desactivación/i }).click();
    await expect(reopenedPage.getByText('DESACTIVACION_ADMIN')).toBeVisible();
    await reopenedPage.getByRole('button', { name: /Cerrar panel administrativo/i }).click();

    // Verify exports trigger valid GeoJSON & Esri JSON downloads
    const [geoDownload] = await Promise.all([
      reopenedPage.waitForEvent('download'),
      reopenedPage.getByRole('button', { name: /Exportar GeoJSON/i }).click(),
    ]);
    expect(geoDownload.suggestedFilename()).toBe('establecimientos-medellin.geojson');

    const [esriDownload] = await Promise.all([
      reopenedPage.waitForEvent('download'),
      reopenedPage.getByRole('button', { name: /Exportar Esri JSON/i }).click(),
    ]);
    expect(esriDownload.suggestedFilename()).toBe('establecimientos-medellin.esri.json');

    const afterDeactivate = await reopenedPage.request.get(
      'http://127.0.0.1:8080/api/v1/establishments'
    );
    const afterJson = (await afterDeactivate.json()) as { total: number };
    expect(afterJson.total).toBe(1);

    await context.close();
  });
});

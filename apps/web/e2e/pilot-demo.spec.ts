import { test, expect, type Page } from '@playwright/test';

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 390, height: 844 },
];

const DIMENSIONS = [
  'Organización',
  'Guianza y narrativa',
  'Itinerario y tiempos',
  'Experiencias',
  'Accesibilidad e inclusión',
  'Seguridad',
  'Sostenibilidad',
  'Servicios',
] as const;

async function readLocalDemoStorage(page: Page) {
  return page.evaluate(async () => {
    const localStorageSnapshot = Object.keys(window.localStorage)
      .sort()
      .map((key) => [key, window.localStorage.getItem(key)]);
    const openRequest = window.indexedDB.open('geo_establecimientos_medellin_db');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      openRequest.onsuccess = () => resolve(openRequest.result);
      openRequest.onerror = () => reject(openRequest.error);
    });
    const storeNames = ['establishments', 'fileBlobs', 'syncQueue'].filter((name) =>
      database.objectStoreNames.contains(name)
    );
    const transaction = database.transaction(storeNames, 'readonly');
    const transactionComplete = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    const counts = await Promise.all(
      storeNames.map(
        (name) =>
          new Promise<number>((resolve, reject) => {
            const request = transaction.objectStore(name).count();
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          })
      )
    );
    await transactionComplete;
    database.close();
    return {
      localStorageSnapshot,
      databaseCounts: Object.fromEntries(storeNames.map((name, index) => [name, counts[index]])),
    };
  });
}

async function drawSignature(page: Page, useTouchPointer: boolean) {
  const canvas = page.getByTestId('signature-canvas');
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('Signature canvas missing bounding box');

  if (useTouchPointer) {
    await canvas.dispatchEvent('pointerdown', {
      clientX: box.x + 30,
      clientY: box.y + 50,
      pointerId: 1,
      pointerType: 'touch',
      isPrimary: true,
    });
    await canvas.dispatchEvent('pointermove', {
      clientX: box.x + 140,
      clientY: box.y + 90,
      pointerId: 1,
      pointerType: 'touch',
      isPrimary: true,
    });
    await canvas.dispatchEvent('pointerup', {
      clientX: box.x + 140,
      clientY: box.y + 90,
      pointerId: 1,
      pointerType: 'touch',
      isPrimary: true,
    });
    return;
  }

  await page.mouse.move(box.x + 30, box.y + 50);
  await page.mouse.down();
  await page.mouse.move(box.x + 140, box.y + 90);
  await page.mouse.move(box.x + 210, box.y + 45);
  await page.mouse.up();
}

test.describe('Demo del recorrido piloto (Anexo B)', () => {
  for (const viewport of VIEWPORTS) {
    test(`valida Anexo B, firma ficticia y cero persistencia/red en ${viewport.name}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      const apiWrites: string[] = [];
      let demoOpened = false;
      const demoApiRequests: string[] = [];

      await page.route('**/api/**', async (route) => {
        const request = route.request();
        const entry = `${request.method()} ${new URL(request.url()).pathname}`;
        if (request.method() !== 'GET') {
          apiWrites.push(entry);
        }
        if (demoOpened) {
          demoApiRequests.push(entry);
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ items: [], total: 0 }),
        });
      });

      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('button', { name: 'Demo piloto', exact: true })).toHaveCount(0);
      await page.getByRole('button', { name: 'Registrar punto', exact: true }).first().click();
      await page.getByText('Probar encuesta', { exact: true }).click();
      demoOpened = true;

      await expect(page.getByRole('heading', { name: 'Encuesta del actor del punto' })).toBeVisible();
      await expect(page.getByText('Usa solo datos y firmas ficticios. Nada se guarda ni se envía.')).toBeVisible();
      await expect(page.getByText(/persona que atendió al recolector/i)).toBeVisible();
      await expect(page.getByRole('region', { name: 'Encuesta del actor del punto' }).locator('input[type="file"]')).toHaveCount(0);
      await expect(page.getByTestId('signature-canvas')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Borrar firma' })).toBeVisible();

      const dataAuthCheckbox = page.getByRole('checkbox', {
        name: /Autorización de tratamiento de datos de prueba \(demo\)/i,
      });
      const imageAuthCheckbox = page.getByRole('checkbox', {
        name: /Autorización simulada de uso de imagen \(solo prueba, opcional\)/i,
      });
      await expect(dataAuthCheckbox).not.toBeChecked();
      await expect(imageAuthCheckbox).not.toBeChecked();

      const storageBefore = await readLocalDemoStorage(page);

      // Clicking review before completing fields shows inline validation errors
      await page.getByRole('button', { name: 'Revisar respuesta simulada' }).click();
      await expect(page.getByText(/Selecciona un tipo de actor/i)).toBeVisible();
      await expect(page.getByText(/Ingresa un número de documento ficticio/i)).toBeVisible();
      await expect(page.getByText(/Ingresa un nombre ficticio/i)).toBeVisible();
      await expect(page.getByText(/Selecciona la valoración global/i)).toBeVisible();
      await expect(page.getByText(/Selecciona la probabilidad de recomendar/i)).toBeVisible();
      await expect(page.getByText(/Marca la autorización de datos de prueba/i)).toBeVisible();
      await expect(page.getByText(/Dibuja una firma ficticia de prueba/i)).toBeVisible();

      await page.getByLabel(/Tipo de actor/i).selectOption('Operador');
      await page.getByLabel('Tipo de documento').selectOption('CC');
      await page.getByLabel(/Número de documento/i).fill('QA-001');
      await page.getByLabel(/Nombre completo/i).fill('Alias Demo QA');

      for (const dimension of DIMENSIONS) {
        const option = page.getByRole('radio', { name: `${dimension}: 3 de 5` });
        await option.locator('xpath=..').click();
        await expect(option).toBeChecked();
      }

      await expect(page.getByTestId('pilot-average')).toHaveText('3,00 / 5');
      await expect(page.getByText(/menor que 4,0/i)).toBeVisible();

      // Separate Global Valuation and Recommendation must not alter the 8-dimension average
      const globalOpt = page.getByRole('radio', { name: 'Valoración global del recorrido: 5 de 5' });
      await globalOpt.locator('xpath=..').click();
      await expect(globalOpt).toBeChecked();

      const recOpt = page.getByRole('radio', { name: 'Probabilidad de recomendar la ruta: 5 de 5' });
      await recOpt.locator('xpath=..').click();
      await expect(recOpt).toBeChecked();

      await expect(page.getByTestId('pilot-average')).toHaveText('3,00 / 5');

      await page.getByLabel('¿Qué fue lo mejor del recorrido?').fill('Guianza ficticia clara');
      await page.getByLabel('¿Qué mejoraría?').fill('Señalización ficticia en el tramo final');
      await page.getByLabel('Sugerencias').fill('Sugerencia ficticia para QA');

      await dataAuthCheckbox.check();
      await expect(dataAuthCheckbox).toBeChecked();
      await expect(imageAuthCheckbox).not.toBeChecked();

      // Draw, clear with Borrar firma, confirm validation catches cleared signature, then redraw
      await drawSignature(page, viewport.name === 'mobile');
      await page.getByRole('button', { name: 'Borrar firma' }).click();
      await page.getByRole('button', { name: 'Revisar respuesta simulada' }).click();
      await expect(page.getByText(/Dibuja una firma ficticia de prueba/i)).toBeVisible();

      await drawSignature(page, viewport.name === 'mobile');
      await page.getByRole('button', { name: 'Revisar respuesta simulada' }).click();

      const status = page.getByRole('status', { name: 'Resultado simulado' });
      await expect(status).toContainText('3,00 / 5');
      await expect(status).toContainText(/Valoración global: 5 \/ 5/i);
      await expect(status).toContainText(/Recomendación: 5 \/ 5/i);
      await expect(status).toContainText(/No se guardó ni se envió/i);

      expect(apiWrites).toEqual([]);
      expect(demoApiRequests).toEqual([]);
      expect(await readLocalDemoStorage(page)).toEqual(storageBefore);
      expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);

      // Reset clears everything including checkboxes and signature pad
      await page.getByRole('button', { name: 'Restablecer demo' }).click();
      await expect(page.getByTestId('pilot-average')).toHaveText('—');
      await expect(dataAuthCheckbox).not.toBeChecked();
      await expect(imageAuthCheckbox).not.toBeChecked();
      await expect(page.getByText('Dibuja tu firma aquí')).toBeVisible();

      await page.getByLabel(/Tipo de actor/i).selectOption('Otro');
      await page.getByLabel('Tipo de documento').selectOption('PA');
      await page.getByLabel(/Número de documento/i).fill('QA-002');
      await page.getByLabel(/Nombre completo/i).fill('Actor ficticio QA');
      for (const dimension of DIMENSIONS) {
        const option = page.getByRole('radio', { name: `${dimension}: 4 de 5` });
        await option.locator('xpath=..').click();
        await expect(option).toBeChecked();
      }
      await expect(page.getByTestId('pilot-average')).toHaveText('4,00 / 5');
      await expect(page.getByText(/no activa alerta de ajuste/i)).toBeVisible();

      await page.getByRole('radio', { name: 'Valoración global del recorrido: 4 de 5' }).locator('xpath=..').click();
      await page.getByRole('radio', { name: 'Probabilidad de recomendar la ruta: 4 de 5' }).locator('xpath=..').click();
      await dataAuthCheckbox.check();
      await drawSignature(page, viewport.name === 'mobile');
      await page.getByRole('button', { name: 'Revisar respuesta simulada' }).click();
      await expect(page.getByRole('status', { name: 'Resultado simulado' })).toContainText('4,00 / 5');
      await expect(page.getByRole('status', { name: 'Resultado simulado' })).toContainText(/no activa alerta de ajuste/i);

      expect(apiWrites).toEqual([]);
      expect(demoApiRequests).toEqual([]);
      expect(await readLocalDemoStorage(page)).toEqual(storageBefore);

      await page.getByRole('button', { name: 'Cerrar ficha de inventario' }).click();
      await expect(page.getByRole('button', { name: 'Demo piloto', exact: true })).toHaveCount(0);
      await page.getByRole('button', { name: 'Registrar punto', exact: true }).first().click();
      await page.getByText('Probar encuesta', { exact: true }).click();
      await expect(page.getByLabel(/Número de documento/i)).toHaveValue('');
    });
  }
});

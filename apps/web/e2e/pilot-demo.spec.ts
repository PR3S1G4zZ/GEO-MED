import { test, expect, type Page } from '@playwright/test';

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 390, height: 844 },
];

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

test.describe('Demo del recorrido piloto', () => {
  for (const viewport of VIEWPORTS) {
    test(`evalúa sintéticos sin persistir ni sincronizar en ${viewport.name}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      const apiWrites: string[] = [];
      await page.route('**/api/v1/**', async (route) => {
        const request = route.request();
        if (request.method() !== 'GET') {
          apiWrites.push(`${request.method()} ${new URL(request.url()).pathname}`);
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ items: [], total: 0 }),
        });
      });

      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'Demo piloto' }).click();
      await expect(page.getByRole('heading', { name: 'Evaluación del recorrido piloto' })).toBeVisible();
      await expect(page.getByText('Demo · reglas de participación por confirmar')).toBeVisible();
      await expect(page.locator('input[type="file"]')).toHaveCount(0);
      await expect(page.getByTestId('signature-canvas')).toHaveCount(0);

      const storageBefore = await readLocalDemoStorage(page);
      await page.getByLabel('Línea del recorrido').selectOption('santa-elena-deporte');
      await page.getByLabel('Nombre ficticio del actor').fill('Persona A');
      await page.getByLabel('Tipo de actor').selectOption('deportista');
      await page.getByRole('textbox', { name: 'Comentarios' }).fill('Comentario ficticio para QA');
      await page.getByRole('textbox', { name: 'Sugerencias' }).fill('Sugerencia ficticia para QA');

      for (let dimension = 1; dimension <= 8; dimension += 1) {
        const option = page.getByRole('radio', { name: `Dimensión ${dimension}: 3 de 5` });
        await option.locator('xpath=..').click();
        await expect(option).toBeChecked();
      }

      await expect(page.getByTestId('pilot-average')).toHaveText('3,00');
      await expect(page.getByText('Señal de revisión: el promedio es menor que 4.')).toBeVisible();
      await page.getByRole('button', { name: 'Revisar resultado de la demo' }).click();
      await expect(page.getByRole('status')).toContainText('Promedio 3,00: requiere revisión');
      await expect(page.getByRole('status')).toContainText('No se guardó ni se envió.');

      expect(apiWrites).toEqual([]);
      expect(await readLocalDemoStorage(page)).toEqual(storageBefore);
      expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);

      await page.getByRole('button', { name: 'Restablecer demo' }).click();
      await expect(page.getByTestId('pilot-average')).toHaveText('—');
      await page.getByLabel('Línea del recorrido').selectOption('deporte');
      await page.getByLabel('Nombre ficticio del actor').fill('Persona B');
      await page.getByLabel('Tipo de actor').selectOption('otro');
      for (let dimension = 1; dimension <= 8; dimension += 1) {
        const option = page.getByRole('radio', { name: `Dimensión ${dimension}: 4 de 5` });
        await option.locator('xpath=..').click();
        await expect(option).toBeChecked();
      }
      await expect(page.getByTestId('pilot-average')).toHaveText('4,00');
      await expect(page.getByText('El promedio completo no activa la revisión por debajo de 4.')).toBeVisible();
      await page.getByRole('button', { name: 'Revisar resultado de la demo' }).click();
      await expect(page.getByRole('status')).toContainText('no activa la revisión por umbral');
      expect(apiWrites).toEqual([]);
      expect(await readLocalDemoStorage(page)).toEqual(storageBefore);

      await page.getByRole('button', { name: 'Volver al mapa' }).click();
      await page.getByRole('button', { name: 'Demo piloto' }).click();
      await expect(page.getByLabel('Nombre ficticio del actor')).toHaveValue('');
    });
  }
});

import { expect, type Locator, type Page } from '@playwright/test';

export const closingPolicy = {
  habilitado: true, modo: 'prueba', version_terminos: 'prueba-cierre-v1',
  texto: 'Texto sintético para pruebas. No autoriza la captura de datos reales.',
};

export async function stubClosingPolicy(page: Page) {
  await page.route('**/api/v1/catalogs/inventory-closure/current', (route) =>
    route.fulfill({ json: closingPolicy }));
}

export async function acceptClosingTerms(form: Locator) {
  const data = form.getByRole('checkbox', { name: /Autorización de tratamiento de datos/i });
  const image = form.getByRole('checkbox', { name: /Autorización de uso de imagen/i });
  await data.check();
  await expect(form.getByTestId('signature-canvas')).toHaveCount(0);
  await image.check();
}

export async function signClosing(page: Page, form: Locator) {
  await acceptClosingTerms(form);
  const pad = form.getByTestId('signature-canvas');
  await pad.scrollIntoViewIfNeeded();
  const box = (await pad.boundingBox())!;
  await page.mouse.move(box.x + 25, box.y + 50);
  await page.mouse.down();
  await page.mouse.move(box.x + 100, box.y + 85);
  await page.mouse.move(box.x + 170, box.y + 40);
  await page.mouse.up();
  await expect(form.getByText('Trazo capturado', { exact: true })).toBeVisible();
}

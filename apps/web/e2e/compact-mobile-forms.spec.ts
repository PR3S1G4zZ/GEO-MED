import { expect, test } from '@playwright/test';
import { stubClosingPolicy } from './support/closing';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test('ficha móvil: el pie ocupa una fila y las observaciones se abren a demanda', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Registrar punto', exact: true }).first().click();
  const form = page.getByRole('dialog', { name: 'Nueva ficha de inventario' });
  await expect(form.getByRole('button', { name: 'Cerrar ficha de inventario' })).toBeVisible();
  await expect(form.getByRole('button', { name: 'Cancelar', exact: true })).toHaveCount(0);
  const footer = form.locator('footer');
  await expect(footer.getByRole('button', { name: 'Guardar ficha' })).toBeVisible();
  await expect(footer.getByRole('button', { name: 'Guardar borrador' })).toBeVisible();
  expect((await footer.boundingBox())!.height).toBeLessThan(95);
  await page.screenshot({ path: test.info().outputPath('registro-movil.png'), animations: 'disabled' });

  await form.getByRole('button', { name: /^6\. Accesibilidad/ }).click();
  const access = form.getByRole('region', { name: '6. Accesibilidad e idioma' });
  const input = access.getByLabel(/Observación de movilidad reducida/);
  await expect(input).not.toBeVisible();
  const summary = access.getByText('Agregar observación', { exact: true }).first();
  await summary.click();
  await input.fill('Rampa en la entrada lateral');
  await access.getByText('Observación', { exact: true }).first().click();
  await expect(input).not.toBeVisible();
  await access.getByText('Observación', { exact: true }).first().click();
  await expect(input).toHaveValue('Rampa en la entrada lateral');

  await form.getByRole('button', { name: /^9\. Priorización/ }).click();
  const priority = form.getByRole('region', { name: /Matriz de criterios/ });
  await expect(priority.getByLabel(/Observación de Pertinencia/)).not.toBeVisible();
  await priority.getByText('Agregar observación', { exact: true }).first().click();
  await expect(priority.getByLabel(/Observación de Pertinencia/)).toBeVisible();
});

test('cierre móvil: mantiene separadas las dos autorizaciones y no muestra la encuesta', async ({ page }) => {
  await stubClosingPolicy(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Registrar punto', exact: true }).first().click();
  const form = page.getByRole('dialog', { name: 'Nueva ficha de inventario' });
  await form.getByRole('button', { name: /^10\./ }).click();
  await expect(form.getByRole('checkbox', { name: /Autorización de tratamiento de datos/i })).not.toBeChecked();
  await expect(form.getByRole('checkbox', { name: /Autorización de uso de imagen/i })).not.toBeChecked();
  await expect(form.getByTestId('signature-canvas')).toHaveCount(0);
  await expect(form.getByRole('heading', { name: /Encuesta del actor/i })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

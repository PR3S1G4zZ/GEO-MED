import { expect, test } from '@playwright/test';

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

  await form.getByRole('button', { name: /^8\. Priorización/ }).click();
  const priority = form.getByRole('region', { name: /Matriz de criterios/ });
  await expect(priority.getByLabel(/Observación de Pertinencia/)).not.toBeVisible();
  await priority.getByText('Agregar observación', { exact: true }).first().click();
  await expect(priority.getByLabel(/Observación de Pertinencia/)).toBeVisible();
});

test('encuesta móvil: un aviso y ocho dimensiones sin repetir Bajo y Alto', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Demo piloto', exact: true })).toHaveCount(0);
      await page.getByRole('button', { name: 'Registrar punto', exact: true }).first().click();
      await page.getByText('Probar encuesta', { exact: true }).click();
  await expect(page.getByText('Usa solo datos y firmas ficticios. Nada se guarda ni se envía.', { exact: true })).toBeVisible();
  await expect(page.getByText(/Ingresa únicamente datos ficticios/)).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('encuesta-movil.png'), animations: 'disabled' });
  const scales = page.getByRole('region', { name: /Ocho dimensiones de evaluación/ });
  await expect(scales.getByRole('radiogroup')).toHaveCount(8);
  await expect(scales.getByText('Bajo', { exact: true })).toHaveCount(0);
  await expect(scales.getByText('Alto', { exact: true })).toHaveCount(0);
  expect((await scales.boundingBox())!.height).toBeLessThan(1150);
});

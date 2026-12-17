import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 1918, height: 956 } });

test('la primera calificación con ratón conserva visible el formulario de escritorio', async ({ page }) => {
  test.skip(process.env.VITE_ACTOR_SURVEY_TEST !== 'true', 'Requiere el modo de captura ficticia.');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Registrar punto', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Nueva ficha de inventario' });
  await dialog.getByRole('button', { name: '10. Encuesta del actor' }).click();
  await dialog.getByText('Diligenciar encuesta de prueba', { exact: true }).click();
  const heading = dialog.getByRole('heading', { name: /^Ocho dimensiones de evaluación/ });
  const first = dialog.getByRole('radio', { name: 'Organización: 1 de 5', exact: true });
  const target = first.locator('xpath=..').locator('span');
  // Replicate the click on the displayed number, not a programmatic input change.
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.up();
  await expect(first).toBeChecked();
  await expect.poll(() => dialog.evaluate((node) => node.scrollTop)).toBe(0);
  await expect(dialog.getByRole('heading', { name: 'Nueva ficha de inventario' })).toBeInViewport();
  await expect(heading).toBeInViewport();
  await expect(dialog.getByRole('button', { name: 'Guardar ficha', exact: true })).toBeInViewport();
  await expect(dialog.getByTestId('pilot-average')).toHaveText('1,00 / 5');
  await page.screenshot({ path: test.info().outputPath('after-first-desktop-rating.png') });
  expect(errors).toEqual([]);
});

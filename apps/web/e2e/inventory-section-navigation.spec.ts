import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true });

test('en tablet mantiene el avance visible al tocar Ubicación y sigue el desplazamiento manual', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Registrar punto', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Nueva ficha de inventario' });
  const nav = dialog.getByRole('navigation', { name: 'Secciones de la ficha A+C' });
  const progress = dialog.getByRole('progressbar');
  const location = nav.getByRole('button', { name: '2. Ubicación', exact: true });
  const priority = nav.getByRole('button', { name: '9. Priorización', exact: true });
  const closing = nav.getByRole('button', { name: '10. Autorizaciones y firma', exact: true });
  await expect(nav.getByRole('button')).toHaveCount(10);

  // Measure the sticky header after the dialog entrance transform, not a moving frame.
  await dialog.evaluate((node) => Promise.allSettled(node.getAnimations().map((animation) => animation.finished)));
  await expect(progress).toBeInViewport({ ratio: 1 });
  const original = await progress.boundingBox();
  expect(original).not.toBeNull();
  await location.tap();
  await expect(location).toHaveAttribute('aria-current', 'step');
  await expect(dialog.getByRole('heading', { name: /^2\. Ubicación/ })).toBeInViewport({ ratio: 1 });
  await expect(progress).toBeInViewport({ ratio: 1 });
  expect(await progress.boundingBox()).toEqual(original);

  await priority.tap();
  await expect(priority).toHaveAttribute('aria-current', 'step');
  const heading = dialog.getByRole('heading', { name: '10. Autorizaciones y firma', exact: true });
  // Wheel over the scrollable form body, not the section navigation.
  const section = dialog.getByRole('region', { name: /9\. Matriz de criterios de selección y priorización de experiencias/ });
  const bounds = (await section.boundingBox())!;
  await page.mouse.move(bounds.x + 40, Math.min(bounds.y + 100, 650));
  await page.mouse.wheel(0, 5000);
  await expect(heading).toBeInViewport();
  await expect(closing).toHaveAttribute('aria-current', 'step');
  await expect(progress).toBeInViewport({ ratio: 1 });
  expect(await progress.boundingBox()).toEqual(original);

  await location.tap();
  await closing.tap();
  await expect(closing).toHaveAttribute('aria-current', 'step');
  await expect(heading).toBeInViewport();
});

test('el cierre sin autorización institucional no permite firmar y no contiene el Anexo B', async ({ page }) => {
  await page.route('**/api/v1/catalogs/inventory-closure/current', (route) =>
    route.fulfill({ json: { habilitado: false } })
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Registrar punto', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Nueva ficha de inventario' });
  await dialog.getByRole('button', { name: '10. Autorizaciones y firma', exact: true }).tap();
  const closing = dialog.getByRole('region', { name: '10. Autorizaciones y firma', exact: true });
  await expect(closing.getByText(/autorización institucional/i)).toBeVisible();
  await expect(closing.getByRole('checkbox')).toHaveCount(2);
  await expect(closing.getByRole('checkbox', { name: /tratamiento de datos/i })).toBeDisabled();
  await expect(closing.getByRole('checkbox', { name: /uso de imagen/i })).toBeDisabled();
  await expect(dialog.getByLabel('Número de documento')).toHaveCount(0);
  await expect(closing.getByTestId('signature-canvas')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Guardar ficha', exact: true })).toBeDisabled();
});

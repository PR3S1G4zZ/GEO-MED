import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true });

test('en tablet mantiene el avance visible al tocar Ubicación y sigue el desplazamiento manual', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Registrar punto', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Nueva ficha de inventario' });
  const nav = dialog.getByRole('navigation', { name: 'Secciones de la ficha A+C' });
  const progress = dialog.getByRole('progressbar');
  const location = nav.getByRole('button', { name: '2. Ubicación', exact: true });
  const priority = nav.getByRole('button', { name: /8\. Priorización/ });
  const survey = nav.getByRole('button', { name: '10. Encuesta del actor', exact: true });
  await expect(nav.getByRole('button')).toHaveCount(10);

  const original = await progress.boundingBox();
  await location.tap();
  await expect(location).toHaveAttribute('aria-current', 'step');
  await expect(dialog.getByRole('heading', { name: /^2\. Ubicación/ })).toBeInViewport({ ratio: 1 });
  await expect(progress).toBeInViewport({ ratio: 1 });
  expect(await progress.boundingBox()).toEqual(original);

  await priority.tap();
  await expect(priority).toHaveAttribute('aria-current', 'step');
  const heading = dialog.getByRole('heading', { name: 'Encuesta del actor del punto' });
  // Wheel over the scrollable form body, not the section navigation.
  const section = dialog.getByRole('region', { name: /8\. Matriz de criterios de selección y priorización de experiencias/ });
  const bounds = (await section.boundingBox())!;
  await page.mouse.move(bounds.x + 40, Math.min(bounds.y + 100, 650));
  await page.mouse.wheel(0, 5000);
  await expect(heading).toBeInViewport();
  await expect(survey).toHaveAttribute('aria-current', 'step');
  await expect(progress).toBeInViewport({ ratio: 1 });
  expect(await progress.boundingBox()).toEqual(original);

  await location.tap();
  await survey.tap();
  await expect(survey).toHaveAttribute('aria-current', 'step');
  await expect(heading).toBeInViewport();
});

test('el paso 10 no muestra identificación ni firma cuando la captura está deshabilitada', async ({ page }) => {
  test.skip(process.env.VITE_ACTOR_SURVEY_TEST === 'true' || process.env.VITE_ACTOR_SURVEY_PREVIEW === 'true',
    'Se ejecuta solo con el build predeterminado, sin captura ni vista previa.');
  await page.goto('/');
  await page.getByRole('button', { name: 'Registrar punto', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Nueva ficha de inventario' });
  await dialog.getByRole('button', { name: '10. Encuesta del actor', exact: true }).tap();
  const survey = dialog.getByRole('region', { name: 'Encuesta del actor del punto' });
  await expect(survey.getByText(/todavía no está habilitada/i)).toBeVisible();
  await expect(survey.getByText(/plantilla de ejemplo · no vigente/i)).toBeVisible();
  await expect(survey.getByRole('checkbox')).toHaveCount(0);
  await expect(survey.getByLabel('Número de documento')).toHaveCount(0);
  await expect(survey.getByTestId('signature-canvas')).toHaveCount(0);
  await expect(dialog.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '9');
});

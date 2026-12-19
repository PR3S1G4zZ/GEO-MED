import { expect, test } from '@playwright/test';
import { acceptClosingTerms, stubClosingPolicy } from './support/closing';

for (const viewport of [{ width: 390, height: 844 }, { width: 820, height: 1180 }]) {
  test.describe('Firma táctil del cierre ' + viewport.width, () => {
    test.use({ viewport, hasTouch: true, deviceScaleFactor: 2 });

    test('acepta el trazo con el dedo y permite borrarlo', async ({ page, context, browserName }) => {
      test.skip(browserName !== 'chromium', 'El gesto táctil se envía por CDP.');
      await stubClosingPolicy(page);
      await page.goto('/');
      await expect(page.getByRole('button', { name: 'Demo piloto', exact: true })).toHaveCount(0);
      await page.getByRole('button', { name: 'Registrar punto', exact: true }).first().click();
      const form = page.getByRole('dialog', { name: 'Nueva ficha de inventario' });
      const pad = form.getByTestId('signature-canvas');
      await expect(pad).toHaveCount(0);
      await acceptClosingTerms(form);
      await pad.scrollIntoViewIfNeeded();
      const box = (await pad.boundingBox())!;
      const client = await context.newCDPSession(page);
      const at = (x: number, y: number) => [{ x: box.x + x, y: box.y + y, id: 1 }];
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(28, 52) });
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(95, 90) });
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(128, 44) });
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

      await expect(page.getByRole('status').filter({ hasText: 'Trazo capturado' })).toBeVisible();
      await page.getByRole('button', { name: 'Vista previa' }).click();
      await expect(page.getByRole('img', { name: 'Vista previa de firma manuscrita' })).toBeVisible();
      await page.getByRole('button', { name: 'Borrar firma' }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Trazo capturado' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Vista previa' })).toHaveCount(0);
    });
  });
}

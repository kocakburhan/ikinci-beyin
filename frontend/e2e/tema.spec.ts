import { expect, test } from './yardimcilar/fixture';
import { temaSec } from './yardimcilar/arayuz';

test('Ayarlar’dan koyu tema seçilir ve yeniden yüklemede korunur', { tag: '@telefon' }, async ({ page }) => {
  await page.goto('/');
  const govde = page.locator('body');
  await expect(govde).toHaveCSS('background-color', 'rgb(251, 244, 241)');
  await temaSec(page, 'Koyu');
  await expect(page.getByRole('radio', { name: /^Koyu/ })).toBeChecked();
  await expect(govde).toHaveCSS('background-color', 'rgb(30, 23, 25)');
  await expect(govde).toHaveCSS('color', 'rgb(243, 231, 234)');
  await page.reload();
  await expect(govde).toHaveCSS('background-color', 'rgb(30, 23, 25)');
});

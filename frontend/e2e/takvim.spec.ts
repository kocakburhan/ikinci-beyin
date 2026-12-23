import { expect, test } from './yardimcilar/fixture';
import { takvimSaatiniSabitle } from './yardimcilar/genel';

test('hızlı eklenen görev cuma 14:00 bloğunda görünür ve tamamlanır', async ({ page }) => {
  await takvimSaatiniSabitle(page, new Date('2026-12-10T12:00:00+03:00'));
  await page.goto('/takvim');
  await page.getByRole('tab', { name: 'Hafta' }).click();
  await page.getByRole('button', { name: 'Yeni ekle', exact: true }).click();
  const hizli = page.getByRole('dialog', { name: 'Hızlı ekle' });
  await hizli.getByRole('textbox', { name: 'Hızlı ekleme metni' }).fill('cuma 14:00 Okuma 90 dk');
  await hizli.getByRole('button', { name: 'Kaydet', exact: true }).click();

  // Izgaranın gün sütunlarının erişilebilir adı yok.
  const cuma = page.locator('[data-hafta-gun="2026-12-11"]');
  const okuma = cuma.getByRole('button', { name: /Okuma/ });
  await expect(okuma).toBeVisible();
  await expect(okuma).toContainText('14:00');
  await expect(okuma).toContainText('15:30');
  await okuma.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Tamamla', exact: true }).click();
  await page.reload();
  await okuma.click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Yeniden aç' })).toBeVisible();
});

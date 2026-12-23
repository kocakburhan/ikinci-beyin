import { expect, test } from '../yardimcilar/fixture';
import { gorevOlusturApi, takvimSaatiniSabitle, telefonMu } from '../yardimcilar/genel';

test('yazı boyutu büyütülür, yenilemede korunur ve büyükken sürükle-bırak çalışır', { tag: '@telefon' }, async ({
  page,
  request,
}, testInfo) => {
  await page.goto('/ayarlar');
  const grup = page.getByRole('radiogroup', { name: 'Yazı boyutu' });
  await grup.getByRole('radio', { name: 'Çok büyük' }).click();
  await expect(grup.getByRole('radio', { name: 'Çok büyük' })).toHaveAttribute('aria-checked', 'true');
  await expect.poll(() => page.evaluate(() => document.documentElement.style.zoom)).toBe('1.2');

  await page.reload();
  await expect.poll(() => page.evaluate(() => document.documentElement.style.zoom)).toBe('1.2');
  await expect(
    page.getByRole('radiogroup', { name: 'Yazı boyutu' }).getByRole('radio', { name: 'Çok büyük' }),
  ).toHaveAttribute('aria-checked', 'true');

  if (!telefonMu(testInfo)) {
    await gorevOlusturApi(request, { baslik: 'Büyük yazıyla taşınan', gun: '2026-12-10', saat: '10:00', sure: 60 });
    await takvimSaatiniSabitle(page);
    await page.goto('/takvim?gorunum=hafta&tarih=2026-12-10');
    const persembe = page.locator('[data-hafta-gun="2026-12-10"]');
    const cuma = page.locator('[data-hafta-gun="2026-12-11"]');
    const blok = persembe.getByRole('button', { name: /Büyük yazıyla taşınan/ });
    await blok.scrollIntoViewIfNeeded();
    const b = (await blok.boundingBox())!;
    const c = (await cuma.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(c.x + c.width / 2, b.y + b.height / 2, { steps: 10 });
    await page.mouse.up();
    await expect(cuma.getByRole('button', { name: /Büyük yazıyla taşınan/ })).toBeVisible();
  }

  await page.goto('/ayarlar');
  await page.getByRole('radiogroup', { name: 'Yazı boyutu' }).getByRole('radio', { name: 'Normal' }).click();
  await expect.poll(() => page.evaluate(() => document.documentElement.style.zoom)).toBe('');
});

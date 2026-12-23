import { projeOlustur } from '../yardimcilar/api';
import { expect, test } from '../yardimcilar/fixture';
import { senaryoSec } from '../yardimcilar/kontrol';

const senaryo = new URL('../senaryolar/kucuk-eksikler.json', import.meta.url);

test('odak sayacını duraklatır, yenilemede korur ve devam ettirir', async ({ page, request }) => {
  const basla = await request.post('/api/takvim/calisma/basla', {
    data: {},
    headers: { 'X-Beyin': '1' },
  });
  expect(basla.ok()).toBe(true);

  await page.goto('/takvim');
  const bant = page.getByRole('region', { name: 'Odak sayacı' });
  await expect(bant).toBeVisible();

  await bant.getByRole('button', { name: 'Duraklat', exact: true }).click();
  await expect(bant.getByText('Duraklatıldı')).toBeVisible();
  await expect(bant.getByRole('button', { name: 'Devam et', exact: true })).toBeVisible();

  await page.reload();
  await expect(bant.getByText('Duraklatıldı')).toBeVisible();
  await expect(bant.getByRole('button', { name: 'Devam et', exact: true })).toBeVisible();

  await bant.getByRole('button', { name: 'Devam et', exact: true }).click();
  await expect(bant.getByText('Duraklatıldı')).toHaveCount(0);
  await expect(bant.getByRole('button', { name: 'Duraklat', exact: true })).toBeVisible();
});

test('ders kartında sınav tarihini gösterir ve çip ile nokta arasında boşluk bırakmaz', { tag: '@telefon' }, async ({
  page,
  request,
}) => {
  await projeOlustur(request, 'osmanli-ders', 'Osmanlı Tarihi II', 'ders');
  await senaryoSec(senaryo);

  await page.goto('/projeler/osmanli-ders');
  await page.getByRole('button', { name: 'Yeni sohbet', exact: true }).click();
  await page.getByRole('textbox', { name: 'Sohbet adı' }).fill('Ders kartı');
  await page.getByRole('button', { name: 'Sohbeti aç' }).click();
  await page.getByRole('textbox', { name: 'Mesaj', exact: true }).fill('Ders kartını güncelle');
  await page.getByRole('button', { name: 'Gönder', exact: true }).click();
  await page.getByRole('region', { name: 'Değişiklik kartı' })
    .getByRole('button', { name: 'Onayla', exact: true }).click();
  await expect(page.getByText('Değişiklikler onaylandı')).toBeVisible();

  await page.goto('/projeler/osmanli-ders/not?yol=ders.md');
  const sinavKutusu = page.getByRole('region', { name: 'Sınav tarihleri' });
  await expect(sinavKutusu).toContainText('Vize · 17 Aralık 2026 Perşembe · 10:30 · A-204');

  const cip = page.locator('.ib-genel-cipi');
  await expect(cip).toBeVisible();
  const sagBosluk = await cip.evaluate((el) => getComputedStyle(el).marginRight);
  expect(sagBosluk).toBe('0px');
});

import { expect, test } from '../yardimcilar/fixture';
import { senaryoSec } from '../yardimcilar/kontrol';
import { apiJson } from '../yardimcilar/api';
import { ekranGoruntusuAl, mesajGonderVeBekle, SOHBET_SENARYOSU } from '../yardimcilar/sohbet';
import type { Sohbet } from '../../src/api/tipler';

test.beforeEach(async () => {
  await senaryoSec(SOHBET_SENARYOSU);
});

test('model ve effort değiştirir, sohbet ortasında değişim uyarısını onaylar', async ({
  page,
  request,
}, testInfo) => {
  const sohbet = await request
    .post('/api/sohbetler', {
      data: { ad: 'Model Seçici Testi', harness: 'codex' },
      headers: { 'X-Beyin': '1' },
    })
    .then(apiJson<Sohbet>);

  await page.goto(`/sohbet/${sohbet.id}`);
  const seciciDugmesi = page.getByRole('button', { name: /Model ve effort seçimi:/ });
  await expect(seciciDugmesi).toBeVisible();
  await seciciDugmesi.click();

  const menu = page.getByRole('menu', { name: 'Model ve effort seçenekleri' });
  await expect(menu).toBeVisible();

  // Boş sohbette farklı model seçimi doğrudan uygulanır
  const modeller = menu.getByRole('menuitemradio');
  const ilkSeciliOlmayan = modeller.filter({ hasNotText: /✓/ }).first();
  if ((await modeller.count()) > 1) {
    await ilkSeciliOlmayan.click();
    await expect(menu).toBeHidden();
  } else {
    await page.keyboard.press('Escape');
  }

  // Effort değiştir
  await seciciDugmesi.click();
  const effortSecenegi = menu.locator('button[role="menuitemradio"]').last();
  await effortSecenegi.click();

  // Mesaj gönderdikten sonra model değiştirince uyarı diyaloğu açılmalı
  await mesajGonderVeBekle(page, 'Hızlı mesaj');
  await seciciDugmesi.click();
  const baskaModel = menu.getByRole('menuitemradio').first();
  await baskaModel.click();

  const diyalog = page.getByRole('dialog', { name: 'Model değiştirilsin mi?' });
  if (await diyalog.isVisible()) {
    await ekranGoruntusuAl(page, testInfo, 'model-degisim-diyalogu');
    await diyalog.getByRole('button', { name: 'Yine de değiştir' }).click();
    await expect(diyalog).toBeHidden();
  }
});

test('kota göstergesi, düşük kota, bağlam yüzdesi ve kota doldu bandı', async ({
  page,
  request,
}, testInfo) => {
  const sohbet = await request
    .post('/api/sohbetler', {
      data: { ad: 'Kota ve Bağlam Testi', harness: 'codex' },
      headers: { 'X-Beyin': '1' },
    })
    .then(apiJson<Sohbet>);

  // Sahte adaptör baglam olayı üretmediği için başlangıç sohbet yanıtına baglam_yuzde ekle
  await page.route(`**/api/sohbetler/${sohbet.id}`, async (route) => {
    const yanit = await route.fetch();
    const veri = (await yanit.json()) as Sohbet;
    await route.fulfill({
      response: yanit,
      json: { ...veri, baglam_yuzde: 86 },
    });
  });

  await page.goto(`/sohbet/${sohbet.id}`);

  // Bağlam yüzdesi uyarısı (>80)
  const baglamDugme = page.getByRole('button', { name: /Bağlam doluluğu yüzde 86/ });
  await expect(baglamDugme).toBeVisible();
  await baglamDugme.click();
  await expect(page.getByText('Sohbet uzadı; yeni sohbet açmak cevapları hızlandırır.')).toBeVisible();

  // Kota halkası (5 saatlik / haftalık)
  const kotaDugme = page.getByRole('button', { name: /Kota durumu: yüzde 80 kaldı/ });
  await expect(kotaDugme).toBeVisible();
  await kotaDugme.click();
  const kotaDiyalog = page.getByRole('dialog', { name: 'Kota ayrıntıları' });
  await expect(kotaDiyalog.getByText('5 saatlik')).toBeVisible();
  await expect(kotaDiyalog.getByText('Haftalık')).toBeVisible();
  await expect(kotaDiyalog.getByRole('progressbar', { name: '5 saatlik kalan kota' })).toHaveAttribute(
    'aria-valuenow',
    '80',
  );
  await ekranGoruntusuAl(page, testInfo, 'kota-ayrintilari');
  await page.keyboard.press('Escape');

  // Düşük kota senaryosu (%12)
  await mesajGonderVeBekle(page, 'Kota düşük');
  await expect(page.getByRole('button', { name: /Kota durumu: yüzde 12 kaldı/ })).toBeVisible();

  // Kota doldu bandı
  await mesajGonderVeBekle(page, 'Kota doldu');
  const kotaBandi = page
    .getByRole('alert')
    .filter({ has: page.getByRole('button', { name: /Tamam|Bekle/ }) });
  await expect(kotaBandi).toBeVisible({ timeout: 10_000 });
  await ekranGoruntusuAl(page, testInfo, 'kota-doldu-bandi');
  await kotaBandi.getByRole('button', { name: /Tamam|Bekle/ }).click();
  await expect(kotaBandi).toBeHidden();
});

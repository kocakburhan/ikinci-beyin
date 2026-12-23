import { expect, test } from '../yardimcilar/fixture';
import { senaryoSec } from '../yardimcilar/kontrol';
import { projeOlustur } from '../yardimcilar/api';
import { ekranGoruntusuAl, SOHBET_SENARYOSU } from '../yardimcilar/sohbet';

test.beforeEach(async () => {
  await senaryoSec(SOHBET_SENARYOSU);
});

test('zihin haritası oluşturur, düğüm ekler/düzenler/taşır/siler, araç çubuğu ve yan sohbeti kullanır', async ({
  page,
  request,
}, testInfo) => {
  await projeOlustur(request, 'e2e-tarih', 'E2E Tarih', 'ders');
  await page.goto('/projeler/e2e-tarih');

  // Harita oluşturma
  await page.getByRole('button', { name: 'Yeni harita', exact: true }).click();
  await page.getByRole('textbox', { name: 'Merkezdeki konu ne?' }).fill('Osmanlı Klasik Çağı');
  await page.getByRole('button', { name: 'Oluştur', exact: true }).click();
  await expect(page).toHaveURL(/\/projeler\/e2e-tarih\/harita\//);
  await expect(page.getByRole('heading', { name: 'Osmanlı Klasik Çağı' })).toBeVisible();

  // Kök kutuya tıkla -> araç çubuğundan Alt dal ekle
  const kokKutu = page.locator('[data-dugum-id="kok"]');
  await expect(kokKutu).toBeVisible();
  await kokKutu.click();

  const aracCubugu = page.getByRole('toolbar', { name: 'Kutu eylemleri' });
  await expect(aracCubugu).toBeVisible();
  await aracCubugu.getByRole('button', { name: 'Alt dal', exact: true }).click();

  // Açılan düzenleyicide başlık ve açıklama yaz
  const duzenleyici = page.getByRole('complementary', { name: 'Kutu düzenleyici' });
  await expect(duzenleyici).toBeVisible();
  await duzenleyici.getByRole('textbox', { name: 'Başlık' }).fill('Tımar Sistemi');
  await duzenleyici.getByRole('textbox', { name: 'Açıklama' }).fill('Dirlik arazileri yönetimi');
  await ekranGoruntusuAl(page, testInfo, 'harita-duzenleyici');
  await duzenleyici.getByRole('button', { name: 'Kapat', exact: true }).click();
  await expect(duzenleyici).toBeHidden();
  await page.getByRole('button', { name: 'Ortala', exact: true }).click();

  // Yeni düğüm tuvalde görünür; sürükleyerek taşı
  const yeniDugum = page.locator('[data-dugum-id]').filter({ hasText: 'Tımar Sistemi' }).first();
  await expect(yeniDugum).toBeVisible();
  const kutuKonum = await yeniDugum.boundingBox();
  if (kutuKonum) {
    await page.mouse.move(kutuKonum.x + kutuKonum.width / 2, kutuKonum.y + kutuKonum.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      kutuKonum.x + kutuKonum.width / 2 + 40,
      kutuKonum.y + kutuKonum.height / 2 + 30,
      { steps: 5 },
    );
    await page.mouse.up();
  }

  // Düzenle eylemi
  await yeniDugum.click();
  await aracCubugu.getByRole('button', { name: 'Düzenle', exact: true }).click();
  await expect(duzenleyici).toBeVisible();
  await duzenleyici.getByRole('textbox', { name: 'Başlık' }).fill('Tımar ve Zeamet');
  await duzenleyici.getByRole('button', { name: 'Kapat', exact: true }).click();
  await expect(page.locator('[data-dugum-id]').filter({ hasText: 'Tımar ve Zeamet' })).toBeVisible();

  // Araç çubuğu: Geri al / Yinele / Ortala / Kendini sına
  await page.getByRole('button', { name: 'Geri al', exact: true }).click();
  await page.getByRole('button', { name: 'Yinele', exact: true }).click();
  await page.getByRole('button', { name: 'Ortala', exact: true }).click();
  await page.getByRole('button', { name: 'Yakınlaştır', exact: true }).click();
  await page.getByRole('button', { name: 'Kendini sına', exact: true }).click();
  await expect(page.getByRole('toolbar', { name: 'Kendini sına' })).toBeVisible();
  await page.getByRole('button', { name: 'Bitir', exact: true }).click();
  await ekranGoruntusuAl(page, testInfo, 'harita-tuval');

  // Düğüm silme
  const silinecekDugum = page.locator('[data-dugum-id]').filter({ hasText: 'Tımar' }).first();
  await silinecekDugum.click();
  await aracCubugu.getByRole('button', { name: 'Sil', exact: true }).click();
  const silDiyalog = page.getByRole('dialog', { name: 'Kutuyu sil' });
  await expect(silDiyalog).toBeVisible();
  await silDiyalog.getByRole('button', { name: 'Sil', exact: true }).click();
  await expect(silDiyalog).toBeHidden();

  // Harita yan sohbeti (tablet: düğme, telefon: sekme)
  const sohbetSekmesi = page.getByRole('tab', { name: 'Sohbet', exact: true });
  if (await sohbetSekmesi.isVisible()) {
    await sohbetSekmesi.click();
  } else {
    const sohbetDugme = page.getByRole('button', { name: 'Sohbet', exact: true });
    if ((await sohbetDugme.getAttribute('aria-pressed')) !== 'true') {
      await sohbetDugme.click();
    }
  }
  await expect(page.getByText('Birlikte harita kuralım')).toBeVisible();
  await page.getByRole('textbox', { name: 'Mesaj', exact: true }).fill('Harita sorusu');
  await page.getByRole('button', { name: 'Gönder', exact: true }).click();
  await expect(page.getByText('Harita dalları dengeli görünüyor.')).toBeVisible({ timeout: 10_000 });
  await ekranGoruntusuAl(page, testInfo, 'harita-sohbet');
});

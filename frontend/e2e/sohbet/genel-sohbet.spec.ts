import { expect, test } from '../yardimcilar/fixture';
import { senaryoSec } from '../yardimcilar/kontrol';
import { apiJson } from '../yardimcilar/api';
import { ekranGoruntusuAl, mesajGonderVeBekle, SOHBET_SENARYOSU } from '../yardimcilar/sohbet';
import type { Sohbet } from '../../src/api/tipler';

test.beforeEach(async () => {
  await senaryoSec(SOHBET_SENARYOSU);
});

test('genel sohbetler boş durumu, yeni sohbet, akan cevap, çalışma adımları ve yeniden adlandırma', async ({
  page,
}, testInfo) => {
  await page.goto('/sohbetler');
  await expect(page.getByRole('heading', { name: 'Sohbetler', exact: true })).toBeVisible();
  await expect(page.getByText(/Henüz genel sohbet yok/)).toBeVisible();
  await ekranGoruntusuAl(page, testInfo, 'sohbetler-bos');

  await page.getByRole('button', { name: 'Yeni sohbet', exact: true }).click();
  await expect(page).toHaveURL(/\/sohbet\/\d+/);
  await expect(page.getByText('Sohbete başlamaya hazırsın')).toBeVisible();

  // Üst çubuktan yeniden adlandırma
  await page.getByRole('button', { name: /Sohbet adı: Yeni sohbet\. Yeniden adlandır/ }).click();
  const adKutusu = page.getByRole('textbox', { name: 'Sohbet adı' });
  await adKutusu.fill('Arşiv Araştırması');
  await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Arşiv Araştırması' })).toBeVisible();

  // Mesaj gönderme, akan cevap ve çalışma adımları
  await page.getByRole('textbox', { name: 'Mesaj', exact: true }).fill('Osmanlı arşivleri');
  await page.getByRole('button', { name: 'Gönder', exact: true }).click();

  await expect(page.getByText('Osmanlı arşivlerinde', { exact: false })).toBeVisible({
    timeout: 10_000,
  });
  await expect(
    page.getByText('Osmanlı arşivlerinde tahrir defterleri temel kaynaktır.'),
  ).toBeVisible({ timeout: 10_000 });
  // Tur tamamen bitsin (aktifTur yerine MesajBalonu render edilsin)
  await expect(page.getByRole('button', { name: 'Gönder', exact: true })).toBeVisible({
    timeout: 10_000,
  });

  const adimDugmesi = page.getByRole('button', { name: /Çalışma adımları · 2/ });
  await expect(adimDugmesi).toBeVisible();
  await expect(adimDugmesi).toHaveAttribute('aria-expanded', 'false');
  await adimDugmesi.click();
  await expect(adimDugmesi).toHaveAttribute('aria-expanded', 'true');
  const adimListesi = page.getByRole('list', { name: 'Çalışma adımları' });
  await expect(adimListesi.getByText('Arşiv kataloğu taranıyor')).toBeVisible();
  await expect(adimListesi.getByText('Defter tasnifleri inceleniyor')).toBeVisible();
  await ekranGoruntusuAl(page, testInfo, 'genel-sohbet-detay');

  await adimDugmesi.click();
  await expect(adimDugmesi).toHaveAttribute('aria-expanded', 'false');

  // Sohbetler listesine dönüp listeden yeniden adlandırma
  await page.goto('/sohbetler');
  await expect(page.getByText('Arşiv Araştırması')).toBeVisible();
  await page.getByRole('button', { name: 'Arşiv Araştırması adını değiştir' }).click();
  await page.getByRole('textbox', { name: 'Sohbet adı' }).fill('Tahrir Defterleri');
  await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await expect(page.getByText('Tahrir Defterleri')).toBeVisible();
  await ekranGoruntusuAl(page, testInfo, 'sohbetler-liste');
});

test('akan cevabı durdurur ve hata cevabını gösterir', async ({ page, request }) => {
  const sohbet = await request
    .post('/api/sohbetler', {
      data: { ad: 'Durdurma ve Hata Testi', harness: 'codex' },
      headers: { 'X-Beyin': '1' },
    })
    .then(apiJson<Sohbet>);

  await page.goto(`/sohbet/${sohbet.id}`);
  await page.getByRole('textbox', { name: 'Mesaj', exact: true }).fill('Uzun analiz');
  await page.getByRole('button', { name: 'Gönder', exact: true }).click();

  const durdurDugmesi = page.getByRole('button', { name: 'Durdur', exact: true });
  await expect(durdurDugmesi).toBeVisible({ timeout: 10_000 });
  await durdurDugmesi.click();

  await expect(page.getByRole('button', { name: 'Gönder', exact: true })).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.getByText('Sonuç yazılıyor.')).toHaveCount(0);

  // Hata cevabı
  await mesajGonderVeBekle(page, 'Hata üret');
  await expect(page.getByRole('alert').filter({ hasText: 'Örnek model hatası oluştu' })).toBeVisible();
});

test('eski mesajları yükle düğmesi ile önceki sayfayı getirir', async ({ page, request }) => {
  const sohbet = await request
    .post('/api/sohbetler', {
      data: { ad: 'Uzun Geçmiş', harness: 'codex' },
      headers: { 'X-Beyin': '1' },
    })
    .then(apiJson<Sohbet>);

  // SAYFA_BOYUTU = 30; 16 tur = 32 mesaj oluştur.
  for (let i = 1; i <= 16; i += 1) {
    await request
      .post(`/api/sohbetler/${sohbet.id}/mesajlar`, {
        data: { icerik: `Hızlı mesaj ${i}` },
        headers: { 'X-Beyin': '1' },
      })
      .then(apiJson);
    await expect
      .poll(
        async () => {
          const veri = await request
            .get(`/api/sohbetler/${sohbet.id}/mesajlar?limit=50`)
            .then(apiJson<{ mesajlar: unknown[] }>);
          return veri.mesajlar.length;
        },
        { timeout: 10_000, intervals: [50, 100, 200] },
      )
      .toBeGreaterThanOrEqual(i * 2);
  }

  await page.goto(`/sohbet/${sohbet.id}`);
  const eskiDugme = page.getByRole('button', { name: 'Eski mesajları yükle' });
  await expect(eskiDugme).toBeVisible();
  await eskiDugme.dispatchEvent('click');
  await expect(page.getByText('Hızlı mesaj 1', { exact: true })).toBeVisible({ timeout: 10_000 });
});

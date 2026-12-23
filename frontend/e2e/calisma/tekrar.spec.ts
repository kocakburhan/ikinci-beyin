import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { projeOlustur } from '../yardimcilar/api';
import {
  degisikligiOnayla, dersAdi, dersId, ekranGoruntusu, konuDizininiHazirla, senaryo, sohbetAc,
} from '../yardimcilar/calisma';
import { expect, test } from '../yardimcilar/fixture';
import { senaryoSec } from '../yardimcilar/kontrol';

const ilkSoru = 'Tımarlı sipahi sefere kiminle giderdi?';
const ilkCevap = 'Yükümlülüğü oranında yetiştirdiği cebelülerle.';
const ikinciSoru = 'İltizamda vergi toplama hakkını alan kişiye ne denir?';
const ikinciCevap = 'Mültezim.';

const dersDugmesi = (page: Page, ad: string) =>
  page.locator('.tekrar-dersler').getByRole('button', { name: ad, exact: true });
const sayac = (page: Page) => page.locator('.tekrar-durum-sayac');
const dereceler = (page: Page) => page.getByRole('group', { name: 'Derece' });
const geriAlDugmesi = (page: Page) => page.getByRole('button', { name: /^Son değerlendirmeyi geri al|^Geri al$/ });

async function kartlariHazirla(page: Page, request: Parameters<typeof projeOlustur>[0]) {
  await projeOlustur(request, dersId, dersAdi, 'ders');
  await projeOlustur(request, 'e2e-bos-ders', 'Bizans Tarihi', 'ders');
  await senaryoSec(senaryo);
  await sohbetAc(page);
  await degisikligiOnayla(page, 'Tımar ve iltizam kartları ekle');
  // Sunucu sırayı her girişte karıştırır; akış testi için kart kimliğine göre sabitlenir.
  await page.route((url) => url.pathname === '/api/kartlar/sira', async (rota) => {
    const yanit = await rota.fetch();
    const govde = await yanit.json();
    govde.kartlar?.sort((a: { kart_id: string }, b: { kart_id: string }) => a.kart_id.localeCompare(b.kart_id));
    await rota.fulfill({ response: yanit, json: govde });
  });
}

test('ana sayfadan sırayı açar, ders seçer, iki kartı değerlendirir, sonuncuyu geri alır', async ({ page, request }, bilgi) => {
  test.setTimeout(60_000);
  await kartlariHazirla(page, request);
  await konuDizininiHazirla(page);

  await page.goto('/');
  await page.getByRole('link', { name: /2 kart tekrar bekliyor/ }).click();
  await expect(dersDugmesi(page, 'Tüm dersler')).toHaveAttribute('aria-pressed', 'true');
  await expect(sayac(page)).toHaveText(/0\s*\/\s*2 kart/);
  await expect(page.locator('.tekrar-alt')).toContainText('0 tekrar');
  await expect(page.locator('.tekrar-alt')).toContainText('2 yeni');

  await dersDugmesi(page, 'Bizans Tarihi').click();
  await expect(page.getByRole('heading', { name: 'Henüz kart yok' })).toBeVisible();
  await dersDugmesi(page, dersAdi).click();
  await expect(page).toHaveURL(`/tekrar?proje=${dersId}`);
  await expect(page.getByText(ilkSoru)).toBeVisible();
  await expect(page.getByText(ilkCevap)).toHaveCount(0);
  await ekranGoruntusu(page, bilgi, 'tekrar-soru');

  const indirme = page.waitForEvent('download');
  await page.getByRole('link', { name: /Anki’ye aktar/ }).click();
  const anki = await indirme;
  expect(anki.suggestedFilename()).toBe(`${dersId}-kartlar.txt`);
  expect(await readFile(await anki.path(), 'utf-8')).toContain(ikinciSoru);

  await page.getByText(ilkSoru).click();
  await expect(page.getByText(ilkCevap)).toBeVisible();
  await expect(dereceler(page).getByRole('button')).toHaveCount(4);
  await expect(dereceler(page)).not.toContainText(/\d+\s*(dk|sa|gün|ay)\b/);
  await expect(page.getByRole('link', { name: 'Tımar', exact: true })).toHaveAttribute('href', '/ansiklopedi/kavramlar/timar');
  await ekranGoruntusu(page, bilgi, 'tekrar-cevap');

  const ilkTekrar = page.waitForResponse((r) =>
    new URL(r.url()).pathname === `/api/kartlar/${dersId}/7f3a2c/tekrar` && r.request().method() === 'POST');
  await dereceler(page).getByRole('button', { name: /^Unuttum/ }).click();
  const bilemedim = await ilkTekrar;
  expect(bilemedim.status()).toBe(200);
  const ilkGovde = bilemedim.request().postDataJSON();
  expect(ilkGovde).toMatchObject({ derece: 1, beklenen_son_tekrar: null });
  expect(typeof ilkGovde.istek_id).toBe('string');
  expect(await bilemedim.json()).toMatchObject({ yinelenen: false, durum: expect.any(String) });
  await expect(page.getByText(ikinciSoru)).toBeVisible();
  await expect(page.getByText(ikinciCevap)).toHaveCount(0);
  await expect(sayac(page)).toHaveText(/1\s*\/\s*2 kart/);

  // Aynı istek yeniden gönderilirse ikinci kayıt oluşmaz.
  const yineleme = await page.request.post(`/api/kartlar/${dersId}/7f3a2c/tekrar`, {
    data: ilkGovde, headers: { 'X-Beyin': '1' },
  });
  expect(yineleme.status()).toBe(200);
  expect(await yineleme.json()).toMatchObject({ yinelenen: true });

  await page.getByRole('button', { name: /Cevabı göster/ }).click();
  await expect(page.getByText(ikinciCevap)).toBeVisible();
  const ikinciTekrar = page.waitForResponse((r) =>
    new URL(r.url()).pathname === `/api/kartlar/${dersId}/9c0d11/tekrar` && r.request().method() === 'POST');
  await dereceler(page).getByRole('button', { name: /^İyi/ }).click();
  expect((await ikinciTekrar).request().postDataJSON()).toMatchObject({ derece: 3 });
  await expect(page.getByRole('heading', { name: 'Oturum tamamlandı' })).toBeVisible();
  await expect(sayac(page)).toHaveText(/2\s*\/\s*2 kart/);
  await ekranGoruntusu(page, bilgi, 'tekrar-tamamlandi');

  const geri = geriAlDugmesi(page);
  await expect(geri).toHaveAccessibleName(new RegExp(`İltizamda.*\\(${dersAdi}\\)`));
  await geri.click();
  await expect(page.getByText(ikinciSoru)).toBeVisible();
  await expect(page.getByText(ikinciCevap)).toBeVisible();
  await page.reload();
  await expect(page.getByText(ikinciSoru)).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('link', { name: /1 kart tekrar bekliyor/ })).toBeVisible();
});

test('ana sayfada ve tekrar ekranında kart bulunmadığını gösterir; geri alma kapalıdır', async ({ page }, bilgi) => {
  await page.goto('/');
  const kart = page.getByRole('link', { name: /Bugün tekrar edilecek kart yok/ });
  await expect(kart).toBeVisible();
  await ekranGoruntusu(page, bilgi, 'ana-sayfa-bos');
  await kart.click();
  await expect(page.getByRole('heading', { name: 'Henüz kart yok' })).toBeVisible();
  await expect(geriAlDugmesi(page)).toBeDisabled();
  await ekranGoruntusu(page, bilgi, 'tekrar-bos');
});

test('kart sırası isteği başarısız olunca tamamlanma yerine hata gösterir ve yeniden yükler', async ({ page }, bilgi) => {
  const siraAdresi = (url: URL) => url.pathname === '/api/kartlar/sira';
  await page.route(siraAdresi, (rota) => rota.abort());
  await page.goto('/tekrar');
  await expect(page.getByRole('heading', { name: 'Kartlar yüklenemedi' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Oturum tamamlandı' })).toHaveCount(0);
  await ekranGoruntusu(page, bilgi, 'tekrar-yukleme-hatasi');
  await page.unroute(siraAdresi);
  await page.getByRole('button', { name: 'Yeniden dene' }).click();
  await expect(page.getByRole('heading', { name: 'Henüz kart yok' })).toBeVisible();
});

test('başka dersin son değerlendirmesi seçili derste geri alınamaz; ders değişmez', async ({ page, request }, bilgi) => {
  await kartlariHazirla(page, request);

  await page.goto(`/tekrar?proje=${dersId}`);
  await expect(page.getByText(ilkSoru)).toBeVisible();
  await page.getByRole('button', { name: /Cevabı göster/ }).click();
  await dereceler(page).getByRole('button', { name: /^İyi/ }).click();
  await expect(page.getByText(ikinciSoru)).toBeVisible();

  await dersDugmesi(page, 'Bizans Tarihi').click();
  await expect(page.getByRole('heading', { name: 'Henüz kart yok' })).toBeVisible();
  await expect(geriAlDugmesi(page)).toBeDisabled();
  await expect(dersDugmesi(page, 'Bizans Tarihi')).toHaveAttribute('aria-pressed', 'true');
  await ekranGoruntusu(page, bilgi, 'tekrar-dersler-arasi-geri-alma');

  await dersDugmesi(page, dersAdi).click();
  const geri = geriAlDugmesi(page);
  await expect(geri).toBeEnabled();
  await geri.click();
  await expect(page.getByText(ilkCevap)).toBeVisible();
  await expect(page).toHaveURL(`/tekrar?proje=${dersId}`);
});

test('istatistikler gerçek kayıtlardan gelir; alıştırma programı değiştirmez', async ({ page, request }, bilgi) => {
  await kartlariHazirla(page, request);
  await page.goto(`/tekrar?proje=${dersId}`);
  await page.getByRole('button', { name: /Cevabı göster/ }).click();
  await dereceler(page).getByRole('button', { name: /^Zor/ }).click();
  await expect(page.getByText(ikinciSoru)).toBeVisible();

  await page.getByRole('tab', { name: /İstatistikler/ }).click();
  // Aynı gün yapılan ilk değerlendirme gecikmeli gözlem değildir: eğri boş, son 7 gün dolu.
  await expect(page.getByText(/Henüz eğri için yeterli veri yok/)).toBeVisible();
  await expect(page.locator('.tekrar-hafta-ozet')).toHaveText('1 kart çalışıldı');
  await ekranGoruntusu(page, bilgi, 'tekrar-istatistik');
  await page.getByRole('tab', { name: /Çalış/ }).click();

  await page.getByRole('button', { name: /Son kart/ }).click();
  await page.getByRole('button', { name: 'Bu kartı şimdi çalış' }).click();
  await expect(page.getByText('Program değişmez')).toBeVisible();
  let planliKayit = 0;
  page.on('request', (r) => {
    if (r.method() === 'POST' && new URL(r.url()).pathname.endsWith('/tekrar')) planliKayit += 1;
  });
  await page.getByText(ilkSoru).click();
  await dereceler(page).getByRole('button', { name: /^Kolay/ }).click();
  await expect(page.getByRole('heading', { name: 'Alıştırma tamam' })).toBeVisible();
  expect(planliKayit).toBe(0);
  await page.getByRole('button', { name: /Oturuma dön/ }).click();
  await expect(page.getByText(ikinciSoru)).toBeVisible();
});

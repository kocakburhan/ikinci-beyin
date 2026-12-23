import type { Page } from '@playwright/test';
import { expect, test } from '../yardimcilar/fixture';
import { projeOlustur } from '../yardimcilar/api';
import { kontrol } from '../yardimcilar/kontrol';
import { ekranGoruntusu, htmlBelgesi, yazmaYaniti } from '../yardimcilar/kaynak';

test.describe.configure({ timeout: 60_000 });
const yakalama = 'Saray masraf defterinde kâğıt ve mürekkep giderleri bulunuyor.';

async function metinYakala(page: Page) {
  const hizli = page.getByRole('form', { name: 'Hızlı yakalama' });
  await hizli.getByRole('textbox').fill(yakalama);
  const yanit = await yazmaYaniti(page, '/api/gelen-kutusu', () =>
    hizli.getByRole('button', { name: 'Gönder', exact: true }).click());
  expect(yanit.status()).toBe(202);
  await page.getByRole('button', { name: /^Saray masraf defterinde/ }).click();
  return page.getByLabel('Yakalama ayrıntısı');
}

test('yakalamayı ekler, projeye bağlar ve kaynağa dönüştürür', async ({ page, request }, bilgi) => {
  await projeOlustur(request, 'arsiv', 'Arşiv araştırması');
  await page.goto('/gelen');
  await expect(page.getByRole('heading', { name: 'Gelen kutun boş' })).toBeVisible();
  await ekranGoruntusu(page, bilgi, 'gelen-bos');

  const ayrinti = await metinYakala(page);
  await expect(ayrinti.getByRole('region', { name: 'İçerik önizlemesi' })).toContainText(yakalama);
  await ayrinti.getByRole('combobox', { name: 'Proje', exact: true }).selectOption('arsiv');
  await ayrinti.getByRole('button', { name: 'Projeye bağla' }).click();
  await expect(ayrinti.getByRole('button', { name: 'Projeye bağla' })).toBeDisabled();
  await ekranGoruntusu(page, bilgi, 'gelen-yakalama-ayrintisi');

  const yanit = await yazmaYaniti(page, /\/api\/gelen-kutusu\/[^/]+\/kaynaga-donustur$/, () =>
    ayrinti.getByRole('button', { name: 'Kaynağa dönüştür' }).click());
  expect(yanit.status()).toBe(202);
  await expect(page.getByRole('tab', { name: 'İşlenenler' })).toHaveAttribute('aria-selected', 'true');
  await expect(ayrinti.getByText('İşlendi', { exact: true })).toBeVisible();
  await kontrol('isleri-calistir');
  await page.getByRole('tab', { name: 'Bekleyenler' }).click();
  await expect(page.getByRole('heading', { name: 'Gelen kutun boş' })).toBeVisible();
  await page.goto('/kutuphane');
  await page.getByRole('combobox', { name: 'Projeye göre süz' }).selectOption('arsiv');
  await expect(page.getByRole('button', { name: /^Paylaşılan metin/ })).toBeVisible();
});

test('yakalamayı reddeder, geri alır ve telefonda bekleyen rozetini görür', { tag: '@telefon' }, async ({ page }, bilgi) => {
  await page.goto('/gelen');
  const ayrinti = await metinYakala(page);
  await ayrinti.getByRole('button', { name: 'Reddet', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Reddedilenler' })).toHaveAttribute('aria-selected', 'true');
  await expect(ayrinti.getByText('Reddedildi', { exact: true })).toBeVisible();
  await ayrinti.getByRole('button', { name: 'Geri al', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Bekleyenler' })).toHaveAttribute('aria-selected', 'true');
  await expect(ayrinti.getByRole('button', { name: 'Reddet', exact: true })).toBeVisible();

  await page.reload();
  const dahaFazla = page.getByRole('button', { name: /^Daha fazla/ });
  if (bilgi.project.name === 'telefon') {
    await expect(dahaFazla).toHaveAccessibleName('Daha fazla, 1 bekleyen');
    await dahaFazla.click();
    const menu = page.getByRole('region', { name: 'Diğer sayfalar' });
    await expect(menu.getByRole('link', { name: /^Gelen/ }).getByLabel('1 bekleyen')).toHaveText('1');
  } else {
    await expect(page.getByRole('navigation', { name: 'Ana menü' }).getByRole('link', { name: 'Gelen' })).toBeVisible();
  }
  await ekranGoruntusu(page, bilgi, 'gelen-menu');
});

test('bekleyen rozeti aynı sayfada yakalama eklenince yenilenir', { tag: '@telefon' }, async ({ page }, bilgi) => {
  await page.goto('/gelen');
  await expect(page.getByRole('heading', { name: 'Gelen kutun boş' })).toBeVisible();
  await metinYakala(page);
  await ekranGoruntusu(page, bilgi, 'gelen-rozet');
  if (bilgi.project.name === 'telefon') {
    await expect(page.getByRole('button', { name: /^Daha fazla/ }))
      .toHaveAccessibleName('Daha fazla, 1 bekleyen');
  } else {
    await expect(
      page.getByRole('navigation', { name: 'Ana menü' }).getByRole('link', { name: /Gelen/ }).getByLabel('1 bekleyen'),
    ).toBeVisible();
  }
});

test('yakalamayı kalıcı siler', async ({ page }, bilgi) => {
  await page.goto('/gelen');
  const ayrinti = await metinYakala(page);
  await ekranGoruntusu(page, bilgi, 'gelen-silme-eksik');
  // Reddet işlemi kaydı başka bir sekmeye taşır. Kalıcı silme arayüzü ve API yolu eksik.
  test.fixme();
  await ayrinti.getByRole('button', { name: /sil/i }).click();
  await expect(page.getByRole('heading', { name: 'Gelen kutun boş' })).toBeVisible();
});

test('paylaşılan dosyayı projeye ekler ve tüketilmiş paylaşımın hata durumunu görür', async ({ page, request }, bilgi) => {
  await projeOlustur(request, 'arsiv', 'Arşiv araştırması');
  await page.goto('/paylas');
  await expect(page.getByRole('alert')).toHaveText('Paylaşılan içerik bulunamadı veya süresi doldu.');
  await ekranGoruntusu(page, bilgi, 'paylasim-bulunamadi');

  const belge = htmlBelgesi('Saray masraf defteri', yakalama, 'masraf-defteri.html');
  // Vite E2E koşusu servis çalışanını kurmaz. Paylaşımın tarayıcıya bırakacağı gerçek kayıt hazırlanır.
  await page.evaluate(async ({ ad, tur, icerik }) => {
    const depo = await caches.open('beyin-paylas-v1');
    const kimlik = 'arsiv-paylasimi';
    const anahtar = `/__paylas/${kimlik}/dosya/0`;
    const dosya = new Blob([icerik], { type: tur });
    await depo.put(anahtar, new Response(dosya));
    await depo.put(`/__paylas/${kimlik}/meta`, new Response(JSON.stringify({
      kimlik, olusturuldu: Date.now(), baslik: 'Arşivden paylaşılan belge',
      dosyalar: [{ anahtar, ad, tur, boyut: dosya.size }],
    })));
  }, { ad: belge.name, tur: belge.mimeType, icerik: belge.buffer.toString('utf8') });
  const adres = '/paylas?gelen=arsiv-paylasimi';
  await page.goto(adres);
  await expect(page.getByText('Arşivden paylaşılan belge')).toBeVisible();
  await expect(page.getByText(belge.name, { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: /Proje/ }).selectOption('arsiv');
  await ekranGoruntusu(page, bilgi, 'paylasim-onizleme');
  const yanit = await yazmaYaniti(page, '/api/kaynaklar/yukle', () =>
    page.getByRole('button', { name: 'Kütüphaneye ekle' }).click());
  expect(yanit.status()).toBe(202);
  // Dosya paylaşımı yüklemeyi izlemek için Gelen > Yüklemeler'e götürür.
  await expect(page).toHaveURL(/\/gelen\?sekme=yuklemeler$/);
  await kontrol('isleri-calistir');
  await page.goto('/kutuphane');
  // Satır proje adını göstermez; projeye bağlandığı proje süzgeciyle doğrulanır.
  await page.getByRole('combobox', { name: 'Projeye göre süz' }).selectOption('arsiv');
  await expect(page.getByRole('button', { name: /^Saray masraf defteri/ })).toBeVisible();
  await page.goto(adres);
  await expect(page.getByRole('alert')).toHaveText('Paylaşılan içerik bulunamadı veya süresi doldu.');
  await page.getByRole('button', { name: 'Kütüphaneye git' }).click();
  await expect(page).toHaveURL(/\/kutuphane$/);
});

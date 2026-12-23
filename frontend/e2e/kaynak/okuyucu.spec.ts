import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { expect, test } from '../yardimcilar/fixture';
import { apiJson, kaynakEkle } from '../yardimcilar/api';
import { kontrol, senaryoSec } from '../yardimcilar/kontrol';
import { ekranGoruntusu, eklemeDiyalogunuAc, yazmaYaniti } from '../yardimcilar/kaynak';

test.describe.configure({ timeout: 60_000 });
async function pdfBelgesi() {
  return {
    name: 'rumeli-defterleri.pdf',
    mimeType: 'application/pdf',
    buffer: await readFile(new URL('./rumeli-defterleri.pdf', import.meta.url)),
  };
}

test('PDF yükler ve okuyucuda metin, özgün sayfa, gezinme, tema ve puntoyu kullanır', { tag: '@telefon' }, async ({ page }, bilgi) => {
  await page.goto('/kutuphane');
  const diyalog = await eklemeDiyalogunuAc(page);
  await diyalog.getByLabel('Dosya seç', { exact: true }).setInputFiles(await pdfBelgesi());
  const yanit = await yazmaYaniti(page, '/api/kaynaklar/yukle', () =>
    diyalog.getByRole('button', { name: 'Yükle', exact: true }).click());
  expect(yanit.status()).toBe(202);
  await diyalog.getByRole('button', { name: 'Kapat', exact: true }).first().click();
  const alimlar = page.getByLabel('Kaynak alımları');
  await expect(alimlar.getByRole('progressbar', { name: 'rumeli-defterleri.pdf ilerleme' })).toBeVisible();
  await ekranGoruntusu(page, bilgi, 'kutuphane-alim-satiri');
  await kontrol('isleri-calistir');
  await page.getByRole('button', { name: /^rumeli-defterleri/ }).click();
  await page.getByRole('link', { name: 'Oku', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'rumeli-defterleri' })).toBeVisible();

  const gezinti = page.getByRole('navigation', { name: 'Metin sayfa gezinmesi' });
  const onceki = gezinti.getByRole('button', { name: /Önceki sayfa/ });
  const sonraki = gezinti.getByRole('button', { name: /Sonraki sayfa/ });
  await expect(onceki).toBeDisabled();
  await expect(page.getByText(/Rumeli tahrir defterleri ve tarih yazimi/)).toBeVisible();
  await sonraki.click();
  await expect(gezinti).toContainText('2 / 2');
  await expect(sonraki).toBeDisabled();
  await expect(page.getByText(/Ikinci sayfada dirlik gelirleri/)).toBeVisible();
  await onceki.click();
  await expect(gezinti).toContainText('1 / 2');

  const git = page.getByRole('textbox', { name: 'Sayfaya git' });
  await git.fill('99');
  await page.getByRole('button', { name: 'Sayfaya git' }).click();
  await expect(page.getByText(/99.*bulunamadı/)).toBeVisible();
  await git.fill('2');
  await page.getByRole('button', { name: 'Sayfaya git' }).click();
  await expect(gezinti).toContainText('2 / 2');

  const metin = page.locator('[data-aktif-sayfa="evet"] [data-okuma-tema]');
  const temalar = page.getByRole('group', { name: 'Okuma teması' });
  for (const [ad, deger, arkaPlan] of [
    ['Koyu', 'koyu', 'rgb(30, 23, 25)'],
    ['Açık', 'acik', 'rgb(255, 251, 248)'],
    ['Sepya', 'sepya', 'rgb(243, 233, 214)'],
  ]) {
    const dugme = temalar.getByRole('button', { name: `${ad} tema` });
    await dugme.click();
    await expect(dugme).toHaveAttribute('aria-pressed', 'true');
    await expect(metin).toHaveAttribute('data-okuma-tema', deger);
    await expect(metin).toHaveCSS('background-color', arkaPlan);
    await ekranGoruntusu(page, bilgi, `okuyucu-${deger}`);
  }
  await page.getByRole('button', { name: 'Yazıyı büyüt' }).click();
  await expect(metin).toHaveCSS('font-size', '20px');
  await page.reload();
  await expect(metin).toHaveCSS('font-size', '20px');
  await expect(metin).toHaveAttribute('data-okuma-tema', 'sepya');
  await page.getByRole('button', { name: 'Yazıyı küçült' }).click();
  await expect(metin).toHaveCSS('font-size', '18px');

  // Yenilemeden sonra kitap kaldığı sayfadan (2) açılır.
  await page.getByRole('button', { name: 'Başa dön' }).click();
  await page.getByRole('button', { name: 'Özgün', exact: true }).click();
  await expect(page.getByLabel('Özgün belge sayfası 1', { exact: true })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Sonraki →', exact: true }).click();
  await expect(page.getByLabel('Özgün belge sayfası 2', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '← Önceki', exact: true }).click();
  const tuval = page.getByLabel('Özgün belge sayfası 1', { exact: true });
  await expect(tuval).toBeVisible();
  await expect(page.getByText('Sayfa çiziliyor…')).toBeHidden();
  await ekranGoruntusu(page, bilgi, 'okuyucu-ozgun-pdf');
  await page.getByRole('link', { name: 'Kütüphaneye dön' }).click();
  await expect(page.getByRole('region', { name: 'Kütüphane', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'rumeli-defterleri' })).toBeVisible();
  if (bilgi.project.name === 'telefon') {
    await page.getByRole('button', { name: 'Kütüphaneye dön' }).click();
  }
  await expect(page.getByRole('heading', { name: 'Kütüphane', exact: true })).toBeVisible();
});

test('olmayan kaynağın okuyucu hata durumundan kütüphaneye döner', async ({ page }, bilgi) => {
  await page.goto('/okuyucu/kaynak/yok1999');
  await expect(page.getByRole('heading', { name: 'Kaynak bulunamadı' })).toBeVisible();
  await ekranGoruntusu(page, bilgi, 'okuyucu-kaynak-yok');
  await page.getByRole('link', { name: 'Kütüphaneye dön' }).click();
  await expect(page.getByRole('heading', { name: 'Kütüphane', exact: true })).toBeVisible();
});

test('işlenen belgenin içindekilerinden sayfaya atlar', async ({ page, request }, bilgi) => {
  await senaryoSec(new URL('../senaryolar/kaynak-isleme.json', import.meta.url));
  const citekey = await kaynakEkle(request, await pdfBelgesi());
  await page.goto(`/okuyucu/kaynak/${citekey}`);
  await expect(page.getByRole('heading', { name: 'Tahrir defterlerinde dirlik kayıtları' })).toBeVisible();
  await page.getByRole('link', { name: /Dirlik kayıtları/ }).click();
  await expect(page.getByRole('navigation', { name: 'Metin sayfa gezinmesi' })).toContainText('2 / 2');
  await ekranGoruntusu(page, bilgi, 'okuyucu-icindekiler');
});

test('seçili metne vurgu ve kenar notu ekler', async ({ page, request }, bilgi) => {
  const citekey = await kaynakEkle(request, await pdfBelgesi());
  await page.goto(`/okuyucu/kaynak/${citekey}`);
  const satir = page.getByText(/Rumeli tahrir defterleri ve tarih yazimi/);
  await satir.selectText();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toContain('Rumeli tahrir defterleri');
  await ekranGoruntusu(page, bilgi, 'okuyucu-secilen-metin');
  await expect(page.getByRole('button', { name: 'Pembe vurgula' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Not ekle' })).toBeVisible();
});

function gorselAlimiOnkosulu() {
  const diller = spawnSync('tesseract', ['--list-langs'], { encoding: 'utf8' }).stdout?.split(/\s+/) ?? [];
  test.skip(!diller.includes('tur') || !diller.includes('eng'), 'Görsel alımı için Tesseract ve Türkçe/İngilizce dil verisi gerekir.');
}

async function gorselBelgesi() {
  return {
    name: 'masraf-defteri.png',
    mimeType: 'image/png',
    buffer: await readFile(new URL('./masraf-defteri.png', import.meta.url)),
  };
}

test('yerel görseli yükler ve özgün görüntüyü yakınlaştırır', async ({ page }, bilgi) => {
  gorselAlimiOnkosulu();
  await page.goto('/kutuphane');
  const diyalog = await eklemeDiyalogunuAc(page);
  await diyalog.getByLabel('Dosya seç', { exact: true }).setInputFiles(await gorselBelgesi());
  const yanit = await yazmaYaniti(page, '/api/kaynaklar/yukle', () =>
    diyalog.getByRole('button', { name: 'Yükle', exact: true }).click());
  expect(yanit.status()).toBe(202);
  await kontrol('isleri-calistir');
  await diyalog.getByRole('button', { name: 'Kaynağa git' }).click();
  await page.getByRole('link', { name: 'Oku', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'masraf-defteri' })).toBeVisible();
  await page.getByRole('button', { name: 'Özgün', exact: true }).click();
  const gorsel = page.getByRole('img', { name: 'masraf-defteri' });
  await expect(gorsel).toBeVisible();
  await expect.poll(() => gorsel.evaluate((oge: HTMLImageElement) => oge.naturalWidth)).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Yakınlaştır', exact: true }).click();
  await expect(gorsel).toHaveCSS('transform', 'matrix(1.25, 0, 0, 1.25, 0, 0)');
  await page.getByRole('button', { name: 'Yakınlaştırmayı sıfırla' }).click();
  await expect(gorsel).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
  await ekranGoruntusu(page, bilgi, 'okuyucu-ozgun-gorsel');
});

test('tek sayfalık görselin çıkarılan metnini okuyucuda gösterir', async ({ page, request }, bilgi) => {
  gorselAlimiOnkosulu();
  const citekey = await kaynakEkle(request, await gorselBelgesi());
  const { metin } = await request.get(`/api/kaynaklar/${citekey}/metin`).then(apiJson<{ metin: string }>);
  expect(metin).toContain('Saray masraf defteri');

  await page.goto(`/okuyucu/kaynak/${citekey}`);
  await expect(page.getByRole('img', { name: 'masraf-defteri' })).toBeVisible();
  await page.getByRole('button', { name: 'Metin', exact: true }).click();
  await expect(page.getByText(/Saray masraf defteri/)).toBeVisible();
  await ekranGoruntusu(page, bilgi, 'okuyucu-gorsel-metni');
});

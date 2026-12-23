import type { Page } from '@playwright/test';
import { projeOlustur } from '../yardimcilar/api';
import {
  degisikligiOnayla, dersAdi, dersId, ekranGoruntusu, konuDizininiHazirla, projeAdresi, senaryo,
  sinavAdresi, sinavIsiniCalistir, sohbetAc,
} from '../yardimcilar/calisma';
import { expect, test } from '../yardimcilar/fixture';
import { senaryoSec } from '../yardimcilar/kontrol';

const deneme = 'deneme-2026-12-10';
const denemeApi = `/api/sinavlar/${dersId}/${deneme}`;
const denemeBasligi = 'Deneme sınavı · Vize';
const cevap = 'Sipahi, tahsis edilen vergi geliri karşılığında sefere katılır.';

function denemeDiyalogu(page: Page) {
  return page.getByRole('dialog', { name: 'Yeni deneme sınavı' });
}

async function denemeDiyalogunuAc(page: Page) {
  await page.getByRole('button', { name: 'Yeni deneme sınavı', exact: true }).first().click();
  await expect(denemeDiyalogu(page)).toBeVisible();
}

async function denemeyiHazirla(page: Page) {
  await sinavIsiniCalistir(page, '/api/sinavlar/deneme',
    () => denemeDiyalogu(page).getByRole('button', { name: 'Sınavı hazırla' }).click());
}

test.beforeEach(async ({ request }) => {
  await projeOlustur(request, dersId, dersAdi, 'ders');
  await senaryoSec(senaryo);
});

test('denemeyi hazırlar, taslağı düzenler ve değerlendirilen cevaplardan kart üretir', async ({ page }, bilgi) => {
  test.setTimeout(120_000);
  await sohbetAc(page);
  await degisikligiOnayla(page, 'Ders bağlamını kaydet');
  await konuDizininiHazirla(page);
  await page.goto(projeAdresi);
  await page.getByRole('link', { name: 'Sınav modu' }).first().click();
  await expect(page.getByText('Bu derste henüz sınav yok')).toBeVisible();
  await expect(page.getByText(/^Henüz zayıf konu yok/)).toBeVisible();
  await ekranGoruntusu(page, bilgi, 'sinav-listesi-bos');

  await denemeDiyalogunuAc(page);
  await denemeDiyalogu(page).getByRole('button', { name: 'Vazgeç' }).click();
  await expect(denemeDiyalogu(page)).toBeHidden();
  await expect(page.getByText('Bu derste henüz sınav yok')).toBeVisible();
  await denemeDiyalogunuAc(page);
  await denemeDiyalogu(page).getByRole('combobox', { name: 'Hangi sınav?' }).selectOption('vize');
  await denemeDiyalogu(page).getByRole('spinbutton', { name: 'Soru sayısı' }).fill('2');
  await denemeDiyalogu(page).getByRole('spinbutton', { name: 'Süre (dakika)' }).fill('45');
  await denemeDiyalogu(page).getByRole('textbox', { name: 'İsteğe bağlı not' }).fill('Tımar ve iltizamı karşılaştır.');
  await ekranGoruntusu(page, bilgi, 'deneme-formu');
  await denemeyiHazirla(page);

  const sinav = page.getByRole('link', { name: new RegExp(denemeBasligi) });
  await expect(sinav).toContainText('2 soru');
  await expect(sinav).toContainText('45 dk');
  await expect(sinav).toContainText('Hazır');
  await ekranGoruntusu(page, bilgi, 'sinav-listesi-hazir');
  await sinav.click();
  await expect(page).toHaveURL(`${sinavAdresi}/${deneme}`);
  await expect(page.getByRole('button', { name: 'Sınavı başlat' })).toBeVisible();
  await ekranGoruntusu(page, bilgi, 'deneme-hazir');
  await page.getByRole('button', { name: 'Sınavı başlat' }).click();

  const taslak = page.getByRole('textbox', { name: 'Cevabın' });
  const kaydedildi = page.getByText('Kaydedildi', { exact: true });
  await taslak.fill('Sipahi sefere katılır.');
  await expect(kaydedildi).toBeVisible();
  const duzenleme = page.waitForResponse((r) =>
    new URL(r.url()).pathname === `${denemeApi}/cevaplar/1` &&
    r.request().method() === 'PUT' && r.request().postDataJSON().metin === cevap);
  await taslak.fill(cevap);
  expect((await duzenleme).status()).toBe(200);
  await expect(kaydedildi).toBeVisible();
  await page.getByRole('link', { name: 'Sınavdan çık' }).click();
  await expect(sinav).toContainText('Devam ediyor');
  await sinav.click();
  await expect(taslak).toHaveValue(cevap);
  await ekranGoruntusu(page, bilgi, 'yazili-cevap');

  const gonder = page.getByRole('button', { name: 'Cevaplarımı gönder' });
  const onay = page.getByRole('dialog', { name: 'Cevaplarını göndermek istiyor musun?' });
  await gonder.click();
  await expect(onay).toContainText('1 soru boş bırakıldı');
  await onay.getByRole('button', { name: 'Vazgeç' }).click();
  await expect(onay).toBeHidden();
  await expect(taslak).toHaveValue(cevap);

  await page.getByRole('button', { name: 'Sonraki' }).click();
  const sik = page.getByRole('radio', { name: 'A İltizam' });
  await sik.click();
  await expect(sik).toHaveAttribute('aria-checked', 'true');
  await expect(kaydedildi).toBeVisible();
  await ekranGoruntusu(page, bilgi, 'secenekli-soru');
  await page.getByRole('button', { name: 'Önceki' }).click();
  await expect(taslak).toHaveValue(cevap);
  await page.getByRole('button', { name: 'Soru 2 (yanıtlandı)', exact: true }).click();
  await expect(sik).toHaveAttribute('aria-checked', 'true');

  await gonder.click();
  await expect(onay).toContainText('Tüm sorular yanıtlandı (2/2)');
  await ekranGoruntusu(page, bilgi, 'cevap-onayi');
  await sinavIsiniCalistir(page, `${denemeApi}/gonder`, async () => {
    await onay.getByRole('button', { name: 'Evet, gönder' }).click();
    await expect(page.getByRole('heading', { name: 'Sınavın değerlendiriliyor…' })).toBeVisible();
    await ekranGoruntusu(page, bilgi, 'degerlendiriliyor');
  });

  await expect(page.getByRole('heading', { name: 'Değerlendirme özeti' })).toBeVisible();
  await expect(page.getByText('Değerlendirildi · 70/100', { exact: true })).toBeVisible();
  await expect(page.getByText(cevap, { exact: true })).toBeVisible();
  await expect(page.getByText(/Güçlü: Vergi geliri ile askerî hizmeti ilişkilendirdin/)).toBeVisible();
  await expect(page.getByText(/Eksik: Cebelü yetiştirme yükümlülüğünü de belirtmelisin/)).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Doğruluk ölçütü' })).toHaveAttribute('aria-valuenow', '20');
  await expect(page.getByText('Doğru şık: A')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Konu sonuçları' })).toBeVisible();
  await expect(page.getByText('%40', { exact: true })).toBeVisible();
  await expect(page.getByText('%100', { exact: true })).toBeVisible();

  const ornegiGor = page.getByRole('button', { name: 'Örnek cevabı gör' }).first();
  await ornegiGor.click();
  await expect(page.getByText('Sipahi sefere katılır ve gelirine göre cebelü yetiştirir.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Örnek cevabı gizle' }).click();
  await expect(ornegiGor).toHaveAttribute('aria-expanded', 'false');
  await ekranGoruntusu(page, bilgi, 'degerlendirme');

  await sinavIsiniCalistir(page, `${denemeApi}/kartlara-cevir`,
    () => page.getByRole('button', { name: 'Eksikleri karta çevir' }).click());
  await expect(page.getByText('Kartlar eklendi')).toBeVisible();
  await page.getByRole('link', { name: 'Tekrara git' }).click();
  await expect(page).toHaveURL(`/tekrar?proje=${dersId}`);
  await expect(page.getByText('Tımarlı sipahi sefere kiminle giderdi?')).toBeVisible();

  await page.goto(sinavAdresi);
  const zayif = page.getByRole('region', { name: 'Zayıf konular' });
  await expect(zayif.getByRole('progressbar', { name: 'Tımar başarı oranı' }))
    .toHaveAttribute('aria-valuenow', '40');
  await expect(zayif.getByText('İltizam', { exact: true })).toHaveCount(0);
  await ekranGoruntusu(page, bilgi, 'sinav-listesi-sonuc');

  await page.goto('/');
  const zayifKarti = page.getByRole('link', { name: /Zayıf konu Tımar · %40/ });
  await expect(zayifKarti).toBeVisible();
  await expect(page.getByRole('link', { name: /2 kart tekrar bekliyor/ })).toBeVisible();
  await ekranGoruntusu(page, bilgi, 'ana-sayfa-calisma');
  await zayifKarti.click();
  await expect(page).toHaveURL('/ansiklopedi/kavramlar/timar');
  await expect(page.getByRole('heading', { name: 'Tımar', exact: true })).toBeVisible();
  await ekranGoruntusu(page, bilgi, 'zayif-konu-ansiklopedi');
});

test('çıkmış sınavı açar ve örnek cevabı gösterip gizler', async ({ page }, bilgi) => {
  await sohbetAc(page);
  await degisikligiOnayla(page, 'Ders bağlamını kaydet');
  await degisikligiOnayla(page, 'Geçmiş sınavı arşivle');
  await page.goto(sinavAdresi);
  await page.getByRole('link', { name: /Çıkmış sınav · Vize/ }).click();
  await expect(page).toHaveURL(`${sinavAdresi}/cikmis-2025-vize`);
  await expect(page.getByRole('note')).toContainText('Çıkmış sınav soruları yalnızca okunur.');
  await expect(page.getByRole('button', { name: 'Sınavı başlat' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Örnek cevabı gör' }).click();
  const ornek = page.getByText('Dirlik sahibine vergi geliri tahsis edilirdi.', { exact: false });
  await expect(ornek).toBeVisible();
  await ekranGoruntusu(page, bilgi, 'cikmis-sinav');
  await page.getByRole('button', { name: 'Örnek cevabı gizle' }).click();
  await expect(ornek).toHaveCount(0);
});

test('modelin hazırlama hatasını gösterir ve yeniden denemede sınav oluşturur', async ({ page }, bilgi) => {
  await senaryoSec(new URL('../senaryolar/calisma-hata.json', import.meta.url));
  await page.goto(sinavAdresi);
  await denemeDiyalogunuAc(page);
  await denemeyiHazirla(page);
  await expect(page.getByRole('alert')).toContainText('Sınav işlemi tamamlanamadı.');
  await expect(page.getByText('Bu derste henüz sınav yok')).toBeVisible();
  await ekranGoruntusu(page, bilgi, 'hazirlama-hatasi');
  await page.getByRole('button', { name: 'Kapat', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);

  await senaryoSec(senaryo);
  await denemeDiyalogunuAc(page);
  await denemeyiHazirla(page);
  await expect(page.getByRole('link', { name: new RegExp(denemeBasligi) })).toBeVisible();
});

test('bulunamayan sınavı bildirir ve sınav listesine dönülür', async ({ page }, bilgi) => {
  await page.goto(`${sinavAdresi}/deneme-2025-01-01`);
  await expect(page.getByRole('alert')).toContainText('Aradığın sınav bulunamadı.');
  await ekranGoruntusu(page, bilgi, 'sinav-bulunamadi');
  await page.getByRole('link', { name: /Sınavlara dön/ }).click();
  await expect(page.getByText('Bu derste henüz sınav yok')).toBeVisible();
});

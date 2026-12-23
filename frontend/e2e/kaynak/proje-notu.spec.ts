import type { APIRequestContext, Page } from '@playwright/test';
import { expect, test } from '../yardimcilar/fixture';
import { kaynakEkle, projeOlustur } from '../yardimcilar/api';
import { senaryoSec } from '../yardimcilar/kontrol';
import { aramaDizininiGuncelle, ekranGoruntusu, htmlBelgesi, projeSohbetineYaz } from '../yardimcilar/kaynak';

test.describe.configure({ timeout: 60_000 });

const baslik = 'Defter karşılaştırma notu';

async function notuHazirla(page: Page, request: APIRequestContext) {
  await projeOlustur(request, 'rumeli-arsivi', 'Arşiv araştırması');
  const citekey = await kaynakEkle(request, htmlBelgesi(
    'Rumeli defterleri', 'Tahrir defterlerinde köy ve hane sayıları yer alır.', 'rumeli.html',
  ), 'rumeli-arsivi');
  await senaryoSec(new URL('../senaryolar/kaynak-proje-notu.json', import.meta.url));
  await projeSohbetineYaz(page, 'rumeli-arsivi', 'Defter notunu hazırla', 'Defter notu hazır.');
  await page.getByRole('region', { name: 'Değişiklik kartı' })
    .getByRole('button', { name: 'Onayla', exact: true }).click();
  await expect(page.getByText('Değişiklikler onaylandı')).toBeVisible();
  await aramaDizininiGuncelle(request);
  return citekey;
}

async function notuAra(page: Page) {
  await page.goto('/kutuphane');
  await page.getByRole('combobox', { name: 'Arama kapsamı' }).selectOption('notlar');
  await page.getByRole('combobox', { name: 'Projeye göre süz' }).selectOption('rumeli-arsivi');
  const arama = page.getByRole('searchbox', { name: 'Kaynaklarda ara' });
  await arama.fill('kervansaray');
  await expect(page.getByText('Notlarında bununla ilgili bir şey bulunamadı.')).toBeVisible();
  await arama.fill('mülazemet');
  const sonuc = page.getByLabel('Not arama sonuçları')
    .getByRole('link', { name: /Defter karşılaştırma notu/ });
  await expect(sonuc.locator('mark')).toHaveText('mülazemet');
  return sonuc;
}

test('not aramasını doğrular, proje dosyasından notu açar ve atfı izler', async ({ page, request }, bilgi) => {
  const citekey = await notuHazirla(page, request);
  await notuAra(page);
  await ekranGoruntusu(page, bilgi, 'not-aramasi');

  await page.goto('/projeler/rumeli-arsivi');
  await page.getByRole('region', { name: 'Dosyalar' }).getByRole('link', { name: baslik }).click();
  await expect(page).toHaveURL(/\/projeler\/rumeli-arsivi\/not\?yol=defter-notu.md/);
  await expect(page.getByRole('heading', { name: baslik })).toBeVisible();
  await expect(page.getByText(/Rumeli tahrirlerinde mülazemet kaydını karşılaştır/)).toBeVisible();
  await ekranGoruntusu(page, bilgi, 'proje-notu');

  await page.getByRole('article').locator(`button[data-citekey="${citekey}"]`).click();
  await expect(page.getByRole('complementary', { name: 'Rumeli defterleri' })).toBeVisible();
  await page.goBack();
  await page.getByRole('link', { name: /Projeye dön/ }).click();
  await expect(page.getByRole('heading', { name: 'Arşiv araştırması' })).toBeVisible();
});

test('not arama sonucuna tıklayınca proje notunu açar', async ({ page, request }, bilgi) => {
  await notuHazirla(page, request);
  const sonuc = await notuAra(page);
  const dosya = page.waitForResponse((yanit) =>
    new URL(yanit.url()).pathname === '/api/projeler/rumeli-arsivi/dosya');
  await sonuc.click();
  await dosya;
  await expect(page.getByText('Not yükleniyor…')).toBeHidden();
  await ekranGoruntusu(page, bilgi, 'not-arama-baglantisi');
  await expect(page.getByRole('heading', { name: baslik })).toBeVisible();
});

test('olmayan proje notunu açmaya çalışınca okunabilir hata verir', async ({ page, request }, bilgi) => {
  await projeOlustur(request, 'rumeli-arsivi', 'Arşiv araştırması');
  await page.goto('/projeler/rumeli-arsivi/not?yol=olmayan.md');
  await expect(page.getByRole('alert')).toHaveText('Proje notu açılamadı.');
  await ekranGoruntusu(page, bilgi, 'proje-notu-hatasi');
});

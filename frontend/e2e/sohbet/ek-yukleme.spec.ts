import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '../yardimcilar/fixture';
import { apiJson, projeOlustur } from '../yardimcilar/api';
import { kontrol, senaryoSec } from '../yardimcilar/kontrol';
import { yazmaYaniti } from '../yardimcilar/kaynak';
import { SOHBET_SENARYOSU } from '../yardimcilar/sohbet';
import type { Sohbet } from '../../src/api/tipler';

test.describe.configure({ timeout: 60_000 });

const PDF_YOLU = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../kaynak/rumeli-defterleri.pdf',
);

test.beforeEach(async () => {
  await senaryoSec(SOHBET_SENARYOSU);
});

test('proje sohbetinde dosya ekler, yazma çubuğu düzenini doğrular ve projeye bağlar', { tag: '@telefon' }, async ({
  page,
  request,
}) => {
  await projeOlustur(request, 'osmanli-sohbet', 'Osmanlı Sohbeti', 'ders');
  const sohbet = await request
    .post('/api/projeler/osmanli-sohbet/sohbetler', {
      data: { ad: 'Ek Yükleme Testi', harness: 'codex' },
      headers: { 'X-Beyin': '1' },
    })
    .then(apiJson<Sohbet>);

  await page.goto(`/sohbet/${sohbet.id}`);
  await expect(page.getByText('Sohbete başlamaya hazırsın')).toBeVisible();

  // Alt çubuk konumu: + solda, model seçici kotanın solunda, kota gönderin solunda
  const ekleDugme = page.getByRole('button', { name: 'Dosya ekle', exact: true });
  const modelDugme = page.getByRole('button', { name: /Model ve effort seçimi:/ });
  const kotaDugme = page.getByRole('button', { name: /Kota durumu:/ });
  const gonderDugme = page.getByRole('button', { name: 'Gönder', exact: true });

  await expect(ekleDugme).toBeVisible();
  await expect(modelDugme).toBeVisible();
  await expect(kotaDugme).toBeVisible();

  const [ekleKutu, modelKutu, kotaKutu, gonderKutu] = await Promise.all([
    ekleDugme.boundingBox(),
    modelDugme.boundingBox(),
    kotaDugme.boundingBox(),
    gonderDugme.boundingBox(),
  ]);
  expect(ekleKutu).not.toBeNull();
  expect(modelKutu).not.toBeNull();
  expect(kotaKutu).not.toBeNull();
  expect(gonderKutu).not.toBeNull();
  expect(ekleKutu!.x).toBeLessThan(modelKutu!.x);
  expect(modelKutu!.x).toBeLessThan(kotaKutu!.x);
  expect(kotaKutu!.x).toBeLessThan(gonderKutu!.x);

  // Dosya seç ve yükle
  const yukleYanit = await yazmaYaniti(page, '/api/kaynaklar/yukle', () =>
    page.getByLabel('Sohbete dosya seç', { exact: true }).setInputFiles(PDF_YOLU),
  );
  expect(yukleYanit.status()).toBe(202);

  const ekListesi = page.getByRole('list', { name: 'Eklenen dosyalar' });
  await expect(ekListesi.getByText('rumeli-defterleri.pdf')).toBeVisible();
  await expect(page.getByText('Kütüphanene eklendi')).toHaveCount(0);

  // Alımı tamamla → citekey oluşur ve çip Hazır olur
  await kontrol('isleri-calistir');
  await expect(ekListesi.getByText('Hazır', { exact: true })).toBeVisible({ timeout: 15_000 });

  // Mesaj gönder
  await page.getByRole('textbox', { name: 'Mesaj', exact: true }).fill('Bu belgeyi özetle');
  await gonderDugme.click();
  await expect(gonderDugme).toBeVisible({ timeout: 15_000 });

  // Mesaj balonunda metin ve tıklanabilir kaynak çipi görünmeli
  await expect(page.getByText('Bu belgeyi özetle', { exact: true })).toBeVisible();
  const ekBaglanti = page
    .getByLabel('Mesaj ekleri')
    .getByRole('link', { name: 'rumeli-defterleri.pdf' });
  await expect(ekBaglanti).toBeVisible();
  await expect(ekBaglanti).toHaveAttribute('href', /\/kutuphane\?kaynak=/);

  // Proje dosyalarında kaynak görünmeli
  await page.goto('/projeler/osmanli-sohbet');
  const dosyalar = page.getByRole('region', { name: 'Dosyalar' });
  await expect(dosyalar.getByRole('heading', { name: 'Kaynaklar' })).toBeVisible();
  await expect(dosyalar.getByRole('link', { name: /rumeli/i })).toBeVisible();
});

test('genel sohbette dosya ekler, Kütüphanene eklendi notunu gösterir ve kaynağa gider', async ({
  page,
  request,
}) => {
  const sohbet = await request
    .post('/api/sohbetler', {
      data: { ad: 'Genel Ek Testi', harness: 'codex' },
      headers: { 'X-Beyin': '1' },
    })
    .then(apiJson<Sohbet>);

  await page.goto(`/sohbet/${sohbet.id}`);
  await expect(page.getByText('Sohbete başlamaya hazırsın')).toBeVisible();

  const yukleYanit = await yazmaYaniti(page, '/api/kaynaklar/yukle', () =>
    page.getByLabel('Sohbete dosya seç', { exact: true }).setInputFiles(PDF_YOLU),
  );
  expect(yukleYanit.status()).toBe(202);

  const ekListesi = page.getByRole('list', { name: 'Eklenen dosyalar' });
  await expect(ekListesi.getByText('rumeli-defterleri.pdf')).toBeVisible();
  await expect(page.getByText('Kütüphanene eklendi', { exact: true })).toBeVisible();

  await kontrol('isleri-calistir');
  await expect(ekListesi.getByText('Hazır', { exact: true })).toBeVisible({ timeout: 15_000 });

  await page.getByRole('textbox', { name: 'Mesaj', exact: true }).fill('Genel soru');
  await page.getByRole('button', { name: 'Gönder', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Gönder', exact: true })).toBeVisible({
    timeout: 15_000,
  });

  const ekBaglanti = page
    .getByLabel('Mesaj ekleri')
    .getByRole('link', { name: 'rumeli-defterleri.pdf' });
  await expect(ekBaglanti).toBeVisible();
  await ekBaglanti.click();
  await expect(page).toHaveURL(/\/kutuphane\?kaynak=/);
});

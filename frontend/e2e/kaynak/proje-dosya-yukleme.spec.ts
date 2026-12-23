import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '../yardimcilar/fixture';
import { projeOlustur } from '../yardimcilar/api';
import { kontrol } from '../yardimcilar/kontrol';
import { yazmaYaniti } from '../yardimcilar/kaynak';

test.describe.configure({ timeout: 60_000 });

const PDF_YOLU = path.join(path.dirname(fileURLToPath(import.meta.url)), 'rumeli-defterleri.pdf');

test('proje dosyaları boş durumdan PDF yükler, alımı izler ve listeyi yeniler', async ({
  page,
  request,
}) => {
  await projeOlustur(request, 'osmanli-arsiv', 'Osmanlı Arşivi', 'ders');
  await page.goto('/projeler/osmanli-arsiv');

  const dosyalar = page.getByRole('region', { name: 'Dosyalar' });
  await expect(dosyalar.getByText('Bu projede henüz dosya yok.')).toBeVisible();
  await expect(dosyalar.getByRole('button', { name: 'Dosya yükle', exact: true })).toBeVisible();

  const yukleYanit = await yazmaYaniti(page, '/api/kaynaklar/yukle', () =>
    page.getByLabel('Proje dosyası seç', { exact: true }).setInputFiles(PDF_YOLU),
  );
  expect(yukleYanit.status()).toBe(202);

  await expect(dosyalar.getByText('İşleniyor: rumeli-defterleri.pdf')).toBeVisible();

  await kontrol('isleri-calistir');

  await expect(dosyalar.getByRole('heading', { name: 'Kaynaklar' })).toBeVisible({
    timeout: 15_000,
  });
  await expect(dosyalar.getByRole('link', { name: /rumeli/i })).toBeVisible({ timeout: 15_000 });
  // Dosya varken başlıkta da "Dosya yükle" düğmesi görünür
  await expect(dosyalar.getByRole('button', { name: 'Dosya yükle', exact: true })).toBeVisible();
});

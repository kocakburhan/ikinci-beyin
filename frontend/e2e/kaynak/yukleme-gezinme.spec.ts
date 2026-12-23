import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '../yardimcilar/fixture';
import { projeOlustur } from '../yardimcilar/api';
import { kontrol } from '../yardimcilar/kontrol';

test.describe.configure({ timeout: 60_000 });

const PDF_YOLU = path.join(path.dirname(fileURLToPath(import.meta.url)), 'rumeli-defterleri.pdf');

test('dosya yükleme başka ekrana geçince kesilmez, geri dönünce dosya listede görünür', { tag: '@telefon' }, async ({
  page,
  request,
}) => {
  await projeOlustur(request, 'osmanli-gezinme', 'Osmanlı Gezinme', 'ders');
  await page.goto('/projeler/osmanli-gezinme');

  const dosyalar = page.getByRole('region', { name: 'Dosyalar' });
  await expect(dosyalar.getByText('Bu projede henüz dosya yok.')).toBeVisible();

  let yuklemeBasladi!: () => void;
  const yuklemeBasladiSozu = new Promise<void>((resolve) => {
    yuklemeBasladi = resolve;
  });
  let yuklemeyiBirak!: () => void;
  const yuklemeyiBirakSozu = new Promise<void>((resolve) => {
    yuklemeyiBirak = resolve;
  });

  await page.route('**/api/kaynaklar/yukle', async (route) => {
    yuklemeBasladi();
    await yuklemeyiBirakSozu;
    await route.continue();
  });

  const yanitSozu = page.waitForResponse(
    (yanit) =>
      yanit.url().includes('/api/kaynaklar/yukle') && yanit.request().method() === 'POST',
  );

  await page.getByLabel('Proje dosyası seç', { exact: true }).setInputFiles(PDF_YOLU);
  await yuklemeBasladiSozu;

  // Yükleme sürerken başka sekmeye (Ansiklopedi) geç (tablet: Ana menü, telefon: Alt menü)
  const anaMenu = page.getByRole('navigation', { name: 'Ana menü' });
  const aktifMenu = (await anaMenu.isVisible())
    ? anaMenu
    : page.getByRole('navigation', { name: 'Alt menü' });

  await aktifMenu.getByRole('link', { name: 'Ansiklopedi' }).click();
  await expect(page).toHaveURL(/\/ansiklopedi/);

  // Kabuktaki genel yükleme göstergesi süren yüklemeyi gösterir ve taşma yapmaz
  const gosterge = page.getByRole('link', { name: /1 dosya yükleniyor/ });
  await expect(gosterge).toBeVisible();
  await expect(gosterge).toHaveAttribute('href', '/projeler/osmanli-gezinme');
  const kutu = await gosterge.boundingBox();
  const gorunum = page.viewportSize();
  expect(kutu).not.toBeNull();
  if (kutu && gorunum) {
    expect(kutu.height).toBeGreaterThanOrEqual(44);
    expect(kutu.x).toBeGreaterThanOrEqual(0);
    expect(kutu.x + kutu.width).toBeLessThanOrEqual(gorunum.width);
  }

  // Başka ekrandayken yükleme tamamlansın
  yuklemeyiBirak();
  const yukleYanit = await yanitSozu;
  expect(yukleYanit.status()).toBe(202);

  await expect(gosterge).toBeHidden({ timeout: 10_000 });

  await kontrol('isleri-calistir');

  // Proje ekranına geri dön ve dosyanın listede olduğunu doğrula
  await aktifMenu.getByRole('link', { name: 'Projeler' }).click();
  await page.getByRole('link', { name: /Osmanlı Gezinme/ }).click();
  await expect(page).toHaveURL(/\/projeler\/osmanli-gezinme/);

  const geriDosyalar = page.getByRole('region', { name: 'Dosyalar' });
  await expect(geriDosyalar.getByRole('heading', { name: 'Kaynaklar' })).toBeVisible({
    timeout: 15_000,
  });
  await expect(geriDosyalar.getByRole('link', { name: /rumeli/i })).toBeVisible({
    timeout: 15_000,
  });
});

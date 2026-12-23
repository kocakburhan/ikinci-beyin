import { apiJson, kaynakEkle, projeOlustur } from '../yardimcilar/api';
import { expect, test } from '../yardimcilar/fixture';
import { htmlBelgesi } from '../yardimcilar/kaynak';
import type { Sohbet } from '../../src/api/tipler';

const basliklar = { 'X-Beyin': '1' };
test.describe.configure({ timeout: 60_000 });

test('genel sohbet listede, proje sohbeti üst çubukta yeniden adlandırılır ve silinir', async ({ page, request }) => {
  await projeOlustur(request, 'silme-projesi', 'Silme projesi');
  const projeSohbeti = await request.post('/api/projeler/silme-projesi/sohbetler', {
    headers: basliklar, data: { ad: 'Proje sohbeti' },
  }).then(apiJson<Sohbet>);
  await request.post('/api/sohbetler', {
    headers: basliklar, data: { ad: 'Genel sohbet örneği' },
  }).then(apiJson<Sohbet>);

  await page.goto('/sohbetler');
  await page.getByRole('button', { name: 'Genel sohbet örneği adını değiştir' }).click();
  await page.getByRole('textbox', { name: 'Sohbet adı' }).fill('Genel sohbet yeni adı');
  await page.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByRole('link', { name: /Genel sohbet yeni adı/ })).toBeVisible();
  await page.getByRole('button', { name: 'Genel sohbet yeni adı sohbetini sil' }).click();
  const silme = page.getByRole('dialog', { name: 'Sohbeti sil' });
  await silme.getByRole('button', { name: 'Vazgeç' }).click();
  await expect(page.getByRole('link', { name: /Genel sohbet yeni adı/ })).toBeVisible();
  await page.getByRole('button', { name: 'Genel sohbet yeni adı sohbetini sil' }).click();
  await silme.getByRole('button', { name: 'Sil', exact: true }).click();
  await expect(page.getByText(/Henüz genel sohbet yok/)).toBeVisible();

  await page.goto(`/sohbet/${projeSohbeti.id}`);
  await page.getByRole('button', { name: /Proje sohbeti.*Yeniden adlandır/ }).click();
  await page.getByRole('textbox', { name: 'Sohbet adı' }).fill('Proje sohbeti yeni adı');
  await page.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByRole('heading', { name: 'Proje sohbeti yeni adı' })).toBeVisible();
  await page.getByRole('button', { name: 'Sil', exact: true }).click();
  await silme.getByRole('button', { name: 'Sil', exact: true }).click();
  await expect(page).toHaveURL(/\/projeler\/silme-projesi$/);
  await expect(page.getByText('Henüz sohbet yok.')).toBeVisible();
});

test('proje onayla silinir, bağlı kaynak kalır ve iki kayıt ayrı ayrı silinebilir', async ({ page, request }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await projeOlustur(request, 'arsiv-projesi', 'Arşiv projesi');
  const belge = htmlBelgesi('Defter notu', 'Rumeli tahrir defterlerinde dirlik tahsisi incelenir.', 'defter.html');
  const citekey = await kaynakEkle(request, belge, 'arsiv-projesi');
  await request.post('/api/gelen-kutusu', {
    headers: basliklar, data: { metin: 'Sınav için kısa not' },
  }).then(apiJson);

  await page.goto('/projeler');
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'koyu');
  await page.getByRole('button', { name: 'Proje işlemleri' }).first().click();
  await page.getByRole('dialog', { name: 'Arşiv projesi' }).getByRole('button', { name: 'Yeniden adlandır' }).click();
  const adlandir = page.getByRole('dialog', { name: 'Projeyi yeniden adlandır' });
  await adlandir.getByRole('textbox', { name: 'Proje adı' }).fill('Yeni arşiv adı');
  await adlandir.getByRole('button', { name: 'Kaydet' }).click();
  await page.getByRole('link', { name: /Yeni arşiv adı/ }).click();
  await expect(page).toHaveURL(/\/projeler\/arsiv-projesi$/);
  await expect(page.getByRole('heading', { name: 'Yeni arşiv adı', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Proje işlemleri' }).click();
  await page.getByRole('dialog', { name: 'Yeni arşiv adı' }).getByRole('button', { name: 'Projeyi sil' }).click();
  const projeOnayi = page.getByRole('dialog', { name: 'Projeyi sil' });
  const onayla = projeOnayi.getByRole('button', { name: 'Projeyi sil' });
  await expect(onayla).toBeDisabled();
  await projeOnayi.getByRole('textbox', { name: 'Silmek için proje adı' }).fill('Yeni arşiv adı');
  await onayla.click();
  await expect(page).toHaveURL(/\/projeler$/);
  await expect(page.getByRole('link', { name: /Yeni arşiv adı/ })).toHaveCount(0);

  await page.goto(`/kutuphane?kaynak=${citekey}`);
  await expect(page.getByText('Henüz bir projeye bağlı değil.')).toBeVisible();
  await page.getByRole('button', { name: 'Kaynağı sil' }).click();
  const kaynakOnayi = page.getByRole('dialog', { name: 'Kaynağı sil' });
  await expect(kaynakOnayi.getByText('Notlarındaki atıflar kalır ama artık açılmaz.')).toBeVisible();
  await expect(kaynakOnayi.getByRole('status')).toHaveText('Bu kaynağa 0 belgede atıf var.');
  await kaynakOnayi.getByRole('button', { name: 'Kaynağı sil' }).click();
  await expect(page.getByText(/Kütüphanende henüz kaynak yok/)).toBeVisible();

  await page.goto('/gelen');
  await page.getByRole('button', { name: /Sınav için kısa not/ }).click();
  await page.getByRole('button', { name: 'Kalıcı olarak sil' }).click();
  const gelenOnayi = page.getByRole('dialog', { name: 'Yakalamayı kalıcı olarak sil' });
  await gelenOnayi.getByRole('button', { name: 'Kalıcı olarak sil' }).click();
  await expect(page.getByText('Gelen kutun boş')).toBeVisible();
});

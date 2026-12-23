import { expect, test } from '../yardimcilar/fixture';
import { kaynakEkle, projeOlustur } from '../yardimcilar/api';
import { kontrol, senaryoSec } from '../yardimcilar/kontrol';
import { ekranGoruntusu, eklemeDiyalogunuAc, htmlBelgesi, yazmaYaniti } from '../yardimcilar/kaynak';

test.describe.configure({ timeout: 60_000 });
const belge = htmlBelgesi(
  'Rumeli tahrir defterleri',
  'Rumeli tahrir defterlerinde sipahilerin dirlik tahsisi kaydedilmiştir.',
  'tahrir-defterleri.html',
);
const islenmisBaslik = 'Tahrir defterlerinde dirlik kayıtları';
const senaryo = (ad: 'isleme' | 'kismi' | 'hata') =>
  new URL(`../senaryolar/kaynak-${ad}.json`, import.meta.url);

test('boş kütüphaneye belge yükler, alımı ve tam işleme çıktısını görür', async ({ page }, bilgi) => {
  await senaryoSec(senaryo('isleme'));
  await page.goto('/kutuphane');
  await expect(page.getByText(/Kütüphanende henüz kaynak yok/)).toBeVisible();
  await ekranGoruntusu(page, bilgi, 'kutuphane-bos');

  const diyalog = await eklemeDiyalogunuAc(page);
  await diyalog.getByLabel('Dosya seç', { exact: true }).setInputFiles(belge);
  const yukle = await yazmaYaniti(page, '/api/kaynaklar/yukle', () =>
    diyalog.getByRole('button', { name: 'Yükle', exact: true }).click());
  expect(yukle.status()).toBe(202);
  const durum = diyalog.getByRole('region', { name: 'Eklenen kaynakların durumu' });
  await expect(durum.getByRole('progressbar', { name: 'tahrir-defterleri.html işleme ilerlemesi' })).toBeVisible();
  await ekranGoruntusu(page, bilgi, 'kaynak-alimi');

  await kontrol('isleri-calistir');
  await expect(durum.getByText('Kütüphaneye eklendi', { exact: true })).toBeVisible();
  await durum.getByRole('button', { name: 'Kaynağa git' }).click();
  const ayrinti = page.getByRole('complementary', { name: islenmisBaslik });
  await expect(ayrinti.getByText('Ansiklopediye işlendi', { exact: true })).toBeVisible();
  await expect(ayrinti.getByText('Ayşe Demir · 1998')).toBeVisible();
  await ekranGoruntusu(page, bilgi, 'kaynak-ayrintisi');

  await page.goto('/degisiklikler');
  const kart = page.getByRole('article', { name: 'Değişiklik kartı' });
  await kart.getByRole('button', { name: 'Farkı göster' }).click();
  for (const icerik of [
    '## Özet',
    "Tahrir defterleri üzerinden Rumeli'de dirlik tahsisi incelenir.",
    '## İçindekiler',
    '- Dirlik kayıtları — s. 2',
  ]) {
    await expect(kart.getByText(icerik, { exact: true }).first()).toBeVisible();
  }
  await ekranGoruntusu(page, bilgi, 'kaynak-isleme-farki');
});

test('işleme hatasını gösterir ve yeniden denemede kısmi sonucu kaydeder', async ({ page, request }, bilgi) => {
  await senaryoSec(senaryo('hata'));
  const citekey = await kaynakEkle(request, belge);
  // İlk hata otomatik yeniden denenir; üç deneme de tükenince kalıcı hata görünür.
  await kontrol('isleri-calistir?denemeleri_bitir=true');
  await page.goto('/kutuphane');
  await page.getByRole('button', { name: /^Rumeli tahrir defterleri/ }).click();
  const ayrinti = page.getByRole('complementary', { name: 'Rumeli tahrir defterleri' });
  await expect(ayrinti.getByText('İşlem başarısız', { exact: true })).toBeVisible();
  await ekranGoruntusu(page, bilgi, 'kaynak-isleme-hatasi');
  await senaryoSec(senaryo('kismi'));
  const yanit = await yazmaYaniti(page, `/api/kaynaklar/${citekey}/isle`, () =>
    ayrinti.getByRole('button', { name: 'Yeniden işle' }).click());
  expect(yanit.status()).toBe(202);
  await expect(ayrinti.getByRole('progressbar', { name: 'Kaynak işleme ilerlemesi' })).toBeVisible();
  await kontrol('isleri-calistir');
  const kismi = page.getByRole('complementary', { name: islenmisBaslik });
  await expect(kismi.getByText('Kısmen işlendi', { exact: true })).toBeVisible();
  await expect(kismi.getByText('Ayşe Demir · 1998')).toBeVisible();
});

test('geçersiz yerel dosyayı reddeder', async ({ page }, bilgi) => {
  await page.goto('/kutuphane');
  const diyalog = await eklemeDiyalogunuAc(page);
  await diyalog.getByLabel('Dosya seç', { exact: true }).setInputFiles({
    name: 'tahrir.pdf', mimeType: 'application/pdf', buffer: Buffer.from('PDF olmayan bir dosya'),
  });
  const yanit = await yazmaYaniti(page, '/api/kaynaklar/yukle', () =>
    diyalog.getByRole('button', { name: 'Yükle', exact: true }).click());
  expect(yanit.status()).toBe(415);
  await expect(diyalog.getByRole('alert')).toContainText(/dosya türü|desteklenmiyor/i);
  await ekranGoruntusu(page, bilgi, 'gecersiz-dosya');
});

test('künyeyi doğrular, düzenler ve tür, proje, başlık ve içerikte arar', async ({ page, request }, bilgi) => {
  await projeOlustur(request, 'arsiv', 'Arşiv araştırması');
  await kaynakEkle(request, belge);
  await page.goto('/kutuphane');
  await page.getByRole('button', { name: /^Rumeli tahrir defterleri/ }).click();
  let ayrinti = page.getByRole('complementary', { name: 'Rumeli tahrir defterleri' });
  await ayrinti.getByRole('button', { name: 'Künyeyi düzelt' }).first().click();
  const baslik = ayrinti.getByRole('textbox', { name: 'Başlık', exact: true });
  const kaydet = ayrinti.getByRole('button', { name: 'Kaydet', exact: true });
  await baslik.fill('');
  await kaydet.click();
  await expect(ayrinti.getByRole('alert')).toHaveText('Başlık boş bırakılamaz.');
  await ekranGoruntusu(page, bilgi, 'kunye-duzenleme');

  const yeniBaslik = 'Rumeli dirlik defterleri';
  await baslik.fill(yeniBaslik);
  await ayrinti.getByRole('textbox', { name: /Yazarlar/ }).fill('Ayşe Demir');
  await ayrinti.getByRole('textbox', { name: 'Yıl', exact: true }).fill('1998');
  await ayrinti.getByRole('combobox', { name: 'Tür', exact: true }).selectOption('makale');
  await kaydet.click();
  ayrinti = page.getByRole('complementary', { name: yeniBaslik });
  await expect(ayrinti.getByText('Ayşe Demir · 1998')).toBeVisible();
  await ayrinti.getByRole('combobox', { name: 'Projeye bağla' }).selectOption('arsiv');
  await ayrinti.getByRole('button', { name: 'Bağla', exact: true }).click();
  await expect(ayrinti.getByRole('button', { name: 'Arşiv araştırması projesinden çıkar' })).toBeVisible();

  await page.goto('/kutuphane');
  const kaynak = page.getByRole('button', { name: /^Rumeli dirlik defterleri/ });
  const suz = page.getByRole('combobox', { name: 'Projeye göre süz' });
  const arama = page.getByRole('searchbox', { name: 'Kaynaklarda ara' });
  await page.getByRole('button', { name: 'Filtreler', exact: true }).click();
  let filtreDiyalogu = page.getByRole('dialog', { name: 'Filtreler' });
  await filtreDiyalogu.getByRole('group', { name: 'Kaynak türüne göre süz' })
    .getByRole('button', { name: 'Kitap', exact: true }).click();
  await filtreDiyalogu.getByRole('button', { name: 'Uygula', exact: true }).click();
  await expect(page.getByText('Seçilen ölçütlere uyan kaynak bulunamadı.')).toBeVisible();

  await page.getByRole('button', { name: 'Filtreler', exact: true }).click();
  filtreDiyalogu = page.getByRole('dialog', { name: 'Filtreler' });
  await filtreDiyalogu.getByRole('group', { name: 'Kaynak türüne göre süz' })
    .getByRole('button', { name: 'Makale', exact: true }).click();
  await filtreDiyalogu.getByRole('button', { name: 'Uygula', exact: true }).click();
  await suz.selectOption('arsiv');
  await arama.fill('Ayşe Demir');
  await expect(kaynak).toBeVisible();

  await page.getByRole('combobox', { name: 'Arama kapsamı' }).selectOption('icerik');
  await arama.fill('sipahilerin');
  const sonuclar = page.getByLabel('İçerik arama sonuçları');
  await expect(sonuclar.locator('mark')).toHaveText('sipahilerin');
  await ekranGoruntusu(page, bilgi, 'icerik-aramasi');
  await arama.fill('kervansaray');
  await expect(page.getByText(/kaynak içeriklerinde eşleşme bulunamadı/)).toBeVisible();
  await arama.fill('sipahilerin');
  await sonuclar.getByRole('button', { name: /Rumeli dirlik defterleri/ }).click();
  await expect(ayrinti.getByRole('heading', { name: yeniBaslik })).toBeVisible();
  await ayrinti.getByRole('button', { name: 'Arşiv araştırması projesinden çıkar' }).click();
  await expect(ayrinti.getByText('Henüz bir projeye bağlı değil.')).toBeVisible();
});

test('kaynak notu ve favori seçimi yenilemeden sonra korunur', async ({ page, request }) => {
  await kaynakEkle(request, belge);
  await page.goto('/kutuphane');
  await page.getByRole('button', { name: /^Rumeli tahrir defterleri/ }).click();
  const panel = page.getByRole('complementary', { name: 'Rumeli tahrir defterleri' });
  await panel.getByRole('button', { name: 'Favorilere ekle' }).click();
  await panel.getByRole('button', { name: 'Not ekle' }).click();
  const not = 'Rumeli kayıtlarını dirlik defterleriyle karşılaştır.';
  await panel.getByRole('textbox', { name: 'Notlarım' }).fill(not);
  await panel.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await expect(panel.getByText('Notların kaydedildi.')).toBeVisible();
  await page.reload();
  await expect(panel.getByText(not)).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Favorilerden çıkar' })).toHaveAttribute('aria-pressed', 'true');
});

test('kütüphaneden kaynak siler', async ({ page, request }, bilgi) => {
  await kaynakEkle(request, belge);
  await page.goto('/kutuphane');
  await page.getByRole('button', { name: /^Rumeli tahrir defterleri/ }).click();
  const ayrinti = page.getByRole('complementary', { name: 'Rumeli tahrir defterleri' });
  await expect(ayrinti).toBeVisible();
  await ayrinti.getByRole('button', { name: 'Kaynağı sil' }).click();
  const onay = page.getByRole('dialog', { name: 'Kaynağı sil' });
  await expect(onay).toBeVisible();
  await ekranGoruntusu(page, bilgi, 'kaynak-silme-onayi');
  await onay.getByRole('button', { name: 'Kaynağı sil' }).click();
  await expect(page.getByText(/Kütüphanende henüz kaynak yok/)).toBeVisible();
});

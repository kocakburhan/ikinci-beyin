import { expect, test } from '../yardimcilar/fixture';
import { projeOlustur } from '../yardimcilar/api';
import { temaSec } from '../yardimcilar/arayuz';
import { senaryoSec } from '../yardimcilar/kontrol';
import { ekranGoruntusuAl, sohbetAcVeGonder, sohbetteGonder } from '../yardimcilar/yazim';

const senaryo = new URL('../senaryolar/yazim-icerik.json', import.meta.url);

test.beforeEach(async () => {
  await senaryoSec(senaryo);
});

test('içerik projesi boş durumu, sohbette başla ve hata durumunu sınar', async ({ page }) => {
  await page.goto('/projeler');
  await page.getByRole('button', { name: 'Yeni proje', exact: true }).first().click();
  const diyalog = page.getByRole('dialog', { name: 'Yeni proje' });
  await diyalog.getByRole('textbox', { name: 'Proje adı' }).fill('Osmanlı İçerik');
  await diyalog.getByRole('group', { name: 'Tür' }).getByRole('button', { name: 'İçerik' }).click();
  await diyalog.getByRole('button', { name: 'Projeyi oluştur' }).click();

  // Oluşturunca doğrudan proje detayına gidilir.
  await expect(page.getByRole('heading', { name: 'Osmanlı İçerik' })).toBeVisible();
  await page.getByRole('link', { name: 'İçerik serisi', exact: true }).first().click();
  await expect(page).toHaveURL(/\/projeler\/osmanli-icerik\/icerik$/);

  await expect(page.getByText('Bu seride henüz taslak yok. Proje sohbetinde ilk içeriğini birlikte hazırlayabilirsiniz.')).toBeVisible();
  await expect(page.getByText('Bu görünümde planlanmış yayın yok.')).toBeVisible();

  await page.getByText('Seri planı', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Şu anki durum' })).toBeVisible();
  await page.getByText('Üslup profili', { exact: true }).click();
  await expect(page.getByText('Bu seri için henüz bir üslup profili kaydedilmedi.')).toBeVisible();
  await page.getByText('Karar defteri', { exact: true }).click();
  await expect(page.getByText('Bu seri için henüz bir karar kaydedilmedi.')).toBeVisible();

  // "Sohbette başla" düğmesi yeni sohbet açar
  await page.getByRole('button', { name: 'Sohbette başla', exact: true }).click();
  await expect(page).toHaveURL(/\/sohbet\/\d+$/);
  await expect(page.getByRole('heading', { name: 'İlk içerik' })).toBeVisible();

  // Var olmayan içerik projesi hata durumu
  await page.goto('/projeler/olmayan-icerik/icerik');
  await expect(page.getByRole('alert')).toBeVisible();
});

test('dört platformda taslak kartları, filtreler ve seri belgelerini sınar', async ({ page, request }, testInfo) => {
  await page.clock.install({ time: new Date('2026-12-10T10:00:00+03:00') });
  await projeOlustur(request, 'osmanli-icerik', 'Osmanlı İçerik', 'icerik');
  await sohbetAcVeGonder(page, 'osmanli-icerik', 'İçerik planlama', 'İçerik taslaklarını oluştur');

  await page.goto('/projeler/osmanli-icerik/icerik');
  await expect(page.getByRole('heading', { name: 'Osmanlı İçerik' })).toBeVisible();

  // 4 taslak kartı görünür
  const taslaklarBolumu = page.getByRole('region', { name: 'Taslaklar' });
  await expect(taslaklarBolumu.getByRole('link', { name: /Tımar Sistemi Nasıl İşlerdi\?/ })).toBeVisible();
  await expect(taslaklarBolumu.getByRole('link', { name: /Tahrir Defterlerinden 5 Şaşırtıcı Detay/ })).toBeVisible();
  await expect(taslaklarBolumu.getByRole('link', { name: /Osmanlı Şehirlerinde Vakıf Mutfakları/ })).toBeVisible();
  await expect(taslaklarBolumu.getByRole('link', { name: /Esnaf Loncaları ve Narh Düzeni/ })).toBeVisible();

  // Doğrulama rozetleri
  await expect(taslaklarBolumu.getByText('Doğrulandı').first()).toBeVisible();
  await expect(taslaklarBolumu.getByText('Doğrulama bekliyor')).toBeVisible();
  await expect(taslaklarBolumu.getByText('Eksik var')).toBeVisible();

  await ekranGoruntusuAl(page, testInfo, 'icerik-listesi-acik');

  // Platform filtresi
  await page.getByLabel('Platform').selectOption('instagram');
  await expect(taslaklarBolumu.getByRole('link', { name: /Tımar Sistemi Nasıl İşlerdi\?/ })).toBeVisible();
  await expect(taslaklarBolumu.getByRole('link', { name: /Esnaf Loncaları ve Narh Düzeni/ })).toHaveCount(0);

  // Boş filtre sonucu
  await page.getByLabel('Yayın durumu').selectOption('yayinlandi');
  await expect(taslaklarBolumu.getByText('Bu seçimlere uyan taslak yok.')).toBeVisible();

  // Filtreleri temizle
  await page.getByLabel('Platform').selectOption('');
  await page.getByLabel('Yayın durumu').selectOption('');
  await expect(taslaklarBolumu.getByRole('link', { name: /Esnaf Loncaları ve Narh Düzeni/ })).toBeVisible();

  // Seri belgeleri
  await page.getByText('Seri planı').click();
  await expect(page.getByText(/Osmanlı sosyal ve ekonomik tarihini arşiv örnekleriyle/)).toBeVisible();
  await page.getByText('Üslup profili').click();
  await expect(page.getByText(/Açık, akıcı ve kaynağa dayalı/)).toBeVisible();
  await page.getByText('Karar defteri').click();
  await expect(page.getByText(/Her karusel en fazla 5 slayttan oluşacak/)).toBeVisible();

  // Koyu tema ekran görüntüsü
  await temaSec(page, 'Koyu');
  await page.goto('/projeler/osmanli-icerik/icerik');
  await expect(page.getByRole('region', { name: 'Taslaklar' }).getByRole('link', { name: /Tımar Sistemi Nasıl İşlerdi\?/ })).toBeVisible();
  await ekranGoruntusuAl(page, testInfo, 'icerik-listesi-koyu');
});

test('taslak okuyucu, önizlemeler, yayın tarihi/durumu, doğrulama engeli ve yayın takvimini sınar', async ({ page, request }, testInfo) => {
  await page.clock.install({ time: new Date('2026-12-10T10:00:00+03:00') });
  await projeOlustur(request, 'osmanli-icerik', 'Osmanlı İçerik', 'icerik');
  await sohbetAcVeGonder(page, 'osmanli-icerik', 'Taslak üretimi', 'İçerik taslaklarını oluştur');

  await page.goto('/projeler/osmanli-icerik/icerik');

  // 1) Instagram karusel taslağını aç
  await page.getByRole('link', { name: /Tımar Sistemi Nasıl İşlerdi\?/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Tımar Sistemi Nasıl İşlerdi?' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Instagram önizlemesi' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Slayt 1' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Slayt 2' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Slayt 3' })).toBeVisible();
  await expect(page.getByText('Halil İnalcık, Osmanlı İmparatorluğu Klasik Çağ (1300-1600).')).toBeVisible();
  await expect(page.getByText('Tüm tarihî kavramlar ve sayfa göndermeleri kaynakla uyumludur.')).toBeVisible();

  await ekranGoruntusuAl(page, testInfo, 'icerik-okuyucu-acik');

  // Yayın tarihini ve durumunu güncelle (doğrulanmış taslak Yayınlandı olabilir)
  await page.getByLabel('Yayın tarihi').fill('2026-12-18');
  await page.getByLabel('Yayın durumu').selectOption('yayinlandi');
  await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await expect(page.getByText('Yayın bilgisi kaydedildi.')).toBeVisible();

  // Taslaklara dön ve X flood taslağını aç
  await page.getByRole('link', { name: '← Taslaklara dön' }).click();
  await page.getByRole('link', { name: /Tahrir Defterlerinden 5 Şaşırtıcı Detay/ }).click();
  await expect(page.getByRole('heading', { name: 'X önizlemesi' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Gönderi 1' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Gönderi 2' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Gönderi 3' })).toBeVisible();

  // Doğrulanmamış taslakta Yayınlandı engeli
  await page.getByLabel('Yayın durumu').selectOption('yayinlandi');
  await expect(page.getByText('Yayınlandı olarak işaretlemek için önce taslağı doğrula.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Kaydet', exact: true })).toBeDisabled();

  // Hazır ve yayın tarihi kaydet
  await page.getByLabel('Yayın durumu').selectOption('hazir');
  await page.getByLabel('Yayın tarihi').fill('2026-12-25');
  await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await expect(page.getByText('Yayın bilgisi kaydedildi.')).toBeVisible();

  // Yayın takvimi: ay görünümünde gün seçimi ve liste görünümü
  await page.getByRole('link', { name: '← Taslaklara dön' }).click();
  await expect(page.getByRole('heading', { name: 'Yayın takvimi' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Aralık 2026/i })).toBeVisible();
  await page.getByRole('button', { name: /25 Aralık 2026, 1 yayın/i }).click();
  await expect(page.getByRole('link', { name: /Tahrir Defterlerinden 5 Şaşırtıcı Detay/ }).last()).toBeVisible();
  await page.getByRole('button', { name: 'Liste', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Liste', exact: true })).toHaveAttribute('aria-pressed', 'true');

  // Sohbet üzerinden taslak metnini düzenle ve okuyucuda doğrula
  await page.goto('/projeler/osmanli-icerik');
  await page.getByRole('link', { name: /Taslak üretimi/ }).click();
  await sohbetteGonder(page, 'Blog metnini düzenle');
  await page.goto('/projeler/osmanli-icerik/icerik?taslak=blog-lonca.md');
  await expect(page.getByText(/Güncel giriş: Osmanlı şehir ekonomisinde kadı sicilleri ve ihtisab kanunnameleri/).first()).toBeVisible();
});

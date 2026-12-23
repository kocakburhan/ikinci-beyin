import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../yardimcilar/fixture';
import { projeOlustur } from '../yardimcilar/api';
import { temaSec } from '../yardimcilar/arayuz';
import {
  BUGUN_GUN,
  ekranGoruntusuAl,
  gorevOlusturApi,
  sohbetOlusturApi,
  takvimSaatiniSabitle,
  telefonMu,
} from '../yardimcilar/genel';

const PROJE_ORNEKLERI = [
  { ad: 'Osmanlı Tarihi II', tur: 'ders', etiket: 'Ders', beklenenId: 'osmanli-tarihi-ii' },
  { ad: 'Tımar Sistemi Araştırması', tur: 'arastirma', etiket: 'Araştırma', beklenenId: 'timar-sistemi-arastirmasi' },
  { ad: 'Yüksek Lisans Tezi', tur: 'yazim', etiket: 'Yazım', beklenenId: 'yuksek-lisans-tezi' },
  { ad: 'Tarih Karusel Serisi', tur: 'icerik', etiket: 'İçerik', beklenenId: 'tarih-karusel-serisi' },
  { ad: 'Genel Arşiv Notları', tur: 'genel', etiket: 'Genel', beklenenId: 'genel-arsiv-notlari' },
] as const;

function projeKarti(page: Page, ad: string): Locator {
  return page.getByRole('article').filter({
    has: page.getByRole('link', { name: ad, exact: true }),
  });
}

async function yeniProjeDiyaloguAc(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Yeni proje', exact: true }).first().click();
  const diyalog = page.getByRole('dialog', { name: 'Yeni proje' });
  await expect(diyalog).toBeVisible();
  return diyalog;
}

async function projeAdresiniAc(diyalog: Locator): Promise<Locator> {
  await diyalog.getByText('Proje adresi', { exact: true }).click();
  const kisaAd = diyalog.getByRole('textbox', { name: 'Kısa ad' });
  await expect(kisaAd).toBeVisible();
  return kisaAd;
}

async function arayuzdenProjeOlustur(
  page: Page,
  ad: string,
  etiket: string,
  beklenenId: string,
) {
  const diyalog = await yeniProjeDiyaloguAc(page);
  await diyalog.getByRole('textbox', { name: 'Proje adı' }).fill(ad);
  await expect(diyalog.getByText(`/projeler/${beklenenId}`, { exact: true })).toBeVisible();
  const kisaAd = await projeAdresiniAc(diyalog);
  await expect(kisaAd).toHaveValue(beklenenId);
  const turGrubu = diyalog.getByRole('group', { name: 'Tür' });
  await turGrubu.getByRole('button', { name: etiket, exact: true }).click();
  await expect(turGrubu.getByRole('button', { name: etiket, exact: true }))
    .toHaveAttribute('aria-pressed', 'true');
  await diyalog.getByRole('button', { name: 'Projeyi oluştur', exact: true }).click();
  await expect(diyalog).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/projeler/${beklenenId}$`));
  await expect(page.getByRole('heading', { level: 1, name: ad, exact: true })).toBeVisible();
}

test('projeler boş durumu, doğrulama hataları, her türde oluşturma ve süzme', async ({ page }, testInfo) => {
  // Beş projeyi arayüzden oluşturur; tek başına ~20 sn sürer, paralel koşuda pay bırakılır.
  test.setTimeout(60_000);
  await page.goto('/projeler');
  await expect(page.getByRole('heading', { level: 1, name: 'Projeler' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'İlk projeni oluştur' })).toBeVisible();
  await expect(page.getByText('Projelerin ve onlara bağlı sohbetlerin burada görünür.')).toBeVisible();
  await ekranGoruntusuAl(page, testInfo, 'projeler-bos');

  // Boş ad ve geçersiz kısa ad doğrulaması
  const diyalog = await yeniProjeDiyaloguAc(page);
  await diyalog.getByRole('button', { name: 'Projeyi oluştur', exact: true }).click();
  await expect(diyalog.getByRole('alert')).toHaveText('Lütfen proje adını yaz.');

  await diyalog.getByRole('textbox', { name: 'Proje adı' }).fill('Geçersiz Kısa Ad Testi');
  const kisaAd = await projeAdresiniAc(diyalog);
  await kisaAd.fill('GECERSIZ_ID!');
  await diyalog.getByRole('button', { name: 'Projeyi oluştur', exact: true }).click();
  await expect(diyalog.getByRole('alert')).toContainText('küçük İngilizce harf, rakam ve tire');
  await diyalog.getByRole('button', { name: 'Vazgeç', exact: true }).click();
  await expect(diyalog).toHaveCount(0);

  // 5 proje türünün her birini oluştur
  for (const ornek of PROJE_ORNEKLERI) {
    await arayuzdenProjeOlustur(page, ornek.ad, ornek.etiket, ornek.beklenenId);
    await page.goto('/projeler');
    await expect(page.getByRole('link', { name: ornek.ad, exact: true })).toBeVisible();
  }
  await ekranGoruntusuAl(page, testInfo, 'projeler-dolu');

  // Tür süzgecini dene
  const turFiltresi = page.getByRole('combobox', { name: 'Proje türü' });
  for (const ornek of PROJE_ORNEKLERI) {
    await turFiltresi.selectOption(ornek.tur);
    await expect(page.getByText('1 proje · Aktif')).toBeVisible();
    await expect(page.getByRole('link', { name: ornek.ad, exact: true })).toBeVisible();
    for (const diger of PROJE_ORNEKLERI) {
      if (diger.ad !== ornek.ad) {
        await expect(page.getByRole('link', { name: diger.ad, exact: true })).toHaveCount(0);
      }
    }
  }

  await turFiltresi.selectOption('tumu');
  for (const ornek of PROJE_ORNEKLERI) {
    await expect(page.getByRole('link', { name: ornek.ad, exact: true })).toBeVisible();
  }
});

test('proje detayında hafıza, sohbet, zihin haritası, dosyalar ve arşivleme çalışır', async ({ page, request }, testInfo) => {
  await projeOlustur(request, 'osmanli-ii', 'Osmanlı Tarihi II', 'ders');
  await projeOlustur(request, 'tez-timar', 'Tımar Tezi', 'yazim');
  await projeOlustur(request, 'karusel-serisi', 'Karusel Serisi', 'icerik');

  // Ders projesi detayı
  await page.goto('/projeler/osmanli-ii');
  await expect(page.getByRole('heading', { level: 1, name: 'Osmanlı Tarihi II' })).toBeVisible();
  const hafizaBolumu = page.getByRole('region', { name: 'Proje hafızası' });
  await expect(hafizaBolumu).toBeVisible();
  await expect(hafizaBolumu.getByText('Tüm sohbetlerde kullanmak istediğin bilgileri buraya ekle.')).toBeVisible();
  await expect(page.getByText('Henüz sohbet yok.')).toBeVisible();
  const dosyalarBolumu = page.getByRole('region', { name: 'Dosyalar' });
  await expect(dosyalarBolumu.getByText('Bu projede henüz dosya yok.')).toBeVisible();
  await expect(page.getByText('Bir konuyu merkeze yaz, dallarını birlikte kuralım.')).toBeVisible();
  await ekranGoruntusuAl(page, testInfo, 'proje-detay-ders');

  // Ders projesinde "Sınav modu" bağlantısı
  const sinavBaglantisi = page.getByRole('link', { name: 'Sınav modu', exact: true }).first();
  await expect(sinavBaglantisi).toBeVisible();
  await sinavBaglantisi.click();
  await expect(page).toHaveURL(/\/projeler\/osmanli-ii\/sinav$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/projeler\/osmanli-ii$/);

  // Yeni sohbet doğrulama + oluşturma
  await page.getByRole('button', { name: 'Yeni sohbet', exact: true }).click();
  const sohbetDiyalogu = page.getByRole('dialog', { name: 'Yeni sohbet' });
  await expect(sohbetDiyalogu).toBeVisible();
  const sohbetiAcDugmesi = sohbetDiyalogu.getByRole('button', { name: 'Sohbeti aç', exact: true });
  await expect(sohbetiAcDugmesi).toBeDisabled();
  await sohbetDiyalogu.getByRole('textbox', { name: 'Sohbet adı' }).fill('Mohaç Notları');
  await expect(sohbetiAcDugmesi).toBeEnabled();
  await sohbetiAcDugmesi.click();
  await expect(page).toHaveURL(/\/sohbet\/\d+$/);
  await expect(page.getByRole('heading', { name: 'Mohaç Notları' })).toBeVisible();

  await page.goto('/projeler/osmanli-ii');
  await expect(page.getByRole('link', { name: /Mohaç Notları/ })).toBeVisible();

  // Zihin haritası oluşturma ve silme
  await page.getByRole('button', { name: 'Yeni harita', exact: true }).click();
  await page.getByRole('button', { name: 'Oluştur', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Lütfen merkezdeki konuyu yaz.');
  await page.getByRole('textbox', { name: 'Merkezdeki konu ne?' }).fill('Tımar Sistemi');
  await page.getByRole('button', { name: 'Oluştur', exact: true }).click();
  await expect(page).toHaveURL(/\/projeler\/osmanli-ii\/harita\//);

  await page.goto('/projeler/osmanli-ii');
  await expect(page.getByRole('link', { name: /Tımar Sistemi/ })).toBeVisible();
  await page.getByRole('button', { name: 'Tımar Sistemi haritasını sil' }).click();
  const silOnay = page.getByRole('group', { name: 'Silme onayı' });
  await expect(silOnay).toBeVisible();
  await silOnay.getByRole('button', { name: 'Evet, sil' }).click();
  await expect(page.getByText('Bir konuyu merkeze yaz, dallarını birlikte kuralım.')).toBeVisible();

  // Menüden arşivle ve Arşivden çıkar
  await page.getByRole('button', { name: 'Proje işlemleri' }).click();
  const projeMenusu = page.getByRole('dialog', { name: 'Osmanlı Tarihi II' });
  await expect(projeMenusu).toBeVisible();
  await projeMenusu.getByRole('button', { name: 'Arşivle', exact: true }).click();
  await expect(page.getByText(/ARŞİV/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Arşivden çıkar', exact: true })).toBeVisible();

  await page.getByRole('main').getByRole('button', { name: 'Projeler', exact: true }).click();
  await expect(page).toHaveURL(/\/projeler$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Projeler' })).toBeVisible();
  await page.getByRole('button', { name: /^Arşiv/ }).click();
  const arsivdekiProje = page.getByRole('link', { name: 'Osmanlı Tarihi II', exact: true });
  await expect(arsivdekiProje).toBeVisible();
  await arsivdekiProje.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Osmanlı Tarihi II' })).toBeVisible();
  await page.getByRole('button', { name: 'Arşivden çıkar', exact: true }).click();
  await expect(page.getByText(/ARŞİV/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Yeni sohbet', exact: true })).toBeVisible();
  await page.getByRole('main').getByRole('button', { name: 'Projeler', exact: true }).click();
  await expect(page).toHaveURL(/\/projeler/);
  await expect(page.getByRole('heading', { level: 1, name: 'Projeler' })).toBeVisible();
  await page.getByRole('button', { name: /^Arşiv/ }).click();
  await expect(page.getByRole('heading', { name: 'Arşiv boş' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Osmanlı Tarihi II', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: /^Aktif/ }).click();
  await expect(page.getByRole('link', { name: 'Osmanlı Tarihi II', exact: true })).toBeVisible();

  // Yazım ve İçerik proje türlerinin araç bağlantıları
  await page.goto('/projeler/tez-timar');
  await page.getByRole('link', { name: 'Yazım masası', exact: true }).first().click();
  await expect(page).toHaveURL(/\/projeler\/tez-timar\/yazim$/);

  await page.goto('/projeler/karusel-serisi');
  await page.getByRole('link', { name: 'İçerik serisi', exact: true }).first().click();
  await expect(page).toHaveURL(/\/projeler\/karusel-serisi\/icerik$/);
});

test('arama proje adı ve sohbet başlığında Türkçe/aksansız çalışır, eşleşen sohbeti açar ve geri dönünce korunur', async ({ page, request }) => {
  await projeOlustur(request, 'osmanli-ii', 'Osmanlı Tarihi II', 'ders');
  await projeOlustur(request, 'ipek-yolu', 'İpek Yolu Araştırması', 'arastirma');
  await sohbetOlusturApi(request, 'osmanli-ii', 'Tımar sisteminin dönüşümü');
  await sohbetOlusturApi(request, 'ipek-yolu', 'Kervan yolları');

  await page.goto('/projeler');
  const arama = page.getByRole('searchbox', { name: 'Proje veya sohbet ara' });
  await expect(arama).toBeVisible();

  // Proje adında Türkçe/aksansız arama
  await arama.fill('osmanli');
  await expect(projeKarti(page, 'Osmanlı Tarihi II')).toBeVisible();
  await expect(projeKarti(page, 'İpek Yolu Araştırması')).toHaveCount(0);
  await expect(page.getByText('1 proje · Aktif')).toBeVisible();

  // Sohbet başlığında Türkçe/aksansız arama ve eşleşen sohbet satırı
  await arama.fill('timar');
  await expect(projeKarti(page, 'Osmanlı Tarihi II')).toBeVisible();
  await expect(projeKarti(page, 'İpek Yolu Araştırması')).toHaveCount(0);
  const sohbetSatiri = projeKarti(page, 'Osmanlı Tarihi II')
    .getByRole('link', { name: /Tımar sisteminin dönüşümü/ });
  await expect(sohbetSatiri).toBeVisible();
  await expect(sohbetSatiri).toHaveAttribute('href', /\/sohbet\/\d+$/);
  await sohbetSatiri.click();
  await expect(page).toHaveURL(/\/sohbet\/\d+$/);
  await expect(page.getByRole('heading', { name: 'Tımar sisteminin dönüşümü' })).toBeVisible();

  // Listeye dönünce arama ve sonuç korunur
  await page.goBack();
  await expect(page).toHaveURL(/\/projeler\?.*q=timar/);
  await expect(page.getByRole('searchbox', { name: 'Proje veya sohbet ara' })).toHaveValue('timar');
  await expect(projeKarti(page, 'Osmanlı Tarihi II')).toBeVisible();
  await expect(projeKarti(page, 'İpek Yolu Araştırması')).toHaveCount(0);

  // Detaya git ve detaydan geri dönünce arama kutusu ve sonuç korunur
  await projeKarti(page, 'Osmanlı Tarihi II')
    .getByRole('link', { name: 'Osmanlı Tarihi II', exact: true }).click();
  await expect(page).toHaveURL(/\/projeler\/osmanli-ii$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Osmanlı Tarihi II' })).toBeVisible();
  await page.getByRole('main').getByRole('button', { name: 'Projeler', exact: true }).click();
  await expect(page).toHaveURL(/\/projeler\?.*q=timar/);
  await expect(page.getByRole('searchbox', { name: 'Proje veya sohbet ara' })).toHaveValue('timar');
  await expect(projeKarti(page, 'Osmanlı Tarihi II')).toBeVisible();
  await expect(projeKarti(page, 'Osmanlı Tarihi II')
    .getByRole('link', { name: /Tımar sisteminin dönüşümü/ })).toBeVisible();
  await expect(projeKarti(page, 'İpek Yolu Araştırması')).toHaveCount(0);
});

test('sabitleme Sabitlenenler sekmesinde kalıcıdır ve bildirimdeki Geri al kaldırır', async ({ page, request }) => {
  await projeOlustur(request, 'osmanli-ii', 'Osmanlı Tarihi II', 'ders');
  await page.goto('/projeler');

  const osmanli = projeKarti(page, 'Osmanlı Tarihi II');
  await osmanli.getByRole('button', { name: 'Sabitle', exact: true }).click();
  const bildirim = page.getByRole('status').filter({ hasText: 'Sabitlenenlere eklendi' });
  await expect(bildirim).toBeVisible();
  await expect(osmanli.getByRole('button', { name: 'Sabitlemeyi kaldır', exact: true }))
    .toHaveAttribute('aria-pressed', 'true');

  await bildirim.getByRole('button', { name: 'Geri al', exact: true }).click();
  await expect(osmanli.getByRole('button', { name: 'Sabitle', exact: true }))
    .toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('status').filter({ hasText: 'Sabitlenenlere eklendi' })).toHaveCount(0);

  await page.getByRole('button', { name: /^Sabitlenenler/ }).click();
  await expect(page.getByRole('heading', { name: 'Henüz sabitlenmiş projen yok' })).toBeVisible();
  await page.getByRole('button', { name: /^Aktif/ }).click();

  // Yeniden sabitle ve yenilemede korunduğunu doğrula
  await projeKarti(page, 'Osmanlı Tarihi II')
    .getByRole('button', { name: 'Sabitle', exact: true }).click();
  await expect(projeKarti(page, 'Osmanlı Tarihi II')
    .getByRole('button', { name: 'Sabitlemeyi kaldır', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^Sabitlenenler/ }).click();
  await expect(page).toHaveURL(/sekme=sabit/);
  await expect(projeKarti(page, 'Osmanlı Tarihi II')).toBeVisible();
  await page.reload();
  const sabitKart = projeKarti(page, 'Osmanlı Tarihi II');
  await expect(sabitKart).toBeVisible();
  await expect(sabitKart.getByRole('button', { name: 'Sabitlemeyi kaldır', exact: true }))
    .toHaveAttribute('aria-pressed', 'true');
});

test('menüden arşivlenen proje Arşiv sekmesinde görünür ve Arşivden çıkar ile geri döner', async ({ page, request }) => {
  await projeOlustur(request, 'arsiv-projesi', 'Arşiv Projesi', 'genel');
  await page.goto('/projeler');

  const kart = projeKarti(page, 'Arşiv Projesi');
  await kart.getByRole('button', { name: 'Proje işlemleri' }).click();
  const menu = page.getByRole('dialog', { name: 'Arşiv Projesi' });
  await expect(menu).toBeVisible();
  await menu.getByRole('button', { name: 'Arşivle', exact: true }).click();
  await expect(menu).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Arşive taşındı' })).toBeVisible();
  await expect(projeKarti(page, 'Arşiv Projesi')).toHaveCount(0);

  await page.getByRole('button', { name: /^Arşiv/ }).click();
  await expect(page).toHaveURL(/sekme=arsiv/);
  const arsivKarti = projeKarti(page, 'Arşiv Projesi');
  await expect(arsivKarti).toBeVisible();
  await arsivKarti.getByRole('button', { name: 'Proje işlemleri' }).click();
  const arsivMenusu = page.getByRole('dialog', { name: 'Arşiv Projesi' });
  await arsivMenusu.getByRole('button', { name: 'Arşivden çıkar', exact: true }).click();
  await expect(arsivMenusu).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Arşivden çıkarıldı' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Arşiv boş' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Arşiv/ })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: /^Aktif/ }).click();
  await expect(projeKarti(page, 'Arşiv Projesi')).toBeVisible();
});

test('kısa ad önerilir, elle değiştirilir, kullanılan kısa ad reddedilir; yeniden adlandırma adresi değiştirmez', async ({ page }) => {
  await page.goto('/projeler');
  const diyalog = await yeniProjeDiyaloguAc(page);
  const adAlani = diyalog.getByRole('textbox', { name: 'Proje adı' });
  await adAlani.fill('Çağdaş Türkiye Tarihi');
  await expect(diyalog.getByText('/projeler/cagdas-turkiye-tarihi', { exact: true })).toBeVisible();
  const kisaAd = await projeAdresiniAc(diyalog);
  await expect(kisaAd).toHaveValue('cagdas-turkiye-tarihi');
  await kisaAd.fill('cagdas-tarih-ozel');
  await adAlani.fill('Çağdaş Türkiye Tarihi II');
  await expect(kisaAd).toHaveValue('cagdas-tarih-ozel');
  await diyalog.getByRole('button', { name: 'Projeyi oluştur', exact: true }).click();
  await expect(diyalog).toHaveCount(0);
  await expect(page).toHaveURL(/\/projeler\/cagdas-tarih-ozel$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Çağdaş Türkiye Tarihi II' })).toBeVisible();
  const projeAdresi = page.url();

  // Kullanılan kısa ad ile ikinci proje oluşturulamaz
  await page.goto('/projeler');
  const ikinciDiyalog = await yeniProjeDiyaloguAc(page);
  await ikinciDiyalog.getByRole('textbox', { name: 'Proje adı' }).fill('Başka Tarih Projesi');
  const ikinciKisaAd = await projeAdresiniAc(ikinciDiyalog);
  await ikinciKisaAd.fill('cagdas-tarih-ozel');
  await ikinciDiyalog.getByRole('button', { name: 'Projeyi oluştur', exact: true }).click();
  await expect(ikinciDiyalog.getByRole('alert')).toHaveText('Bu kimlikle bir proje zaten var.');
  await expect(ikinciDiyalog).toBeVisible();
  await ikinciDiyalog.getByRole('button', { name: 'Vazgeç', exact: true }).click();
  await expect(ikinciDiyalog).toHaveCount(0);

  // Menüden yeniden adlandır
  const kart = projeKarti(page, 'Çağdaş Türkiye Tarihi II');
  await expect(kart).toBeVisible();
  await kart.getByRole('button', { name: 'Proje işlemleri' }).click();
  const menu = page.getByRole('dialog', { name: 'Çağdaş Türkiye Tarihi II' });
  await expect(menu).toBeVisible();
  await menu.getByRole('button', { name: 'Yeniden adlandır', exact: true }).click();
  const adlandir = page.getByRole('dialog', { name: 'Projeyi yeniden adlandır' });
  await expect(adlandir).toBeVisible();
  const adGirdi = adlandir.getByRole('textbox', { name: 'Proje adı' });
  await expect(adGirdi).toHaveValue('Çağdaş Türkiye Tarihi II');
  await adGirdi.fill('Çağdaş Türkiye Tarihi III');
  await adlandir.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await expect(adlandir).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Proje adı değiştirildi' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Çağdaş Türkiye Tarihi III', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Çağdaş Türkiye Tarihi II', exact: true })).toHaveCount(0);
  await expect(page).toHaveURL(/\/projeler$/);

  // Yeni ad aynı adreste açılır, eski bağlantı da çalışır
  await page.getByRole('link', { name: 'Çağdaş Türkiye Tarihi III', exact: true }).click();
  await expect(page).toHaveURL(/\/projeler\/cagdas-tarih-ozel$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Çağdaş Türkiye Tarihi III' })).toBeVisible();

  await page.goto(projeAdresi);
  await expect(page.getByRole('heading', { level: 1, name: 'Çağdaş Türkiye Tarihi III' })).toBeVisible();
});

test('proje yanlış adla silinmez, doğru adla silinir ve bağlı takvim görevi projesiz kalır', async ({ page, request }) => {
  await takvimSaatiniSabitle(page);
  await projeOlustur(request, 'silinecek-proje', 'Silinecek Proje', 'genel');
  await gorevOlusturApi(request, {
    baslik: 'Silinen projeden kalan görev',
    gun: BUGUN_GUN,
    proje: 'silinecek-proje',
  });

  await page.goto('/projeler');
  const kart = projeKarti(page, 'Silinecek Proje');
  await kart.getByRole('button', { name: 'Proje işlemleri' }).click();
  const menu = page.getByRole('dialog', { name: 'Silinecek Proje' });
  await expect(menu).toBeVisible();
  await menu.getByRole('button', { name: 'Projeyi sil', exact: true }).click();

  const silDiyalogu = page.getByRole('dialog', { name: 'Projeyi sil' });
  await expect(silDiyalogu).toBeVisible();
  const silDugmesi = silDiyalogu.getByRole('button', { name: 'Projeyi sil', exact: true });
  await expect(silDugmesi).toBeDisabled();
  const adGirdi = silDiyalogu.getByRole('textbox', { name: 'Silmek için proje adı' });
  await adGirdi.fill('Yanlış Ad');
  await expect(silDugmesi).toBeDisabled();
  await expect(silDiyalogu.getByText(/Bu işlemin geri alma düğmesi yoktur/)).toBeVisible();
  await adGirdi.fill('Silinecek Proje');
  await expect(silDugmesi).toBeEnabled();
  await silDugmesi.click();
  await expect(silDiyalogu).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Proje silindi' })).toBeVisible();
  await expect(projeKarti(page, 'Silinecek Proje')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'İlk projeni oluştur' })).toBeVisible();

  await page.goto(`/takvim?gorunum=gorevler&tarih=${BUGUN_GUN}`);
  await expect(page.getByRole('heading', { level: 2, name: 'Görevler' })).toBeVisible();
  const icerik = page.getByRole('region', { name: 'Takvim içeriği' });
  await expect(icerik.getByText('Silinen projeden kalan görev')).toBeVisible();
  await expect(icerik.getByRole('button', { name: 'Silinen projeden kalan görev', exact: true })).toBeVisible();
  await expect(icerik.getByText('Silinecek Proje', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Proje süzgeci').getByRole('option', { name: 'Silinecek Proje' })).toHaveCount(0);
});

test('proje görevi Takvim ile iki yönlü çalışır, Takvimde gör bağlantısı süzgeçle açar ve liste Yaklaşan işlerde gösterir', async ({ page, request }) => {
  await takvimSaatiniSabitle(page);
  await projeOlustur(request, 'osmanli-ii', 'Osmanlı Tarihi II', 'ders');
  await projeOlustur(request, 'ipek-yolu', 'İpek Yolu Araştırması', 'arastirma');
  await sohbetOlusturApi(request, 'osmanli-ii', 'Genel tekrar');
  await gorevOlusturApi(request, {
    baslik: 'Diğer proje görevi',
    gun: '2026-12-11',
    proje: 'ipek-yolu',
  });

  await page.goto('/projeler/osmanli-ii');
  await expect(page.getByRole('heading', { level: 1, name: 'Osmanlı Tarihi II' })).toBeVisible();
  const gorevlerBolumu = page.getByRole('region', { name: 'Görevler' });
  await expect(gorevlerBolumu).toBeVisible();
  await expect(gorevlerBolumu.getByText('Henüz bir kayıt yok.')).toBeVisible();

  // Proje detayından "Görev ekle" ile görev ekle
  await page.getByRole('button', { name: 'Görev ekle', exact: true }).click();
  const ekleDiyalogu = page.getByRole('dialog', { name: 'Yeni görev' });
  await expect(ekleDiyalogu).toBeVisible();
  await expect(ekleDiyalogu.getByLabel('Proje', { exact: true })).toHaveValue('osmanli-ii');
  await ekleDiyalogu.getByLabel('Başlık', { exact: true }).fill('Tımar kartlarını hazırla');
  await ekleDiyalogu.getByLabel('Gün', { exact: true }).fill(BUGUN_GUN);
  await ekleDiyalogu.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await expect(ekleDiyalogu).toHaveCount(0);

  const gorevSatiri = gorevlerBolumu.getByRole('link', { name: 'Tımar kartlarını hazırla', exact: true });
  await expect(gorevSatiri).toBeVisible();
  await expect(gorevlerBolumu.getByText('Bugün', { exact: true })).toBeVisible();
  const haftalikGrafik = gorevlerBolumu.getByRole('group', { name: 'Haftalık açık görev sayısı' });
  await expect(haftalikGrafik.getByTitle(`${BUGUN_GUN}: 1 açık görev`)).toBeVisible();

  // "Takvimde gör" bağlantısı Görevler görünümünü o projeyle açar
  await gorevlerBolumu.getByRole('link', { name: 'Takvimde gör', exact: true }).click();
  await expect(page).toHaveURL(/\/takvim\?.*gorunum=gorevler/);
  await expect(page).toHaveURL(/proje=osmanli-ii/);
  await expect(page.getByRole('heading', { level: 2, name: 'Görevler' })).toBeVisible();
  await expect(page.getByLabel('Proje süzgeci')).toHaveValue('osmanli-ii');
  const takvimIcerik = page.getByRole('region', { name: 'Takvim içeriği' });
  await expect(takvimIcerik.getByRole('button', { name: 'Tımar kartlarını hazırla', exact: true })).toBeVisible();
  await expect(takvimIcerik.getByText('Diğer proje görevi')).toHaveCount(0);

  // Takvim'de tamamla
  const tamamlaKutucugu = takvimIcerik.getByRole('checkbox', { name: 'Tımar kartlarını hazırla tamamla' });
  await expect(tamamlaKutucugu).toBeVisible();
  await Promise.all([
    page.waitForResponse((yanit) => yanit.url().includes('/api/takvim/gorevler/')
      && yanit.request().method() === 'PATCH' && yanit.ok()),
    tamamlaKutucugu.click(),
  ]);
  await expect(takvimIcerik.getByRole('checkbox', { name: 'Tımar kartlarını hazırla yeniden aç' }))
    .toHaveAttribute('aria-checked', 'true');

  // Proje detayında "Bitti" ve açık sayısı düşer
  await page.goto('/projeler/osmanli-ii');
  const detayGorevler = page.getByRole('region', { name: 'Görevler' });
  await expect(detayGorevler.getByRole('link', { name: 'Tımar kartlarını hazırla', exact: true })).toBeVisible();
  await expect(detayGorevler.getByText('Bitti', { exact: true })).toBeVisible();
  const detayGrafik = detayGorevler.getByRole('group', { name: 'Haftalık açık görev sayısı' });
  await expect(detayGrafik.getByTitle(`${BUGUN_GUN}: 0 açık görev`)).toBeVisible();
  const yenidenAcDugmesi = detayGorevler.getByRole('button', { name: 'Yeniden aç', exact: true });
  await expect(yenidenAcDugmesi).toBeVisible();

  // Proje detayında yeniden aç → Takvim'de açık
  await Promise.all([
    page.waitForResponse((yanit) => yanit.url().includes('/api/takvim/gorevler/')
      && yanit.request().method() === 'PATCH' && yanit.ok()),
    yenidenAcDugmesi.click(),
  ]);
  await expect(detayGorevler.getByRole('button', { name: 'Tamamla', exact: true })).toBeVisible();
  await expect(detayGorevler.getByText('Bugün', { exact: true })).toBeVisible();
  await expect(detayGrafik.getByTitle(`${BUGUN_GUN}: 1 açık görev`)).toBeVisible();

  await page.goto(`/takvim?gorunum=gorevler&tarih=${BUGUN_GUN}`);
  const acikTakvimIcerik = page.getByRole('region', { name: 'Takvim içeriği' });
  const acikKutucuk = acikTakvimIcerik.getByRole('checkbox', { name: 'Tımar kartlarını hazırla tamamla' });
  await expect(acikKutucuk).toBeVisible();
  await expect(acikKutucuk).toHaveAttribute('aria-checked', 'false');

  // Liste ekranındaki "Yaklaşan işler" görevi gösterir
  await page.goto('/projeler');
  const yaklasan = page.getByRole('region', { name: 'Yaklaşan işler' });
  await expect(yaklasan).toBeVisible();
  await expect(yaklasan.getByRole('link', { name: 'Tımar kartlarını hazırla', exact: true })).toBeVisible();
  await expect(yaklasan.getByRole('link', { name: 'Osmanlı Tarihi II', exact: true })).toBeVisible();
});

test('proje hafızası kalemle düzenlenir, kaydedilir ve sayfa yenilenince korunur', async ({ page, request }) => {
  await projeOlustur(request, 'hafiza-projesi', 'Hafıza Projesi', 'arastirma');
  await page.goto('/projeler/hafiza-projesi');

  const bolum = page.getByRole('region', { name: 'Proje hafızası' });
  await expect(bolum).toBeVisible();
  await bolum.getByRole('button', { name: 'Hafızayı düzenle', exact: true }).click();

  const diyalog = page.getByRole('dialog', { name: 'Proje hafızası' });
  await expect(diyalog).toBeVisible();
  const yeniMetin = 'İnalcık makalelerini temel kaynak olarak kullan.';
  await diyalog.getByRole('textbox', { name: 'Ortak bağlam' }).fill(yeniMetin);
  await diyalog.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await expect(diyalog).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Proje hafızası güncellendi' })).toBeVisible();
  await expect(bolum.getByText(yeniMetin)).toBeVisible();

  await page.reload();
  const yenilenenBolum = page.getByRole('region', { name: 'Proje hafızası' });
  await expect(yenilenenBolum.getByText(yeniMetin)).toBeVisible();
});

test('boş projede Projeye başla kartı görünür ve sohbet açınca kaybolur', async ({ page, request }) => {
  await projeOlustur(request, 'bos-proje', 'Boş Proje', 'genel');
  await page.goto('/projeler/bos-proje');

  const baslaKarti = page.getByRole('region', { name: 'Projeye başla' });
  await expect(baslaKarti).toBeVisible();
  await expect(baslaKarti.getByRole('button', { name: /İlk sohbeti başlat/ })).toBeVisible();
  await expect(baslaKarti.getByRole('button', { name: /Dosya ekle/ })).toBeVisible();
  await expect(baslaKarti.getByRole('button', { name: /Görev planla/ })).toBeVisible();

  await baslaKarti.getByRole('button', { name: /İlk sohbeti başlat/ }).click();
  const diyalog = page.getByRole('dialog', { name: 'Yeni sohbet' });
  await expect(diyalog).toBeVisible();
  await diyalog.getByRole('textbox', { name: 'Sohbet adı' }).fill('İlk Sohbet');
  await diyalog.getByRole('button', { name: 'Sohbeti aç', exact: true }).click();
  await expect(page).toHaveURL(/\/sohbet\/\d+$/);
  await expect(page.getByRole('heading', { name: 'İlk Sohbet' })).toBeVisible();

  await page.goto('/projeler/bos-proje');
  await expect(page.getByRole('region', { name: 'Projeye başla' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Sohbetler · 1' })
    .getByRole('link', { name: /İlk Sohbet/ })).toBeVisible();
});

test('telefon ve tablette projeler listesi ve detayı temel akışı çalışır', { tag: '@telefon' }, async ({ page, request }, testInfo) => {
  await projeOlustur(request, 'mobil-proje', 'Mobil Proje', 'ders');
  await sohbetOlusturApi(request, 'mobil-proje', 'Mobil sohbet');

  await page.goto('/projeler');
  await expect(page.getByRole('heading', { level: 1, name: 'Projeler' })).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Proje veya sohbet ara' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Aktif/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Sabitlenenler/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Arşiv/ })).toBeVisible();
  const kart = projeKarti(page, 'Mobil Proje');
  await expect(kart).toBeVisible();
  await expect(kart.getByRole('link', { name: 'Mobil Proje', exact: true })).toBeVisible();
  await expect(kart.getByRole('link', { name: /Mobil sohbet/ })).toBeVisible();
  await expect(kart.getByRole('button', { name: 'Sabitle', exact: true })).toBeVisible();
  await expect(kart.getByRole('button', { name: 'Proje işlemleri' })).toBeVisible();
  await ekranGoruntusuAl(page, testInfo, 'projeler-temel');

  await kart.getByRole('link', { name: 'Mobil Proje', exact: true }).click();
  await expect(page).toHaveURL(/\/projeler\/mobil-proje$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Mobil Proje' })).toBeVisible();
  const sohbetBolumu = page.getByRole('region', { name: 'Sohbetler · 1' });
  const gorevBolumu = page.getByRole('region', { name: 'Görevler' });
  await expect(sohbetBolumu).toBeVisible();
  await expect(page.getByRole('region', { name: 'Dosyalar' })).toBeVisible();
  await expect(gorevBolumu).toBeVisible();
  await expect(page.getByRole('region', { name: 'Proje hafızası' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Yeni sohbet', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Görev ekle', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sınav modu', exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Proje işlemleri' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sabitle', exact: true })).toBeVisible();
  await ekranGoruntusuAl(page, testInfo, 'proje-detay-temel');

  // Geniş ekranda sohbetler solda, görevler sağda; telefonda tek sütun akışında altta
  const sohbetKutu = await sohbetBolumu.boundingBox();
  const gorevKutu = await gorevBolumu.boundingBox();
  expect(sohbetKutu).not.toBeNull();
  expect(gorevKutu).not.toBeNull();
  if (telefonMu(testInfo)) {
    expect(gorevKutu!.y).toBeGreaterThan(sohbetKutu!.y);
  } else {
    expect(gorevKutu!.x).toBeGreaterThan(sohbetKutu!.x);
  }

  await page.getByRole('button', { name: 'Proje işlemleri' }).click();
  const menu = page.getByRole('dialog', { name: 'Mobil Proje' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Yeniden adlandır', exact: true })).toBeVisible();
  await menu.getByRole('button', { name: 'Kapat', exact: true }).click();
  await expect(menu).toHaveCount(0);

  await page.getByRole('main').getByRole('button', { name: 'Projeler', exact: true }).click();
  await expect(page).toHaveURL(/\/projeler$/);
  await expect(projeKarti(page, 'Mobil Proje')).toBeVisible();
});

test('bulunmayan proje hata kartı gösterir ve koyu temada projeler okunur', { tag: '@telefon' }, async ({ page, request }, testInfo) => {
  await projeOlustur(request, 'osmanli-ii', 'Osmanlı Tarihi II', 'ders');
  await page.goto('/projeler/olmayan-proje-999');
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: 'Projeler', exact: true }).click();
  await expect(page).toHaveURL(/\/projeler$/);

  await temaSec(page, 'Koyu');
  await page.goto('/projeler');
  await expect(page.getByRole('link', { name: 'Osmanlı Tarihi II', exact: true })).toBeVisible();
  await ekranGoruntusuAl(page, testInfo, 'projeler-koyu');
});

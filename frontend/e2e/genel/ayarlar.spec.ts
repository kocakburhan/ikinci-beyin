import { expect, test } from '../yardimcilar/fixture';
import { ekranGoruntusuAl } from '../yardimcilar/genel';

test('görünüm kartında tema ve maskot adı (geçersiz, kaydet, kaldır) çalışır', async ({
  page,
}, testInfo) => {
  await page.goto('/ayarlar');
  await expect(page.getByRole('heading', { name: 'Ayarlar' })).toBeVisible();
  await ekranGoruntusuAl(page, testInfo, 'ayarlar-acik');

  // Tema seçimleri: Koyu -> Cihaza uy -> Koyu
  const temaGrubu = page.getByRole('radiogroup', { name: 'Tema' });
  await temaGrubu.getByRole('radio', { name: /^Koyu/ }).click();
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(30, 23, 25)');
  await ekranGoruntusuAl(page, testInfo, 'ayarlar-koyu');

  await temaGrubu.getByRole('radio', { name: /^Cihaza uy/ }).click();
  await expect(temaGrubu.getByRole('radio', { name: /^Cihaza uy/ })).toBeChecked();

  await temaGrubu.getByRole('radio', { name: /^Açık/ }).click();
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(251, 244, 241)');

  // Maskot adı: geçersiz ad hatası
  const maskotGirdi = page.getByLabel('Maskotun adı');
  const gorunumKarti = page.locator('section, div').filter({
    has: page.getByRole('heading', { name: 'Görünüm', exact: true }),
  }).first();
  await maskotGirdi.fill('123!');
  await gorunumKarti.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await expect(gorunumKarti.getByRole('alert')).toContainText('yalnızca harf');

  // Geçerli ad kaydet ve ana sayfada gör
  await maskotGirdi.fill('Pıtırcık');
  await gorunumKarti.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await expect(gorunumKarti.getByRole('status')).toHaveText('Maskotun adı kaydedildi.');

  await page.goto('/');
  await expect(page.getByText('Pıtırcık', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Civcivin adı')).toHaveCount(0);

  // Adı kaldır
  await page.goto('/ayarlar');
  await expect(page.getByLabel('Maskotun adı')).toHaveValue('Pıtırcık');
  await page.getByRole('button', { name: 'Adı kaldır', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Maskotun adı kaldırıldı.' })).toBeVisible();
  await expect(page.getByLabel('Maskotun adı')).toHaveValue('');
});

test('ana sayfadaki maskot adı daveti kapatılabilir', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Civcivine bir ad vermek ister misin?')).toBeVisible();
  await page.getByRole('button', { name: 'Şimdilik değil', exact: true }).click();
  await expect(page.getByText('Civcivine bir ad vermek ister misin?')).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Hoş geldin, Deniz' })).toBeVisible();
  await expect(page.getByText('Civcivine bir ad vermek ister misin?')).toHaveCount(0);
});

test('ana sayfadaki maskot adı davetinden ad kaydedilir', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Civcivine bir ad vermek ister misin?')).toBeVisible();
  const ad = page.getByLabel('Civcivin adı');
  await ad.fill('Evliya');
  await ad.press('Enter');
  await expect(page.getByText('Civcivine bir ad vermek ister misin?')).toHaveCount(0);
  await expect(page.getByText('Evliya', { exact: true })).toBeVisible();
});

test('bildirim tercihleri ve takvim ayarları güncellenip korunur', async ({ page }) => {
  await page.goto('/ayarlar');

  // Bildirim tercihleri
  const bildirimAlani = page.getByRole('group', { name: 'Tüm cihazlar için bildirim tercihleri' });
  await expect(bildirimAlani).toBeVisible();
  const degisiklikAnahtar = bildirimAlani.getByRole('switch', { name: /Onay bekleyen değişiklik/ });
  const ilkDurum = await degisiklikAnahtar.getAttribute('aria-checked');
  await degisiklikAnahtar.click();
  await expect(degisiklikAnahtar).toHaveAttribute(
    'aria-checked',
    ilkDurum === 'true' ? 'false' : 'true',
  );
  const tekrarAnahtar = bildirimAlani.getByRole('switch', { name: /Tekrar hatırlatmaları/ });
  if ((await tekrarAnahtar.getAttribute('aria-checked')) !== 'true') {
    await tekrarAnahtar.click();
    await expect(tekrarAnahtar).toHaveAttribute('aria-checked', 'true');
  }
  await bildirimAlani.getByLabel(/Tekrar saati/).fill('20:30');
  await bildirimAlani.getByRole('button', { name: 'Bildirim tercihlerini kaydet' }).click();
  await expect(page.getByText('Bildirim tercihleri kaydedildi.')).toBeVisible();

  // Takvim ayarları: geçersiz sınır hatası ve geçerli kaydetme
  const saatGirdi = page.getByLabel('Günlük sınır, saat');
  const dkGirdi = page.getByLabel('Günlük sınır, dakika');
  await saatGirdi.fill('0');
  await dkGirdi.fill('0');
  await dkGirdi.blur();
  await expect(page.getByText('Günlük çalışma sınırı 1 ile 16 saat arasında olmalı.')).toBeVisible();

  await saatGirdi.fill('5');
  await saatGirdi.blur();
  await expect(page.getByText('Kaydedildi', { exact: true })).toBeVisible();

  await page.getByLabel('Saatli işler için hatırlatma').selectOption('30');
  await expect(page.getByLabel('Saatli işler için hatırlatma')).toHaveValue('30');

  const sabahAnahtar = page.getByRole('switch', { name: /Sabah özeti/ });
  const sabahIlk = await sabahAnahtar.getAttribute('aria-checked');
  await sabahAnahtar.click();
  await expect(sabahAnahtar).toHaveAttribute(
    'aria-checked',
    sabahIlk === 'true' ? 'false' : 'true',
  );

  await page.getByLabel('Sabah özeti saati').fill('09:15');
  await page.getByLabel('Sabah özeti saati').blur();

  // Yenilemede ikisinin de korunduğunu doğrula
  await page.reload();
  await expect(page.getByLabel('Günlük sınır, saat')).toHaveValue('5');
  await expect(page.getByLabel('Saatli işler için hatırlatma')).toHaveValue('30');
  await expect(page.getByLabel('Sabah özeti saati')).toHaveValue('09:15');
  await expect(page.getByRole('switch', { name: /Sabah özeti/ })).toHaveAttribute(
    'aria-checked',
    sabahIlk === 'true' ? 'false' : 'true',
  );
  await expect(
    page
      .getByRole('group', { name: 'Tüm cihazlar için bildirim tercihleri' })
      .getByLabel(/Tekrar saati/),
  ).toHaveValue('20:30');
});

test('yedek durumu, dışa aktarma indirmesi ve kalıcı kurallar diyaloğu çalışır', async ({
  page,
}, testInfo) => {
  await page.goto('/ayarlar');

  // Gece yedeği durumu
  await expect(page.getByText('Gece yedeği')).toBeVisible();
  await expect(page.getByText('Bekleniyor', { exact: true })).toBeVisible();

  // Hepsini indir -> /api/disa-aktar indirme olayı
  const indirmeSozu = page.waitForEvent('download');
  await page.getByRole('button', { name: 'İndir', exact: true }).click();
  const indirme = await indirmeSozu;
  expect(indirme.suggestedFilename()).toMatch(/^ikinci-beyin-\d{4}-\d{2}-\d{2}\.zip$/);

  // Kalıcı kurallarım diyaloğu
  await expect(page.getByText('Henüz kalıcı kural eklenmedi')).toBeVisible();
  await page.getByRole('button', { name: 'Düzenle', exact: true }).click();
  const diyalog = page.getByRole('dialog', { name: 'Kalıcı kurallarım' });
  await expect(diyalog).toBeVisible();
  await expect(diyalog.getByText('Henüz bir kuralın yok.')).toBeVisible();

  await diyalog.getByLabel('Yeni kural ekle').fill('Kaynakları her zaman dipnotla göster');
  await diyalog.getByRole('button', { name: 'Ekle', exact: true }).click();
  await diyalog.getByLabel('Yeni kural ekle').fill('Silinecek geçici kural');
  await diyalog.getByRole('button', { name: 'Ekle', exact: true }).click();
  await ekranGoruntusuAl(page, testInfo, 'ayarlar-kurallar-diyalogu');

  await diyalog.getByRole('textbox', { name: 'Kural 1', exact: true }).fill('Tarih kaynaklarını dipnotla göster');
  await diyalog.getByRole('button', { name: 'Kural 2 sil' }).click();
  await diyalog.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await expect(diyalog).toHaveCount(0);

  await expect(page.getByText('“Tarih kaynaklarını dipnotla göster”')).toBeVisible();
  await page.reload();
  await expect(page.getByText('“Tarih kaynaklarını dipnotla göster”')).toBeVisible();
});

test('beyin bağlantısı kartı ile giriş ve güvenlik kartı çalışır', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
    },
  });

  await page.goto('/ayarlar');

  // Beyin bağlantısı kartı
  await expect(page.getByRole('heading', { name: 'Beyin bağlantısı' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'ChatGPT' })).toBeVisible();
  await expect(page.getByText('Bağlı', { exact: true })).toBeVisible();
  await expect(page.getByRole('progressbar', { name: '5 saatlik kullanım kalan kullanım' })).toHaveAttribute(
    'aria-valuenow',
    '80',
  );
  await expect(page.getByRole('progressbar', { name: 'Haftalık kullanım kalan kullanım' })).toHaveAttribute(
    'aria-valuenow',
    '70',
  );

  // Giriş ve güvenlik kartı: yeni giriş anahtarı ekleme
  await expect(page.getByRole('heading', { name: 'Giriş ve güvenlik' })).toBeVisible();
  await page.getByRole('button', { name: 'Yeni anahtar ekle' }).click();
  await expect(page.getByText('Yeni giriş anahtarı eklendi.')).toBeVisible();

  // Yedek şifre: kısa hata, uyuşmama hatası, kaydetme ve kaldırma
  await page.getByRole('button', { name: 'Şifre belirle / değiştir' }).click();
  await page.getByLabel('Yeni şifre (en az 10 karakter)').fill('kisa123');
  await page.getByLabel('Şifre (tekrar)').fill('kisa123');
  await page.getByRole('button', { name: 'Şifreyi kaydet' }).click();
  await expect(page.getByText('Yedek şifre en az 10 karakter olmalı.')).toBeVisible();

  await page.getByLabel('Yeni şifre (en az 10 karakter)').fill('OsmanliTarihi2026!');
  await page.getByLabel('Şifre (tekrar)').fill('FarkliSifre2026!');
  await page.getByRole('button', { name: 'Şifreyi kaydet' }).click();
  await expect(page.getByText('Yazdığın şifreler birbiriyle uyuşmuyor.')).toBeVisible();

  await page.getByLabel('Şifre (tekrar)').fill('OsmanliTarihi2026!');
  await page.getByRole('button', { name: 'Şifreyi kaydet' }).click();
  await expect(page.getByText('Yedek şifren kaydedildi.')).toBeVisible();

  await page.getByRole('button', { name: 'Şifreyi kaldır' }).click();
  await expect(page.getByText('Yedek şifre kaldırıldı.')).toBeVisible();

  // Açık oturumlar listesi
  await expect(page.getByText('Açık oturumlar')).toBeVisible();
  await expect(page.getByText('Bu cihaz', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'İptal et' }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Çıkış yap' })).toBeVisible();
});

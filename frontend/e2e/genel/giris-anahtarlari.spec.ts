import { expect, test } from '../yardimcilar/fixture';

test.use({ trace: 'off', screenshot: 'off' });

test('giriş anahtarını listeler, adlandırır ve yedek şifre varsa siler', async ({ page }) => {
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
  await page.getByRole('button', { name: 'Yeni anahtar ekle' }).click();
  const liste = page.getByRole('list', { name: 'Kayıtlı giriş anahtarları' });
  await expect(liste.getByText(/Oluşturulma:/)).toBeVisible();
  await expect(liste.getByText(/Son kullanım:/)).toHaveCount(0);

  await liste.getByRole('button', { name: 'Yeniden adlandır' }).click();
  const adlandir = page.getByRole('dialog', { name: 'Giriş anahtarını yeniden adlandır' });
  await adlandir.getByLabel('Anahtar adı').fill('Çalışma tableti');
  await adlandir.getByRole('button', { name: 'Adı kaydet' }).click();
  await expect(liste.getByText('Çalışma tableti')).toBeVisible();

  const sil = page.getByRole('dialog', { name: 'Giriş anahtarını sil' });
  await liste.getByRole('button', { name: 'Sil', exact: true }).click();
  await expect(sil).toContainText('Çalışma tableti');
  await sil.getByRole('button', { name: 'Vazgeç' }).click();
  await expect(liste.getByText('Çalışma tableti')).toBeVisible();

  await liste.getByRole('button', { name: 'Sil', exact: true }).click();
  await sil.getByRole('button', { name: 'Anahtarı sil' }).click();
  await expect(sil.getByRole('alert')).toContainText('Önce başka bir anahtar ekle ya da yedek şifre belirle.');
  await sil.getByRole('button', { name: 'Vazgeç' }).click();

  await page.getByRole('button', { name: 'Şifre belirle / değiştir' }).click();
  await page.getByLabel('Yeni şifre (en az 10 karakter)').fill('Sınama yedek şifresi');
  await page.getByLabel('Şifre (tekrar)').fill('Sınama yedek şifresi');
  await page.getByRole('button', { name: 'Şifreyi kaydet' }).click();
  await expect(page.getByText('Yedek şifren kaydedildi.')).toBeVisible();
  await liste.getByRole('button', { name: 'Sil', exact: true }).click();
  await sil.getByRole('button', { name: 'Anahtarı sil' }).click();
  await expect(page.getByText('Kayıtlı giriş anahtarı yok.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Çıkış yap' })).toBeVisible();
});

test('başka bir cihazı tek kullanımlık bağlantıyla ekler ve açık oturumlarda gösterir', async ({
  page, browser, baseURL,
}) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/ayarlar');
  await page.getByRole('button', { name: 'Başka cihaz ekle' }).click();
  const diyalog = page.getByRole('dialog', { name: 'Başka cihaz ekle' });
  await diyalog.getByLabel('Cihaz adı (isteğe bağlı)').fill('Çalışma bilgisayarı');
  await diyalog.getByRole('button', { name: 'Bağlantı oluştur' }).click();
  await expect(diyalog).toContainText('30 dakika içinde, yalnızca bir kez kullanılabilir.');
  const alan = diyalog.getByRole('textbox', { name: 'Eşleştirme bağlantısı' });
  await expect(alan).toHaveValue(/\/eslestir#/);
  const baglanti = await alan.inputValue();
  await diyalog.getByRole('button', { name: 'Bağlantıyı kopyala' }).click();
  await expect(diyalog.getByRole('status')).toHaveText('Bağlantı kopyalandı.');
  expect((await page.evaluate(() => navigator.clipboard.readText())) === baglanti).toBe(true);
  await diyalog.getByRole('button', { name: 'Kapat' }).click();

  const ikinciCihaz = await browser.newContext({ baseURL, locale: 'tr-TR' });
  try {
    const ikinciSayfa = await ikinciCihaz.newPage();
    await ikinciSayfa.goto(baglanti);
    await ikinciSayfa.getByRole('button', { name: 'Cihazı bağla' }).click();
    await ikinciSayfa.getByRole('button', { name: 'Şimdi değil' }).click();
    await expect(ikinciSayfa.getByRole('heading', { name: 'Hoş geldin' })).toBeVisible();

    await page.getByRole('button', { name: 'Oturumları yenile' }).click();
    await expect(page.getByText('Çalışma bilgisayarı', { exact: true })).toBeVisible();
    await ikinciSayfa.goto(baglanti);
    await ikinciSayfa.getByRole('button', { name: 'Cihazı bağla' }).click();
    await expect(ikinciSayfa.getByRole('alert')).toContainText('Bu bağlantı geçersiz veya süresi dolmuş.');
  } finally {
    await ikinciCihaz.close();
  }
});

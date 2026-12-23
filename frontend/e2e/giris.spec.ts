import { test, expect } from './yardimcilar/fixture';
import { ayarlariAc } from './yardimcilar/arayuz';
import { kontrol } from './yardimcilar/kontrol';

// Eşleme kodu ve WebAuthn istekleri iz dosyasına girmesin.
test.use({ girisli: false, trace: 'off' });

test('ilk eşleme, geçiş anahtarı kaydı ve çıkıştan sonra iki giriş', async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });

  try {
    await page.goto('/eslestir');
    const { kod } = await kontrol<{ kod: string }>('eslestirme');
    await page.evaluate((parca) => { location.hash = parca; }, kod);
    await page.getByRole('textbox', { name: 'Cihaz adı' }).fill('E2E sanal cihaz');
    await page.getByRole('button', { name: 'Cihazı bağla' }).click();
    await page.getByRole('button', { name: 'Giriş anahtarı ekle' }).click();
    await expect(page.getByRole('main')).toBeVisible();
    const { credentials } = await cdp.send('WebAuthn.getCredentials', { authenticatorId });
    expect(credentials.length).toBe(1);

    for (let deneme = 0; deneme < 2; deneme++) {
      await ayarlariAc(page);
      await page.getByRole('button', { name: 'Çıkış yap' }).click();
      await expect(page.getByRole('heading', { name: 'Tekrar hoş geldin' })).toBeVisible();
      const oturum = page.waitForResponse((yanit) => new URL(yanit.url()).pathname === '/api/oturum');
      await page.goto('/');
      expect((await oturum).status()).toBe(401);
      await expect(page.getByRole('heading', { name: 'Tekrar hoş geldin' })).toBeVisible();
      const giris = page.waitForResponse(
        (yanit) => new URL(yanit.url()).pathname === '/api/giris/passkey/bitir',
      );
      await page.getByRole('button', { name: 'Parmak izi ya da ekran kilidiyle gir' }).click();
      expect((await giris).status()).toBe(200);
      await expect(page.getByRole('main')).toBeVisible();
      expect((await page.request.get('/api/oturum')).status()).toBe(200);
    }
  } finally {
    await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId });
    await cdp.detach();
  }
});

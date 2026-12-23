import { expect, test } from '../yardimcilar/fixture';
import { ekranGoruntusuAl, telefonMu } from '../yardimcilar/genel';

const TUM_SAYFALAR: ReadonlyArray<{ etiket: string; yol: RegExp; baslik?: RegExp }> = [
  { etiket: 'Ana sayfa', yol: /\/$/, baslik: /Hoş geldin/ },
  { etiket: 'Projeler', yol: /\/projeler$/, baslik: /^Projeler$/ },
  { etiket: 'Takvim', yol: /\/takvim/ },
  { etiket: 'Sohbetler', yol: /\/sohbetler$/ },
  { etiket: 'Kütüphane', yol: /\/kutuphane$/ },
  { etiket: 'Ansiklopedi', yol: /\/ansiklopedi$/ },
  { etiket: 'Atlas', yol: /\/atlas$/ },
  { etiket: 'Tekrar', yol: /\/tekrar$/ },
  { etiket: 'Gelen', yol: /\/gelen$/ },
  { etiket: 'Sitem', yol: /\/sitem$/ },
  { etiket: 'Ayarlar', yol: /\/ayarlar$/, baslik: /^Ayarlar$/ },
];

// Menü öğesinin adına rozet ("1 önemli bilgi bekliyor") eklenebilir.
const etiketDeseni = (etiket: string) => new RegExp(`(^|bekliyor\\s+)${etiket}(\\s|$)`);
const TELEFON_ALT_OGELER = new Set(['Ana sayfa', 'Projeler', 'Takvim', 'Ansiklopedi']);

test('yan menü veya alt çubuk + Daha fazla ile bütün sayfalar açılır', { tag: '@telefon' }, async ({ page }, testInfo) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Hoş geldin' })).toBeVisible();
  await ekranGoruntusuAl(page, testInfo, 'ana-sayfa');

  const telefon = telefonMu(testInfo);

  for (const sayfa of TUM_SAYFALAR) {
    if (telefon) {
      const altMenu = page.getByRole('navigation', { name: 'Alt menü' });
      if (TELEFON_ALT_OGELER.has(sayfa.etiket)) {
        await altMenu.getByRole('link', { name: etiketDeseni(sayfa.etiket) }).click();
      } else {
        await altMenu.getByRole('button', { name: /^Daha fazla/ }).click();
        const dahaFazlaBolgesi = page.getByRole('region', { name: 'Diğer sayfalar' });
        await expect(dahaFazlaBolgesi).toBeVisible();
        if (sayfa.etiket === 'Gelen') {
          await ekranGoruntusuAl(page, testInfo, 'daha-fazla-menusu');
        }
        await dahaFazlaBolgesi.getByRole('link', { name: sayfa.etiket, exact: true }).click();
        await expect(dahaFazlaBolgesi).toHaveCount(0);
      }
    } else {
      const yanMenu = page.getByRole('navigation', { name: 'Ana menü' });
      await yanMenu.getByRole('link', { name: etiketDeseni(sayfa.etiket) }).click();
    }

    await expect(page).toHaveURL(sayfa.yol);
    await expect(page.getByRole('heading', { name: 'Bu sayfa bulunamadı' })).toHaveCount(0);
    if (sayfa.baslik) {
      await expect(page.getByRole('heading', { name: sayfa.baslik })).toBeVisible();
    }
  }
});

test('bulunamadı sayfası gösterilir ve ana sayfaya dönülür', { tag: '@telefon' }, async ({ page }, testInfo) => {
  await page.goto('/olmayan-bir-sayfa-e2e');
  await expect(page.getByRole('heading', { name: 'Bu sayfa bulunamadı' })).toBeVisible();
  await expect(page.getByText('Aradığınız adres mevcut değil ya da taşınmış olabilir.')).toBeVisible();
  await ekranGoruntusuAl(page, testInfo, 'bulunamadi');

  await page.getByRole('link', { name: 'Ana sayfaya dön' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Hoş geldin' })).toBeVisible();
});

test('tarayıcı geri tuşu önceki sayfalara sırayla döner', { tag: '@telefon' }, async ({ page }, testInfo) => {
  const telefon = telefonMu(testInfo);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Hoş geldin' })).toBeVisible();

  if (telefon) {
    const altMenu = page.getByRole('navigation', { name: 'Alt menü' });
    await altMenu.getByRole('link', { name: 'Projeler', exact: true }).click();
  } else {
    await page.getByRole('navigation', { name: 'Ana menü' }).getByRole('link', { name: 'Projeler', exact: true }).click();
  }
  await expect(page).toHaveURL(/\/projeler$/);
  await expect(page.getByRole('heading', { name: 'Projeler' })).toBeVisible();

  if (telefon) {
    const altMenu = page.getByRole('navigation', { name: 'Alt menü' });
    await altMenu.getByRole('button', { name: /^Daha fazla/ }).click();
    await page.getByRole('region', { name: 'Diğer sayfalar' }).getByRole('link', { name: 'Ayarlar', exact: true }).click();
  } else {
    await page.getByRole('navigation', { name: 'Ana menü' }).getByRole('link', { name: 'Ayarlar', exact: true }).click();
  }
  await expect(page).toHaveURL(/\/ayarlar$/);
  await expect(page.getByRole('heading', { name: 'Ayarlar' })).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(/\/projeler$/);
  await expect(page.getByRole('heading', { name: 'Projeler' })).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Hoş geldin' })).toBeVisible();
});

import { apiJson, projeOlustur } from '../yardimcilar/api';
import { expect, test } from '../yardimcilar/fixture';
import { senaryoSec } from '../yardimcilar/kontrol';
import { mesajGonderVeBekle, SOHBET_SENARYOSU } from '../yardimcilar/sohbet';
import type { Sohbet } from '../../src/api/tipler';

const basliklar = { 'X-Beyin': '1' };
test.describe.configure({ timeout: 60_000 });

test.beforeEach(async () => {
  await senaryoSec(SOHBET_SENARYOSU);
});

function genelSohbet(request: import('@playwright/test').APIRequestContext, ad: string) {
  return request.post('/api/sohbetler', { headers: basliklar, data: { ad } }).then(apiJson<Sohbet>);
}

test('tablette liste ve sohbet yan yana: ad araması, geçiş, sohbete özel taslak, liste gizleme', async ({
  page,
  request,
}) => {
  const timar = await genelSohbet(request, 'Osmanlı’da Tımar düzeni');
  const devrim = await genelSohbet(request, 'Fransız Devrimi');

  await page.goto(`/sohbet/${devrim.id}`);
  const liste = page.getByRole('complementary', { name: 'Sohbet listesi' });
  await expect(liste).toBeVisible();
  await expect(liste.getByRole('link', { name: /Fransız Devrimi/ })).toHaveAttribute('aria-current', 'page');

  // Taslak yalnız kendi sohbetinde kalır.
  const mesajKutusu = page.getByRole('textbox', { name: 'Mesaj', exact: true });
  await mesajKutusu.fill('Devrim taslağı');

  await liste.getByRole('searchbox', { name: 'Sohbet adlarında ara' }).fill('timar');
  await expect(liste.getByText('1 sonuç')).toBeVisible();
  await liste.getByRole('link', { name: /Tımar/ }).click();
  await expect(page).toHaveURL(new RegExp(`/sohbet/${timar.id}$`));
  await expect(page.getByRole('heading', { name: 'Osmanlı’da Tımar düzeni' })).toBeVisible();
  await expect(mesajKutusu).toHaveValue('');
  // Sorgu sohbet değişince korunur.
  await expect(liste.getByRole('searchbox', { name: 'Sohbet adlarında ara' })).toHaveValue('timar');

  await liste.getByRole('button', { name: 'Aramayı temizle' }).click();
  await liste.getByRole('link', { name: /Fransız Devrimi/ }).click();
  await expect(mesajKutusu).toHaveValue('Devrim taslağı');

  // Liste sütunu gizlenip geri açılır; gizliyken model ve kota yine görünür.
  await page.getByRole('button', { name: 'Sohbet listesini gizle' }).click();
  await expect(liste).toBeHidden();
  await expect(page.getByRole('button', { name: /Model ve effort seçimi/ })).toBeVisible();
  await page.getByRole('button', { name: 'Sohbet listesini göster' }).click();
  await expect(liste).toBeVisible();
});

test('sohbet içi arama, alıntı, dönüştür isteği ve çalışma alanı', async ({ page, request }) => {
  const sohbet = await genelSohbet(request, 'Arşiv çalışması');
  await page.goto(`/sohbet/${sohbet.id}`);
  await mesajGonderVeBekle(page, 'Osmanlı arşivleri');
  await expect(page.getByText('tahrir defterleri temel kaynaktır.')).toBeVisible();

  // Sohbet içi arama: Türkçe katlama ile bulur, sayacı gösterir, kaynağı değiştirmez.
  await page.getByRole('button', { name: 'Bu sohbette ara' }).click();
  const arama = page.getByRole('searchbox', { name: 'Bu sohbette ara' });
  await arama.fill('ARSIV');
  await expect(page.getByText(/1 \/ \d+/)).toBeVisible();
  await arama.press('Escape');
  await expect(arama).toBeHidden();

  // Alıntı yazma alanına gelir, gönderilmeden görülür ve silinebilir.
  const mesajKutusu = page.getByRole('textbox', { name: 'Mesaj', exact: true });
  await page.getByRole('button', { name: 'Alıntıla' }).last().click();
  await expect(mesajKutusu).toHaveValue(/^> Osmanlı arşivlerinde/);
  await mesajKutusu.fill('');

  // Dönüştür: ders projesi yoksa sebebi ve yolu gösterir, hiçbir şey kaydetmez.
  await page.getByRole('button', { name: 'Dönüştür' }).last().click();
  const diyalog = page.getByRole('dialog', { name: 'Yanıtı dönüştür' });
  await expect(diyalog.getByRole('link', { name: "Projeler'e git" })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(diyalog).toBeHidden();

  // Ders projesi varken istek yazma alanına hazırlanır.
  await projeOlustur(request, 'osmanli-dersi', 'Osmanlı Dersi', 'ders');
  await page.getByRole('button', { name: 'Dönüştür' }).last().click();
  await diyalog.getByRole('radio', { name: /Tekrar kartı/ }).check();
  await diyalog.getByRole('combobox').selectOption({ label: 'Osmanlı Dersi' });
  await diyalog.getByRole('button', { name: /İsteği hazırla/ }).click();
  await expect(mesajKutusu).toHaveValue(/Osmanlı Dersi/);
  await expect(page.getByRole('button', { name: 'Gönder', exact: true })).toBeEnabled();

  // Çalışma alanı: bu sohbetteki değişiklik listelenir, mesaja götürür.
  await page.getByRole('button', { name: 'Çalışma alanı' }).click();
  const alan = page.getByRole('dialog', { name: 'Çalışma alanı' }).or(
    page.getByRole('complementary', { name: 'Çalışma alanı' }),
  );
  await expect(alan.getByText(/Değişiklikler/)).toBeVisible();
  await alan.getByRole('button', { name: /Mesaja git/ }).first().click();
  // Taslak ve konuşma yerinde kalır.
  await expect(mesajKutusu).toHaveValue(/Osmanlı Dersi/);
});

test('telefonda liste geçici panel olarak açılır, geri tuşu önce paneli kapatır', { tag: '@telefon' }, async ({
  page,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'telefon', 'Telefon düzeni');
  await projeOlustur(request, 'duzen-projesi', 'Düzen projesi');
  const birinci = await request
    .post('/api/projeler/duzen-projesi/sohbetler', { headers: basliklar, data: { ad: 'Birinci', harness: 'codex' } })
    .then(apiJson<Sohbet>);
  await request
    .post('/api/projeler/duzen-projesi/sohbetler', { headers: basliklar, data: { ad: 'İkinci', harness: 'codex' } })
    .then(apiJson<Sohbet>);

  await page.goto(`/sohbet/${birinci.id}`);
  await expect(page.getByRole('heading', { name: 'Birinci' })).toBeVisible();
  // Sil telefonda da doğrudan görünür.
  await expect(page.getByRole('button', { name: 'Sil', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Diğer sohbet araçları' }).click();
  await page.getByRole('menuitem', { name: /Sohbet listesi/ }).click();
  const liste = page.getByRole('dialog', { name: 'Sohbet listesi' });
  await expect(liste).toBeVisible();
  await expect(liste.getByRole('link', { name: /İkinci/ })).toBeVisible();

  await page.goBack();
  await expect(liste).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/sohbet/${birinci.id}$`));
  await expect(page.getByRole('heading', { name: 'Birinci' })).toBeVisible();

  // Yatay taşma yok.
  const tasma = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(tasma).toBeLessThanOrEqual(0);
});

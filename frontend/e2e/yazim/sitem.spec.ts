import { expect, test } from '../yardimcilar/fixture';
import { temaSec } from '../yardimcilar/arayuz';
import { kontrol } from '../yardimcilar/kontrol';
import { ekranGoruntusuAl, sitemeGit } from '../yardimcilar/yazim';

const SURUM_1 = '11111111111111111111111111111111';
const SURUM_2 = '22222222222222222222222222222222';

test('gerçek backend ile Sitem ekranı, önizleme araçları ve derleyici yokken hata durumunu sınar', async ({ page }, testInfo) => {
  await page.goto('/');
  await sitemeGit(page);

  await expect(page.getByText('Henüz yayında değil')).toBeVisible();
  await expect(page.getByText('Yayımlanmamış değişiklikler var.')).toBeVisible();
  await expect(page.getByText('Önizleme hazır olduğunda burada görünecek.')).toBeVisible();

  // Sürüm geçmişi boş durum
  await page.getByText('Sürüm geçmişi').click();
  await expect(page.getByText('Henüz yayımlanmış sürüm yok.')).toBeVisible();

  // Dil (TR / EN), cihaz boyutları ve site bölümleri
  await expect(page.locator('.site-adres')).toContainText('example.com');
  await page.getByRole('button', { name: 'İngilizce', exact: true }).click();
  await expect(page.getByRole('button', { name: 'İngilizce', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.site-adres')).toContainText('example.com/en/');

  await page.getByRole('button', { name: 'Hakkımda', exact: true }).click();
  await expect(page.locator('.site-adres')).toContainText('example.com/en/#hakkimda');

  await page.getByRole('button', { name: 'Türkçe', exact: true }).click();
  await page.getByRole('button', { name: 'Çalışmalarım', exact: true }).click();
  await expect(page.locator('.site-adres')).toContainText('example.com#calismalar');

  await page.getByRole('button', { name: 'Tablet', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Tablet', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Telefon', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Telefon', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Bilgisayar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Bilgisayar', exact: true })).toHaveAttribute('aria-pressed', 'true');

  // Önizleme hazırla: derleyici soketi test ortamında çalışmadığından iş hata durumuna düşer
  await page.getByRole('button', { name: 'Önizleme hazırla', exact: true }).click();
  await expect(page.getByText('Önizleme hazırlanıyor…')).toBeVisible();

  // Kuyruktaki site_derle işini yerel işleyiciyle koştur; derleyici yoksa hata kaydı oluşur
  await kontrol('isleri-calistir').catch(() => undefined);
  await page.reload();
  await expect(page.getByText('Son önizleme hazırlanamadı.')).toBeVisible();

  await ekranGoruntusuAl(page, testInfo, 'sitem-derleyici-hata');
});

test('yayın onayı bekleyen değişiklik, önizleme (TR/EN + cihaz), onay/ret ve önceki sürümlere dönüşü sınar', async ({ page }, testInfo) => {
  let canli: { surum: string; zaman: number } | null = { surum: SURUM_1, zaman: 1765000000 };
  let surumListesi: { surum: string; zaman: number }[] = [
    { surum: SURUM_1, zaman: 1765000000 },
  ];
  const sonOnizleme = { surum: SURUM_2, zaman: 1765350000 };

  await page.route('**/api/site/durum', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        canli,
        son_onizleme: sonOnizleme,
        son_is: { durum: 'bitti' },
        bekleyen_degisiklik: canli?.surum !== SURUM_2,
        onizleme_guncel: true,
      }),
    });
  });

  await page.route('**/api/site/surumler', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(surumListesi),
    });
  });

  await page.route('**/api/site/onizleme/**', async (route) => {
    const url = new URL(route.request().url());
    const ingilizce = url.pathname.includes('/en/');
    await route.fulfill({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html><body><main><h1>${ingilizce ? 'Deniz Örnek — History' : 'Deniz Örnek — Tarih'}</h1><section id="hakkimda">Hakkımda</section></main></body></html>`,
    });
  });

  await page.route('**/api/site/yayinla', async (route) => {
    const govde = route.request().postDataJSON() as { surum: string };
    canli = { surum: govde.surum, zaman: 1765360000 };
    surumListesi = [canli, ...surumListesi.filter((s) => s.surum !== canli!.surum)];
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(canli) });
  });

  await page.route('**/api/site/geri-al', async (route) => {
    const govde = route.request().postDataJSON() as { surum: string };
    canli = { surum: govde.surum, zaman: 1765370000 };
    surumListesi = [canli, ...surumListesi.filter((s) => s.surum !== canli!.surum)];
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(canli) });
  });

  await page.goto('/sitem');
  await expect(page.getByText('Yayın onayı bekliyor.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Canlı siteyi aç' })).toBeVisible();

  // Önizleme iframe TR ve EN
  const cerceve = page.frameLocator('iframe[title="Kişisel site önizlemesi"]');
  await expect(cerceve.getByRole('heading', { name: 'Deniz Örnek — Tarih' })).toBeVisible();
  await page.getByRole('button', { name: 'İngilizce', exact: true }).click();
  await expect(cerceve.getByRole('heading', { name: 'Deniz Örnek — History' })).toBeVisible();
  await page.getByRole('button', { name: 'Türkçe', exact: true }).click();
  await expect(cerceve.getByRole('heading', { name: 'Deniz Örnek — Tarih' })).toBeVisible();

  await ekranGoruntusuAl(page, testInfo, 'sitem-onay-bekliyor-acik');

  // Ret (Vazgeç) akışı
  await page.getByRole('button', { name: 'Yayınla', exact: true }).click();
  const onayDiyalog = page.getByRole('dialog', { name: 'Site yayımlansın mı?' });
  await expect(onayDiyalog).toBeVisible();
  await expect(onayDiyalog.getByText(/ön baskı kurallarını kontrol et/)).toBeVisible();
  await onayDiyalog.getByRole('button', { name: 'Vazgeç', exact: true }).click();
  await expect(onayDiyalog).toBeHidden();
  await expect(page.getByText('Yayın onayı bekliyor.')).toBeVisible();

  // Onay akışı
  await page.getByRole('button', { name: 'Yayınla', exact: true }).click();
  await onayDiyalog.getByRole('button', { name: 'Siteyi yayınla', exact: true }).click();
  await expect(page.getByText('Site yayımlandı.')).toBeVisible();
  await expect(page.getByText('Bekleyen değişiklik yok.')).toBeVisible();

  // Önceki sürümler listesi ve geri alma
  await page.getByText('Sürüm geçmişi · 2').click();
  await expect(page.getByText('Yayında', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Bu sürüme dön', exact: true }).click();
  await expect(page.getByText('Önceki sürüm yayına alındı.')).toBeVisible();

  // Koyu tema ekran görüntüsü
  await temaSec(page, 'Koyu');
  await page.goto('/sitem');
  await expect(page.getByRole('heading', { name: 'example.com' })).toBeVisible();
  await ekranGoruntusuAl(page, testInfo, 'sitem-koyu');
});

test('Sitem API hata durumunda uyarı ve yeniden dene akışını sınar', async ({ page }) => {
  let hataVer = true;
  await page.route('**/api/site/durum', async (route) => {
    if (hataVer) {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ kod: 'sunucu_hatasi', mesaj: 'Site servisine ulaşılamadı.' }),
      });
      return;
    }
    await route.continue();
  });

  await page.goto('/sitem');
  await expect(page.getByRole('alert')).toContainText('Site servisine ulaşılamadı.');
  hataVer = false;
  await page.getByRole('button', { name: 'Yeniden dene', exact: true }).click();
  await expect(page.getByText('Yayımlanmamış değişiklikler var.')).toBeVisible();
});

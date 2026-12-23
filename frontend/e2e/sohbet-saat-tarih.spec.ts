import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './yardimcilar/fixture';
import { temaSec } from './yardimcilar/arayuz';
import type { Mesaj } from '../src/api/tipler';

const GORUNTU_DIZINI = '/tmp/claude-1000/s/006095400460/scratchpad/agy/goruntu';

const UZUN_METINLER = [
  'Birinci soru: Osmanlı arşivlerinde tahrir defterlerinin XV. ve XVI. yüzyıl iktisadi tarihi açısından önemi nedir? Ayrıntılı özetler misin?',
  'İkinci soru: Mühimme defterleri ile şeriyye sicilleri arasındaki temel içerik ve bürokratik işlev farklarını madde madde açıklar mısın?',
  'Üçüncü soru: Vakfiye kayıtlarının şehir tarihi ve mahalle demografisi araştırmalarında nasıl kullanıldığını örneklerle anlatır mısın?',
  'Dördüncü soru: Tanzimat sonrası nezaret arşivlerinin sınıflandırılmasında dikkat edilmesi gereken tarihî bağlamlar nelerdir?',
  'Beşinci soru: Başbakanlık Osmanlı Arşivi kataloglarında fon kodlarını okurken izlenmesi gereken adımları kısaca sıralar mısın?',
];

async function yukariKaydir(page: Page, liste: Locator) {
  const kutu = await liste.boundingBox();
  if (!kutu) throw new Error('Mesaj listesi kutusu bulunamadı.');
  await page.mouse.move(kutu.x + kutu.width / 2, kutu.y + kutu.height / 2);
  await page.mouse.wheel(0, -600);
}

test(
  'mesaj saati, gün ayırıcıları ve kayan tarih kutucuğu açık ve koyu temada çalışır',
  { tag: '@telefon' },
  async ({ page }, testInfo) => {
    test.setTimeout(60_000);
    const proje = testInfo.project.name;
    await mkdir(GORUNTU_DIZINI, { recursive: true });

    // Yeni genel sohbet aç
    await page.goto('/sohbetler');
    await page.getByRole('button', { name: 'Yeni sohbet', exact: true }).click();
    await expect(page).toHaveURL(/\/sohbet\/\d+/);
    const sohbetUrl = page.url();

    // Ekranı taşıracak kadar gerçek mesaj gönder (5 tur = 10 mesaj)
    const kutu = page.getByRole('textbox', { name: 'Mesaj', exact: true });
    const gonder = page.getByRole('button', { name: 'Gönder', exact: true });
    for (let i = 0; i < UZUN_METINLER.length; i++) {
      await kutu.fill(UZUN_METINLER[i]);
      await expect(gonder).toBeEnabled({ timeout: 10_000 });
      await gonder.click();
      await expect(page.getByText('Bu, sahte modelin varsayılan yanıtı.')).toHaveCount(i + 1, {
        timeout: 15_000,
      });
      await expect(gonder).toBeVisible({ timeout: 15_000 });
    }

    // Backend'in sohbet/servis.py'deki mesaj.zaman alanı kontrol('saat') ile kaymadığından,
    // gerçek mesajlar kaydedildikten sonra GET /mesajlar yanıtındaki eski mesajların zamanını
    // önceki günlere çekerek çok günlü sohbeti sınarız.
    await page.route(/\/api\/sohbetler\/\d+\/mesajlar/, async (route) => {
      const yanit = await route.fetch();
      const veri = (await yanit.json()) as { mesajlar: Mesaj[]; sonraki_once: number | null };
      const simdi = Math.floor(Date.now() / 1000);
      const siraliIdler = [...veri.mesajlar].sort((a, b) => a.id - b.id).map((m) => m.id);
      const duzenli = veri.mesajlar.map((m) => {
        const sira = siraliIdler.indexOf(m.id);
        if (sira < 2) return { ...m, zaman: simdi - 10 * 86_400 };
        if (sira < 6) return { ...m, zaman: simdi - 86_400 };
        return m;
      });
      await route.fulfill({
        status: yanit.status(),
        headers: yanit.headers(),
        body: JSON.stringify({ ...veri, mesajlar: duzenli }),
      });
    });

    await page.reload();

    const liste = page.getByLabel('Mesaj geçmişi');
    await expect(liste).toBeVisible();

    // Her mesajda saat etiketi görünür ve HH:MM biçimindedir
    const saatler = liste.locator('time[aria-label^="Saat "]');
    await expect(saatler).toHaveCount(10);
    const saatSayisi = await saatler.count();
    for (let i = 0; i < saatSayisi; i++) {
      await expect(saatler.nth(i)).toBeVisible();
      await expect(saatler.nth(i)).toHaveText(/^\d{2}:\d{2}$/);
    }

    // Birden fazla gün ayırıcısı (eski tarih, Dün, Bugün)
    const ayiricilar = liste.getByRole('separator');
    await expect(ayiricilar).toHaveCount(3);
    await expect(liste.getByRole('separator', { name: 'Dün' })).toBeVisible();
    await expect(liste.getByRole('separator', { name: 'Bugün' })).toBeVisible();

    // Listenin kaydırılabilir olduğunu doğrula
    const kaydirilabilir = await liste.evaluate((el) => el.scrollHeight > el.clientHeight + 100);
    expect(kaydirilabilir).toBe(true);

    const kayanKutu = page.locator('div[aria-hidden="true"].pointer-events-none.top-2');

    // --- AÇIK TEMA ---
    await expect(kayanKutu).toHaveCSS('opacity', '0');
    await page.screenshot({ path: join(GORUNTU_DIZINI, `acik-${proje}-normal.png`) });

    await yukariKaydir(page, liste);
    await expect(kayanKutu).toHaveCSS('opacity', '1');
    await expect(kayanKutu.locator('span')).toBeVisible();
    await page.screenshot({ path: join(GORUNTU_DIZINI, `acik-${proje}-kayan.png`) });

    // ~1.2 sn gizleme + 0.5 sn geçiş sonrası kaybolur
    await expect(kayanKutu).toHaveCSS('opacity', '0', { timeout: 4_000 });

    // --- KOYU TEMA ---
    await temaSec(page, 'Koyu');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(30, 23, 25)');
    await page.goto(sohbetUrl);
    await expect(liste.getByRole('separator', { name: 'Bugün' })).toBeVisible();

    await expect(kayanKutu).toHaveCSS('opacity', '0');
    await page.screenshot({ path: join(GORUNTU_DIZINI, `koyu-${proje}-normal.png`) });

    await yukariKaydir(page, liste);
    await expect(kayanKutu).toHaveCSS('opacity', '1');
    await expect(kayanKutu.locator('span')).toBeVisible();
    await page.screenshot({ path: join(GORUNTU_DIZINI, `koyu-${proje}-kayan.png`) });

    await expect(kayanKutu).toHaveCSS('opacity', '0', { timeout: 4_000 });
  },
);

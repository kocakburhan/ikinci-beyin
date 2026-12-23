import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from '../yardimcilar/fixture';
import { projeOlustur } from '../yardimcilar/api';
import {
  BUGUN_GUN,
  etkinlikOlusturApi,
  gorevOlusturApi,
  hedefOlusturApi,
  takvimSaatiniSabitle,
} from '../yardimcilar/genel';

test.skip(!process.env.BEYIN_GORSEL, 'Görsel inceleme kapalı');

const BOYUTLAR = [
  { ad: '1280x800', width: 1280, height: 800 },
  { ad: '820x1180', width: 820, height: 1180 },
  { ad: '390x844', width: 390, height: 844 },
];
const KLASOR = process.env.BEYIN_GORSEL_KLASOR ?? join(process.cwd(), 'test-results', 'takvim-v4');

test('v4 ay, hızlı ekle ve düzenleyici', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'tablet', 'Boyutlar bu testte ayarlanır');
  test.setTimeout(300_000);
  mkdirSync(KLASOR, { recursive: true });
  await takvimSaatiniSabitle(page, new Date('2026-12-10T10:20:00+03:00'));
  const api = page.request;
  await projeOlustur(api, 'osmanli-tarihi', 'Osmanlı Tarihi II', 'ders');
  await projeOlustur(api, 'tez', 'Yüksek Lisans Tezi', 'yazim');
  await etkinlikOlusturApi(api, { baslik: 'Osmanlı Tarihi II dersi', tarih: '2026-12-08', baslangic: '10:00', bitis: '12:00', tekrar: 'haftalik', proje: 'osmanli-tarihi' });
  await etkinlikOlusturApi(api, { baslik: 'Danışman görüşmesi', tarih: BUGUN_GUN, baslangic: '15:00', bitis: '15:30', proje: 'tez' });
  await gorevOlusturApi(api, { baslik: 'Mohaç bölümünü oku', gun: BUGUN_GUN, saat: '13:00', sure: 90, proje: 'osmanli-tarihi' });
  await gorevOlusturApi(api, { baslik: 'Tez giriş bölümünü yaz', gun: '2026-12-11', saat: '09:30', sure: 120, proje: 'tez' });
  await gorevOlusturApi(api, { baslik: 'Kaynakça düzenle', gun: '2026-12-09', sure: 45, proje: 'tez' });
  await gorevOlusturApi(api, { baslik: 'İnalcık notlarını temize çek', gun: BUGUN_GUN, saat: '09:00', sure: 60, proje: 'osmanli-tarihi' });
  await gorevOlusturApi(api, { baslik: 'Arşiv taraması', gun: BUGUN_GUN, saat: '16:00', sure: 45, proje: 'tez' });
  await hedefOlusturApi(api, { baslik: 'Tez girişini bitir', donem: 'hafta', baslangic: '2026-12-07', bitis: '2026-12-13', olcu: 'elle', hedef_deger: 6, ilerleme: 2 });

  for (const tema of ['acik', 'koyu']) {
    await page.addInitScript((t) => localStorage.setItem('ikinci-beyin-tema', t), tema);
    for (const boyut of BOYUTLAR) {
      await page.setViewportSize({ width: boyut.width, height: boyut.height });
      await page.goto(`/takvim?gorunum=ay&tarih=${BUGUN_GUN}`);
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(300);

      // 1. Ay görünümü (390px'te güne tıklayıp gün panelini de aç)
      if (boyut.width <= 580) {
        await page.locator(`[data-ay-gun="${BUGUN_GUN}"]`).click();
        await page.waitForTimeout(200);
        await page.screenshot({ path: join(KLASOR, `v4-${tema}-${boyut.ad}-ay-panel.png`) });
      } else {
        await page.screenshot({ path: join(KLASOR, `v4-${tema}-${boyut.ad}-ay.png`) });
      }

      // 2. Hızlı ekle
      await page.getByRole('button', { name: 'Yeni ekle' }).click();
      await page.waitForTimeout(200);
      await page.getByLabel('Hızlı ekleme metni').fill('Yarın 14.00 tez yaz 90 dk #tez');
      await page.waitForTimeout(150);
      await page.screenshot({ path: join(KLASOR, `v4-${tema}-${boyut.ad}-hizli.png`) });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);

      // 3. Öğe düzenleyici (Mohaç bölümünü oku görevine tıkla)
      if (boyut.width <= 580) {
        await page.locator('.takvim-ay__panel-oge-dugme', { hasText: 'Mohaç' }).click();
      } else {
        await page.locator('.takvim-ay__oge', { hasText: 'Mohaç' }).click();
      }
      await page.getByRole('dialog').waitFor({ state: 'visible' });
      await page.waitForTimeout(250);
      await page.screenshot({ path: join(KLASOR, `v4-${tema}-${boyut.ad}-duzenleyici.png`) });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
    }
  }
});

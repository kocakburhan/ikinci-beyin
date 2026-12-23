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

const KLASOR =
  process.env.BEYIN_GORSEL_KLASOR ?? join(process.cwd(), 'test-results', 'takvim-v1-diyaloglar');

test('v1 koyu tema pencereler ve paneller', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'tablet', 'Boyutlar bu testte ayarlanır');
  test.setTimeout(300_000);
  mkdirSync(KLASOR, { recursive: true });
  await takvimSaatiniSabitle(page, new Date('2026-12-10T10:20:00+03:00'));

  const api = page.request;
  await projeOlustur(api, 'osmanli-tarihi', 'Osmanlı Tarihi II', 'ders');
  await projeOlustur(api, 'tez', 'Yüksek Lisans Tezi', 'yazim');
  await etkinlikOlusturApi(api, {
    baslik: 'Osmanlı Tarihi II dersi',
    tarih: '2026-12-08',
    baslangic: '10:00',
    bitis: '12:00',
    tekrar: 'haftalik',
    proje: 'osmanli-tarihi',
  });
  await etkinlikOlusturApi(api, {
    baslik: 'Danışman görüşmesi',
    tarih: BUGUN_GUN,
    baslangic: '15:00',
    bitis: '15:30',
    proje: 'tez',
  });
  await gorevOlusturApi(api, {
    baslik: 'Mohaç bölümünü oku',
    gun: BUGUN_GUN,
    saat: '13:00',
    sure: 90,
    proje: 'osmanli-tarihi',
  });
  await gorevOlusturApi(api, {
    baslik: 'Kaynakça düzenle',
    gun: '2026-12-09',
    sure: 45,
    proje: 'tez',
  });
  await gorevOlusturApi(api, {
    baslik: 'İnalcık notlarını temize çek',
    sure: 60,
    proje: 'osmanli-tarihi',
  });
  await gorevOlusturApi(api, {
    baslik: 'Arşiv belgelerinin transkripsiyonunu tamamla',
    sure: 90,
    proje: 'tez',
  });
  await hedefOlusturApi(api, {
    baslik: 'Tez girişini bitir',
    donem: 'hafta',
    baslangic: '2026-12-07',
    bitis: '2026-12-13',
    olcu: 'elle',
    hedef_deger: 6,
    ilerleme: 2,
  });

  await page.addInitScript(() => localStorage.setItem('ikinci-beyin-tema', 'koyu'));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/takvim?gorunum=hafta&tarih=${BUGUN_GUN}`);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(300);

  // 1. Zil paneli
  await page.getByRole('button', { name: 'Hatırlatıcılar' }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(KLASOR, 'koyu-diyalog-zil.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  // 2. Plan önerisi
  await page.getByRole('button', { name: 'Boşluklara yerleştir' }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(KLASOR, 'koyu-diyalog-plan-oneri.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  // 3. Gecikenler
  await page.getByRole('button', { name: /geciken görev/ }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(KLASOR, 'koyu-diyalog-gecikenler.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  // 4. Haftalık yük
  await page.getByRole('button', { name: 'Haftalık yük' }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(KLASOR, 'koyu-diyalog-haftalik-yuk.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  // 5. Odak penceresi (Odaklan -> sayaca tıkla)
  await page.getByRole('button', { name: 'Odaklan' }).click();
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: /Odak oturumu/ }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(KLASOR, 'koyu-diyalog-odak.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  // 6. Asistan paneli
  await page.getByRole('button', { name: 'Takvim asistanı' }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(KLASOR, 'koyu-panel-asistan.png') });

  // 7. Hedefler çubuğu (+ Hedef düğmesi)
  await page.goto(`/takvim?gorunum=hedefler&tarih=${BUGUN_GUN}`);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(KLASOR, 'koyu-1280x800-hedefler.png') });
});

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

// Yalnızca elle görsel inceleme için: BEYIN_GORSEL=1 ile çalışır.
test.skip(!process.env.BEYIN_GORSEL, 'Görsel inceleme kapalı');

const TUM_BOYUTLAR = [
  { ad: '1280x800', width: 1280, height: 800 },
  { ad: '1024x768', width: 1024, height: 768 },
  { ad: '820x1180', width: 820, height: 1180 },
  { ad: '390x844', width: 390, height: 844 },
];
const BOYUTLAR = TUM_BOYUTLAR.filter((b) => !process.env.BEYIN_GORSEL_BOYUT || process.env.BEYIN_GORSEL_BOYUT.split(',').includes(b.ad));
const GORUNUMLER = (process.env.BEYIN_GORSEL_GORUNUM ?? 'hafta,bugun,ay,gorevler,hedefler').split(',');
const KLASOR = process.env.BEYIN_GORSEL_KLASOR ?? join(process.cwd(), 'test-results', 'takvim-gorsel');

test('takvim ekranları', async ({ page }, testInfo) => {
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
  await gorevOlusturApi(api, { baslik: 'İnalcık notlarını temize çek', sure: 60, proje: 'osmanli-tarihi' });
  await gorevOlusturApi(api, { baslik: 'Arşiv belgelerinin transkripsiyonunu tamamla ve danışmana gönder', sure: 90, proje: 'tez' });
  await gorevOlusturApi(api, { baslik: 'Sunum slaytları', sure: 30 });
  await hedefOlusturApi(api, { baslik: 'Tez girişini bitir', donem: 'hafta', baslangic: '2026-12-07', bitis: '2026-12-13', olcu: 'elle', hedef_deger: 6, ilerleme: 2 });

  for (const tema of ['acik', 'koyu']) {
    await page.addInitScript((t) => localStorage.setItem('ikinci-beyin-tema', t), tema);
    for (const boyut of BOYUTLAR) {
      await page.setViewportSize({ width: boyut.width, height: boyut.height });
      for (const gorunum of GORUNUMLER) {
        await page.goto(`/takvim?gorunum=${gorunum}&tarih=${BUGUN_GUN}`);
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(400);
        await page.screenshot({ path: join(KLASOR, `${tema}-${boyut.ad}-${gorunum}.png`) });
      }
    }
  }
});

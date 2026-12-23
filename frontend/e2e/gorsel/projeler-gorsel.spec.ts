import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from '../yardimcilar/fixture';
import { projeOlustur } from '../yardimcilar/api';
import { BUGUN_GUN, gorevOlusturApi, takvimSaatiniSabitle } from '../yardimcilar/genel';

// Yalnızca elle görsel inceleme için: BEYIN_GORSEL=1 ile çalışır.
test.skip(!process.env.BEYIN_GORSEL, 'Görsel inceleme kapalı');

const TUM_BOYUTLAR = [
  { ad: '1280x850', width: 1280, height: 850 },
  { ad: '820x1110', width: 820, height: 1110 },
  { ad: '390x844', width: 390, height: 844 },
];
const BOYUTLAR = TUM_BOYUTLAR.filter((b) => !process.env.BEYIN_GORSEL_BOYUT || process.env.BEYIN_GORSEL_BOYUT.split(',').includes(b.ad));
const KLASOR = process.env.BEYIN_GORSEL_KLASOR ?? join(process.cwd(), 'test-results', 'projeler-gorsel');
const yaz = { 'X-Beyin': '1' };

test('projeler ekranları', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'tablet', 'Boyutlar bu testte ayarlanır');
  test.setTimeout(300_000);
  mkdirSync(KLASOR, { recursive: true });
  await takvimSaatiniSabitle(page, new Date('2026-12-10T10:20:00+03:00'));
  const api = page.request;
  await projeOlustur(api, 'osmanli-tarihi', 'Osmanlı Tarihi II', 'ders');
  await projeOlustur(api, 'ipek-yolu', 'İpek Yolu Araştırması', 'arastirma');
  await projeOlustur(api, 'tez', 'Yüksek Lisans Tezi', 'yazim');
  await projeOlustur(api, 'tarihin-izinde', 'Tarihin İzinde', 'icerik');
  await projeOlustur(api, 'okuma', 'Kişisel Okuma Arşivi', 'genel');
  await projeOlustur(api, 'orta-cag', 'Orta Çağ Tarihi', 'ders');
  for (const [proje, ad] of [
    ['ipek-yolu', 'Kervan yolları ve liman kentleri'],
    ['tez', 'İkinci bölümün ana argümanı'],
    ['osmanli-tarihi', 'Divan teşkilatı'],
    ['osmanli-tarihi', 'Lale Devri kaynakları'],
    ['osmanli-tarihi', 'Vize soru taslakları'],
    ['osmanli-tarihi', 'Tımar sisteminin dönüşümü'],
    ['orta-cag', 'Finale hazırlık'],
  ]) {
    const y = await api.post(`/api/projeler/${proje}/sohbetler`, { data: { ad, harness: 'codex' }, headers: yaz });
    if (!y.ok()) throw new Error(`sohbet açılamadı: ${y.status()} ${await y.text()}`);
  }
  await api.patch('/api/projeler/osmanli-tarihi', { data: { sabit: true }, headers: yaz });
  await api.patch('/api/projeler/tez', { data: { sabit: true }, headers: yaz });
  await api.patch('/api/projeler/orta-cag', { data: { arsivli: true }, headers: yaz });
  await api.put('/api/projeler/osmanli-tarihi/hafiza', {
    data: { metin: 'Ders kaynaklarına dayan. Kavramları karşılaştırırken benzerlikleri ve farkları ayrı ayrı göster.', surum: (await (await api.get('/api/projeler/osmanli-tarihi/hafiza')).json()).surum },
    headers: yaz,
  });
  await gorevOlusturApi(api, { baslik: 'Vize notlarını tamamla', gun: BUGUN_GUN, proje: 'osmanli-tarihi' });
  await gorevOlusturApi(api, { baslik: 'Tımar kartlarını tekrar et', gun: '2026-12-12', proje: 'osmanli-tarihi' });
  await gorevOlusturApi(api, { baslik: 'Deneme sorularını çöz', gun: '2026-12-12', proje: 'osmanli-tarihi' });
  await gorevOlusturApi(api, { baslik: 'Kaynakçayı gözden geçir', gun: '2026-12-11', proje: 'ipek-yolu' });
  await gorevOlusturApi(api, { baslik: 'Danışmana taslak gönder', gun: '2026-12-18', proje: 'tez' });

  for (const tema of ['acik', 'koyu']) {
    await page.addInitScript((t) => localStorage.setItem('ikinci-beyin-tema', t), tema);
    for (const boyut of BOYUTLAR) {
      await page.setViewportSize({ width: boyut.width, height: boyut.height });
      for (const [ad, yol] of [
        ['liste', '/projeler'],
        ['detay', '/projeler/osmanli-tarihi'],
        ['bos-detay', '/projeler/okuma'],
        ['arama', '/projeler?q=timar'],
      ]) {
        await page.goto(yol);
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(500);
        await page.screenshot({ path: join(KLASOR, `${tema}-${boyut.ad}-${ad}.png`), fullPage: ad === 'detay' });
      }
    }
  }
  // Liste görünümü ve menü (tablet açık tema).
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.goto('/projeler');
  await page.getByRole('button', { name: 'Liste' }).click().catch(() => {});
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(KLASOR, 'koyu-1280x850-liste-gorunumu.png') });
  await page.getByRole('button', { name: 'Kart' }).click();
  await page.getByRole('button', { name: /Daha fazla/ }).first().click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(KLASOR, 'koyu-1280x850-sohbetler-acik.png') });
  await page.getByRole('button', { name: 'Proje işlemleri' }).first().click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(KLASOR, 'koyu-1280x850-menu.png') });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Yeni proje' }).first().click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(KLASOR, 'koyu-1280x850-yeni-proje.png') });
  await page.keyboard.press('Escape');
  await page.goto('/projeler/osmanli-tarihi');
  await page.getByRole('button', { name: 'Görev ekle' }).first().click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(KLASOR, 'koyu-1280x850-gorev-ekle.png') });
});

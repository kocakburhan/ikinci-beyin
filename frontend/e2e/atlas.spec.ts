import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { APIRequestContext, Page } from '@playwright/test';
import { expect, test } from './yardimcilar/fixture';
import { apiJson, kaynakEkle, projeOlustur } from './yardimcilar/api';
import { telefonMu } from './yardimcilar/genel';
import { aramaDizininiGuncelle, htmlBelgesi } from './yardimcilar/kaynak';
import { kontrol } from './yardimcilar/kontrol';

const SELCUKLU_PROJE = 'e2e-selcuklu';
const ANTIK_PROJE = 'e2e-antik';
const SORU_ID = 's-merv-sinir';

// Harita verisi (ATLAS_VERI_DIZINI) yoksa veri isteyen testler başarısız olmaz, açıkça atlanır.
function atlasVerisiGerekli() {
  test.skip(
    !process.env.ATLAS_VERI_DIZINI,
    'ATLAS_VERI_DIZINI tanımlı değil: harita verisi gereken atlas testi atlandı.',
  );
}

async function sinirVerisiHazirMi(api: APIRequestContext) {
  atlasVerisiGerekli();
  const yanit = await api.get('/api/atlas-veri/dizin.json');
  const tur = yanit.headers()['content-type'] ?? '';
  if (yanit.status() !== 200 || !tur.includes('application/json')) {
    throw new Error(
      `Atlas harita verisi sunulmuyor (durum=${yanit.status()}, content-type=${tur || 'yok'}). ` +
        'ATLAS_VERI_DIZINI ortam değişkeni derlenmiş atlas-cikti dizinini göstermelidir.',
    );
  }
  const dizin = (await yanit.json()) as {
    siyasi?: string;
    siyasi_dilimler?: Array<{ adres?: string }>;
    zemin?: { kara?: string };
  };
  const siyasiVar = Boolean(dizin.siyasi || dizin.siyasi_dilimler?.length);
  if (!siyasiVar || !dizin.zemin?.kara) {
    throw new Error('Atlas dizin.json beklenen siyasi/zemin alanlarını içermiyor.');
  }
}

async function kasayiTohumla(page: Page) {
  const api = page.request;
  await projeOlustur(api, SELCUKLU_PROJE, 'Selçuklu Araştırması', 'arastirma');
  await projeOlustur(api, ANTIK_PROJE, 'Antik Çağ', 'genel');

  const selcukluKaynak = await kaynakEkle(
    api,
    htmlBelgesi(
      'Selçuklu Kronikleri',
      'Katvan Savaşı, Sultan Sencer ve Semerkand üzerine temel çalışma.',
      'selcuklu-kronikleri.html',
    ),
    SELCUKLU_PROJE,
  );
  const antikKaynak = await kaynakEkle(
    api,
    htmlBelgesi(
      'İskender Seferleri',
      'Gaugamela Savaşı üzerine temel çalışma.',
      'iskender-seferleri.html',
    ),
    ANTIK_PROJE,
  );

  await kontrol('senaryo', {
    adimlar: [
      {
        eslesme: 'Atlas verilerini hazırla',
        metin_parcalari: ['Atlas kayıtları, anlatı ve soru kasaya yazıldı.'],
        dosyalar: [
          {
            yol: 'wiki/olaylar/katvan-savasi.md',
            metin: [
              '---',
              'id: katvan-savasi',
              'tip: olay',
              'baslik: Katvan Savaşı',
              'durum: onayli',
              'olusturan: ai',
              'guncellendi: 2026-12-10',
              `kaynaklar: [${selcukluKaynak}]`,
              'tarih: "1141-09-09"',
              'konumlar:',
              '  - ad: Katvan Ovası',
              '    yer: semerkand',
              '    koordinat: [39.65, 66.96]',
              '    tarih: "1141-09-09"',
              '    tur: savas-alani',
              '    kesinlik: yaklasik',
              '    yaricap_km: 25',
              `    dayanak: ["[@${selcukluKaynak}, s. 12]"]`,
              '---',
              '',
              `9 Eylül 1141'de Karahıtaylar ile [[sultan-sencer|Sultan Sencer]] ordusu [[semerkand|Semerkand]] yakınlarında karşılaştı. [@${selcukluKaynak}]`,
              '',
            ].join('\n'),
          },
          {
            yol: 'wiki/kisiler/sultan-sencer.md',
            metin: [
              '---',
              'id: sultan-sencer',
              'tip: kisi',
              'baslik: Sultan Sencer',
              'durum: onayli',
              'olusturan: ai',
              'guncellendi: 2026-12-10',
              `kaynaklar: [${selcukluKaynak}]`,
              'dogum: "1086"',
              'olum: "1157"',
              'konumlar:',
              '  - ad: Merv',
              '    koordinat: [37.66, 61.83]',
              '    tarih: "1118/1157"',
              '    tur: yonetim-merkezi',
              '    kesinlik: kesin',
              `    dayanak: ["[@${selcukluKaynak}, s. 5]"]`,
              '  - ad: Tirmiz',
              '    koordinat: [37.224, 67.278]',
              '    tarih: "1141-09/1142"',
              '    tur: siginma',
              '    kesinlik: kesin',
              `    dayanak: ["[@${selcukluKaynak}, s. 15]"]`,
              '---',
              '',
              `Büyük Selçuklu hükümdarı. [[katvan-savasi|Katvan Savaşı]] sonrasında Tirmiz'e çekildi. [@${selcukluKaynak}]`,
              '',
            ].join('\n'),
          },
          {
            yol: 'wiki/yerler/semerkand.md',
            metin: [
              '---',
              'id: semerkand',
              'tip: yer',
              'baslik: Semerkand',
              'durum: onayli',
              'olusturan: ai',
              'guncellendi: 2026-12-10',
              `kaynaklar: [${selcukluKaynak}]`,
              'yer_turu: sehir',
              'modern_ad: Semerkand',
              'konum: Özbekistan',
              'koordinat: [39.654, 66.96]',
              '---',
              '',
              `Maveraünnehir'in önemli merkezi; [[katvan-savasi|Katvan Savaşı]] bu kentin yakınlarında yapıldı. [@${selcukluKaynak}]`,
              '',
            ].join('\n'),
          },
          {
            yol: 'wiki/olaylar/gaugamela-savasi.md',
            metin: [
              '---',
              'id: gaugamela-savasi',
              'tip: olay',
              'baslik: Gaugamela Savaşı',
              'durum: onayli',
              'olusturan: ai',
              'guncellendi: 2026-12-10',
              `kaynaklar: [${antikKaynak}]`,
              'tarih: "-0330"',
              'konumlar:',
              '  - ad: Gaugamela',
              '    koordinat: [36.36, 43.25]',
              '    tarih: "-0330"',
              '    tur: savas-alani',
              '    kesinlik: yaklasik',
              '    yaricap_km: 20',
              `    dayanak: ["[@${antikKaynak}, s. 1]"]`,
              '---',
              '',
              `Büyük İskender ile III. Darius arasında yapılan meydan savaşı. [@${antikKaynak}]`,
              '',
            ].join('\n'),
          },
          {
            yol: 'atlas/anlatilar/katvan-sonrasi.md',
            metin: [
              '---',
              'id: katvan-sonrasi',
              'tip: anlati',
              "baslik: \"Katvan'dan sonra\"",
              'grup: g-3fa91c',
              'uyeler: [katvan-savasi, sultan-sencer, semerkand]',
              'duraklar:',
              '  - metin: "9 Eylül 1141\'de Karahıtaylar Sencer\'in ordusunu Katvan\'da yendi. [[katvan-savasi]]"',
              '    kayit: katvan-savasi',
              '    yil: 1141',
              '    odak: {koordinat: [39.65, 66.96], yakinlik: 6}',
              '  - metin: "[[sultan-sencer|Sultan Sencer]] yenilginin ardından Tirmiz\'e çekildi."',
              '    kayit: sultan-sencer',
              '    yil: 1142',
              '    odak: {koordinat: [37.224, 67.278], yakinlik: 6}',
              '  - metin: "[[semerkand|Semerkand]] çevresi Karahıtay nüfuzuna girdi."',
              '    kayit: semerkand',
              '    yil: 1143',
              '    odak: {koordinat: [39.654, 66.96], yakinlik: 7}',
              '---',
              '',
            ].join('\n'),
          },
          {
            yol: `atlas/sorular/${SORU_ID}.md`,
            metin: [
              '---',
              `id: ${SORU_ID}`,
              'tip: atlas-soru',
              'hedef:',
              '  koordinat: [37.66, 61.83]',
              '  yil: 1141',
              'hedef_anahtari: "sinir:37.66,61.83:1141"',
              'durum: acik',
              'olusturuldu: "2026-12-10T10:00:00Z"',
              '---',
              '',
              '## Soru',
              '',
              '1141 sonbaharında Merv hangi devletin kontrolündeydi?',
              '',
              '## Denenen kaynaklar',
              '',
              '- TDV İslam Ansiklopedisi — Sencer maddesi',
              '',
            ].join('\n'),
          },
        ],
      },
    ],
  });

  await page.goto(`/projeler/${SELCUKLU_PROJE}`);
  await page.getByRole('button', { name: 'Yeni sohbet', exact: true }).click();
  await page.getByRole('textbox', { name: 'Sohbet adı' }).fill('Atlas tohumu');
  await page.getByRole('button', { name: 'Sohbeti aç' }).click();
  await page.getByRole('textbox', { name: 'Mesaj', exact: true }).fill('Atlas verilerini hazırla');
  await page.getByRole('button', { name: 'Gönder', exact: true }).click();

  const kart = page
    .getByRole('region', { name: 'Değişiklik kartı' })
    .filter({ hasText: 'Onayını bekliyor' });
  await expect(kart).toBeVisible({ timeout: 15_000 });
  await kart.getByRole('button', { name: 'Onayla', exact: true }).click();
  await expect(page.getByText('Değişiklikler onaylandı', { exact: true })).toBeVisible({
    timeout: 15_000,
  });

  await aramaDizininiGuncelle(api);
}

test('menüde Atlas görünür, Zaman yoktur ve /zaman yönlendirmesi çalışır', { tag: '@telefon' }, async ({
  page,
}, testInfo) => {
  await sinirVerisiHazirMi(page.request);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Hoş geldin' })).toBeVisible();

  if (telefonMu(testInfo)) {
    const altMenu = page.getByRole('navigation', { name: 'Alt menü' });
    await expect(altMenu.getByRole('link', { name: 'Zaman', exact: true })).toHaveCount(0);
    await altMenu.getByRole('button', { name: /^Daha fazla/ }).click();
    const dahaFazla = page.getByRole('region', { name: 'Diğer sayfalar' });
    await expect(dahaFazla).toBeVisible();
    await expect(dahaFazla.getByRole('link', { name: 'Atlas', exact: true })).toBeVisible();
    await expect(dahaFazla.getByRole('link', { name: 'Zaman', exact: true })).toHaveCount(0);
    await dahaFazla.getByRole('link', { name: 'Atlas', exact: true }).click();
  } else {
    const yanMenu = page.getByRole('navigation', { name: 'Ana menü' });
    await expect(yanMenu.getByRole('link', { name: 'Atlas', exact: true })).toBeVisible();
    await expect(yanMenu.getByRole('link', { name: 'Zaman', exact: true })).toHaveCount(0);
    await yanMenu.getByRole('link', { name: 'Atlas', exact: true }).click();
  }

  await expect(page).toHaveURL(/\/atlas(?:\?.*)?$/);

  await page.goto('/zaman?odak=katvan-savasi');
  await expect(page).toHaveURL(/\/atlas\?.*odak=katvan-savasi/);

  await page.goto(`/zaman?proje_id=${SELCUKLU_PROJE}&odak=katvan-savasi`);
  await expect(page).toHaveURL(
    new RegExp(`/projeler/${SELCUKLU_PROJE}/atlas\\?.*odak=katvan-savasi`),
  );
});

test('harita çizilir, yoğun döneme açılır, kayıt kartı ve yıl girişi çalışır', async ({
  page,
}) => {
  await sinirVerisiHazirMi(page.request);
  await kasayiTohumla(page);

  const konsolHatalari: string[] = [];
  const sayfaHatalari: string[] = [];
  const atlasVeriYanitlari: Array<{ url: string; status: number }> = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') konsolHatalari.push(msg.text());
  });
  page.on('pageerror', (err) => {
    sayfaHatalari.push(String(err));
  });
  page.on('response', (res) => {
    const yol = new URL(res.url()).pathname;
    if (yol.startsWith('/api/atlas-veri/')) {
      atlasVeriYanitlari.push({ url: yol, status: res.status() });
    }
  });

  await page.goto('/atlas');

  const tuval = page.locator('.atlas-harita-kabi canvas.maplibregl-canvas');
  await expect(tuval).toBeVisible({ timeout: 20_000 });
  const kutu = await tuval.boundingBox();
  expect(kutu && kutu.width > 100 && kutu.height > 100).toBeTruthy();

  // En yoğun dönem 1141 civarında olmalı (MÖ 330 değil)
  const yilDugmesi = page.getByTestId('atlas-secili-yil');
  await expect(yilDugmesi).toBeVisible();
  await expect
    .poll(async () => {
      const metin = (await yilDugmesi.innerText()).trim();
      const sayi = Number.parseInt(metin, 10);
      return Number.isFinite(sayi) && sayi >= 1090 && sayi <= 1160;
    }, { timeout: 15_000 })
    .toBe(true);

  // /api/atlas-veri isteklerinin tamamı 2xx veya 206 olmalı ve en az bir istek yapılmış olmalı
  await expect.poll(() => atlasVeriYanitlari.length, { timeout: 15_000 }).toBeGreaterThan(0);
  const hataliVeri = atlasVeriYanitlari.filter(
    (y) => !(y.status >= 200 && y.status < 300),
  );
  expect(hataliVeri).toEqual([]);

  // Dizin'den kayda tıklayınca kayıt kartı açılır
  await page.getByRole('button', { name: 'Dizin', exact: true }).click();
  const dizin = page.getByRole('region', { name: 'Atlas dizini' });
  await expect(dizin).toBeVisible();
  await dizin.getByRole('button', { name: /Katvan Savaşı/ }).click();

  const kayitKarti = page.locator('article.atlas-kart[data-kayit-id="katvan-savasi"]');
  await expect(kayitKarti).toBeVisible();
  await expect(kayitKarti.getByRole('heading', { name: 'Katvan Savaşı' })).toBeVisible();
  await expect(kayitKarti.getByText('Katvan Ovası')).toBeVisible();

  // Yıl girişi: "MÖ 330" ve "1141"
  await yilDugmesi.click();
  const yilPaneli = page.getByRole('region', { name: 'Yıla git' });
  await expect(yilPaneli).toBeVisible();
  await yilPaneli.getByRole('textbox', { name: 'Yıl' }).fill('MÖ 330');
  await yilPaneli.getByRole('button', { name: 'Git', exact: true }).click();
  await expect(yilDugmesi).toContainText('MÖ 330');

  await yilDugmesi.click();
  await expect(yilPaneli).toBeVisible();
  await yilPaneli.getByRole('textbox', { name: 'Yıl' }).fill('1141');
  await yilPaneli.getByRole('button', { name: 'Git', exact: true }).click();
  await expect(yilDugmesi).toContainText('1141');

  expect(konsolHatalari).toEqual([]);
  expect(sayfaHatalari).toEqual([]);
});

test('iz sür anlatısı listeden açılır ve ileri/geri duraklar çalışır', async ({ page }) => {
  await sinirVerisiHazirMi(page.request);
  await kasayiTohumla(page);

  await page.goto('/atlas');
  await expect(page.locator('.atlas-harita-kabi canvas.maplibregl-canvas')).toBeVisible({
    timeout: 20_000,
  });

  // İz sür: anlatıyı listeden aç, ileri/geri durak kullan
  await page.getByRole('button', { name: 'İz sür', exact: true }).click();
  const anlatiListesi = page.getByRole('list', { name: 'Anlatılar' });
  await expect(anlatiListesi).toBeVisible();
  await anlatiListesi.getByRole('button', { name: /Katvan'dan sonra/ }).click();

  const izSur = page.getByRole('article', { name: "İz sür: Katvan'dan sonra" });
  await expect(izSur).toBeVisible();
  await expect(izSur.getByText('1/3')).toBeVisible();
  await expect(izSur.getByRole('heading', { name: '1141' })).toBeVisible();

  await izSur.getByRole('button', { name: 'Sonraki durak', exact: true }).click();
  await expect(izSur.getByText('2/3')).toBeVisible();
  await expect(izSur.getByRole('heading', { name: '1142' })).toBeVisible();
  // Durağın kaydı seçilince harita durağın yılında kalır, kaydın doğum yılına sıçramaz.
  await expect(page.getByText(/1086 yılı için kayıtlı konum yok/)).toHaveCount(0);

  await izSur.getByRole('button', { name: 'Sonraki durak', exact: true }).click();
  await expect(izSur.getByText('3/3')).toBeVisible();
  await expect(izSur.getByRole('heading', { name: '1143' })).toBeVisible();

  await izSur.getByRole('button', { name: 'Önceki durak', exact: true }).click();
  await expect(izSur.getByText('2/3')).toBeVisible();
  await expect(izSur.getByRole('heading', { name: '1142' })).toBeVisible();

  await izSur.getByRole('button', { name: 'Anlatıyı kapat', exact: true }).click();
});

test('sorular işareti görünür, soru açılır ve cevap backend’e ulaşır', async ({ page }) => {
  await sinirVerisiHazirMi(page.request);
  await kasayiTohumla(page);

  await page.goto('/atlas');
  await expect(page.locator('.atlas-harita-kabi canvas.maplibregl-canvas')).toBeVisible({
    timeout: 20_000,
  });

  // Sorular: işaret görünür, soru açılır, cevap gönderilir ve backend'e ulaşır
  const sorularDugmesi = page.getByRole('button', { name: '1 soru cevap bekliyor' });
  await expect(sorularDugmesi).toBeVisible();
  await sorularDugmesi.click();

  const soruDiyalogu = page.getByRole('dialog', { name: 'Cevap bekleyen sorular' });
  await expect(soruDiyalogu).toBeVisible();
  await expect(
    soruDiyalogu.getByText('1141 sonbaharında Merv hangi devletin kontrolündeydi?'),
  ).toBeVisible();

  const cevapMetni = 'Büyük Selçuklu Devleti kontrolündeydi.';
  await soruDiyalogu.getByLabel('Cevabınız').fill(cevapMetni);

  const [cevapYaniti] = await Promise.all([
    page.waitForResponse(
      (res) =>
        new URL(res.url()).pathname === `/api/atlas/sorular/${SORU_ID}` &&
        res.request().method() === 'POST',
    ),
    soruDiyalogu.getByRole('button', { name: 'Gönder', exact: true }).click(),
  ]);
  expect(cevapYaniti.status()).toBe(200);
  await expect(sorularDugmesi).toHaveCount(0);

  const sorular = await page.request
    .get('/api/atlas/sorular')
    .then(apiJson<Array<{ id: string; durum: string; cevap: string | null }>>);
  const guncel = sorular.find((s) => s.id === SORU_ID);
  expect(guncel?.durum).toBe('cevaplandi');
  expect(guncel?.cevap).toBe(cevapMetni);
});

test('ansiklopedi MiniAtlas bağlantısı ve proje kapsamlı atlas çalışır', async ({ page }) => {
  await sinirVerisiHazirMi(page.request);
  await kasayiTohumla(page);

  // Ansiklopedi sayfasında MiniAtlas ve "Atlasta aç" bağlantısı
  await page.goto('/ansiklopedi/olaylar/katvan-savasi');
  const miniHarita = page.getByLabel('Katvan Savaşı harita önizlemesi');
  await miniHarita.scrollIntoViewIfNeeded();
  await expect(miniHarita).toBeVisible({ timeout: 15_000 });
  await expect(miniHarita.locator('canvas.maplibregl-canvas')).toBeVisible({ timeout: 20_000 });

  const miniKart = miniHarita.locator('..');
  const atlastaAc = miniKart.getByRole('link', { name: 'Atlasta aç', exact: true });
  await expect(atlastaAc).toHaveAttribute('href', '/atlas?odak=katvan-savasi');
  await atlastaAc.click();

  await expect(page).toHaveURL(/\/atlas\?.*odak=katvan-savasi/);
  await expect(page.locator('article.atlas-kart[data-kayit-id="katvan-savasi"]')).toBeVisible({
    timeout: 15_000,
  });

  // Proje içinden /projeler/:id/atlas yalnızca proje kayıtlarını gösterir
  await page.goto(`/projeler/${SELCUKLU_PROJE}/atlas`);
  await expect(page.locator('.atlas-harita-kabi canvas.maplibregl-canvas')).toBeVisible({
    timeout: 20_000,
  });

  await page.getByRole('button', { name: 'Dizin', exact: true }).click();
  const dizin = page.getByRole('region', { name: 'Atlas dizini' });
  await expect(dizin).toBeVisible();
  await expect(dizin.getByRole('button', { name: /Katvan Savaşı/ })).toBeVisible();
  await expect(dizin.getByRole('button', { name: /Sultan Sencer/ })).toBeVisible();
  await expect(dizin.getByRole('button', { name: /Semerkand/ })).toBeVisible();
  await expect(dizin.getByRole('button', { name: /Gaugamela Savaşı/ })).toHaveCount(0);
});

for (const tema of ['light', 'dark'] as const) {
  test(`yoğun zaman şeridinde kutular satıra sığar ve kesişmez (${tema})`, async ({ page }) => {
    const kayitlar = (['olay', 'kisi', 'kurum'] as const).flatMap((tip) =>
      Array.from({ length: 36 }, (_, i) => {
        const baslangic = 1140 + i % 10;
        const bitis = tip === 'olay' ? baslangic : baslangic + 40;
        return {
          id: `${tip}-${i}`, tip, baslik: `Zaman şeridinde uzun başlıklı ${tip} ${i}`,
          ozet: '', yol: '', tarih: { baslangic, bitis, edtf: String(baslangic),
            gosterim: String(baslangic), yaklasik: false, belirsiz: false, ozgun: null },
          koordinat: null, konumlar: [], guzergah: [], baglantilar: [], devletler: [],
          projeler: [], onem: 0, nufus: null,
        };
      }),
    );
    await page.emulateMedia({ colorScheme: tema });
    await page.route('**/api/atlas/kayitlar', (route) =>
      route.fulfill({ json: { kayitlar, aralik: { baslangic: 1140, bitis: 1189 } } }));
    await page.goto('/atlas?yil=1145');
    await expect(page.locator('.atlas-sayfasi.koyu')).toHaveCount(tema === 'dark' ? 1 : 0);

    for (const olcek of ['Yüzyıl', 'On yıl', 'Yıl']) {
      await page.getByRole('button', { name: olcek, exact: true }).click();
      for (const tur of ['olay', 'kisi', 'kurum']) {
        const serit = page.locator(`.atlas-serit.${tur}`);
        const etiketler = serit.locator('.atlas-yogunluk, .atlas-zkayit');
        await expect(etiketler.first()).toBeVisible();
        const hatalar = await serit.evaluate((el) => {
          const satir = el.getBoundingClientRect();
          const kutular = [...el.querySelectorAll('button')].map((b) => b.getBoundingClientRect());
          const hatalar: string[] = [];
          for (const [i, a] of kutular.entries()) {
            if (a.top < satir.top || a.bottom > satir.bottom || a.left < satir.left || a.right > satir.right)
              hatalar.push(`Satırdan taşan kutu ${i} (${a.left}, ${a.top}, ${a.right}, ${a.bottom})`);
            if (kutular.slice(i + 1).some((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom))
              hatalar.push(`Kesişen kutu ${i}`);
          }
          return hatalar;
        });
        expect(hatalar, `${olcek} / ${tur}`).toEqual([]);
      }
    }
  });
}

test('üretim derlemesi servis çalışanıyla vektör karolarını işler ve glifleri yükler', async ({ page }) => {
  atlasVerisiGerekli();
  test.slow();
  const { build, preview } = await import('vite');
  const outDir = await mkdtemp(join(tmpdir(), 'atlas-onizleme-'));
  let sunucu;
  try {
    const ayarlar = { build: { outDir }, logLevel: 'error' as const };
    await build(ayarlar);
    sunucu = await preview({ ...ayarlar, preview: { host: '127.0.0.1', port: 0 } });
    const adres = sunucu.httpServer.address();
    if (!adres || typeof adres === 'string') throw new Error('Önizleme adresi alınamadı.');
    const kok = `http://localhost:${adres.port}`;
    await page.goto(kok);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

    const hatalar: string[] = [];
    page.on('pageerror', (e) => hatalar.push(String(e)));
    // İlk arşiv başlığının okunması yeterli değil. Glif isteği vektör
    // katmanları işçide çözüldükten sonra gelir.
    const glif = page.waitForResponse((r) =>
      r.url().startsWith(kok + '/api/atlas-veri/') && r.url().endsWith('.pbf') && r.status() === 200);
    await Promise.all([glif, page.goto(kok + '/atlas?yil=1141')]);
    await expect(page.getByText('Haritanın bir bölümü yüklenemedi.')).toHaveCount(0);
    expect(hatalar).toEqual([]);
  } finally {
    await sunucu?.close();
    await rm(outDir, { recursive: true, force: true });
  }
});

test('üst çubuk, paneller ve harita kontrolleri birbirini örtmez', { tag: '@telefon' }, async ({ page }, testInfo) => {
  const telefon = telefonMu(testInfo);
  const kayit = {
    id: 'katvan', tip: 'olay', baslik: 'Katvan Savaşı', ozet: 'Özet', yol: '',
    tarih: { baslangic: 1141, bitis: 1141, edtf: '1141', gosterim: '1141', yaklasik: false,
      belirsiz: false, ozgun: null },
    koordinat: null, konumlar: [{ sira: 1, ad: 'Katvan', yer: null, dayanak: [], koordinat: [39.65, 66.96], tur: 'savas-alani',
      kesinlik: 'kesin', yaricap_km: null, tarih: { baslangic: 1141, bitis: 1141, edtf: '1141',
        gosterim: '1141', yaklasik: false, belirsiz: false, ozgun: null } }],
    guzergah: [], baglantilar: [], devletler: [], projeler: [], onem: 0, nufus: null,
  };
  await page.route('**/api/atlas/kayitlar', (route) =>
    route.fulfill({ json: { kayitlar: [kayit], aralik: { baslangic: 1141, bitis: 1141 } } }));
  await page.goto('/atlas?yil=1141');
  await expect(page.getByTestId('atlas-secili-yil')).toContainText('1141');

  const kutu = (l: import('@playwright/test').Locator) => l.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { l: r.left, t: r.top, r: r.right, b: r.bottom };
  });
  type Kutu = Awaited<ReturnType<typeof kutu>>;
  const kesisir = (a: Kutu, b: Kutu) => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;

  // Üst çubuk: dört sekme görünür alanda, tek satırda, araçlarla çakışmadan.
  const ust = await kutu(page.locator('.atlas-ust'));
  const araclar = await kutu(page.locator('.atlas-araclar'));
  for (const ad of ['Harita', 'Karşılaştır', 'İz sür', 'Dizin']) {
    const s = await kutu(page.locator('.atlas-sekmeler').getByRole('button', { name: ad, exact: true }));
    expect(s.l >= ust.l && s.r <= ust.r, `${ad} görünür alanda`).toBeTruthy();
    expect(kesisir(s, araclar), `${ad} araçlarla çakışmaz`).toBeFalsy();
  }
  if (!telefon) {
    const marka = await kutu(page.locator('.atlas-marka'));
    const sekmeler = await kutu(page.locator('.atlas-sekmeler'));
    expect(kesisir(marka, sekmeler)).toBeFalsy();
  }

  // Seçili yıl büyük yazılır.
  const boyut = await page.getByTestId('atlas-secili-yil').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(boyut).toBeGreaterThanOrEqual(24);

  const kontroller = page.locator('.atlas-sag-araclar .atlas-katman-kutu, .atlas-sag-araclar .atlas-yon-grubu');
  const kontrolKutulari = await Promise.all((await kontroller.all()).map(kutu));
  const ortulmez = async (panel: import('@playwright/test').Locator, ad: string) => {
    await expect(panel).toBeVisible();
    const p = await kutu(panel);
    if (telefon) {
      // Telefonda paneller alttan açılır ve sahneden taşmaz.
      const sahne = await kutu(page.locator('.atlas-sahne'));
      expect(p.b <= sahne.b + 1 && p.t >= sahne.t - 1, `${ad} sahnede`).toBeTruthy();
      return;
    }
    for (const k of kontrolKutulari) expect(kesisir(p, k), `${ad} kontrolleri örtmez`).toBeFalsy();
  };

  await page.locator('.atlas-sekmeler').getByRole('button', { name: 'Dizin', exact: true }).click();
  await ortulmez(page.locator('section.atlas-dizin-paneli'), 'Dizin');
  await page.locator('section.atlas-dizin-paneli').getByRole('button', { name: 'Kapat' }).click();

  await page.getByTestId('atlas-secili-yil').click();
  await ortulmez(page.getByRole('region', { name: 'Yıla git' }), 'Yıla git');
  await page.getByRole('region', { name: 'Yıla git' }).getByRole('button', { name: 'Kapat' }).click();

  // Karşılaştır'ın kapat düğmesi Katmanlar'ın üstüne binmez.
  await page.locator('.atlas-sekmeler').getByRole('button', { name: 'Karşılaştır', exact: true }).click();
  const kapat = page.locator('.atlas-karsilastir-kapat');
  await expect(kapat).toBeVisible();
  expect(kesisir(await kutu(kapat), await kutu(page.locator('.atlas-katman-kutu')))).toBeFalsy();
  await kapat.click();

  // Kayıt kartı: telefonda kontrollerin üstünde tam genişlik, tablette kontrollerden ayrı.
  await page.locator('.atlas-sekmeler').getByRole('button', { name: 'Dizin', exact: true }).click();
  await page.locator('section.atlas-dizin-paneli').getByRole('button', { name: /Katvan Savaşı/ }).click();
  const kart = page.locator('article.atlas-kart[data-kayit-id="katvan"]');
  await expect(kart).toBeVisible();
  await expect(page.getByRole('button', { name: 'Kartı kapat' })).toBeVisible();
  const kartKutu = await kutu(kart);
  if (telefon) {
    const ustteki = await page.getByRole('button', { name: 'Kartı kapat' }).evaluate((el) => {
      const r = el.getBoundingClientRect();
      return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('button') === el;
    });
    expect(ustteki, 'kartın kapat düğmesi tıklanabilir').toBeTruthy();
  } else {
    for (const k of kontrolKutulari) expect(kesisir(kartKutu, k)).toBeFalsy();
  }
});

test('zaman merceği açılır, sürüklenir, yıl farkı değişir ve kontrolleri örtmez', async ({ page }) => {
  await page.goto('/atlas?yil=1200');
  await expect(page.getByTestId('atlas-secili-yil')).toContainText('1200');
  await expect(page.locator('.atlas-harita-kabi canvas.maplibregl-canvas').first()).toBeVisible({ timeout: 20_000 });

  const kutu = (l: import('@playwright/test').Locator) => l.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { l: r.left, t: r.top, r: r.right, b: r.bottom };
  });
  type Kutu = Awaited<ReturnType<typeof kutu>>;
  const kesisir = (a: Kutu, b: Kutu) => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;

  const dugme = page.getByRole('button', { name: 'Zaman merceği', exact: true });
  await dugme.click();
  await expect(dugme).toHaveAttribute('aria-pressed', 'true');
  const cerceve = page.locator('.atlas-mercek-cerceve');
  await expect(cerceve).toBeVisible();
  await expect(cerceve.locator('.atlas-mercek-etiket')).toHaveText('1100');

  // Ayar çubuğu harita kontrollerinin üstüne binmez.
  const cubuk = await kutu(page.getByRole('region', { name: 'Zaman merceği' }));
  const kontroller = page.locator('.atlas-sag-araclar .atlas-katman-kutu, .atlas-sag-araclar .atlas-yon-grubu');
  for (const k of await Promise.all((await kontroller.all()).map(kutu))) {
    expect(kesisir(cubuk, k), 'mercek çubuğu kontrolleri örtmez').toBeFalsy();
  }

  // Sürükleme merceği taşır, haritayı kaydırmaz.
  const merkez = page.locator('.maplibregl-canvas').first();
  const once = await kutu(cerceve);
  const tutamak = await kutu(page.locator('.atlas-mercek-tutamak'));
  const x = (tutamak.l + tutamak.r) / 2;
  const y = (tutamak.t + tutamak.b) / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 60, y + 30, { steps: 6 });
  await page.mouse.up();
  const sonra = await kutu(cerceve);
  expect(Math.round(sonra.l - once.l)).toBe(-60);
  expect(Math.round(sonra.t - once.t)).toBe(30);
  await expect(merkez).toBeVisible();

  await page.getByRole('region', { name: 'Zaman merceği' }).getByRole('button', { name: '500', exact: true }).click();
  await expect(cerceve.locator('.atlas-mercek-etiket')).toHaveText('700');

  // Karşılaştır açılınca mercek kapanır.
  await page.locator('.atlas-sekmeler').getByRole('button', { name: 'Karşılaştır', exact: true }).click();
  await expect(cerceve).toHaveCount(0);
  await expect(dugme).toHaveAttribute('aria-pressed', 'false');
  await page.locator('.atlas-karsilastir-kapat').click();

  await dugme.click();
  await expect(cerceve.locator('.atlas-mercek-etiket')).toHaveText('700');
  await page.getByRole('button', { name: 'Zaman merceğini kapat' }).click();
  await expect(cerceve).toHaveCount(0);
});

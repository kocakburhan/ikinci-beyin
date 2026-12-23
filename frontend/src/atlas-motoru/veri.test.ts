import { describe, expect, it } from 'vitest';
import type { AtlasKaydi, AtlasTarih, SinirVerisiDizini } from '../api/atlas';
import { SOLMA_YILI, baglar, konumlar, siyasiAdres, solukluk, veriler, yakinlik, zoom, type Sahne } from './veri';
import { stil, yilFiltresi } from './stil';

const dizin: SinirVerisiDizini = {
  siyasi: '',
  etiketler: '',
  glifler: '',
  surum: '1',
  atif: '',
  zemin: { kara: '', kabartma: '', sehirler: '' },
  siyasi_dilimler: [
    { baslangic: -3399, bitis: -1, adres: 'a' },
    { baslangic: 0, bitis: 999, adres: 'b' },
  ],
};
function tarih(baslangic: number, bitis = baslangic): AtlasTarih {
  return { baslangic, bitis, edtf: '', gosterim: '', yaklasik: false, belirsiz: false, ozgun: null };
}
function kayit(id: string, ek: Partial<AtlasKaydi> = {}): AtlasKaydi {
  return {
    id,
    tip: 'yer',
    baslik: id,
    ozet: '',
    yol: '',
    tarih: null,
    koordinat: [40, 30],
    konumlar: [],
    guzergah: [],
    baglantilar: [],
    devletler: [],
    projeler: [],
    onem: 0,
    nufus: null,
    ...ek,
  };
}
const sahne: Sahne = {
  dizin,
  yil: 0,
  tema: 'acik',
  katman: {
    siyasi: true,
    kabartma: true,
    sehirler: true,
    baglantilar: true,
    guzergahlar: true,
    olay: true,
    kisi: true,
    kurum: true,
    yer: true,
  },
  secim: { kayit: null, vurgulananDonem: null },
  kayitlar: [],
};
describe('Siyasi kaynaklar', () => {
  it.each([
    [-3400, ''],
    [-3399, 'a'],
    [-329, 'a'],
    [-1, 'a'],
    [0, 'b'],
    [999, 'b'],
    [1000, ''],
  ] as const)('%i yılı %s dilimine düşer', (y, adres) => {
    expect(siyasiAdres(dizin, y)).toBe(adres);
  });
  it('tek dosya ve iki kapalı uç kullanır', () => {
    expect(siyasiAdres({ ...dizin, siyasi_dilimler: undefined, siyasi: 'tek' }, 0)).toBe('tek');
    expect(yilFiltresi(-329)).toEqual(['all', ['<=', ['get', 'bas'], -329], ['>=', ['get', 'son'], -329]]);
  });
  it('boş adresleri atlar, glifsiz devlet adları için yerel font kullanır', () => {
    const s = stil({ ...sahne, dizin: { ...dizin, etiketler: 'e' } });
    expect(Object.keys(s.sources)).toEqual(['siyasi', 'etiketler', 'kayit']);
    expect(s.glyphs).toBeUndefined();
    expect(s.layers.find((l) => l.id === 'etiket')).toMatchObject({
      layout: { 'text-font': ['Literata Italic', 'Literata', 'serif'] },
    });
  });
  it('glif varsa derleyicinin tireli yazı tipi adlarını kullanır', () => {
    const s = stil({ ...sahne, dizin: { ...dizin, etiketler: 'e', glifler: '/g/{fontstack}/{range}.pbf' } });
    expect(s.layers.find((l) => l.id === 'etiket')).toMatchObject({
      layout: { 'text-font': ['Literata-Italic'] },
    });
  });
  it('dönemi wd ile ve yalnız o yıl için vurgular', () => {
    const s = stil({
      ...sahne,
      kayitlar: [kayit('d', { tip: 'donem', devletler: ['Q1'] })],
      secim: { kayit: null, vurgulananDonem: 'd' },
    });
    expect(s.layers.find((l) => l.id === 'donem')).toMatchObject({
      filter: ['all', yilFiltresi(0), ['in', ['get', 'wd'], ['literal', ['Q1']]]],
    });
  });
  it('şehir nokta ve etiketini tek sembol katmanında birlikte gizler/gösterir', () => {
    const sAcik = stil({ ...sahne, dizin: { ...dizin, zemin: { ...dizin.zemin, sehirler: 's' } } });
    expect(sAcik.layers.find((l) => l.id === 'sehir-nokta')).toBeUndefined();
    expect(sAcik.layers.find((l) => l.id === 'sehir')).toMatchObject({
      type: 'symbol',
      layout: {
        'icon-image': 'atlas-sehir',
        'icon-optional': false,
        'text-optional': false,
      },
    });
    const sKoyu = stil({ ...sahne, tema: 'koyu', dizin: { ...dizin, zemin: { ...dizin.zemin, sehirler: 's' } } });
    expect(sKoyu.layers.find((l) => l.id === 'sehir')).toMatchObject({
      layout: { 'icon-image': 'atlas-sehir-gece' },
    });
  });
  it('kayıt işaretlerini düşük yakınlıkta küçülten zoom ifadesi kullanır', () => {
    const s = stil(sahne);
    for (const id of ['nokta', 'odak']) {
      const katman = s.layers.find((l) => l.id === id);
      expect(katman).toMatchObject({
        layout: { 'icon-size': ['interpolate', ['linear'], ['zoom'], 0.5, 0.45, 2.2, 0.62, 3.2, 0.78, 4.2, 1] },
      });
    }
  });
});
it('dünya ve şehir arasında kesirli ölçeği korur', () => {
  expect(zoom(2)).toBe(0);
  expect(zoom(10)).toBe(12);
  for (const n of [2, 3.7, 6, 10]) expect(yakinlik(zoom(n))).toBeCloseTo(n);
});
it('ondalıklı MÖ tarihi, yönetim merkezi ve yaklaşık alan', () => {
  const a = {
    ad: 'A',
    sira: 1,
    koordinat: [10, 20],
    tarih: tarih(-0.25),
    dayanak: [],
    yer: null,
    tur: 'ziyaret',
    kesinlik: 'bolge',
    yaricap_km: 20,
  } as const;
  const k = kayit('p', {
    tip: 'kisi',
    konumlar: [
      { ...a, koordinat: [10, 20], dayanak: [] },
      { ...a, koordinat: [12, 21], dayanak: [], tur: 'yonetim-merkezi' },
    ],
  });
  expect(konumlar(k, -1, false)).toHaveLength(1);
  expect(konumlar(k, -1, true)).toHaveLength(2);
  expect(konumlar(k, 0, true)).toHaveLength(0);
  const { features } = veriler({ ...sahne, yil: -1, kayitlar: [k] });
  expect(features[0].geometry).toEqual({ type: 'Point', coordinates: [20, 10] });
  expect(features[1].geometry.type).toBe('Polygon');
});
it('seçili bağlantıları kotaya katmaz ve karşılıklı bağı tek sayar', () => {
  const liste = [
    kayit('a', { baglantilar: ['b', 'c'] }),
    kayit('b', { baglantilar: ['a', 'c', 'd'] }),
    kayit('c'),
    kayit('d', { onem: 1 }),
  ];
  expect(baglar(liste, 'a', 1).map((b) => b.a + b.b)).toEqual(['bd', 'ab', 'ac']);
});
it('gelecekteki durakları atlar ve okuyucu rotasını sabit tutar', () => {
  const k = kayit('a', {
    guzergah: [-1, 0, 1].map((y) => ({
      ad: '',
      sira: y + 1,
      koordinat: [y, 30],
      dayanak: [],
      tarih: tarih(y),
    })),
  });
  const { features } = veriler({
    ...sahne,
    kayitlar: [k],
    okuyucu: {
      noktalar: [],
      rotalar: [
        {
          ad: '',
          noktalar: [
            [2, 3],
            [4, 5],
          ],
        },
      ],
    },
  });
  const cizgiler = features.flatMap((f) =>
    f.geometry.type === 'LineString' ? [f.geometry.coordinates] : [],
  );
  expect(cizgiler[0][0]).toEqual([30, -1]);
  expect(cizgiler[0].at(-1)).toEqual([30, 0]);
  expect(cizgiler[1]).toEqual([
    [3, 2],
    [5, 4],
  ]);
  const tam = veriler({ ...sahne, yil: 1, kayitlar: [k] }).features.find((f) => f.properties?.tur === 'rota');
  expect(tam?.geometry).toMatchObject({
    coordinates: expect.arrayContaining([
      [30, -1],
      [30, 0],
      [30, 1],
    ]),
  });
});
describe('Solan olay konumları', () => {
  const konum = (bas: number, bit = bas): AtlasKaydi['konumlar'][number] => ({
    ad: 'Katvan',
    sira: 1,
    koordinat: [39.65, 66.96] as [number, number],
    tarih: tarih(bas, bit),
    dayanak: [],
    yer: null,
    tur: 'savas-alani',
    kesinlik: 'kesin',
    yaricap_km: null,
  });
  const olay = kayit('katvan', { tip: 'olay', koordinat: null, konumlar: [konum(1141)] });

  it('olay bitişten sonra SOLMA_YILI boyunca solarak görünür, sonra kaybolur', () => {
    expect(konumlar(olay, 1140, false)).toHaveLength(0);
    expect(konumlar(olay, 1141, false)).toHaveLength(1);
    expect(konumlar(olay, 1141 + SOLMA_YILI, false)).toHaveLength(1);
    expect(konumlar(olay, 1142 + SOLMA_YILI, false)).toHaveLength(0);
    expect(solukluk(1141, 1141)).toBe(0);
    expect(solukluk(1141, 1143)).toBeCloseTo(2 / SOLMA_YILI);
    expect(solukluk(1141, 1141 + SOLMA_YILI)).toBe(1);
  });

  it('kişi konumları solmaz, yalnızca geçerli yılda görünür', () => {
    const kisi = kayit('sencer', { tip: 'kisi', koordinat: null, konumlar: [konum(1141)] });
    expect(konumlar(kisi, 1143, false)).toHaveLength(0);
  });

  it('solan nokta soluk değeri taşır, seçiliyse tam görünür', () => {
    const nokta = (secili: string | null) =>
      veriler({ ...sahne, yil: 1143, kayitlar: [olay], secim: { kayit: secili, vurgulananDonem: null } })
        .features.find((f) => f.properties?.tur === 'nokta')?.properties;
    expect(nokta(null)?.soluk).toBeCloseTo(2 / SOLMA_YILI);
    expect(nokta('katvan')?.soluk).toBe(0);
  });

  it('nokta, ad ve alan katmanları solukluğa göre saydamlaşır', () => {
    const katmanlar = stil({ ...sahne, yil: 1143, kayitlar: [olay] }).layers;
    for (const id of ['nokta', 'nokta-ad', 'alan']) {
      const k = katmanlar.find((l) => l.id === id) as { paint?: Record<string, unknown> };
      expect(JSON.stringify(k.paint), id).toContain('soluk');
    }
  });
});

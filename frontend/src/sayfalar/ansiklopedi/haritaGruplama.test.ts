import { describe, expect, it } from 'vitest';
import type { HaritaSayfaOzeti } from './haritaFizigi';
import {
  DIGER_KONU_BASLIK,
  DIGER_KONU_ID,
  DONEMLER_USTU_BASLIK,
  DONEMLER_USTU_ID,
  balonYaricapiHesapla,
  balonYerlesimiHesapla,
  deterministikToplulukBul,
  disBaglantiliMaddeleriBul,
  donemGruplariniHesapla,
  donemYilAraligi,
  kokDonemBul,
  konuGruplariniHesapla,
  sayfaKokDonemiBul,
} from './haritaGruplama';
import type { WikiHaritaDonemi } from './tipler';

function sayfa(
  id: string,
  baslik: string,
  baglantilar: string[] = [],
  donemler?: string[],
  tip: HaritaSayfaOzeti['tip'] = 'kisi',
): HaritaSayfaOzeti {
  return {
    id,
    tip,
    yol: `wiki/kisiler/${id}.md`,
    baslik,
    ozet: `${baslik} özeti`,
    esanlamlar: [],
    durum: 'onayli',
    guncellendi: '2026-12-10',
    kaynak_sayisi: 1,
    baglantilar,
    donemler,
  };
}

const ORNEK_DONEMLER: WikiHaritaDonemi[] = [
  { id: 'buyuk-selcuklu', baslik: 'Büyük Selçuklu Devleti', baslangic: 1037, bitis: 1157, ust_donem: null },
  { id: 'sencer-donemi', baslik: 'Sultan Sencer Dönemi', baslangic: 1118, bitis: 1157, ust_donem: 'buyuk-selcuklu' },
  { id: 'sencer-son-yillar', baslik: 'Sencer Son Yıllar', baslangic: 1150, bitis: 1157, ust_donem: 'sencer-donemi' },
  { id: 'osmanli', baslik: 'Osmanlı Dönemi', baslangic: 1299, bitis: 1922, ust_donem: null },
  { id: 'klasik-cag', baslik: 'Klasik Çağ', baslangic: 1453, bitis: 1600, ust_donem: 'osmanli' },
];

describe('haritaGruplama — dönem çözme', () => {
  it('alt dönem zincirini köke kadar çıkarır ve döngüye karşı korunur', () => {
    const harita = new Map<string, WikiHaritaDonemi>([
      ...ORNEK_DONEMLER.map((d) => [d.id, d] as const),
      ['dongu-a', { id: 'dongu-a', baslik: 'Döngü A', baslangic: 900, bitis: 950, ust_donem: 'dongu-b' }],
      ['dongu-b', { id: 'dongu-b', baslik: 'Döngü B', baslangic: 800, bitis: 850, ust_donem: 'dongu-a' }],
      ['kopuk', { id: 'kopuk', baslik: 'Kopuk', baslangic: 700, bitis: 750, ust_donem: 'olmayan-ust' }],
    ]);

    expect(kokDonemBul('sencer-son-yillar', harita)?.id).toBe('buyuk-selcuklu');
    expect(kokDonemBul('buyuk-selcuklu', harita)?.id).toBe('buyuk-selcuklu');
    expect(kokDonemBul('kopuk', harita)?.id).toBe('kopuk');
    expect(kokDonemBul('bilinmeyen', harita)).toBeNull();

    // Döngüde nereden girilirse girilsin deterministik olarak en erken başlayan düğüm seçilir
    expect(kokDonemBul('dongu-a', harita)?.id).toBe('dongu-b');
    expect(kokDonemBul('dongu-b', harita)?.id).toBe('dongu-b');
  });

  it('birden çok dönemi olan maddede en erken başlayan kök dönemi seçer', () => {
    const harita = new Map(ORNEK_DONEMLER.map((d) => [d.id, d] as const));
    const sira = new Map(ORNEK_DONEMLER.map((d, i) => [d.id, i] as const));

    const coklu = sayfa('ikta', 'İkta', [], ['klasik-cag', 'sencer-donemi'], 'kavram');
    expect(sayfaKokDonemiBul(coklu, harita, sira)).toBe('buyuk-selcuklu');

    const donemsiz = sayfa('tarihyazimi', 'Tarihyazımı', [], [], 'kavram');
    expect(sayfaKokDonemiBul(donemsiz, harita, sira)).toBe(DONEMLER_USTU_ID);

    const eskiYanit = sayfa('eski', 'Eski Yanıt', [], undefined, 'kavram');
    expect(sayfaKokDonemiBul(eskiYanit, harita, sira)).toBe(DONEMLER_USTU_ID);

    // Dönem sayfasının kendisi de (alt dönemse) kök dönemine toplanır
    const altDonemSayfasi = sayfa('sencer-donemi', 'Sultan Sencer Dönemi', [], [], 'donem');
    expect(sayfaKokDonemiBul(altDonemSayfasi, harita, sira)).toBe('buyuk-selcuklu');
  });

  it('dönem balonlarını kronolojik dizer, Dönemler üstü en sonda yer alır ve dönemler arası bağlantıları birleştirir', () => {
    const sayfalar = [
      sayfa('fatih', 'Fatih', ['sencer', 'kavram-x'], ['klasik-cag']),
      sayfa('sencer', 'Sultan Sencer', ['fatih', 'harezm'], ['sencer-donemi']),
      sayfa('harezm', 'Harezmşahlar', ['sencer'], ['buyuk-selcuklu']),
      sayfa('kavram-x', 'Devlet Geleneği', [], []),
    ];

    // Liste karışık sırada verilse bile sonuç kronolojiktir
    const sonuc = donemGruplariniHesapla(sayfalar, [
      ORNEK_DONEMLER[3], // osmanli
      ORNEK_DONEMLER[4], // klasik-cag
      ORNEK_DONEMLER[0], // buyuk-selcuklu
      ORNEK_DONEMLER[1], // sencer-donemi
    ]);

    expect(sonuc.balonlar.map((b) => b.id)).toEqual([
      'buyuk-selcuklu',
      'osmanli',
      DONEMLER_USTU_ID,
    ]);
    expect(sonuc.balonlar[0].maddeSayisi).toBe(2);
    expect(sonuc.balonlar[0].yilAraligi).toBe('1037–1157');
    expect(sonuc.balonlar[2].baslik).toBe(DONEMLER_USTU_BASLIK);
    expect(sonuc.balonlar[2].donemlerUstuMu).toBe(true);

    // fatih <-> sencer çift yönlü bağlantısı tek sayılır (sayi: 1); fatih -> kavram-x (sayi: 1)
    const selcukluOsmanli = sonuc.baglantilar.find(
      (b) => b.kaynak === 'buyuk-selcuklu' && b.hedef === 'osmanli',
    );
    expect(selcukluOsmanli?.sayi).toBe(1);

    const osmanliUstu = sonuc.baglantilar.find(
      (b) =>
        (b.kaynak === DONEMLER_USTU_ID && b.hedef === 'osmanli') ||
        (b.kaynak === 'osmanli' && b.hedef === DONEMLER_USTU_ID),
    );
    expect(osmanliUstu?.sayi).toBe(1);
  });

  it('donem_listesi boşsa tüm maddeler Dönemler üstü balonunda toplanır', () => {
    const sayfalar = [sayfa('a', 'A', ['b']), sayfa('b', 'B', [])];
    const sonuc = donemGruplariniHesapla(sayfalar, []);
    expect(sonuc.balonlar).toHaveLength(1);
    expect(sonuc.balonlar[0].id).toBe(DONEMLER_USTU_ID);
    expect(sonuc.balonlar[0].maddeSayisi).toBe(2);
    expect(sonuc.baglantilar).toHaveLength(0);
  });

  it('yıl aralığı biçimlendirmesi MÖ ve eksik uçları doğru yazar', () => {
    expect(donemYilAraligi(-500, -200)).toBe('MÖ 500–MÖ 200');
    expect(donemYilAraligi(1037, 1157)).toBe('1037–1157');
    expect(donemYilAraligi(1453, 1453)).toBe('1453');
    expect(donemYilAraligi(1923, null)).toBe('1923–…');
    expect(donemYilAraligi(null, 1453)).toBe('…–1453');
    expect(donemYilAraligi(null, null)).toBe('');
  });
});

describe('haritaGruplama — konu topluluk bulma', () => {
  it('iki belirgin kliki deterministik olarak iki ayrı konuya ayırır ve her çalıştırmada aynı sonucu verir', () => {
    // İki 4'lü klik arasında tek zayıf köprü (a1 - b1)
    const klikA = [
      sayfa('a1', 'Alp Arslan', ['a2', 'a3', 'a4', 'b1']),
      sayfa('a2', 'Malazgirt', ['a1', 'a3', 'a4']),
      sayfa('a3', 'Nizamülmülk', ['a1', 'a2', 'a4']),
      sayfa('a4', 'Nizamiye', ['a1', 'a2', 'a3']),
    ];
    const klikB = [
      sayfa('b1', 'Sultan Sencer', ['b2', 'b3', 'b4', 'a1']),
      sayfa('b2', 'Harezmşahlar', ['b1', 'b3', 'b4']),
      sayfa('b3', 'Katvan', ['b1', 'b2', 'b4']),
      sayfa('b4', 'Oğuz İsyanı', ['b1', 'b2', 'b3']),
    ];
    const izole1 = sayfa('z1', 'İzole Madde 1', []);
    const izole2 = sayfa('z2', 'İzole Madde 2', []);

    const sayfalar = [...klikA, ...klikB, izole1, izole2];
    const sonuc1 = konuGruplariniHesapla(sayfalar);
    // Farklı girdi sırasıyla tekrar çalıştır: sonuç birebir aynı olmalı!
    const sonuc2 = konuGruplariniHesapla([...sayfalar].reverse());

    expect(sonuc1.balonlar).toEqual(sonuc2.balonlar);
    expect(sonuc1.baglantilar).toEqual(sonuc2.baglantilar);

    // 2 normal konu + 1 "Diğer" konusu
    expect(sonuc1.balonlar).toHaveLength(3);
    const diger = sonuc1.balonlar.find((b) => b.id === DIGER_KONU_ID);
    expect(diger?.baslik).toBe(DIGER_KONU_BASLIK);
    expect(diger?.sayfaIdleri.sort()).toEqual(['z1', 'z2']);

    const normalKonular = sonuc1.balonlar.filter((b) => !b.digerMi);
    expect(normalKonular).toHaveLength(2);
    expect(normalKonular[0].maddeSayisi).toBe(4);
    expect(normalKonular[1].maddeSayisi).toBe(4);

    // Her normal konunun adı "A · B" biçiminde
    for (const k of normalKonular) {
      expect(k.baslik).toContain(' · ');
    }

    // İki konu arasında 1 köprü bağlantısı (a1 - b1)
    expect(sonuc1.baglantilar).toHaveLength(1);
    expect(sonuc1.baglantilar[0].sayi).toBe(1);
  });

  it('küme adını küme içi derecesi en yüksek iki maddeden oluşturur', () => {
    // Sıkı tek küme: merkez (derece 4), ikincil (derece 3), diğerleri (derece 2)
    const sayfalar = [
      sayfa('merkez', 'Sencer', ['ikincil', 'y1', 'y2', 'y3']),
      sayfa('ikincil', 'Harezmşahlar', ['merkez', 'y1', 'y2']),
      sayfa('y1', 'Katvan', ['merkez', 'ikincil']),
      sayfa('y2', 'Merv', ['merkez', 'ikincil']),
      sayfa('y3', 'Horasan', ['merkez']),
    ];

    const sonuc = konuGruplariniHesapla(sayfalar);
    expect(sonuc.balonlar).toHaveLength(1);
    expect(sonuc.balonlar[0].baslik).toBe('Sencer · Harezmşahlar');
  });

  it('tek maddelik dönemde o maddenin adını tek konu olarak döner', () => {
    const sonuc = konuGruplariniHesapla([sayfa('tek', 'Tımar', [])]);
    expect(sonuc.balonlar).toHaveLength(1);
    expect(sonuc.balonlar[0].baslik).toBe('Tımar');
    expect(sonuc.balonlar[0].digerMi).toBe(false);
  });

  it('tamamen bağlantısız çoklu maddeleri Diğer kümesinde toplar', () => {
    const sonuc = konuGruplariniHesapla([
      sayfa('a', 'Alpha', []),
      sayfa('b', 'Beta', []),
      sayfa('c', 'Gamma', []),
    ]);
    expect(sonuc.balonlar).toHaveLength(1);
    expect(sonuc.balonlar[0].id).toBe(DIGER_KONU_ID);
    expect(sonuc.balonlar[0].maddeSayisi).toBe(3);
  });

  it('deterministikToplulukBul boş girdiyle boş harita döner', () => {
    expect(deterministikToplulukBul([], []).size).toBe(0);
  });

  it('kümeden dışarıya bağlantısı olan maddeleri doğru tespit eder', () => {
    const tumu = [
      sayfa('a', 'A', ['b', 'dis']),
      sayfa('b', 'B', ['a']),
      sayfa('dis', 'Dış', ['b']),
      sayfa('ic-izole', 'İç İzole', []),
    ];
    const disBaglantililar = disBaglantiliMaddeleriBul(new Set(['a', 'b', 'ic-izole']), tumu);
    expect(Array.from(disBaglantililar).sort()).toEqual(['a', 'b']);
  });
});

describe('haritaGruplama — balon yarıçapı ve yerleşim', () => {
  it('balon yarıçapı madde sayısının kareköküyle artar', () => {
    const r1 = balonYaricapiHesapla(1, 100);
    const r25 = balonYaricapiHesapla(25, 100);
    const r100 = balonYaricapiHesapla(100, 100);
    expect(r1).toBeLessThan(r25);
    expect(r25).toBeLessThan(r100);
    // Karekök ölçek: 25'in 1 ile 100 arasındaki konumu ~0.44'tür (doğrusal 0.24'ten büyük)
    const oran = (r25 - r1) / (r100 - r1);
    expect(oran).toBeGreaterThan(0.4);
    expect(oran).toBeLessThan(0.5);
  });

  it('geniş ekranda soldan sağa, dar ekranda yukarıdan aşağı kronolojik dizer ve çakıştırmaz', () => {
    const ogeler = [
      { id: 'd1', baslik: 'D1', altMetin: '1000–1100', maddeSayisi: 10, ozelGrupMu: false },
      { id: 'd2', baslik: 'D2', altMetin: '1100–1200', maddeSayisi: 40, ozelGrupMu: false },
      { id: 'd3', baslik: 'D3', altMetin: '1200–1300', maddeSayisi: 20, ozelGrupMu: false },
    ];

    const genis = balonYerlesimiHesapla(ogeler, 1024, 600, 'kronolojik');
    expect(genis[0].x).toBeLessThan(genis[1].x);
    expect(genis[1].x).toBeLessThan(genis[2].x);
    expect(genis[0].y).toBe(genis[1].y);

    const dar = balonYerlesimiHesapla(ogeler, 390, 700, 'kronolojik');
    expect(dar[0].y).toBeLessThan(dar[1].y);
    expect(dar[1].y).toBeLessThan(dar[2].y);
    expect(dar[0].x).toBe(dar[1].x);

    // Çakışma kontrolü
    for (let i = 0; i < genis.length; i += 1) {
      for (let j = i + 1; j < genis.length; j += 1) {
        const mesafe = Math.hypot(genis[i].x - genis[j].x, genis[i].y - genis[j].y);
        expect(mesafe).toBeGreaterThan(genis[i].yaricap + genis[j].yaricap);
      }
    }
  });
});

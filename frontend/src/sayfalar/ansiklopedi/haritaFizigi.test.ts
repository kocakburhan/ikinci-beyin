import { describe, expect, it } from 'vitest';
import {
  dereceYaricapi,
  enBoyOraninaGoreOlcekle,
  fizigiIsit,
  fizikAdimi,
  fizikDurumuOlustur,
  grafFizikAyarlari,
  hizliYerlestir,
  sigdirKamerasiHesapla,
  yerelAgHesapla,
  type HaritaSayfaOzeti,
} from './haritaFizigi';

function ornekSayfa(
  id: string,
  tip: HaritaSayfaOzeti['tip'] = 'kisi',
  baglantilar: string[] = [],
  kaynakSayisi = 1,
): HaritaSayfaOzeti {
  return {
    id,
    tip,
    yol: `wiki/kisiler/${id}.md`,
    baslik: `Madde ${id}`,
    ozet: `${id} özeti`,
    esanlamlar: [],
    durum: 'onayli',
    guncellendi: '2026-12-10',
    kaynak_sayisi: kaynakSayisi,
    baglantilar,
  };
}

describe('haritaFizigi', () => {
  it('boş ve tek düğümlü veride kararlı çalışır', () => {
    const bos = fizikDurumuOlustur([]);
    expect(bos.dugumler).toHaveLength(0);
    expect(bos.kenarlar).toHaveLength(0);
    expect(bos.durdu).toBe(true);
    expect(fizikAdimi(bos)).toBe(false);
    expect(sigdirKamerasiHesapla(bos.dugumler, 800, 600)).toEqual({ x: 0, y: 0, olcek: 1 });

    const tek = fizikDurumuOlustur([ornekSayfa('tek', 'kavram', ['tek', 'olmayan'], 0)]);
    expect(tek.dugumler).toHaveLength(1);
    expect(tek.kenarlar).toHaveLength(0);
    expect(tek.dugumler[0].baglantisiz).toBe(true);
    expect(tek.dugumler[0].kaynaksiz).toBe(true);
    expect(tek.durdu).toBe(true);
    expect(fizikAdimi(tek)).toBe(false);

    const kamera = sigdirKamerasiHesapla(tek.dugumler, 800, 600);
    expect(Number.isFinite(kamera.x)).toBe(true);
    expect(Number.isFinite(kamera.y)).toBe(true);
    expect(kamera.olcek).toBeGreaterThan(0);
  });

  it('olmayan hedefleri ve öz-bağlantıları eler, çift yönlü kenarları tekilleştirir', () => {
    const sayfalar = [
      ornekSayfa('a', 'kisi', ['b', 'b', 'a', 'yok-boyle-biri'], 2),
      ornekSayfa('b', 'olay', ['a', 'c'], 0),
      ornekSayfa('c', 'yer', [], 1),
      ornekSayfa('d', 'kurum', ['olmayan-hedef'], 0),
    ];

    const durum = fizikDurumuOlustur(sayfalar);
    expect(durum.dugumler).toHaveLength(4);
    expect(durum.kenarlar).toHaveLength(2);

    const abKenari = durum.kenarlar.find(
      (k) =>
        (k.kaynak === 'a' && k.hedef === 'b') || (k.kaynak === 'b' && k.hedef === 'a'),
    );
    expect(abKenari?.ciftYonlu).toBe(true);

    const bcKenari = durum.kenarlar.find((k) => k.kaynak === 'b' && k.hedef === 'c');
    expect(bcKenari?.ciftYonlu).toBe(false);

    const dugumB = durum.dugumler[durum.dugumIndeksi.get('b')!];
    expect(dugumB.derece).toBe(2);
    expect(dugumB.gidenler).toEqual(['a', 'c']);
    expect(dugumB.gelenler).toEqual(['a']);
    expect(dugumB.kaynaksiz).toBe(true);
    expect(dugumB.baglantisiz).toBe(false);

    const dugumD = durum.dugumler[durum.dugumIndeksi.get('d')!];
    expect(dugumD.derece).toBe(0);
    expect(dugumD.baglantisiz).toBe(true);
    expect(dereceYaricapi(dugumB.derece)).toBeGreaterThan(dereceYaricapi(dugumD.derece));
  });

  it('soğuyup durur ve yeniden ısıtılabilir', () => {
    const sayfalar = [
      ornekSayfa('a', 'kisi', ['b', 'c']),
      ornekSayfa('b', 'olay', ['c']),
      ornekSayfa('c', 'yer', ['d']),
      ornekSayfa('d', 'donem', []),
    ];

    const durum = fizikDurumuOlustur(sayfalar);
    expect(durum.durdu).toBe(false);

    hizliYerlestir(durum, 400);
    expect(durum.durdu).toBe(true);
    expect(durum.sicaklik).toBe(0);

    for (const d of durum.dugumler) {
      expect(Number.isFinite(d.x)).toBe(true);
      expect(Number.isFinite(d.y)).toBe(true);
    }

    fizigiIsit(durum, 0.4);
    expect(durum.durdu).toBe(false);
    expect(durum.sicaklik).toBeGreaterThanOrEqual(0.4);
  });

  it('büyük veri setinde Barnes-Hut ile kararlı ve sonlu konumlar üretir', () => {
    const n = 220;
    const tipler: HaritaSayfaOzeti['tip'][] = [
      'kisi',
      'olay',
      'yer',
      'kurum',
      'kavram',
      'donem',
      'tartisma',
    ];
    const sayfalar: HaritaSayfaOzeti[] = [];

    for (let i = 0; i < n; i += 1) {
      const hedefler: string[] = [];
      if (i > 0) hedefler.push(`m-${i - 1}`);
      if (i > 5) hedefler.push(`m-${i % 7}`);
      sayfalar.push(ornekSayfa(`m-${i}`, tipler[i % tipler.length], hedefler, i % 4));
    }

    const durum = fizikDurumuOlustur(sayfalar);
    hizliYerlestir(durum, 40);

    for (const d of durum.dugumler) {
      expect(Number.isFinite(d.x)).toBe(true);
      expect(Number.isFinite(d.y)).toBe(true);
    }

    const kamera = sigdirKamerasiHesapla(durum.dugumler, 1024, 640);
    expect(Number.isFinite(kamera.x)).toBe(true);
    expect(Number.isFinite(kamera.y)).toBe(true);
    expect(kamera.olcek).toBeGreaterThan(0);
  });

  it('yerel ağ BFS hesabını 1, 2 ve 3 derinlikte doğru yapar', () => {
    // Zincir: n0 -> n1 -> n2 -> n3 -> n4 ve gelen: g1 -> n0
    const sayfalar = [
      ornekSayfa('n0', 'kisi', ['n1']),
      ornekSayfa('n1', 'olay', ['n2']),
      ornekSayfa('n2', 'yer', ['n3']),
      ornekSayfa('n3', 'kurum', ['n4']),
      ornekSayfa('n4', 'kavram', []),
      ornekSayfa('g1', 'donem', ['n0']),
      ornekSayfa('izole', 'tartisma', []),
    ];

    const durum = fizikDurumuOlustur(sayfalar);

    const d1 = yerelAgHesapla(durum, 'n0', 1);
    expect(Array.from(d1.gorunurIdler).sort()).toEqual(['g1', 'n0', 'n1']);

    const d2 = yerelAgHesapla(durum, 'n0', 2);
    expect(Array.from(d2.gorunurIdler).sort()).toEqual(['g1', 'n0', 'n1', 'n2']);

    const d3 = yerelAgHesapla(durum, 'n0', 3);
    expect(Array.from(d3.gorunurIdler).sort()).toEqual(['g1', 'n0', 'n1', 'n2', 'n3']);
    expect(d3.gorunurIdler.has('n4')).toBe(false);
    expect(d3.gorunurIdler.has('izole')).toBe(false);
  });

  it('portre oranda düğümleri dikey, geniş ekranda yatay yayar ve oran değişiminde yumuşakça ölçekler', () => {
    const tipler: HaritaSayfaOzeti['tip'][] = [
      'kisi',
      'olay',
      'yer',
      'kurum',
      'kavram',
      'donem',
      'tartisma',
    ];
    const sayfalar: HaritaSayfaOzeti[] = [];
    for (let i = 0; i < 21; i += 1) {
      const hedefler: string[] = [];
      if (i > 0) hedefler.push(`m-${i - 1}`);
      if (i > 2 && i % 2 === 0) hedefler.push(`m-${i - 3}`);
      sayfalar.push(ornekSayfa(`m-${i}`, tipler[i % tipler.length], hedefler, 1));
    }

    const kutuOrani = (dugumler: ReadonlyArray<{ x: number; y: number }>) => {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const d of dugumler) {
        if (d.x < minX) minX = d.x;
        if (d.x > maxX) maxX = d.x;
        if (d.y < minY) minY = d.y;
        if (d.y > maxY) maxY = d.y;
      }
      return (maxX - minX) / Math.max(1, maxY - minY);
    };

    // Portre mobil sahne (ör. 360x560 -> ~0.64)
    const portreOran = 360 / 560;
    const portreDurum = fizikDurumuOlustur(sayfalar, null, portreOran);
    hizliYerlestir(portreDurum, 220, grafFizikAyarlari(sayfalar.length, portreOran));
    expect(kutuOrani(portreDurum.dugumler)).toBeLessThan(0.95);

    // Geniş masaüstü sahne (ör. 1250x620 -> ~2.02)
    const genisOran = 1250 / 620;
    const genisDurum = fizikDurumuOlustur(sayfalar, null, genisOran);
    hizliYerlestir(genisDurum, 220, grafFizikAyarlari(sayfalar.length, genisOran));
    expect(kutuOrani(genisDurum.dugumler)).toBeGreaterThan(1.45);

    // Genişten portreye geçişte yumuşak ölçekleme + yeniden ısıtma dikey dağılıma döndürür
    const oncekiKutuOrani = kutuOrani(genisDurum.dugumler);
    const olceklendi = enBoyOraninaGoreOlcekle(genisDurum, genisOran, portreOran);
    expect(olceklendi).toBe(true);
    expect(kutuOrani(genisDurum.dugumler)).toBeLessThan(oncekiKutuOrani * 0.65);

    fizigiIsit(genisDurum, 0.45);
    hizliYerlestir(genisDurum, 160, grafFizikAyarlari(sayfalar.length, portreOran));
    expect(kutuOrani(genisDurum.dugumler)).toBeLessThan(0.95);
  });
});

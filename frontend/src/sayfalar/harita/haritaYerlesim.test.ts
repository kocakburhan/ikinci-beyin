import { describe, expect, it } from 'vitest';
import { yerlesimHesapla, type YerlesimGirdisi, type YerlesimKutusu } from './haritaYerlesim';

function kutuCakisiyorMu(a: YerlesimKutusu, b: YerlesimKutusu): boolean {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  return dx < (a.genislik + b.genislik) / 2 - 0.5 && dy < (a.yukseklik + b.yukseklik) / 2 - 0.5;
}

function cakismaYokDogrula(liste: readonly YerlesimKutusu[]) {
  for (let i = 0; i < liste.length; i++) {
    for (let j = i + 1; j < liste.length; j++) {
      expect(
        kutuCakisiyorMu(liste[i], liste[j]),
        `${liste[i].id} ile ${liste[j].id} çakışıyor`,
      ).toBe(false);
    }
  }
}

function dengesizAgacUret(toplam: number): YerlesimGirdisi[] {
  const dugumler: YerlesimGirdisi[] = [
    { id: 'kok', ust: null, genislik: 240, yukseklik: 100 },
  ];
  if (toplam <= 1) return dugumler;

  const anaDalSayisi = Math.min(5, toplam - 1);
  for (let i = 0; i < anaDalSayisi; i++) {
    dugumler.push({
      id: `d${i}`,
      ust: 'kok',
      genislik: 160 + ((i * 37) % 160),
      yukseklik: 70 + ((i * 29) % 110),
    });
  }

  let sayac = anaDalSayisi;
  // İlk ana dala çok sayıda alt dal ekleyerek dengesiz ağaç oluştur
  while (dugumler.length < toplam) {
    const ustSecim =
      sayac % 3 === 0
        ? 'd0'
        : sayac % 5 === 0
          ? dugumler[Math.max(1, dugumler.length - 1)].id
          : `d${sayac % anaDalSayisi}`;
    dugumler.push({
      id: `n${sayac}`,
      ust: ustSecim,
      genislik: 160 + ((sayac * 53) % 160),
      yukseklik: 64 + ((sayac * 41) % 140),
    });
    sayac++;
  }

  return dugumler;
}

describe('haritaYerlesim', () => {
  it('boş girdide boş sonuç döner', () => {
    const sonuc = yerlesimHesapla([]);
    expect(sonuc.liste).toEqual([]);
    expect(sonuc.kutular.size).toBe(0);
  });

  it('tek kökü (0, 0) merkezine yerleştirir', () => {
    const sonuc = yerlesimHesapla([{ id: 'kok', ust: null, genislik: 220, yukseklik: 90 }]);
    const kok = sonuc.kutular.get('kok');
    expect(kok).toBeDefined();
    expect(kok?.x).toBe(0);
    expect(kok?.y).toBe(0);
  });

  it('ilk ana dalı kökün üstüne (saat 12 yönüne) yerleştirir', () => {
    const dugumler: YerlesimGirdisi[] = [
      { id: 'kok', ust: null, genislik: 220, yukseklik: 90 },
      { id: 'a1', ust: 'kok', genislik: 180, yukseklik: 80 },
      { id: 'a2', ust: 'kok', genislik: 180, yukseklik: 80 },
      { id: 'a3', ust: 'kok', genislik: 180, yukseklik: 80 },
      { id: 'a4', ust: 'kok', genislik: 180, yukseklik: 80 },
    ];
    const sonuc = yerlesimHesapla(dugumler);
    const ilk = sonuc.kutular.get('a1')!;
    expect(ilk.y).toBeLessThan(-50);
    expect(Math.abs(ilk.x)).toBeLessThan(20);
  });

  it('4 ve daha fazla ana dalda kutuları üst, sağ, alt ve sol dört yöne dağıtır', () => {
    const dugumler: YerlesimGirdisi[] = [
      { id: 'kok', ust: null, genislik: 220, yukseklik: 90 },
      { id: 'ust', ust: 'kok', genislik: 190, yukseklik: 80 },
      { id: 'sag', ust: 'kok', genislik: 190, yukseklik: 80 },
      { id: 'alt', ust: 'kok', genislik: 190, yukseklik: 80 },
      { id: 'sol', ust: 'kok', genislik: 190, yukseklik: 80 },
    ];
    const sonuc = yerlesimHesapla(dugumler);
    const ust = sonuc.kutular.get('ust')!;
    const sag = sonuc.kutular.get('sag')!;
    const alt = sonuc.kutular.get('alt')!;
    const sol = sonuc.kutular.get('sol')!;

    expect(ust.y).toBeLessThan(0);
    expect(sag.x).toBeGreaterThan(0);
    expect(alt.y).toBeGreaterThan(0);
    expect(sol.x).toBeLessThan(0);
    cakismaYokDogrula(sonuc.liste);
  });

  it('deterministiktir: aynı girdi her zaman aynı koordinatları verir', () => {
    const dugumler = dengesizAgacUret(35);
    const ilk = yerlesimHesapla(dugumler);
    const ikinci = yerlesimHesapla(dugumler);
    expect(ikinci.liste).toEqual(ilk.liste);
  });

  it('1 ile 60 arası çeşitli boyutlarda ve dengesiz ağaçlarda çakışma bırakmaz', () => {
    for (const boyut of [1, 2, 5, 12, 25, 45, 60]) {
      const dugumler = dengesizAgacUret(boyut);
      const sonuc = yerlesimHesapla(dugumler);
      expect(sonuc.liste).toHaveLength(boyut);
      expect(sonuc.kutular.get('kok')?.x).toBe(0);
      expect(sonuc.kutular.get('kok')?.y).toBe(0);
      cakismaYokDogrula(sonuc.liste);
    }
  });

  it('büyük ve uzun kutularla geniş tek katmanlı ağaçta çakışma bırakmaz', () => {
    const dugumler: YerlesimGirdisi[] = [
      { id: 'kok', ust: null, genislik: 300, yukseklik: 140 },
    ];
    for (let i = 0; i < 18; i++) {
      dugumler.push({
        id: `k${i}`,
        ust: 'kok',
        genislik: i % 2 === 0 ? 320 : 180,
        yukseklik: i % 3 === 0 ? 220 : 90,
      });
    }
    const sonuc = yerlesimHesapla(dugumler);
    expect(sonuc.liste).toHaveLength(19);
    cakismaYokDogrula(sonuc.liste);
  });

  it('katlanmış kutunun alt dallarını yerleşimde yok sayar', () => {
    const dugumler: YerlesimGirdisi[] = [
      { id: 'kok', ust: null, genislik: 200, yukseklik: 80 },
      { id: 'a1', ust: 'kok', genislik: 180, yukseklik: 70 },
      { id: 'a1-c1', ust: 'a1', genislik: 180, yukseklik: 70 },
      { id: 'a1-c1-t1', ust: 'a1-c1', genislik: 180, yukseklik: 70 },
      { id: 'a2', ust: 'kok', genislik: 180, yukseklik: 70 },
    ];
    const sonuc = yerlesimHesapla(dugumler, new Set(['a1']));
    expect(sonuc.kutular.has('a1')).toBe(true);
    expect(sonuc.kutular.has('a2')).toBe(true);
    expect(sonuc.kutular.has('a1-c1')).toBe(false);
    expect(sonuc.kutular.has('a1-c1-t1')).toBe(false);
  });
});

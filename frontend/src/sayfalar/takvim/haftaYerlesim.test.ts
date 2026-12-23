import { describe, expect, it } from 'vitest';
import type { TakvimEtkinligi, TakvimGorevi } from '../../api';
import {
  gunSaatliBloklari,
  gunYerlesimi,
  VARSAYILAN_ETKINLIK_SURESI,
  VARSAYILAN_GOREV_SURESI,
} from './haftaYerlesim';

function etkinlikYap(ek: Partial<TakvimEtkinligi> = {}): TakvimEtkinligi {
  return {
    id: 'e1',
    tekrar_gunu: '2026-12-14',
    baslik: 'Ders',
    aciklama: '',
    tarih: '2026-12-14',
    baslangic: '10:00',
    bitis: '11:00',
    tekrar: null,
    son: null,
    istisna: [],
    proje: null,
    yazan: 'kullanici',
    oneri: false,
    ...ek,
  };
}

function gorevYap(ek: Partial<TakvimGorevi> = {}): TakvimGorevi {
  return {
    id: 'g1',
    baslik: 'Okuma',
    aciklama: '',
    adimlar: [],
    durum: 'acik',
    gun: '2026-12-14',
    saat: '14:00',
    sure: 60,
    son_gun: null,
    tamamlandi: null,
    proje: null,
    hedef: null,
    yazan: 'kullanici',
    oneri: false,
    oneri_gun: null,
    oneri_saat: null,
    calisilan_dk: 0,
    ...ek,
  };
}

describe('haftaYerlesim', () => {
  it('çakışmasız öğeleri tek sütuna yerleştirir', () => {
    const sonuc = gunYerlesimi([
      { id: 'b', baslangicDk: 600, sureDk: 60 },
      { id: 'a', baslangicDk: 540, sureDk: 60 },
      { id: 'c', baslangicDk: 720, sureDk: 30 },
    ]);

    expect(sonuc.map((x) => [x.oge.id, x.sutun, x.sutunSayisi])).toEqual([
      ['a', 0, 1],
      ['b', 0, 1],
      ['c', 0, 1],
    ]);
  });

  it('iki ve üç çakışan öğeyi yan yana sütunlara böler', () => {
    const iki = gunYerlesimi([
      { id: 'a', baslangicDk: 600, sureDk: 90 },
      { id: 'b', baslangicDk: 630, sureDk: 60 },
    ]);
    expect(iki.map((x) => [x.oge.id, x.sutun, x.sutunSayisi])).toEqual([
      ['a', 0, 2],
      ['b', 1, 2],
    ]);

    const uc = gunYerlesimi([
      { id: 'a', baslangicDk: 600, sureDk: 120 },
      { id: 'b', baslangicDk: 630, sureDk: 90 },
      { id: 'c', baslangicDk: 660, sureDk: 60 },
    ]);
    expect(uc.map((x) => [x.oge.id, x.sutun, x.sutunSayisi])).toEqual([
      ['a', 0, 3],
      ['b', 1, 3],
      ['c', 2, 3],
    ]);
  });

  it('zincirleme çakışmada ilk boşalan sütunu yeniden kullanır', () => {
    // A: 10:00-12:00, B: 11:00-13:00, C: 12:00-14:00
    // A ve B çakışır, B ve C çakışır, A ve C çakışmaz -> toplam 2 sütun
    const sonuc = gunYerlesimi([
      { id: 'a', baslangicDk: 600, sureDk: 120 },
      { id: 'b', baslangicDk: 660, sureDk: 120 },
      { id: 'c', baslangicDk: 720, sureDk: 120 },
    ]);

    expect(sonuc.map((x) => [x.oge.id, x.sutun, x.sutunSayisi])).toEqual([
      ['a', 0, 2],
      ['b', 1, 2],
      ['c', 0, 2],
    ]);
  });

  it('gece yarısını geçen etkinliği gün sonunda keser ve ertesi gün devamını üretir', () => {
    const geceEtkinligi = etkinlikYap({
      id: 'gece',
      tekrar_gunu: '2026-12-14',
      baslangic: '22:30',
      bitis: '01:30',
    });

    const ilkGun = gunSaatliBloklari('2026-12-14', [geceEtkinligi], []);
    expect(ilkGun).toHaveLength(1);
    expect(ilkGun[0]).toMatchObject({
      tur: 'etkinlik',
      baslangicDk: 22 * 60 + 30,
      sureDk: 90,
      devamMi: false,
    });

    const ertesiGun = gunSaatliBloklari('2026-12-15', [geceEtkinligi], []);
    expect(ertesiGun).toHaveLength(1);
    expect(ertesiGun[0]).toMatchObject({
      tur: 'etkinlik',
      baslangicDk: 0,
      sureDk: 90,
      devamMi: true,
    });
  });

  it('bitişi olmayan etkinlikte 60 dk, süresi olmayan görevde 30 dk varsayılanını kullanır', () => {
    const etk = etkinlikYap({ id: 'e-vars', baslangic: '09:00', bitis: null });
    const gor = gorevYap({ id: 'g-vars', saat: '11:00', sure: null });

    const bloklar = gunSaatliBloklari('2026-12-14', [etk], [gor]);
    const etkBlok = bloklar.find((b) => b.tur === 'etkinlik');
    const gorBlok = bloklar.find((b) => b.tur === 'gorev');

    expect(etkBlok?.sureDk).toBe(VARSAYILAN_ETKINLIK_SURESI);
    expect(gorBlok?.sureDk).toBe(VARSAYILAN_GOREV_SURESI);
  });

  it('23:30 başlayıp bitişi olmayan etkinliği gece yarısında iki güne böler', () => {
    const etk = etkinlikYap({ id: 'gec', tekrar_gunu: '2026-12-14', baslangic: '23:30', bitis: null });
    const gun1 = gunSaatliBloklari('2026-12-14', [etk], []);
    const gun2 = gunSaatliBloklari('2026-12-15', [etk], []);

    expect(gun1[0]).toMatchObject({ baslangicDk: 23 * 60 + 30, sureDk: 30, devamMi: false });
    expect(gun2[0]).toMatchObject({ baslangicDk: 0, sureDk: 30, devamMi: true });
  });
});

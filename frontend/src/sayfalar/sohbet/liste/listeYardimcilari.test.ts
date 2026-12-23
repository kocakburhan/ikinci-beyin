import { describe, expect, it } from 'vitest';
import type { Sohbet } from '../../../api';
import { gunGrubu, sohbetleriGrupla, sohbetleriSuz } from './listeYardimcilari';

function sn(yil: number, ay: number, gun: number, saat = 12, dk = 0, saniye = 0): number {
  return Math.floor(new Date(yil, ay - 1, gun, saat, dk, saniye).getTime() / 1000);
}

function ornekSohbet(id: number, ad: string, sonEtkinlik: number): Sohbet {
  return {
    id,
    proje_id: null,
    ad,
    harness: 'codex',
    harness_thread_id: null,
    son_etkinlik: sonEtkinlik,
    model: null,
    effort: null,
    baglam_yuzde: null,
    harita: null,
    ozel: null,
  };
}

describe('gunGrubu', () => {
  it('yerel takvim gününe göre bugün, dün, bu hafta ve daha eski sınırlarını ayırır', () => {
    const simdi = new Date(2026, 11, 15, 14, 30, 0); // 15 Aralık 2026 14:30 yerel

    expect(gunGrubu(sn(2026, 12, 15, 14, 29, 0), simdi)).toBe('bugun');
    expect(gunGrubu(sn(2026, 12, 15, 0, 0, 0), simdi)).toBe('bugun');
    expect(gunGrubu(sn(2026, 12, 14, 23, 59, 59), simdi)).toBe('dun');
    expect(gunGrubu(sn(2026, 12, 14, 0, 0, 0), simdi)).toBe('dun');
    expect(gunGrubu(sn(2026, 12, 13, 23, 59, 59), simdi)).toBe('bu-hafta');
    expect(gunGrubu(sn(2026, 12, 9, 0, 0, 0), simdi)).toBe('bu-hafta'); // 6 gün önce
    expect(gunGrubu(sn(2026, 12, 8, 23, 59, 59), simdi)).toBe('daha-eski'); // 7 gün önce
  });

  it('gece yarısından hemen sonra dün ve bugün sınırını doğru belirler', () => {
    const simdi = new Date(2026, 11, 15, 0, 1, 0); // 00:01 yerel

    expect(gunGrubu(sn(2026, 12, 15, 0, 0, 10), simdi)).toBe('bugun');
    expect(gunGrubu(sn(2026, 12, 14, 23, 59, 50), simdi)).toBe('dun');
    expect(gunGrubu(sn(2026, 12, 13, 23, 59, 50), simdi)).toBe('bu-hafta');
  });

  it('geçersiz zaman damgasını daha eski grubuna koyar', () => {
    const simdi = new Date(2026, 11, 15, 12, 0, 0);
    expect(gunGrubu(Number.NaN, simdi)).toBe('daha-eski');
  });
});

describe('sohbetleriGrupla', () => {
  it('boş grupları atlar ve grup içindeki gelen sırayı korur', () => {
    const simdi = new Date(2026, 11, 15, 16, 0, 0);
    const sohbetler = [
      ornekSohbet(1, 'Son konuşma', sn(2026, 12, 15, 15, 0)),
      ornekSohbet(2, 'Sabah konuşması', sn(2026, 12, 15, 9, 0)),
      ornekSohbet(3, 'Geçen hafta', sn(2026, 12, 11, 18, 0)),
      ornekSohbet(4, 'Eski sohbet', sn(2026, 11, 1, 10, 0)),
    ];

    const gruplar = sohbetleriGrupla(sohbetler, simdi);
    expect(gruplar.map((g) => [g.anahtar, g.baslik])).toEqual([
      ['bugun', 'Bugün'],
      ['bu-hafta', 'Bu hafta'],
      ['daha-eski', 'Daha eski'],
    ]);
    expect(gruplar[0].sohbetler.map((s) => s.id)).toEqual([1, 2]);
    expect(gruplar[1].sohbetler.map((s) => s.id)).toEqual([3]);
    expect(gruplar[2].sohbetler.map((s) => s.id)).toEqual([4]);
  });

  it('boş listede boş dizi döndürür', () => {
    expect(sohbetleriGrupla([], new Date(2026, 11, 15, 12, 0))).toEqual([]);
  });
});

describe('sohbetleriSuz', () => {
  const sohbetler = [
    ornekSohbet(1, 'Tımar Sistemi Notları', 100),
    ornekSohbet(2, 'Tanzimat ve Islahat Fermanı', 90),
    ornekSohbet(3, 'Şeyhülislâm Fetvaları', 80),
  ];

  it('Türkçe harfleri katlayarak ada göre süzer', () => {
    expect(sohbetleriSuz(sohbetler, 'timar').map((s) => s.id)).toEqual([1]);
    expect(sohbetleriSuz(sohbetler, 'islahat').map((s) => s.id)).toEqual([2]);
    expect(sohbetleriSuz(sohbetler, 'İSLAHAT').map((s) => s.id)).toEqual([2]);
    expect(sohbetleriSuz(sohbetler, 'seyhulislam').map((s) => s.id)).toEqual([3]);
  });

  it('boş sorguda tüm sohbetleri döndürür', () => {
    expect(sohbetleriSuz(sohbetler, '')).toEqual(sohbetler);
    expect(sohbetleriSuz(sohbetler, '   ')).toEqual(sohbetler);
  });
});

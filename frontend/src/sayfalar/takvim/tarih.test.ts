import { describe, expect, it } from 'vitest';
import {
  kendiligindenKisaEtiket,
  ayIzgarasi, aySonu, bugun, dakikaSaat, gecerliGun, goreliGun, gunEkle, gunFarki, haftaBasi,
  haftaninGunu, kisaTarih, saatDakika, simdikiSaat, sureMetni, uzunTarih,
} from './tarih';

describe('takvim tarih yardımcıları', () => {
  it('gün hesapları', () => {
    expect(gunEkle('2026-12-31', 1)).toBe('2027-01-01');
    expect(gunFarki('2026-12-10', '2027-01-14')).toBe(35);
    expect(haftaninGunu('2026-12-14')).toBe(0);
    expect(haftaninGunu('2026-12-20')).toBe(6);
    expect(haftaBasi('2026-12-20')).toBe('2026-12-14');
    expect(aySonu('2028-02-10')).toBe('2028-02-29');
    const izgara = ayIzgarasi('2026-12-10');
    expect(izgara[0]).toBe('2026-11-30');
    expect(izgara).toHaveLength(42);
    expect(gecerliGun('2026-02-30')).toBe(false);
  });

  it('İstanbul saatine göre bugün', () => {
    const t = new Date('2026-12-09T22:30:00Z');
    expect(bugun(t)).toBe('2026-12-10');
    expect(simdikiSaat(t)).toBe('01:30');
  });

  it('saat ve metinler', () => {
    expect(saatDakika('14:30')).toBe(870);
    expect(dakikaSaat(870)).toBe('14:30');
    expect(dakikaSaat(1440 + 15)).toBe('00:15');
    expect(sureMetni(45)).toBe('45 dk');
    expect(sureMetni(120)).toBe('2 sa');
    expect(sureMetni(270)).toBe('4 sa 30 dk');
    expect(kisaTarih('2027-01-14', '2026-12-10')).toBe('14 Ocak 2027');
    expect(uzunTarih('2026-12-14')).toBe('14 Aralık Pazartesi');
    expect(goreliGun('2026-12-11', '2026-12-10')).toBe('Yarın');
    expect(goreliGun('2026-12-14', '2026-12-10')).toBe('Pazartesi');
  });
});

describe('kendiligindenKisaEtiket', () => {
  it('sınavda türü öne alır, diğerlerinde başlığı korur', () => {
    expect(kendiligindenKisaEtiket('sinav', 'Osmanlı Tarihi II · Vize')).toBe('Vize · Osmanlı Tarihi II');
    expect(kendiligindenKisaEtiket('teslim', 'Makale · Teslim')).toBe('Makale · Teslim');
    expect(kendiligindenKisaEtiket('sinav', 'Vize')).toBe('Vize');
  });
});

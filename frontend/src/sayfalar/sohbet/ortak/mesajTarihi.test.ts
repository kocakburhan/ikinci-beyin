import { describe, expect, it } from 'vitest';
import { mesajGunEtiketi, mesajGunu, mesajSaati } from './mesajTarihi';

// 2026-12-19 Cumartesi 14:32 İstanbul (UTC+3) = 11:32 UTC
const SIMDI = Date.UTC(2026, 11, 19, 11, 32) / 1000;
const GUN = 86_400;

describe('mesajTarihi', () => {
  it('saati İstanbul saatiyle 24 saat biçiminde verir', () => {
    expect(mesajSaati(SIMDI)).toBe('14:32');
    expect(mesajSaati(Date.UTC(2026, 11, 19, 21, 5) / 1000)).toBe('00:05');
  });

  it('gün sınırını İstanbul’a göre çizer', () => {
    // 21:30 UTC = ertesi gün 00:30 İstanbul
    expect(mesajGunu(Date.UTC(2026, 11, 18, 21, 30) / 1000)).toBe('2026-12-19');
    expect(mesajGunu(Date.UTC(2026, 11, 18, 20, 30) / 1000)).toBe('2026-12-18');
  });

  it('Bugün, Dün, haftanın günü ve uzun tarih etiketleri', () => {
    expect(mesajGunEtiketi(SIMDI - 3600, SIMDI)).toBe('Bugün');
    expect(mesajGunEtiketi(SIMDI - GUN, SIMDI)).toBe('Dün');
    expect(mesajGunEtiketi(SIMDI - 2 * GUN, SIMDI)).toBe('Perşembe');
    expect(mesajGunEtiketi(SIMDI - 6 * GUN, SIMDI)).toBe('Pazar');
    expect(mesajGunEtiketi(SIMDI - 7 * GUN, SIMDI)).toBe('12 Aralık 2026');
  });
});

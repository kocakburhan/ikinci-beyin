import { describe, expect, it } from 'vitest';
import { turkceEslesmeler, turkceIceriyor, turkceKatla } from './turkceArama';

describe('turkceKatla', () => {
  it('Türkçe harfleri ve büyük harfleri katlar', () => {
    expect(turkceKatla('Tımar')).toBe('timar');
    expect(turkceKatla('İSLAHAT')).toBe('islahat');
    expect(turkceKatla('Şeyhülislâm')).toBe('seyhulislam');
    expect(turkceKatla('IŞIK')).toBe('isik');
  });
  it('uzunluğu korur', () => {
    const metin = 'İltizam ve Tımar Çağı';
    expect(turkceKatla(metin)).toHaveLength(metin.length);
  });
});

describe('turkceIceriyor / turkceEslesmeler', () => {
  it('işaretsiz sorguyla bulur', () => {
    expect(turkceIceriyor('Osmanlı’da Tımar düzeni', 'timar')).toBe(true);
    expect(turkceIceriyor('Islahat Fermanı', 'islahat')).toBe(true);
    expect(turkceIceriyor('Fransız Devrimi', 'iltizam')).toBe(false);
    expect(turkceIceriyor('herhangi', '  ')).toBe(true);
  });
  it('konumları döndürür', () => {
    expect(turkceEslesmeler('Tımar, tımar ve TIMAR', 'timar')).toEqual([[0, 5], [7, 12], [16, 21]]);
  });
});

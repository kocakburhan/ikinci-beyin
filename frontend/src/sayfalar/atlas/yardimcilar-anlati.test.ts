import { describe, expect, it } from 'vitest';
import {
  ATLAS_MAX_YIL,
  ATLAS_MIN_YIL,
  PERDE_MAX,
  PERDE_MIN,
  astronomikYilaCevir,
  astronomikYildanAyir,
  durakMetniniAyristir,
  perdeSinirla,
  yilAraligiBicimle,
  yilBicimle,
  yilSinirla,
} from './yardimcilar-anlati';

describe('yardimcilar-anlati', () => {
  it('astronomik yılları MÖ ve MS olarak doğru biçimler', () => {
    expect(yilBicimle(1141)).toBe('1141');
    expect(yilBicimle(1)).toBe('1');
    expect(yilBicimle(0)).toBe('MÖ 1');
    expect(yilBicimle(-1)).toBe('MÖ 2');
    expect(yilBicimle(-99)).toBe('MÖ 100');
    expect(yilBicimle(-329)).toBe('MÖ 330');
  });

  it('yıl aralıklarını biçimler', () => {
    expect(yilAraligiBicimle(1138, 1143)).toBe('1138–1143');
    expect(yilAraligiBicimle(-329, 1453)).toBe('MÖ 330–1453');
    expect(yilAraligiBicimle(1141, 1141)).toBe('1141');
  });

  it('yıl ve perde sınırlandırmasını uygular', () => {
    expect(yilSinirla(-5000)).toBe(ATLAS_MIN_YIL);
    expect(yilSinirla(2500)).toBe(ATLAS_MAX_YIL);
    expect(perdeSinirla(0)).toBe(PERDE_MIN);
    expect(perdeSinirla(1)).toBe(PERDE_MAX);
    expect(perdeSinirla(0.45)).toBe(0.45);
  });

  it('MÖ/MS kullanıcı girişini astronomik yıla çevirir ve geri ayırır', () => {
    expect(astronomikYilaCevir(1, true)).toBe(0);
    expect(astronomikYilaCevir(330, true)).toBe(-329);
    expect(astronomikYilaCevir(1141, false)).toBe(1141);
    expect(astronomikYilaCevir(0, false)).toBeNull();

    expect(astronomikYildanAyir(0)).toEqual({ mo: true, sayi: 1 });
    expect(astronomikYildanAyir(-329)).toEqual({ mo: true, sayi: 330 });
    expect(astronomikYildanAyir(1141)).toEqual({ mo: false, sayi: 1141 });
  });

  it('durak metnindeki bağlantıları ve atıfları ayrıştırır', () => {
    const sonuc = durakMetniniAyristir(
      '[[sultan-sencer|Sultan Sencer]], [[katvan-savasi]] sonrası çekildi [@bosworth1968, s. 147].',
    );
    expect(sonuc).toEqual([
      { tur: 'baglanti', id: 'sultan-sencer', etiket: 'Sultan Sencer' },
      { tur: 'metin', icerik: ', ' },
      { tur: 'baglanti', id: 'katvan-savasi', etiket: 'katvan-savasi' },
      { tur: 'metin', icerik: ' sonrası çekildi ' },
      { tur: 'atif', metin: 'bosworth1968, s. 147' },
      { tur: 'metin', icerik: '.' },
    ]);
  });

  it('çoklu atıflardaki @ işaretlerini sadeleştirir', () => {
    const sonuc = durakMetniniAyristir('Metin [@kaynakA, s. 12; @kaynakB, s. 45]');
    expect(sonuc).toEqual([
      { tur: 'metin', icerik: 'Metin ' },
      { tur: 'atif', metin: 'kaynakA, s. 12; kaynakB, s. 45' },
    ]);
  });
});

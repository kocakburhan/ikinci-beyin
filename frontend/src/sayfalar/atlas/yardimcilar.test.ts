import { describe, expect, it } from 'vitest';
import { kadrajdanMerkezHesapla, kullaniciYiliniCoz } from './yardimcilar';

describe('kullaniciYiliniCoz', () => {
  it('MÖ ve MS yılları astronomik yıla çevirir', () => {
    expect(kullaniciYiliniCoz('1453')).toBe(1453);
    expect(kullaniciYiliniCoz('MÖ 330')).toBe(-329);
    expect(kullaniciYiliniCoz('m.ö. 1')).toBe(0);
    expect(kullaniciYiliniCoz('330 MÖ')).toBe(-329);
    expect(kullaniciYiliniCoz('abc')).toBeNull();
    expect(kullaniciYiliniCoz('MÖ 0')).toBeNull();
  });
});

describe('kadrajdanMerkezHesapla ekrana sığdırma', () => {
  const kadraj = { kuzey: 42, guney: 36, dogu: 67, bati: 60 };

  it('ekran verilmezse eski ölçek tablosunu kullanır', () => {
    expect(kadrajdanMerkezHesapla(kadraj)).toEqual({ merkez: [39, 63.5], yakinlik: 6.5 });
  });

  it('noktaların hepsi boşluklar dışında kalan alana sığar', () => {
    const ekran = { genislik: 1118, yukseklik: 446, bosluk: { ust: 64, sag: 110, alt: 48, sol: 64 } };
    const k = kadrajdanMerkezHesapla(kadraj, ekran);
    // Ekran pikseline çevirip noktaların boşluk sınırları içinde kaldığını doğrula.
    const olcek = 512 * 2 ** ((k.yakinlik - 2) * 1.5);
    const my = (e: number) => {
      const r = (e * Math.PI) / 180;
      return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2;
    };
    const x = (b: number) => ekran.genislik / 2 + ((b - k.merkez[1]) / 360) * olcek;
    const y = (e: number) => ekran.yukseklik / 2 + (my(e) - my(k.merkez[0])) * olcek;
    expect(x(kadraj.bati)).toBeGreaterThanOrEqual(64 - 0.5);
    expect(x(kadraj.dogu)).toBeLessThanOrEqual(ekran.genislik - 110 + 0.5);
    expect(y(kadraj.kuzey)).toBeGreaterThanOrEqual(64 - 0.5);
    expect(y(kadraj.guney)).toBeLessThanOrEqual(ekran.yukseklik - 48 + 0.5);
  });

  it('tek noktada şehir ölçeğine inmez', () => {
    const tek = { kuzey: 39.65, guney: 39.65, dogu: 66.96, bati: 66.96 };
    expect(kadrajdanMerkezHesapla(tek, { genislik: 800, yukseklik: 400 }).yakinlik).toBe(6);
  });
});

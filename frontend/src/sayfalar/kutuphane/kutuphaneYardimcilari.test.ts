import { describe, expect, it } from 'vitest';
import { kismiIslemeAciklamasi } from './kutuphaneYardimcilari';

describe('kismiIslemeAciklamasi', () => {
  it('kısmi değilse açıklama vermez', () => {
    expect(kismiIslemeAciklamasi({ isleme: 'tamamlandi', kismi_nedeni: 'eski' })).toBeNull();
  });

  it('beynin yazdığı nedeni kullanır', () => {
    const sonuc = kismiIslemeAciklamasi({
      baslik: 'Osmanlı Askeri Teşkilatı',
      isleme: 'kismi',
      islenen_bolumler: ['1-80'],
      kismi_nedeni: 'Kaynak 240 sayfa; 1-80. sayfalar işlendi.',
    });
    expect(sonuc?.neden).toBe('Kaynak 240 sayfa; 1-80. sayfalar işlendi.');
    expect(sonuc?.oneri).toContain('“Osmanlı Askeri Teşkilatı kaynağının kalan bölümlerini de işle”');
  });

  it('neden yoksa işlenen bölümlerden açıklama kurar', () => {
    const sonuc = kismiIslemeAciklamasi({ isleme: 'kismi', islenen_bolumler: ['1', '3-4', 6] });
    expect(sonuc?.neden).toContain('İşlenen kısım: 1, 3-4, 6.');
  });

  it('bölüm de yoksa genel açıklama verir', () => {
    const sonuc = kismiIslemeAciklamasi({ isleme: 'kismi', islenen_bolumler: [] });
    expect(sonuc?.neden).toContain('yalnızca bir kısmını');
  });
});

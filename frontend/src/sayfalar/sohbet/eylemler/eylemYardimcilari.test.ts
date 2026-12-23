import { describe, expect, it } from 'vitest';
import { alintiMetniOlustur, donusturIstegiOlustur } from './eylemYardimcilari';

describe('alintiMetniOlustur', () => {
  it('her satırın başına "> " koyar ve sonunda boş satır bırakır', () => {
    expect(alintiMetniOlustur('Birinci satır\nİkinci satır')).toBe(
      '> Birinci satır\n> İkinci satır\n\n',
    );
  });

  it('CRLF satır sonlarını düzeltir', () => {
    expect(alintiMetniOlustur('Satır 1\r\nSatır 2')).toBe('> Satır 1\n> Satır 2\n\n');
  });

  it('boş veya yalnızca boşluk içeren metinde boş string döner', () => {
    expect(alintiMetniOlustur('')).toBe('');
    expect(alintiMetniOlustur('   \n  ')).toBe('');
  });

  it('1500 karakterden uzun metni kesip sonuna "…" ekler', () => {
    const uzun = 'a'.repeat(1600);
    const sonuc = alintiMetniOlustur(uzun);
    expect(sonuc).toBe(`> ${'a'.repeat(1500)}…\n\n`);
  });
});

describe('donusturIstegiOlustur', () => {
  const ders = { id: 'osmanli-tarihi-2', ad: 'Osmanlı Tarihi II' };

  it('çalışma notu için ders adını, atıf koruma yönergesini ve alıntıyı içerir', () => {
    const sonuc = donusturIstegiOlustur('not', ders, 'Tımar sistemi [@inalcik1973, s. 109].');

    expect(sonuc).toContain('Osmanlı Tarihi II');
    expect(sonuc).toContain('çalışma notu');
    expect(sonuc).toContain('kaynak atıflarını koru');
    expect(sonuc).toContain('> Tımar sistemi [@inalcik1973, s. 109].');
    expect(sonuc).not.toMatch(/frontmatter|yaml|commit|harness|vault|citekey/i);
  });

  it('tekrar kartı için soru-cevap, mevcut kartları korumayı ve alıntıyı içerir', () => {
    const sonuc = donusturIstegiOlustur('kart', ders, 'Mohaç Savaşı 1526 yılında yapıldı.');

    expect(sonuc).toContain('Osmanlı Tarihi II');
    expect(sonuc).toContain('tekrar kartları');
    expect(sonuc).toContain('soru–cevap');
    expect(sonuc).toContain('var olan kartları ve tekrar geçmişini değiştirme');
    expect(sonuc).toContain('> Mohaç Savaşı 1526 yılında yapıldı.');
    expect(sonuc).not.toMatch(/frontmatter|yaml|commit|harness|vault|citekey/i);
  });
});

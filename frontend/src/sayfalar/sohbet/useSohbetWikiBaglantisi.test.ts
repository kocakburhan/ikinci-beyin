import { describe, expect, it } from 'vitest';
import { projeDosyasiAdresi } from './useSohbetWikiBaglantisi';

const dosyalar = [
  { yol: 'notlar/hist-333-final-kaynak-analizi.md', hedef: '/projeler/emh/not?yol=a' },
  { yol: 'notlar/hist-333-final.md', hedef: '/projeler/emh/not?yol=notlar%2Fhist-333-final.md' },
  { yol: 'belgeler/ozet.pdf', hedef: '/api/projeler/emh/dosya?yol=belgeler%2Fozet.pdf' },
];

describe('projeDosyasiAdresi', () => {
  it('.md uzantısız not adını tam eşleşmeyle bulur', () => {
    expect(projeDosyasiAdresi(dosyalar, 'hist-333-final')).toBe(
      '/projeler/emh/not?yol=notlar%2Fhist-333-final.md',
    );
  });
  it('proje köküne göre yolla ve uzantılı adla da bulur', () => {
    expect(projeDosyasiAdresi(dosyalar, 'notlar/hist-333-final')).toContain('hist-333-final.md');
    expect(projeDosyasiAdresi(dosyalar, 'ozet.pdf')).toContain('/api/projeler/emh/dosya');
  });
  it('eşleşme yoksa null döner', () => {
    expect(projeDosyasiAdresi(dosyalar, 'hist-333')).toBeNull();
  });
});

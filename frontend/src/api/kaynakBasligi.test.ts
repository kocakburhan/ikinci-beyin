import { describe, expect, it } from 'vitest';
import { kaynakBasligi } from './kaynaklar';

describe('kaynakBasligi', () => {
  it('başlık varsa onu, yoksa sade bir ad döndürür', () => {
    expect(kaynakBasligi('Klasik Çağ')).toBe('Klasik Çağ');
    expect(kaynakBasligi('  ')).toBe('Başlıksız kaynak');
    expect(kaynakBasligi(null)).toBe('Başlıksız kaynak');
  });
});

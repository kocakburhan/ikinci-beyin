import { beforeEach, describe, expect, it } from 'vitest';
import {
  sohbetTaslagiAnahtari,
  sohbetTaslagiOlustur,
  taslagiBirKezAl,
  taslagiKaydet,
} from './taslak';

describe('sohbetTaslagiOlustur', () => {
  it('alıntıyı > ile, altında kaynak satırını ve boş satırı yazar', () => {
    expect(
      sohbetTaslagiOlustur({
        metin: 'Tımar düzeni vergi gelirine dayanır.',
        etiket: 'Kaynak: Osmanlı Tarihi · s. 45',
      }),
    ).toBe('> Tımar düzeni vergi gelirine dayanır.\nKaynak: Osmanlı Tarihi · s. 45\n');
  });

  it('çok satırlı alıntının her satırını alıntı yapar', () => {
    expect(sohbetTaslagiOlustur({ metin: 'Birinci satır\nİkinci satır', etiket: 'Etiket' })).toBe(
      '> Birinci satır\n> İkinci satır\nEtiket\n',
    );
  });

  it('kaynak satırı yoksa yalnızca alıntı ve boş satır bırakır', () => {
    expect(sohbetTaslagiOlustur({ metin: 'Tek satır', etiket: '  ' })).toBe('> Tek satır\n');
  });
});

describe('taslak deposu', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it('anahtar sözleşmedeki biçimdedir ve taslak bir kez alınır', () => {
    expect(sohbetTaslagiAnahtari(12)).toBe('sohbet-taslagi:12');

    taslagiKaydet(12, '> alıntı\n');
    expect(window.sessionStorage.getItem('sohbet-taslagi:12')).toBe('> alıntı\n');
    expect(taslagiBirKezAl(12)).toBe('> alıntı\n');
    expect(taslagiBirKezAl(12)).toBe('');
    expect(window.sessionStorage.getItem('sohbet-taslagi:12')).toBeNull();
  });

  it('null kimlikte boş döner', () => {
    expect(taslagiBirKezAl(null)).toBe('');
  });
});

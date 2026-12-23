import { describe, expect, it } from 'vitest';
import { GORUS_YON_ETIKETLERI, kartKokeniniCoz, tartismaYolu } from './degisiklikYardimcilari';
import type { DegisiklikListeOgesi } from './tipler';

const temel: DegisiklikListeOgesi = {
  commit: 'a'.repeat(40),
  durum: 'bekliyor',
  mesaj_id: null,
  olusturuldu: 0,
  islem_commit: null,
  kaynak: null,
};

describe('kartKokeniniCoz', () => {
  it('wiki bakımı kartını sohbet sanmaz', () => {
    expect(kartKokeniniCoz({ ...temel, is_id: 3, is_turu: 'ajan_wiki_bakim' }).metin).toBe(
      'Haftalık wiki bakımı sırasında',
    );
  });

  it('bilinmeyen iş türünde eski davranışa döner', () => {
    expect(kartKokeniniCoz({ ...temel, is_id: 3, is_turu: 'baska' }).metin).toBe('Sohbet sırasında');
  });
});

describe('tartismaYolu', () => {
  it('dosya yolunu, adresi ve tek başına kimliği ansiklopedi adresine çevirir', () => {
    expect(tartismaYolu({ id: 'x', baslik: 'T', yol: 'wiki/tartismalar/osmanli-kurulusu.md' }))
      .toBe('/ansiklopedi/tartismalar/osmanli-kurulusu');
    expect(tartismaYolu({ id: 'x', baslik: 'T', yol: '/ansiklopedi/tartismalar/hazir' }))
      .toBe('/ansiklopedi/tartismalar/hazir');
    expect(tartismaYolu({ id: 'osmanli-kurulusu', baslik: 'T', yol: null }))
      .toBe('/ansiklopedi/tartismalar/osmanli-kurulusu');
    expect(tartismaYolu(null)).toBeNull();
  });

  it('yönleri sade Türkçe etiketlerle gösterir', () => {
    expect(GORUS_YON_ETIKETLERI).toEqual({
      karsi: 'Karşı çıkıyor',
      destek: 'Destekliyor',
      yeni: 'Yeni bir görüş',
    });
  });
});

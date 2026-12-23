import { describe, expect, it } from 'vitest';
import type { Mesaj, SohbetGorseli } from '../../../api';
import { calismaAlaniTuret } from './calismaAlaniVerisi';

function mesaj(
  deger: Partial<Mesaj> & Pick<Mesaj, 'id' | 'rol' | 'icerik'>,
): Mesaj {
  return {
    sohbet_id: 1,
    ek_veriler: {},
    zaman: 1700000000,
    ...deger,
  };
}

const GORSEL: SohbetGorseli = {
  id: 31,
  ad: 'kroki.webp',
  kutuphane: null,
  alim_id: null,
  adres: '/api/sohbet-gorselleri/31',
};

describe('calismaAlaniTuret', () => {
  it('asistan atıflarını tekilleştirir, ilk geçiş sırasını ve mesaj kimliklerini korur', () => {
    const veri = calismaAlaniTuret([
      mesaj({
        id: 1,
        rol: 'asistan',
        icerik: 'İlk [@inalcik1973, s. 45] ve [@barkan1980].',
      }),
      mesaj({
        id: 2,
        rol: 'asistan',
        icerik: 'Yine [@inalcik1973, s. 60; @koprulu] geçiyor.',
      }),
      mesaj({
        id: 3,
        rol: 'asistan',
        icerik: 'Aynı kaynak [@inalcik1973] ve yeni [@barkan1980, s. 7].',
      }),
    ]);

    expect(veri.kaynaklar).toEqual([
      { citekey: 'inalcik1973', konum: 's. 45', mesajIdleri: [1, 2, 3] },
      { citekey: 'barkan1980', konum: 's. 7', mesajIdleri: [1, 3] },
      { citekey: 'koprulu', konum: null, mesajIdleri: [2] },
    ]);
    expect(veri.ekler).toEqual([]);
    expect(veri.gorseller).toEqual([]);
    expect(veri.degisiklikler).toEqual([]);
  });

  it('kod bloğu ve satır içi koddaki atıfları saymaz, genel bilgi çipini kaynak saymaz', () => {
    const veri = calismaAlaniTuret([
      mesaj({
        id: 5,
        rol: 'asistan',
        icerik: [
          'Gerçek atıf [@gorunur].',
          '',
          '`[@satirici]`',
          '',
          '```',
          '[@kodblok]',
          '```',
          '',
          'Bu genel bir bilgi [@genel].',
        ].join('\n'),
      }),
      mesaj({
        id: 6,
        rol: 'kullanici',
        icerik: 'Kullanıcı metninde [@kullaniciAtfi] geçiyor.',
      }),
    ]);

    expect(veri.kaynaklar).toEqual([
      { citekey: 'gorunur', konum: null, mesajIdleri: [5] },
    ]);
  });

  it('kullanıcı eklerini ayırır ve citekey’leri kaynaklara ekler', () => {
    const veri = calismaAlaniTuret([
      mesaj({
        id: 10,
        rol: 'kullanici',
        icerik: [
          'Şu dosyalara bak.',
          '',
          'Ek: rumeli-defterleri.pdf (kaynak: rumeli-defterleri)',
          'Ek: taslak.pdf',
        ].join('\n'),
      }),
      mesaj({
        id: 11,
        rol: 'asistan',
        icerik: 'Defterdeki kayıt [@rumeli-defterleri, s. 12] ve [@baskaKaynak].',
      }),
    ]);

    expect(veri.ekler).toEqual([
      {
        baslik: 'rumeli-defterleri.pdf',
        citekey: 'rumeli-defterleri',
        mesajId: 10,
      },
      { baslik: 'taslak.pdf', citekey: null, mesajId: 10 },
    ]);
    expect(veri.kaynaklar).toEqual([
      {
        citekey: 'rumeli-defterleri',
        konum: 's. 12',
        mesajIdleri: [10, 11],
      },
      { citekey: 'baskaKaynak', konum: null, mesajIdleri: [11] },
    ]);
  });

  it('görselleri ve geçerli değişiklik kartlarını mesaj kimlikleriyle toplar', () => {
    const kart = {
      commit: 'a'.repeat(40),
      diff: '--- a\n+++ b',
      durum: 'bekliyor' as const,
      dosyalar: [
        {
          yol: 'wiki/kavramlar/timar.md',
          ekleme: 4,
          silme: 1,
          yeni: false,
          yeni_sayfa: false,
          baslik: 'Tımar',
        },
      ],
    };
    const veri = calismaAlaniTuret([
      mesaj({
        id: 20,
        rol: 'kullanici',
        icerik: '',
        gorseller: [GORSEL],
      }),
      mesaj({
        id: 21,
        rol: 'asistan',
        icerik: 'Sayfayı güncelledim.',
        ek_veriler: { degisiklik: kart },
      }),
      mesaj({
        id: 22,
        rol: 'asistan',
        icerik: 'Bozuk kart.',
        ek_veriler: { degisiklik: { durum: 'bekliyor' } },
      }),
    ]);

    expect(veri.gorseller).toEqual([{ gorsel: GORSEL, mesajId: 20 }]);
    expect(veri.degisiklikler).toEqual([{ kart, mesajId: 21 }]);
    expect(veri.kaynaklar).toEqual([]);
    expect(veri.ekler).toEqual([]);
  });
});

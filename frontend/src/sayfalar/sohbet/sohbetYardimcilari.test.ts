import { describe, expect, it } from 'vitest';
import {
  turMaskotHali,
  adimEkle,
  baglantiKotasi,
  besSaatlikKotaYuzdesi,
  dosyaAdiniBicimle,
  EN_FAZLA_ADIM,
  kotaDolduMetni,
  mesajaEkleriBirlestir,
  mesajCalismaAdimlari,
  mesajdaGorselGuncelle,
  mesajEkleriniAyir,
  uyumluEffortSec,
  yenilenmeZamaniniBicimle,
} from './sohbetYardimcilari';

describe('değişiklik kartı dosya adları', () => {
  it('sayfanın kendi başlığını ve bölümünü gösterir', () => {
    expect(dosyaAdiniBicimle('yazim/timar/bolumler/01-giris.md', 'Giriş')).toEqual({ ad: 'Giriş', bolum: 'Yazım' });
  });

  it('başlık yoksa sıra numarasını atıp dosya adını sadeleştirir', () => {
    expect(dosyaAdiniBicimle('yazim/timar/bolumler/02-mali-mantik.md').ad).toBe('Mali mantik');
    expect(dosyaAdiniBicimle('takvim/gorevler.md')).toEqual({ ad: 'Görevler', bolum: 'Takvim' });
    expect(dosyaAdiniBicimle('dersler/osmanli/_alan.md').ad).toBe('Proje kartı');
  });
});

describe('çalışma adımları yardımcıları', () => {
  it('ardışık aynı adımı ve boş metni eklemez, 50 adımda sınırlar', () => {
    let adimlar: string[] = [];
    adimlar = adimEkle(adimlar, 'Notlarında arıyor');
    adimlar = adimEkle(adimlar, 'Notlarında arıyor');
    adimlar = adimEkle(adimlar, '   ');
    adimlar = adimEkle(adimlar, null);
    adimlar = adimEkle(adimlar, 'Dosyalara bakıyor');
    adimlar = adimEkle(adimlar, 'Notlarında arıyor');
    expect(adimlar).toEqual(['Notlarında arıyor', 'Dosyalara bakıyor', 'Notlarında arıyor']);

    for (let i = 0; i < EN_FAZLA_ADIM + 5; i += 1) {
      adimlar = adimEkle(adimlar, `Adım ${i}`);
    }
    expect(adimlar).toHaveLength(EN_FAZLA_ADIM);
  });

  it('mesaj ek_veriler içinden çalışma adımlarını güvenli okur', () => {
    expect(mesajCalismaAdimlari(undefined)).toEqual([]);
    expect(mesajCalismaAdimlari({ adimlar: 'gecersiz' })).toEqual([]);
    expect(
      mesajCalismaAdimlari({
        adimlar: ['Notlarında arıyor', 'Notlarında arıyor', 42, '', 'Dosyalara bakıyor'],
      }),
    ).toEqual(['Notlarında arıyor', 'Dosyalara bakıyor']);
  });
});

describe('kota ve model yardımcıları', () => {
  it('yenilenme zamanını bugün ve başka gün için Türkçe biçimler', () => {
    const simdi = new Date(2026, 11, 9, 10, 0, 0); // 9 Aralık 2026
    const bugun = Math.floor(new Date(2026, 11, 9, 14, 30, 0).getTime() / 1000);
    const baskaGun = Math.floor(new Date(2026, 11, 11, 14, 30, 0).getTime() / 1000); // 11 Aralık 2026 Cuma

    expect(yenilenmeZamaniniBicimle(bugun, simdi)).toBe('bugün 14:30');
    expect(yenilenmeZamaniniBicimle(baskaGun, simdi)).toBe('11 Aralık Cuma 14:30');
  });

  it('5 saatlik kota yüzdesini öncelikli okur ve 0-100 arasına sınırlar', () => {
    expect(
      besSaatlikKotaYuzdesi({
        bes_saatlik: { kalan_yuzde: 42.4, sifirlanma_zamani: null },
        haftalik: { kalan_yuzde: 80, sifirlanma_zamani: null },
      }),
    ).toBe(42);
    expect(
      besSaatlikKotaYuzdesi({
        bes_saatlik: null,
        haftalik: { kalan_yuzde: 15, sifirlanma_zamani: null },
      }),
    ).toBe(15);
    expect(besSaatlikKotaYuzdesi({ bes_saatlik: null, haftalik: null })).toBeNull();
  });

  it('yeni modelde desteklenmeyen effort için varsayılanı, effortsuz modelde null seçer', () => {
    const luna = {
      id: 'gpt-6-luna',
      ad: 'GPT-6-Luna',
      aile: 'luna' as const,
      effortlar: ['low', 'medium', 'high'],
      aciklama: '',
    };
    expect(uyumluEffortSec(luna, 'high', 'medium')).toBe('high');
    expect(uyumluEffortSec(luna, 'xhigh', 'medium')).toBe('medium');
    expect(uyumluEffortSec({ effortlar: [] }, 'high', 'medium')).toBeNull();
    expect(uyumluEffortSec({ effortlar: ['low', 'high', 'max'] }, null, 'xhigh')).toBe('high');
  });

  it('kota doldu metnini bağlantı ve yenilenme zamanına göre biçimler', () => {
    const simdi = new Date(2026, 11, 9, 10, 0, 0);
    const bugun = Math.floor(new Date(2026, 11, 9, 14, 30, 0).getTime() / 1000);
    const baskaGun = Math.floor(new Date(2026, 11, 11, 14, 30, 0).getTime() / 1000);

    expect(kotaDolduMetni('codex', bugun, simdi)).toBe(
      "ChatGPT kotası doldu. Bugün 14:30'da yenilenecek.",
    );
    expect(kotaDolduMetni('codex', null, simdi)).toBe('ChatGPT kotası doldu.');
    expect(kotaDolduMetni('opencode', baskaGun, simdi)).toBe(
      "OpenCode kotası doldu. 11 Aralık Cuma 14:30'da yenilenecek.",
    );
    expect(kotaDolduMetni('opencode', null, simdi)).toBe('OpenCode kotası doldu.');
  });

  it('bağlantıya göre doğru kota kaynağını seçer', () => {
    const durum = {
      harness: 'codex' as const,
      bagli: true,
      kota: {
        bes_saatlik: { kalan_yuzde: 55, sifirlanma_zamani: null },
        haftalik: null,
      },
      yedek: {
        harness: 'opencode' as const,
        bagli: true,
        kota: {
          bes_saatlik: { kalan_yuzde: 82, sifirlanma_zamani: null },
          haftalik: null,
        },
      },
    };
    expect(baglantiKotasi(durum, 'codex')?.bes_saatlik?.kalan_yuzde).toBe(55);
    expect(baglantiKotasi(durum, 'opencode')?.bes_saatlik?.kalan_yuzde).toBe(82);
    expect(baglantiKotasi({ ...durum, yedek: null }, 'opencode')).toBeNull();
  });

  it('mesaj eklerini metinle birleştirir ve mesaj balonundan geri ayırır', () => {
    const birlesik = mesajaEkleriBirlestir('Bu belgeyi özetle', [
      { baslik: 'rumeli-defterleri.pdf', citekey: 'rumeli-defterleri' },
      { baslik: 'ek-not.pdf', citekey: null },
    ]);

    expect(birlesik).toBe(
      'Bu belgeyi özetle\n\nEk: rumeli-defterleri.pdf (kaynak: rumeli-defterleri)\nEk: ek-not.pdf',
    );

    const ayrilmis = mesajEkleriniAyir(birlesik);
    expect(ayrilmis.metin).toBe('Bu belgeyi özetle');
    expect(ayrilmis.ekler).toEqual([
      { baslik: 'rumeli-defterleri.pdf', citekey: 'rumeli-defterleri' },
      { baslik: 'ek-not.pdf', citekey: null },
    ]);

    const yalnizEk = mesajaEkleriBirlestir('', [
      { baslik: 'harita.png', citekey: 'harita2026' },
    ]);
    expect(yalnizEk).toBe('Ek: harita.png (kaynak: harita2026)');
    expect(mesajEkleriniAyir(yalnizEk)).toEqual({
      metin: '',
      ekler: [{ baslik: 'harita.png', citekey: 'harita2026' }],
    });

    const normal = 'Ek: giriş notu\nDevamı burada.';
    expect(mesajEkleriniAyir(normal)).toEqual({ metin: normal, ekler: [] });
  });

  it('mesaj listesindeki görselin kütüphane kararını günceller', () => {
    const mesajlar = [
      {
        id: 1,
        sohbet_id: 7,
        rol: 'kullanici' as const,
        icerik: 'Haritaya bak',
        ek_veriler: {},
        zaman: 1700000001,
        gorseller: [
          {
            id: 10,
            ad: 'harita.png',
            kutuphane: null,
            alim_id: null,
            adres: '/api/sohbet-gorselleri/10',
          },
        ],
      },
      {
        id: 2,
        sohbet_id: 7,
        rol: 'asistan' as const,
        icerik: 'İnceledim.',
        ek_veriler: {},
        zaman: 1700000002,
      },
    ];

    const guncel = mesajdaGorselGuncelle(mesajlar, {
      id: 10,
      ad: 'harita.png',
      kutuphane: 'eklendi',
      alim_id: 55,
      adres: '/api/sohbet-gorselleri/10',
    });

    expect(guncel[0].gorseller?.[0]).toMatchObject({
      id: 10,
      kutuphane: 'eklendi',
      alim_id: 55,
    });
    expect(guncel[1]).toBe(mesajlar[1]);
  });
});

describe('turMaskotHali', () => {
  const tur = (aracAdimi: string | null, metin = '', durum: 'sirada' | 'suruyor' = 'suruyor') => ({
    durum,
    metin,
    aracAdimi,
  });

  it('çalışma adımına uygun sahneyi seçer', () => {
    expect(turMaskotHali(tur(null, '', 'sirada'))).toBe('uyuyor');
    expect(turMaskotHali(tur(null))).toBe('dusunceli');
    expect(turMaskotHali(tur('Yazıyor: Osmanlı'))).toBe('yaziyor');
    expect(turMaskotHali(tur('Dosyaları güncelliyor'))).toBe('yaziyor');
    expect(turMaskotHali(tur('Notlarında arıyor'))).toBe('arastiriyor');
    expect(turMaskotHali(tur('Dosyalara bakıyor'))).toBe('arastiriyor');
    expect(turMaskotHali(tur('Notlarını inceliyor'))).toBe('arastiriyor');
    expect(turMaskotHali(tur('İnternette arıyor'))).toBe('internette');
    expect(turMaskotHali(tur('Yardımcı: kaynakları tara'))).toBe('yardimci');
    expect(turMaskotHali(tur(null, 'Cevap yazılıyor'))).toBe('yaziyor');
  });
});

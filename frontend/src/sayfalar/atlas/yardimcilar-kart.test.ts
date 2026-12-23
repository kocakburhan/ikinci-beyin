import { describe, expect, it } from 'vitest';
import type { AtlasKaydi, AtlasKonum, AtlasTarih } from '../../api/atlas';
import {
  ansiklopediAdresi,
  dayanakBicimle,
  kayitDayanaklari,
  kayitlardaAra,
  kesinlikEtiketi,
  konumTuruEtiketi,
  tarihKesinlikEtiketi,
  tipCogulEtiketi,
  tipEtiketi,
  turkceNormalle,
  yildaGecerliKonumlar,
  yildaGecerliMi,
} from './yardimcilar-kart';

function ornekTarih(baslangic: number, bitis = baslangic, ek?: Partial<AtlasTarih>): AtlasTarih {
  return {
    edtf: String(Math.floor(baslangic)),
    gosterim: baslangic === bitis ? String(Math.floor(baslangic)) : `${Math.floor(baslangic)}–${Math.floor(bitis)}`,
    baslangic,
    bitis,
    yaklasik: false,
    belirsiz: false,
    ozgun: null,
    ...ek,
  };
}

function ornekKonum(ad: string, bas: number, bit: number, ek?: Partial<AtlasKonum>): AtlasKonum {
  return {
    sira: 0,
    ad,
    yer: null,
    koordinat: [39.65, 66.96],
    tarih: ornekTarih(bas, bit),
    tur: 'diger',
    kesinlik: 'kesin',
    yaricap_km: null,
    dayanak: [],
    ...ek,
  };
}

function ornekKayit(id: string, baslik: string, ek?: Partial<AtlasKaydi>): AtlasKaydi {
  return {
    id,
    tip: 'olay',
    baslik,
    ozet: 'Örnek özet.',
    yol: `wiki/olaylar/${id}.md`,
    tarih: ornekTarih(1141),
    koordinat: null,
    konumlar: [],
    guzergah: [],
    baglantilar: [],
    devletler: [],
    projeler: [],
    onem: 0.5,
    nufus: null,
    ...ek,
  };
}

describe('yardimcilar-kart', () => {
  it('turkceNormalle Türkçe büyük/küçük harf ve aksanları normalize eder', () => {
    expect(turkceNormalle('İstanbul')).toBe('istanbul');
    expect(turkceNormalle('İSTANBUL')).toBe('istanbul');
    expect(turkceNormalle('Iğdır')).toBe('igdir');
    expect(turkceNormalle('Sencer')).toBe('sencer');
    expect(turkceNormalle('Nişâbur')).toBe('nisabur');
    expect(turkceNormalle('Şehnâme')).toBe('sehname');
    expect(turkceNormalle('Çanakkale')).toBe('canakkale');
    expect(turkceNormalle('Üsküdar')).toBe('uskudar');
    expect(turkceNormalle('Ömer')).toBe('omer');
    expect(turkceNormalle('Vak‘a-i Hayriyye')).toBe('vaka-i hayriyye');
  });

  it('tipEtiketi ve tipCogulEtiketi tüm atlas tiplerini Türkçe döndürür', () => {
    expect(tipEtiketi('olay')).toBe('Olay');
    expect(tipEtiketi('kisi')).toBe('Kişi');
    expect(tipEtiketi('kurum')).toBe('Kurum');
    expect(tipEtiketi('yer')).toBe('Yer');
    expect(tipEtiketi('donem')).toBe('Dönem');

    expect(tipCogulEtiketi('olay')).toBe('Olaylar');
    expect(tipCogulEtiketi('kisi')).toBe('Kişiler');
    expect(tipCogulEtiketi('kurum')).toBe('Kurumlar');
    expect(tipCogulEtiketi('yer')).toBe('Yerler');
    expect(tipCogulEtiketi('donem')).toBe('Dönemler');
  });

  it('konumTuruEtiketi ve kesinlikEtiketi sade Türkçe metin üretir', () => {
    expect(konumTuruEtiketi('siginma')).toBe('Sığınma');
    expect(konumTuruEtiketi('yonetim-merkezi')).toBe('Yönetim merkezi');
    expect(konumTuruEtiketi('savas-alani')).toBe('Savaş alanı');

    expect(kesinlikEtiketi('kesin')).toBeNull();
    expect(kesinlikEtiketi('yaklasik')).toBe('Yaklaşık konum');
    expect(kesinlikEtiketi('yaklasik', 25)).toBe('Yaklaşık konum (~25 km)');
    expect(kesinlikEtiketi('bolge')).toBe('Bölge düzeyinde');
    expect(kesinlikEtiketi('bolge', 80)).toBe('Bölge düzeyinde (~80 km)');
  });

  it('tarihKesinlikEtiketi yaklaşık ve belirsiz bayraklarını bildirir', () => {
    expect(tarihKesinlikEtiketi(null)).toBeNull();
    expect(tarihKesinlikEtiketi(ornekTarih(1141))).toBeNull();
    expect(tarihKesinlikEtiketi(ornekTarih(1141, 1141, { yaklasik: true }))).toBe('Yaklaşık');
    expect(tarihKesinlikEtiketi(ornekTarih(1141, 1141, { belirsiz: true }))).toBe('Belirsiz');
    expect(
      tarihKesinlikEtiketi(ornekTarih(1141, 1141, { yaklasik: true, belirsiz: true })),
    ).toBe('Yaklaşık ve belirsiz');
  });

  it('yildaGecerliKonumlar yalnızca o yılda geçerli konumları sırayla döndürür', () => {
    const kayit = ornekKayit('horasan', 'Horasan Seferi', {
      tarih: ornekTarih(1141, 1142),
      konumlar: [
        ornekKonum('Nişâbur', 1142, 1142.8, { sira: 2 }),
        ornekKonum('Merv', 1141.7, 1141.9, { sira: 1 }),
        ornekKonum('Serahs', 1141.6, 1141.7, { sira: 0 }),
      ],
    });

    expect(yildaGecerliKonumlar(kayit, 1140)).toEqual([]);
    expect(yildaGecerliKonumlar(kayit, 1141).map((k) => k.ad)).toEqual(['Serahs', 'Merv']);
    expect(yildaGecerliKonumlar(kayit, 1142).map((k) => k.ad)).toEqual(['Nişâbur']);
    expect(yildaGecerliKonumlar(kayit, 1143)).toEqual([]);
  });

  it('yildaGecerliMi kaydın tarihine veya konumlarına göre geçerlilik kontrol eder', () => {
    const tarihli = ornekKayit('sencer', 'Sultan Sencer', {
      tip: 'kisi',
      tarih: ornekTarih(1086, 1157),
    });
    expect(yildaGecerliMi(tarihli, 1141)).toBe(true);
    expect(yildaGecerliMi(tarihli, 1085)).toBe(false);
    expect(yildaGecerliMi(tarihli, 1158)).toBe(false);

    const tarihsizYer = ornekKayit('merv', 'Merv', {
      tip: 'yer',
      tarih: null,
      konumlar: [ornekKonum('Merv', 1000, 1221)],
    });
    expect(yildaGecerliMi(tarihsizYer, 1141)).toBe(true);
    expect(yildaGecerliMi(tarihsizYer, 1500)).toBe(false);
  });

  it('ansiklopediAdresi wiki yolunu /ansiklopedi rotasına dönüştürür', () => {
    expect(ansiklopediAdresi('wiki/olaylar/katvan-savasi.md')).toBe(
      '/ansiklopedi/olaylar/katvan-savasi',
    );
    expect(ansiklopediAdresi('/wiki/kisiler/sultan-sencer.md')).toBe(
      '/ansiklopedi/kisiler/sultan-sencer',
    );
    expect(ansiklopediAdresi('')).toBeNull();
  });

  it('dayanakBicimle ve kayitDayanaklari URL ve metin dayanaklarını tekilleştirir', () => {
    expect(dayanakBicimle('https://islamansiklopedisi.org.tr/sencer')).toEqual({
      ham: 'https://islamansiklopedisi.org.tr/sencer',
      metin: 'islamansiklopedisi.org.tr/sencer',
      url: 'https://islamansiklopedisi.org.tr/sencer',
    });
    expect(dayanakBicimle('TDV İA, Sencer')).toEqual({
      ham: 'TDV İA, Sencer',
      metin: 'TDV İA, Sencer',
      url: null,
    });

    const kayit = ornekKayit('sencer', 'Sultan Sencer', {
      konumlar: [
        ornekKonum('Tirmiz', 1141, 1142, {
          dayanak: ['https://islamansiklopedisi.org.tr/sencer', 'TDV İA, Sencer'],
        }),
        ornekKonum('Merv', 1141, 1141, {
          dayanak: ['https://islamansiklopedisi.org.tr/sencer'],
        }),
        ornekKonum('Belh', 1153, 1156, {
          dayanak: ['Başka kaynak'],
        }),
      ],
    });
    expect(kayitDayanaklari(kayit, 1141).map((d) => d.ham)).toEqual([
      'https://islamansiklopedisi.org.tr/sencer',
      'TDV İA, Sencer',
    ]);
  });

  it('kayitlardaAra Türkçe normalizasyonla en çok 8 sonuç döndürür', () => {
    const kayitlar = [
      ornekKayit('1', 'İstanbul Kuşatması', { onem: 0.7 }),
      ornekKayit('2', 'Sultan Sencer', { tip: 'kisi', onem: 0.9 }),
      ...Array.from({ length: 10 }, (_, i) =>
        ornekKayit(`sefer-${i}`, `Sefer ${i + 1}`, { onem: i / 10 }),
      ),
    ];

    expect(kayitlardaAra(kayitlar, 'istanbul').map((k) => k.id)).toEqual(['1']);
    expect(kayitlardaAra(kayitlar, 'sencer').map((k) => k.id)).toEqual(['2']);
    expect(kayitlardaAra(kayitlar, 'sefer')).toHaveLength(8);
    expect(kayitlardaAra(kayitlar, '   ')).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import type { HaritaDugumu, HaritaOku } from '../../api';
import {
  altDalEkle,
  altKutular,
  bekleyenOneriler,
  dugumGuncelle,
  dugumSil,
  kardesSirasi,
  kardesSirasiDegistir,
  kayitOlustur,
  okEkle,
  okGuncelle,
  okOneriOnayla,
  okOneriReddet,
  okSil,
  oneriOnayla,
  oneriOnaylanabilirMi,
  oneriReddet,
  tasi,
  tasimaGecerliMi,
  yeniKimlik,
} from './haritaIslemleri';
import type { HaritaVerisi } from './tipler';

function dugum(
  id: string,
  ust: string | null,
  ek: Partial<HaritaDugumu> = {},
): HaritaDugumu {
  return {
    id,
    ust,
    baslik: id,
    aciklama: '',
    renk: null,
    yazan: 'kullanici',
    oneri: false,
    ansiklopedi: [],
    kaynaklar: [],
    ...ek,
  };
}

function ok(
  id: string,
  kaynak: string,
  hedef: string,
  ek: Partial<HaritaOku> = {},
): HaritaOku {
  return {
    id,
    kaynak,
    hedef,
    etiket: 'bağlantı',
    yazan: 'kullanici',
    oneri: false,
    ...ek,
  };
}

function ornekHarita(): HaritaVerisi {
  return {
    dugumler: [
      dugum('kok', null, { baslik: 'Merkez' }),
      dugum('aaaaaa', 'kok', { baslik: 'Dal 1' }),
      dugum('bbbbbb', 'kok', { baslik: 'Dal 2' }),
      dugum('cccccc', 'aaaaaa', { baslik: 'Alt 1' }),
      dugum('dddddd', 'cccccc', { baslik: 'Torun 1' }),
    ],
    oklar: [
      ok('111111', 'aaaaaa', 'bbbbbb', { etiket: 'neden' }),
      ok('222222', 'cccccc', 'bbbbbb', { etiket: 'etki' }),
      ok('333333', 'kok', 'bbbbbb', { etiket: 'ilgi' }),
    ],
  };
}

describe('haritaIslemleri', () => {
  it('yeniKimlik 6 haneli küçük onaltılık üretir ve çakışmayı atlar', () => {
    const mevcut = new Set(['000000', 'aaaaaa']);
    const degerler = [0, 0xaaaaaa / 0x1000000, 0x123456 / 0x1000000];
    let i = 0;
    const id = yeniKimlik(mevcut, () => degerler[i++] ?? 0.5);
    expect(id).toBe('123456');
    expect(id).toMatch(/^[0-9a-f]{6}$/);
  });

  it('altDalEkle boş kutuyu son çocuk olarak ekler, girdiyi değiştirmez', () => {
    const v = ornekHarita();
    const { veri, id } = altDalEkle(v, 'aaaaaa', 'eeeeee');

    expect(id).toBe('eeeeee');
    expect(v.dugumler).toHaveLength(5);
    expect(veri.dugumler).toHaveLength(6);
    expect(veri.dugumler.at(-1)).toEqual({
      id: 'eeeeee',
      ust: 'aaaaaa',
      baslik: '',
      aciklama: '',
      renk: null,
      yazan: 'kullanici',
      oneri: false,
      ansiklopedi: [],
      kaynaklar: [],
    });

    const gecersizUst = altDalEkle(v, 'yokboy');
    expect(gecersizUst.veri).toBe(v);
    expect(gecersizUst.id).toBe('');

    const cakisanKimlik = altDalEkle(v, 'kok', 'aaaaaa');
    expect(cakisanKimlik.veri).toBe(v);
    expect(cakisanKimlik.id).toBe('');
  });

  it('dugumGuncelle yeni satırları boşluğa çevirir ve rengi büyük harfe normalleştirir', () => {
    const v = ornekHarita();
    const guncel = dugumGuncelle(v, 'aaaaaa', {
      baslik: 'Satır 1\nSatır 2\r\nSatır 3',
      aciklama: 'Çok\nsatırlı',
      renk: '#fbe3ea',
      ansiklopedi: ['sayfa-1'],
      kaynaklar: ['[@zurcher2004, s. 12]'],
    });

    expect(v.dugumler[1].baslik).toBe('Dal 1');
    expect(guncel.dugumler[1]).toMatchObject({
      baslik: 'Satır 1 Satır 2 Satır 3',
      aciklama: 'Çok\nsatırlı',
      renk: '#FBE3EA',
      ansiklopedi: ['sayfa-1'],
      kaynaklar: ['[@zurcher2004, s. 12]'],
    });

    expect(dugumGuncelle(v, 'olmayan', { baslik: 'x' })).toBe(v);
    expect(dugumGuncelle(v, 'aaaaaa', { renk: 'gecersiz' })).toBe(v);
  });

  it('altKutular tüm alt kutuları döngüye girmeden toplar', () => {
    const v = ornekHarita();
    expect(altKutular(v, 'aaaaaa')).toEqual(['cccccc', 'dddddd']);
    expect(altKutular(v, 'dddddd')).toEqual([]);
    expect(altKutular(v, 'yok')).toEqual([]);
  });

  it('dugumSil kutuyu, alt kutularını ve bağlı okları siler; kökü korumaya devam eder', () => {
    const v = ornekHarita();
    expect(dugumSil(v, 'kok')).toBe(v);
    expect(dugumSil(v, 'yok')).toBe(v);

    const silinmis = dugumSil(v, 'aaaaaa');
    expect(silinmis.dugumler.map((d) => d.id)).toEqual(['kok', 'bbbbbb']);
    expect(silinmis.oklar.map((o) => o.id)).toEqual(['333333']);
  });

  it('tasimaGecerliMi ve tasi kök, kendi, alt dal ve mevcut üst engellerini uygular', () => {
    const v = ornekHarita();
    expect(tasimaGecerliMi(v, 'kok', 'aaaaaa')).toBe(false);
    expect(tasimaGecerliMi(v, 'aaaaaa', 'aaaaaa')).toBe(false);
    expect(tasimaGecerliMi(v, 'aaaaaa', 'cccccc')).toBe(false);
    expect(tasimaGecerliMi(v, 'aaaaaa', 'dddddd')).toBe(false);
    expect(tasimaGecerliMi(v, 'aaaaaa', 'kok')).toBe(false);
    expect(tasimaGecerliMi(v, 'aaaaaa', 'yok')).toBe(false);
    expect(tasimaGecerliMi(v, 'aaaaaa', 'bbbbbb')).toBe(true);

    expect(tasi(v, 'aaaaaa', 'dddddd')).toBe(v);

    const tasinmis = tasi(v, 'aaaaaa', 'bbbbbb');
    expect(tasinmis.dugumler.map((d) => d.id)).toEqual([
      'kok',
      'bbbbbb',
      'cccccc',
      'dddddd',
      'aaaaaa',
    ]);
    expect(tasinmis.dugumler.at(-1)?.ust).toBe('bbbbbb');
  });

  it('kardesSirasi ve kardesSirasiDegistir kardeş sırasını doğru yönetir', () => {
    const v: HaritaVerisi = {
      dugumler: [
        dugum('kok', null),
        dugum('aaaaaa', 'kok'),
        dugum('cccccc', 'aaaaaa'),
        dugum('bbbbbb', 'kok'),
        dugum('dddddd', 'kok'),
      ],
      oklar: [],
    };

    expect(kardesSirasi(v, 'kok')).toEqual({ ilk: true, son: true });
    expect(kardesSirasi(v, 'cccccc')).toEqual({ ilk: true, son: true });
    expect(kardesSirasi(v, 'aaaaaa')).toEqual({ ilk: true, son: false });
    expect(kardesSirasi(v, 'bbbbbb')).toEqual({ ilk: false, son: false });
    expect(kardesSirasi(v, 'dddddd')).toEqual({ ilk: false, son: true });

    expect(kardesSirasiDegistir(v, 'aaaaaa', -1)).toBe(v);
    expect(kardesSirasiDegistir(v, 'dddddd', 1)).toBe(v);
    expect(kardesSirasiDegistir(v, 'kok', 1)).toBe(v);

    const asagi = kardesSirasiDegistir(v, 'aaaaaa', 1);
    expect(asagi.dugumler.filter((d) => d.ust === 'kok').map((d) => d.id)).toEqual([
      'bbbbbb',
      'aaaaaa',
      'dddddd',
    ]);

    const yukari = kardesSirasiDegistir(asagi, 'aaaaaa', -1);
    expect(yukari.dugumler.filter((d) => d.ust === 'kok').map((d) => d.id)).toEqual([
      'aaaaaa',
      'bbbbbb',
      'dddddd',
    ]);
  });

  it('öneri zinciri: üst öneri onaylanmadan alt öneri onaylanamaz; ret alt dallarla siler', () => {
    const v: HaritaVerisi = {
      dugumler: [
        dugum('kok', null),
        dugum('aaaaaa', 'kok', { yazan: 'ai', oneri: true }),
        dugum('bbbbbb', 'aaaaaa', { yazan: 'ai', oneri: true }),
        dugum('cccccc', 'kok', { yazan: 'ai', oneri: true }),
      ],
      oklar: [
        ok('111111', 'aaaaaa', 'bbbbbb', { yazan: 'ai', oneri: true }),
        ok('222222', 'kok', 'cccccc', { yazan: 'ai', oneri: true }),
      ],
    };

    expect(oneriOnaylanabilirMi(v, 'kok')).toBe(false);
    expect(oneriOnaylanabilirMi(v, 'aaaaaa')).toBe(true);
    expect(oneriOnaylanabilirMi(v, 'bbbbbb')).toBe(false);
    expect(oneriOnayla(v, 'bbbbbb')).toBe(v);

    const ustOnayli = oneriOnayla(v, 'aaaaaa');
    expect(ustOnayli.dugumler.find((d) => d.id === 'aaaaaa')?.oneri).toBe(false);
    expect(oneriOnaylanabilirMi(ustOnayli, 'bbbbbb')).toBe(true);

    const altOnayli = oneriOnayla(ustOnayli, 'bbbbbb');
    expect(altOnayli.dugumler.find((d) => d.id === 'bbbbbb')?.oneri).toBe(false);

    const reddedilen = oneriReddet(v, 'aaaaaa');
    expect(reddedilen.dugumler.map((d) => d.id)).toEqual(['kok', 'cccccc']);
    expect(reddedilen.oklar.map((o) => o.id)).toEqual(['222222']);
    expect(oneriReddet(v, 'kok')).toBe(v);
  });

  it('okEkle, okGuncelle, okSil ve ok öneri işlemleri kurallara uyar', () => {
    const v = ornekHarita();

    expect(okEkle(v, 'aaaaaa', 'aaaaaa', 'kendine')).toEqual({ veri: v, id: null });
    expect(okEkle(v, 'aaaaaa', 'bbbbbb', 'tekrar')).toEqual({ veri: v, id: null });
    expect(okEkle(v, 'aaaaaa', 'yok', 'eksik')).toEqual({ veri: v, id: null });

    const ters = okEkle(v, 'bbbbbb', 'aaaaaa', 'ters\nyön', '444444');
    expect(ters.id).toBe('444444');
    expect(ters.veri.oklar.at(-1)).toEqual({
      id: '444444',
      kaynak: 'bbbbbb',
      hedef: 'aaaaaa',
      etiket: 'ters yön',
      yazan: 'kullanici',
      oneri: false,
    });

    const guncel = okGuncelle(ters.veri, '444444', 'yeni\netiket');
    expect(guncel.oklar.at(-1)?.etiket).toBe('yeni etiket');
    expect(okGuncelle(v, 'yok', 'x')).toBe(v);

    const silindi = okSil(guncel, '444444');
    expect(silindi.oklar).toHaveLength(3);
    expect(okSil(v, 'yok')).toBe(v);

    const onerili: HaritaVerisi = {
      ...v,
      oklar: [ok('555555', 'bbbbbb', 'aaaaaa', { yazan: 'ai', oneri: true })],
    };
    expect(okOneriOnayla(onerili, '555555').oklar[0].oneri).toBe(false);
    expect(okOneriReddet(onerili, '555555').oklar).toHaveLength(0);
    expect(okOneriOnayla(v, '111111')).toBe(v);
    expect(okOneriReddet(v, '111111')).toBe(v);
  });

  it('bekleyenOneriler önce kutuları sonra okları döner; kayitOlustur yazan alanlarını çıkarır', () => {
    const v: HaritaVerisi = {
      dugumler: [
        dugum('kok', null),
        dugum('aaaaaa', 'kok', { yazan: 'ai', oneri: true }),
        dugum('bbbbbb', 'kok', { yazan: 'kullanici', oneri: false }),
        dugum('cccccc', 'kok', { yazan: 'ai', oneri: true }),
      ],
      oklar: [
        ok('111111', 'kok', 'bbbbbb', { yazan: 'kullanici', oneri: false }),
        ok('222222', 'aaaaaa', 'bbbbbb', { yazan: 'ai', oneri: true }),
      ],
    };

    expect(bekleyenOneriler(v)).toEqual([
      { tur: 'dugum', id: 'aaaaaa' },
      { tur: 'dugum', id: 'cccccc' },
      { tur: 'ok', id: '222222' },
    ]);

    const kayit = kayitOlustur(v, 'surum-1');
    expect(kayit.surum).toBe('surum-1');
    expect(kayit.dugumler).toHaveLength(4);
    expect(kayit.oklar).toHaveLength(2);
    expect('yazan' in kayit.dugumler[0]).toBe(false);
    expect('yazan' in kayit.oklar[0]).toBe(false);
    expect(kayit.dugumler[1]).toEqual({
      id: 'aaaaaa',
      ust: 'kok',
      baslik: 'aaaaaa',
      aciklama: '',
      renk: null,
      oneri: true,
      ansiklopedi: [],
      kaynaklar: [],
    });
  });
});

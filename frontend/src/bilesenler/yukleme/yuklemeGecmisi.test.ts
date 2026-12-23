import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as kaynaklarApi from '../../api/kaynaklar';
import * as gelenApi from '../../sayfalar/gelen/api';
import { ApiHatasi } from '../../api';
import {
  YUKLEME_GECMISI_ANAHTARI,
  YuklemeDeposu,
  yuklemeGecmisiniSil,
} from './yuklemeDeposu';

function dosya(ad: string, icerik = 'abc') {
  return new File([icerik], ad, { type: 'application/pdf' });
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('yükleme geçmişi', () => {
  it('kütüphaneye başarılı yüklemeleri geçmişe yazar ve kalıcı depoda saklar', async () => {
    vi.spyOn(kaynaklarApi, 'kaynakDosyalariYukle').mockResolvedValue([]);
    const depo = new YuklemeDeposu({ kalici: true });
    await depo.yukle([dosya('a.pdf'), dosya('b.pdf')], {
      baglam: 'paylas',
      projeId: 'p1',
      hedefYol: '/gelen?sekme=yuklemeler',
    });
    const { gecmis } = depo.durumuAl();
    expect(gecmis.map((k) => k.ad)).toEqual(['a.pdf', 'b.pdf']);
    expect(gecmis[0]).toMatchObject({ hedef: 'kutuphane', projeId: 'p1', boyut: 3 });

    const yeniDepo = new YuklemeDeposu({ kalici: true });
    expect(yeniDepo.durumuAl().gecmis.map((k) => k.ad)).toEqual(['a.pdf', 'b.pdf']);

    yuklemeGecmisiniSil();
    expect(localStorage.getItem(YUKLEME_GECMISI_ANAHTARI)).toBeNull();
    expect(yeniDepo.durumuAl().gecmis).toEqual([]);
  });

  it('kalıcı olmayan depo cihaza yazmaz', async () => {
    vi.spyOn(kaynaklarApi, 'kaynakDosyalariYukle').mockResolvedValue([]);
    const depo = new YuklemeDeposu();
    await depo.yukle([dosya('a.pdf')], { baglam: 'x', projeId: null, hedefYol: '/' });
    expect(depo.durumuAl().gecmis).toHaveLength(1);
    expect(localStorage.getItem(YUKLEME_GECMISI_ANAHTARI)).toBeNull();
  });

  it('gelen kutusuna dosyaları tek tek gönderir; yarıda kalırsa ulaşanlar geçmişte, kalan tekrar denenir', async () => {
    let cagri = 0;
    const casus = vi.spyOn(gelenApi, 'dosyaYakalaIlerlemeli').mockImplementation(async () => {
      cagri += 1;
      if (cagri === 2) throw new ApiHatasi(0, 'baglanti_hatasi', 'koptu');
      return { id: `y${cagri}`, durum: 'bekliyor', is_id: null };
    });
    const depo = new YuklemeDeposu();
    const sonuc = await depo.yukle([dosya('a.pdf'), dosya('b.pdf')], {
      baglam: 'gelen',
      projeId: null,
      hedefYol: '/gelen?sekme=yuklemeler',
      hedef: 'gelen',
      takipEt: false,
    });
    expect(sonuc).toBeNull();
    expect(depo.durumuAl().gecmis.map((k) => k.ad)).toEqual(['a.pdf']);
    const [parti] = depo.durumuAl().partiler;
    expect(parti).toMatchObject({ durum: 'hata', tekrarDenebilir: true, dosyaAdlari: ['b.pdf'] });

    depo.tekrarDene('gelen');
    await vi.waitFor(() => expect(depo.durumuAl().partiler).toHaveLength(0));
    expect(casus.mock.calls.map((c) => c[0].name)).toEqual(['a.pdf', 'b.pdf', 'b.pdf']);
    expect(depo.durumuAl().gecmis.map((k) => k.ad)).toEqual(['b.pdf', 'a.pdf']);
    expect(depo.durumuAl().gecmis[0].hedef).toBe('gelen');
  });
});

import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AtlasKaydi, SinirVerisiDizini } from '../../api/atlas';
import type { AtlasMotoru, MotorSecenekleri } from '../../atlas-motoru/arayuz';
import { TemaSaglayici } from '../../tema/tema';
import { MiniAtlas } from './MiniAtlas';

const sahteMotorMetotlari = vi.hoisted(() => ({
  olustur: vi.fn(),
  kayitlariAyarla: vi.fn(),
  yilAyarla: vi.fn(),
  secimAyarla: vi.fn(),
  kadrajaGit: vi.fn(),
  kaydaOdaklan: vi.fn(),
  katmanlariAyarla: vi.fn(),
  temaAyarla: vi.fn(),
  karsilastir: vi.fn(),
  izSur: vi.fn(),
  mercek: vi.fn(),
  okuyucuVerisi: vi.fn(),
  yokEt: vi.fn(),
}));

const sahteAtlasApi = vi.hoisted(() => ({
  kayit: vi.fn<(id: string) => Promise<AtlasKaydi>>(),
  sinirDizini: vi.fn<() => Promise<SinirVerisiDizini>>(),
}));

vi.mock('../../atlas-motoru', () => ({
  atlasMotoruOlustur: (secenekler: MotorSecenekleri): AtlasMotoru => {
    sahteMotorMetotlari.olustur(secenekler);
    return {
      kayitlariAyarla: sahteMotorMetotlari.kayitlariAyarla,
      yilAyarla: sahteMotorMetotlari.yilAyarla,
      secimAyarla: sahteMotorMetotlari.secimAyarla,
      kadrajaGit: sahteMotorMetotlari.kadrajaGit,
      kaydaOdaklan: sahteMotorMetotlari.kaydaOdaklan,
      katmanlariAyarla: sahteMotorMetotlari.katmanlariAyarla,
      temaAyarla: sahteMotorMetotlari.temaAyarla,
      karsilastir: sahteMotorMetotlari.karsilastir,
      izSur: sahteMotorMetotlari.izSur,
      mercek: sahteMotorMetotlari.mercek,
      okuyucuVerisi: sahteMotorMetotlari.okuyucuVerisi,
      dinle: () => () => {},
      yokEt: sahteMotorMetotlari.yokEt,
    };
  },
}));

vi.mock('../../api/atlas', async (importOriginal) => {
  const ozgun = await importOriginal<typeof import('../../api/atlas')>();
  return {
    ...ozgun,
    atlasApi: {
      ...ozgun.atlasApi,
      kayit: sahteAtlasApi.kayit,
      sinirDizini: sahteAtlasApi.sinirDizini,
    },
  };
});

const ORNEK_DIZIN: SinirVerisiDizini = {
  surum: '1',
  atif: 'Sınırlar: Cliopatria (Seshat), CC BY 4.0',
  siyasi: '/atlas-veri/siyasi.pmtiles',
  etiketler: '/atlas-veri/etiketler.pmtiles',
  zemin: {
    kabartma: '/atlas-veri/kabartma.pmtiles',
    kara: '/atlas-veri/kara.pmtiles',
    sehirler: '/atlas-veri/sehirler.pmtiles',
  },
  glifler: '/atlas-veri/glifler/{fontstack}/{range}.pbf',
};

const KONUMSUZ_KAYIT: AtlasKaydi = {
  id: 'timar',
  tip: 'kurum',
  baslik: 'Tımar',
  ozet: 'Dirlik sistemi.',
  yol: 'wiki/kurumlar/timar.md',
  tarih: null,
  koordinat: null,
  konumlar: [],
  guzergah: [],
  baglantilar: [],
  devletler: [],
  projeler: [],
  onem: 0.5,
  nufus: null,
};

const KONUMLU_KAYIT: AtlasKaydi = {
  id: 'mohac',
  tip: 'olay',
  baslik: 'Mohaç Meydan Muharebesi',
  ozet: 'Osmanlı-Macar savaşı.',
  yol: 'wiki/olaylar/mohac.md',
  tarih: {
    edtf: '1526-08-29',
    gosterim: '29 Ağustos 1526',
    baslangic: 1526,
    bitis: 1526,
    yaklasik: false,
    belirsiz: false,
    ozgun: null,
  },
  koordinat: null,
  konumlar: [
    {
      sira: 0,
      ad: 'Mohaç Ovası',
      yer: 'mohac-ovasi',
      koordinat: [45.94, 18.68],
      tarih: {
        edtf: '1526-08-29',
        gosterim: '29 Ağustos 1526',
        baslangic: 1526,
        bitis: 1526,
        yaklasik: false,
        belirsiz: false,
        ozgun: null,
      },
      tur: 'savas-alani',
      kesinlik: 'kesin',
      yaricap_km: null,
      dayanak: [],
    },
  ],
  guzergah: [],
  baglantilar: [],
  devletler: [],
  projeler: [],
  onem: 0.9,
  nufus: null,
};

const TARİHSİZ_KONUMLU_KAYIT: AtlasKaydi = {
  id: 'merv',
  tip: 'yer',
  baslik: 'Merv',
  ozet: 'Horasan şehri.',
  yol: 'wiki/yerler/merv.md',
  tarih: null,
  koordinat: [37.66, 61.83],
  konumlar: [
    {
      sira: 0,
      ad: 'Merv',
      yer: 'merv',
      koordinat: [37.66, 61.83],
      tarih: {
        edtf: '1141',
        gosterim: '1141',
        baslangic: 1141,
        bitis: 1141,
        yaklasik: false,
        belirsiz: false,
        ozgun: null,
      },
      tur: 'merkez',
      kesinlik: 'kesin',
      yaricap_km: null,
      dayanak: [],
    },
  ],
  guzergah: [],
  baglantilar: [],
  devletler: [],
  projeler: [],
  onem: 0.7,
  nufus: null,
};

function bileseniRenderEt(sayfaId: string) {
  return render(
    <TemaSaglayici>
      <MemoryRouter>
        <MiniAtlas sayfaId={sayfaId} />
      </MemoryRouter>
    </TemaSaglayici>,
  );
}

describe('MiniAtlas', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sahteAtlasApi.sinirDizini.mockResolvedValue(ORNEK_DIZIN);
    sahteAtlasApi.kayit.mockImplementation(async (id: string) => {
      const bulunan = [KONUMSUZ_KAYIT, KONUMLU_KAYIT, TARİHSİZ_KONUMLU_KAYIT].find((k) => k.id === id);
      if (!bulunan) throw new Error('yok');
      return bulunan;
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('konumsuz kayıtta hiçbir şey göstermez ve motoru kurmaz', async () => {
    const { container } = bileseniRenderEt('timar');

    await waitFor(() => {
      expect(sahteAtlasApi.kayit).toHaveBeenCalledTimes(1);
    });

    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole('link', { name: 'Atlasta aç' })).not.toBeInTheDocument();
    expect(sahteMotorMetotlari.olustur).not.toHaveBeenCalled();
  });

  it('konumlu kayıtta motoru önizleme kipinde kurar, kayda odaklanır ve bağlantıyı gösterir', async () => {
    const { unmount } = bileseniRenderEt('mohac');

    const baglanti = await screen.findByRole('link', { name: 'Atlasta aç' });
    expect(baglanti).toHaveAttribute('href', '/atlas?odak=mohac');

    await waitFor(() => {
      expect(sahteMotorMetotlari.olustur).toHaveBeenCalledTimes(1);
    });

    expect(sahteMotorMetotlari.olustur).toHaveBeenCalledWith(
      expect.objectContaining({
        kip: 'onizleme',
        dizin: ORNEK_DIZIN,
        baslangic: expect.objectContaining({
          yil: 1526,
        }),
      }),
    );
    expect(sahteMotorMetotlari.kayitlariAyarla).toHaveBeenCalledWith([KONUMLU_KAYIT]);
    expect(sahteMotorMetotlari.secimAyarla).toHaveBeenCalledWith({
      kayit: 'mohac',
      vurgulananDonem: null,
    });
    expect(sahteMotorMetotlari.kaydaOdaklan).toHaveBeenCalledWith('mohac');

    unmount();
    expect(sahteMotorMetotlari.yokEt).toHaveBeenCalledTimes(1);
  });

  it('sayfa tarihi yoksa ilk konumun tarihini odak yılı olarak kullanır', async () => {
    bileseniRenderEt('merv');

    const baglanti = await screen.findByRole('link', { name: 'Atlasta aç' });
    expect(baglanti).toHaveAttribute('href', '/atlas?odak=merv');

    await waitFor(() => {
      expect(sahteMotorMetotlari.olustur).toHaveBeenCalledWith(
        expect.objectContaining({
          baslangic: expect.objectContaining({
            yil: 1141,
          }),
        }),
      );
    });
  });

  it('görünür alana girince motoru kurar, ayrılınca yokEt çağırmaz', async () => {
    let gozlemciGeriCagrisi: IntersectionObserverCallback | null = null;
    const observe = vi.fn();
    const disconnect = vi.fn();

    class SahteIntersectionObserver {
      constructor(cb: IntersectionObserverCallback) {
        gozlemciGeriCagrisi = cb;
      }
      observe = observe;
      disconnect = disconnect;
      unobserve = vi.fn();
      takeRecords = () => [];
      root = null;
      rootMargin = '';
      thresholds = [];
    }

    vi.stubGlobal('IntersectionObserver', SahteIntersectionObserver);

    const { unmount } = bileseniRenderEt('mohac');

    await screen.findByRole('link', { name: 'Atlasta aç' });
    expect(observe).toHaveBeenCalledTimes(1);
    expect(sahteMotorMetotlari.olustur).not.toHaveBeenCalled();

    act(() => {
      gozlemciGeriCagrisi?.(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
    });

    await waitFor(() => {
      expect(sahteMotorMetotlari.olustur).toHaveBeenCalledTimes(1);
    });
    expect(disconnect).toHaveBeenCalled();

    act(() => {
      gozlemciGeriCagrisi?.(
        [{ isIntersecting: false } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
    });
    expect(sahteMotorMetotlari.yokEt).not.toHaveBeenCalled();

    unmount();
    expect(sahteMotorMetotlari.yokEt).toHaveBeenCalledTimes(1);
  });
});

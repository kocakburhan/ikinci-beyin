import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AtlasKayitlari, SinirVerisiDizini, YogunDonem } from '../../api/atlas';
import type { AtlasMotoru, MotorSecenekleri } from '../../atlas-motoru/arayuz';
import { TemaSaglayici } from '../../tema/tema';
import { UygulamaYollari } from '../../App';
import AtlasSayfasi from './AtlasSayfasi';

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

/** Motor yılı ya kuruluşta (başlangıç) ya da sonradan yilAyarla ile alır; sıra yüke bağlıdır. */
function motorYiliAldi(yil: number) {
  const kurulus = sahteMotorMetotlari.olustur.mock.calls.some(
    ([s]) => (s as MotorSecenekleri).baslangic.yil === yil,
  );
  const sonradan = sahteMotorMetotlari.yilAyarla.mock.calls.some(([y]) => y === yil);
  return kurulus || sonradan;
}

const ORNEK_KAYITLAR: AtlasKayitlari = {
  kayitlar: [
    {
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
        ozgun: 'h. 932',
      },
      koordinat: null,
      konumlar: [],
      guzergah: [],
      baglantilar: [],
      devletler: [],
      projeler: ['osmanli'],
      onem: 0.9,
      nufus: null,
    },
  ],
  aralik: { baslangic: 1526, bitis: 1526 },
};

const ORNEK_YOGUN: YogunDonem = {
  yil: 1453,
  aralik: { baslangic: 1430, bitis: 1480 },
  kadraj: { kuzey: 44, guney: 36, dogu: 34, bati: 24 },
};

const ORNEK_DIZIN: SinirVerisiDizini = {
  surum: '1',
  atif: 'Sınırlar: Cliopatria v1.2 (Seshat), CC BY 4.0',
  siyasi: '/atlas-veri/siyasi.pmtiles',
  etiketler: '/atlas-veri/etiketler.pmtiles',
  zemin: {
    kabartma: '/atlas-veri/kabartma.pmtiles',
    kara: '/atlas-veri/kara.pmtiles',
    sehirler: '/atlas-veri/sehirler.pmtiles',
  },
  glifler: '/atlas-veri/glifler/{fontstack}/{range}.pbf',
};

function apiTaklitKur(secenek?: {
  kayitlar?: AtlasKayitlari;
  yogun?: YogunDonem;
  dizinHata?: boolean;
  kayitHata?: boolean;
}) {
  const fetchMock = vi.fn((girdi: string | URL | Request) => {
    const url = typeof girdi === 'string' ? girdi : girdi instanceof URL ? girdi.toString() : girdi.url;
    if (url.startsWith('/api/atlas/kayitlar')) {
      if (secenek?.kayitHata) {
        return Promise.resolve(
          new Response(JSON.stringify({ hata: 'hata', mesaj: 'Atlas kayıtları alınamadı.' }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(Response.json(secenek?.kayitlar ?? ORNEK_KAYITLAR));
    }
    if (url.startsWith('/api/atlas/yogun-donem')) {
      return Promise.resolve(Response.json(secenek?.yogun ?? ORNEK_YOGUN));
    }
    if (url.startsWith('/api/atlas-veri/dizin.json')) {
      if (secenek?.dizinHata) {
        return Promise.resolve(new Response('Not found', { status: 404 }));
      }
      return Promise.resolve(Response.json(ORNEK_DIZIN));
    }
    if (url.startsWith('/api/projeler/')) {
      return Promise.resolve(
        Response.json({
          id: 'osmanli',
          baslik: 'Osmanlı Tarihi',
          aciklama: '',
          arsivli: false,
          olusturuldu: '2026-01-01',
        }),
      );
    }
    if (url.startsWith('/api/oturum')) {
      return Promise.resolve(Response.json({ oturum_acik: true }));
    }
    return Promise.resolve(Response.json([]));
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function atlasCiz(baslangic = '/atlas') {
  return render(
    <TemaSaglayici>
      <MemoryRouter initialEntries={[baslangic]}>
        <Routes>
          <Route path="/atlas" element={<AtlasSayfasi />} />
          <Route path="/projeler/:id/atlas" element={<AtlasSayfasi />} />
        </Routes>
      </MemoryRouter>
    </TemaSaglayici>,
  );
}

describe('AtlasSayfasi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('açılışta en yoğun dönemden açılır (K14) ve seçilen yılı motora iletir', async () => {
    apiTaklitKur();
    const { unmount } = atlasCiz('/atlas');

    await waitFor(
      () => {
        expect(screen.getByTestId('atlas-secili-yil')).toHaveTextContent('1453');
      },
      { timeout: 10_000 },
    );
    expect(motorYiliAldi(1453)).toBe(true);
    expect(screen.getByTestId('atlas-atif')).toHaveTextContent(ORNEK_DIZIN.atif);
    // Açılış uzak küreden yoğun döneme yakınlaşır.
    await waitFor(() => {
      expect(sahteMotorMetotlari.kadrajaGit).toHaveBeenCalledWith(expect.any(Object), { acilis: true });
    });

    // Zaman şeridinde yıl değiştirme -> motor.yilAyarla
    fireEvent.keyDown(screen.getByTestId('atlas-cetvel'), { key: 'ArrowRight' });
    await waitFor(() => {
      expect(sahteMotorMetotlari.yilAyarla).toHaveBeenCalledWith(1454, expect.any(Object));
    });

    unmount();
    expect(sahteMotorMetotlari.yokEt).toHaveBeenCalledTimes(1);
  }, 15_000);

  it('URL derin bağlantısında (?yil= veya ?odak=) yoğun dönem kuralını ezmez', async () => {
    apiTaklitKur();
    atlasCiz('/atlas?odak=mohac');

    await waitFor(() => {
      expect(screen.getByTestId('atlas-secili-yil')).toHaveTextContent('1526');
    });
    expect(motorYiliAldi(1526)).toBe(true);
  });

  it('proje rotası API çağrılarına proje_id geçirir ve projeye dönüş bağlantısı gösterir', async () => {
    const fetchMock = apiTaklitKur();
    atlasCiz('/projeler/osmanli/atlas');

    await waitFor(() => {
      expect(screen.getByTestId('atlas-secili-yil')).toHaveTextContent('1453');
    });

    const urlListesi = fetchMock.mock.calls.map(([u]) => String(u));
    expect(urlListesi).toContain('/api/atlas/kayitlar?proje_id=osmanli');
    expect(urlListesi).toContain('/api/atlas/yogun-donem?proje_id=osmanli');

    const geriBag = await screen.findByRole('link', { name: 'Projeye dön' });
    expect(geriBag).toHaveAttribute('href', '/projeler/osmanli');
  });

  it('sinirDizini hata verirse varsayılan Cliopatria atfını gösterir', async () => {
    apiTaklitKur({ dizinHata: true });
    atlasCiz('/atlas');

    await waitFor(() => {
      expect(screen.getByTestId('atlas-atif')).toHaveTextContent(
        'Sınırlar: Cliopatria (Seshat), CC BY 4.0',
      );
    });
  });

  it('boş ve hata durumlarını kullanıcıya gösterir', async () => {
    apiTaklitKur({ kayitlar: { kayitlar: [], aralik: null } });
    const { unmount } = atlasCiz('/atlas');
    expect(
      await screen.findByText('Henüz haritada gösterilecek kayıt yok.'),
    ).toBeInTheDocument();
    unmount();

    apiTaklitKur({ kayitHata: true });
    const kullanici = userEvent.setup();
    atlasCiz('/atlas');
    expect(await screen.findByRole('alert')).toHaveTextContent('Atlas kayıtları alınamadı.');
    expect(screen.getByRole('button', { name: 'Yeniden dene' })).toBeInTheDocument();
    await kullanici.click(screen.getByRole('button', { name: 'Yeniden dene' }));
  });

  it('/zaman?odak=x rotası /atlas?odak=x adresine yönlendirir', async () => {
    apiTaklitKur();

    function KonumIzleyici() {
      const konum = useLocation();
      return (
        <output data-testid="gecerli-konum">
          {konum.pathname}
          {konum.search}
        </output>
      );
    }

    render(
      <TemaSaglayici>
        <MemoryRouter initialEntries={['/zaman?odak=mohac&baslangic=1526']}>
          <KonumIzleyici />
          <UygulamaYollari />
        </MemoryRouter>
      </TemaSaglayici>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('gecerli-konum')).toHaveTextContent(
        '/atlas?odak=mohac&yil=1526',
      );
    });
  });

  it('Dizin ve Ara panelleri başlık çubuğu ve Kapat düğmesiyle açılıp kapanır', async () => {
    apiTaklitKur();
    const kullanici = userEvent.setup();
    atlasCiz('/atlas');

    await waitFor(() => {
      expect(screen.getByTestId('atlas-secili-yil')).toHaveTextContent('1453');
    });

    await kullanici.click(screen.getByRole('button', { name: 'Dizin' }));
    const dizinPaneli = screen.getByRole('region', { name: 'Dizin' });
    expect(dizinPaneli.querySelector('h2')).toHaveTextContent('Dizin');
    await kullanici.click(screen.getByRole('button', { name: 'Kapat' }));
    expect(screen.queryByRole('region', { name: 'Dizin' })).not.toBeInTheDocument();

    await kullanici.click(screen.getByRole('button', { name: 'Atlasta ara' }));
    const araPaneli = screen.getByRole('region', { name: 'Ara' });
    expect(araPaneli.querySelector('h2')).toHaveTextContent('Ara');
    await kullanici.click(screen.getByRole('button', { name: 'Kapat' }));
    expect(screen.queryByRole('region', { name: 'Ara' })).not.toBeInTheDocument();
  });

  it('Zaman merceği düğmesi merceği açıp kapatır; Karşılaştır açılınca mercek kapanır', async () => {
    apiTaklitKur();
    const kullanici = userEvent.setup();
    atlasCiz('/atlas');

    await waitFor(() => {
      expect(screen.getByTestId('atlas-secili-yil')).toHaveTextContent('1453');
    });

    const dugme = screen.getByRole('button', { name: 'Zaman merceği' });
    expect(dugme).toHaveAttribute('aria-pressed', 'false');
    await kullanici.click(dugme);
    expect(dugme).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('region', { name: 'Zaman merceği' })).toBeInTheDocument();

    await kullanici.click(screen.getByRole('button', { name: 'Zaman merceğini kapat' }));
    expect(screen.queryByRole('region', { name: 'Zaman merceği' })).not.toBeInTheDocument();
    expect(sahteMotorMetotlari.mercek).toHaveBeenLastCalledWith(null);

    await kullanici.click(dugme);
    expect(screen.getByRole('region', { name: 'Zaman merceği' })).toBeInTheDocument();
    await kullanici.click(screen.getByRole('button', { name: 'Karşılaştır' }));
    expect(screen.queryByRole('region', { name: 'Zaman merceği' })).not.toBeInTheDocument();
    expect(dugme).toHaveAttribute('aria-pressed', 'false');
  });

  it('İz sür açıkken ve kayıt seçiliyken IzSur paneli KayitKarti üstünde yer alır', async () => {
    const bazFetch = apiTaklitKur();
    vi.stubGlobal(
      'fetch',
      vi.fn((girdi: string | URL | Request) => {
        const url =
          typeof girdi === 'string' ? girdi : girdi instanceof URL ? girdi.toString() : girdi.url;
        if (url === '/api/atlas/anlatilar/ornek-anlati') {
          return Promise.resolve(
            Response.json({
              id: 'ornek-anlati',
              baslik: 'Mohaç Seferi',
              ozet: 'Sefer anlatısı.',
              projeler: ['osmanli'],
              duraklar: [
                {
                  yil: 1526,
                  odak: { koordinat: [18.7, 45.9], yakinlik: 7 },
                  metin: 'Ordu Mohaç ovasına ulaştı.',
                  kayit: 'mohac',
                },
              ],
            }),
          );
        }
        return bazFetch(girdi);
      }),
    );

    atlasCiz('/atlas?anlati=ornek-anlati&odak=mohac');

    const izSur = await screen.findByRole('article', { name: 'İz sür: Mohaç Seferi' });
    const kayitKarti = await screen.findByRole('article', { name: 'Mohaç Meydan Muharebesi' });

    const solPanel = screen.getByRole('complementary', { name: 'Kayıt ayrıntısı' });
    expect(solPanel).toContainElement(izSur);
    expect(solPanel).toContainElement(kayitKarti);
    expect(izSur.compareDocumentPosition(kayitKarti) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

import { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AnsiklopediDetaySayfasi from '../AnsiklopediDetaySayfasi';
import type { WikiSayfaDetayi } from './tipler';

const sahteKayitlar = new Set<string>();
const sahteDegistir = vi.fn();

vi.mock('../useKayitlar', () => ({
  useKayitlar: () => {
    const [, setSurum] = useState(0);
    return {
      kayitlar: sahteKayitlar,
      degistir: (id: string) => {
        sahteDegistir(id);
        if (sahteKayitlar.has(id)) {
          sahteKayitlar.delete(id);
        } else {
          sahteKayitlar.add(id);
        }
        setSurum((s) => s + 1);
      },
    };
  },
}));

const TEKNIK_SOZCUKLER = /\b(EDTF|frontmatter|commit|citekey|JSON|harness|token)\b/i;

const ORNEK_MADDE: WikiSayfaDetayi = {
  id: 'timar',
  tip: 'kavram',
  yol: 'wiki/kavramlar/timar.md',
  baslik: 'Tımar',
  ozet: 'Hizmet karşılığı verilen dirlik.',
  esanlamlar: ['Dirlik', 'Tımar düzeni'],
  durum: 'taslak',
  guncellendi: '2026-12-06',
  kaynak_sayisi: 2,
  frontmatter: {
    id: 'timar',
    tip: 'kavram',
    baslik: 'Tımar',
  },
  govde: [
    '## Tanım',
    '',
    'Tımar, sipahiye bırakılan dirliktir. Bkz. [[sipahi]] ve [[henuz-yok|Eksik Kavram]]. [@inalcik1973, s. 108]',
  ].join('\n'),
  geri_baglantilar: [
    {
      id: 'kanuni-sultan-suleyman',
      baslik: 'Kanunî Sultan Süleyman',
      tip: 'kisi',
      yol: 'wiki/kisiler/kanuni-sultan-suleyman.md',
    },
  ],
  baglantilar: [
    {
      id: 'sipahi',
      baslik: 'Sipahi',
      tip: 'kavram',
      yol: 'wiki/kavramlar/sipahi.md',
    },
  ],
  kaynaklar: [
    {
      citekey: 'inalcik1973',
      baslik: 'Osmanlı İmparatorluğu: Klasik Çağ',
      yazarlar: ['Halil İnalcık'],
      yil: 1973,
    },
  ],
  zaman_olaylari: [
    {
      id: 'mohac',
      tip: 'olay',
      yol: 'wiki/olaylar/mohac.md',
      baslik: 'Mohaç Meydan Muharebesi',
      ozet: '1526 seferi.',
      tarih: '1526-08-29',
      tarih_baslangic: '1526-08-29',
      tarih_bitis: null,
      yaklasik: false,
      belirsiz: false,
      tarih_ozgun: null,
      gosterim: 'h. 932 (M. 29 Ağustos 1526)',
      baslangic_sayi: 1526,
      bitis_sayi: 1526,
      serit: 'olay',
    },
  ],
};

function jsonYaniti(govde: unknown, durum = 200): Response {
  return new Response(JSON.stringify(govde), {
    status: durum,
    headers: { 'Content-Type': 'application/json' },
  });
}

function AdresIzleyici() {
  const konum = useLocation();
  return <div data-testid="aktif-adres">{konum.pathname + konum.search}</div>;
}

describe('MaddeDetay', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    sahteKayitlar.clear();
    sahteDegistir.mockClear();
  });

  it('ekmek kırıntısı tür bağlantısı, geri dönüşte arama/filtre korunumu ve taslak bağlantısı çalışır', async () => {
    const fetchTaklidi = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/wiki/sayfa?yol=wiki%2Fkavramlar%2Ftimar.md') {
        return jsonYaniti(ORNEK_MADDE);
      }
      if (url === '/api/wiki/var') {
        return jsonYaniti({
          sayfalar: {
            sipahi: 'wiki/kavramlar/sipahi.md',
            'henuz-yok': null,
          },
        });
      }
      return jsonYaniti({}, 404);
    });
    vi.stubGlobal('fetch', fetchTaklidi);

    const user = userEvent.setup();
    render(
      <MemoryRouter
        initialEntries={[
          '/ansiklopedi?q=osmanli&durum=taslak',
          '/ansiklopedi/kavramlar/timar',
        ]}
        initialIndex={1}
      >
        <Routes>
          <Route path="/ansiklopedi" element={<AdresIzleyici />} />
          <Route
            path="/ansiklopedi/:tur/:sayfa"
            element={
              <>
                <AnsiklopediDetaySayfasi />
                <AdresIzleyici />
              </>
            }
          />
          <Route path="/degisiklikler" element={<AdresIzleyici />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: 'Tımar' })).toBeInTheDocument();

    // Ekmek kırıntısı tür linki ?gorunum=kart&tip=kavram olmalı
    const turLinki = screen.getByRole('link', { name: 'Kavramlar' });
    expect(turLinki).toHaveAttribute('href', '/ansiklopedi?gorunum=kart&tip=kavram');

    // Ansiklopedi kök linki
    expect(screen.getByRole('link', { name: 'Ansiklopedi' })).toHaveAttribute(
      'href',
      '/ansiklopedi',
    );

    // Taslak uyarısında /degisiklikler bağlantısı
    expect(screen.getByText('Bu sayfa henüz onaylanmadı.')).toBeInTheDocument();
    const degisiklikLinki = screen.getByRole('link', { name: 'Değişiklikleri gör' });
    expect(degisiklikLinki).toHaveAttribute('href', '/degisiklikler');

    // Geri düğmesine basınca önceki arama/filtreli adrese dönmeli
    await user.click(screen.getByRole('button', { name: 'Geri' }));
    expect(await screen.findByTestId('aktif-adres')).toHaveTextContent(
      '/ansiklopedi?q=osmanli&durum=taslak',
    );
  });

  it('başlık yanında kaydetme düğmesi useKayitlar ile durumu değiştirir ve bağlantılar harita geçişi sunar', async () => {
    const fetchTaklidi = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/wiki/sayfa?yol=wiki%2Fkavramlar%2Ftimar.md') {
        return jsonYaniti(ORNEK_MADDE);
      }
      if (url === '/api/wiki/var') {
        return jsonYaniti({
          sayfalar: {
            sipahi: 'wiki/kavramlar/sipahi.md',
            'henuz-yok': null,
          },
        });
      }
      return jsonYaniti({}, 404);
    });
    vi.stubGlobal('fetch', fetchTaklidi);

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/ansiklopedi/kavramlar/timar']}>
        <Routes>
          <Route path="/ansiklopedi/:tur/:sayfa" element={<AnsiklopediDetaySayfasi />} />
        </Routes>
      </MemoryRouter>,
    );

    const kaydetDugmesi = await screen.findByRole('button', { name: 'Kaydet' });
    expect(kaydetDugmesi).toHaveAttribute('aria-pressed', 'false');

    await user.click(kaydetDugmesi);
    expect(sahteDegistir).toHaveBeenCalledWith('timar');

    const cikarDugmesi = screen.getByRole('button', { name: 'Kaydedilenlerden çıkar' });
    expect(cikarDugmesi).toHaveAttribute('aria-pressed', 'true');

    // Bağlantılar başlığında /ansiklopedi?gorunum=harita&odak=<id> geçişi
    const haritaLinki = screen.getByRole('link', { name: 'Haritada aç' });
    expect(haritaLinki).toHaveAttribute('href', '/ansiklopedi?gorunum=harita&odak=timar');

    // Yan paneldeki diğer öğeler korunur
    expect(screen.getByText('Kanunî Sultan Süleyman')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Osmanlı İmparatorluğu/ })).toHaveAttribute(
      'href',
      '/kutuphane?kaynak=inalcik1973',
    );
    expect(screen.getByRole('link', { name: 'Atlasta aç' })).toHaveAttribute(
      'href',
      '/atlas?odak=mohac',
    );
    expect(document.body.textContent ?? '').not.toMatch(TEKNIK_SOZCUKLER);
  });

  it('eskimiş durum notunu, kırık bağlantıyı ve atıf/wiki geçişlerini korur', async () => {
    const fetchTaklidi = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/wiki/sayfa?yol=wiki%2Fkavramlar%2Ftimar.md') {
        return jsonYaniti({ ...ORNEK_MADDE, durum: 'eskimis' });
      }
      if (url === '/api/wiki/var') {
        return jsonYaniti({
          sayfalar: {
            sipahi: 'wiki/kavramlar/sipahi.md',
            'henuz-yok': null,
          },
        });
      }
      return jsonYaniti({}, 404);
    });
    vi.stubGlobal('fetch', fetchTaklidi);

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/ansiklopedi/kavramlar/timar']}>
        <Routes>
          <Route
            path="/ansiklopedi/:tur/:sayfa"
            element={
              <>
                <AnsiklopediDetaySayfasi />
                <AdresIzleyici />
              </>
            }
          />
          <Route path="/okuyucu/*" element={<AdresIzleyici />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByText('Bu sayfa eskimiş olarak işaretlendi.'),
    ).toBeInTheDocument();

    const kirikDugme = screen.getByRole('button', { name: 'Eksik Kavram' });
    await waitFor(() => {
      expect(kirikDugme).toHaveAttribute('data-eksik', 'true');
    });
    await user.click(kirikDugme);
    expect(
      screen.getByText('Bu bağlantı için henüz ansiklopedi sayfası oluşturulmadı.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'İnalcık 1973, s. 108' }));
    expect(await screen.findByTestId('aktif-adres')).toHaveTextContent(
      '/okuyucu/kaynak/inalcik1973?sayfa=108',
    );
  });

  it('sunucu hatasında tekrar dene ve 404 durumunda bulunamadı görünümünü gösterir', async () => {
    let deneme = 0;
    const fetchTaklidi = vi.fn(async () => {
      deneme += 1;
      if (deneme === 1) {
        return jsonYaniti({ hata: 'sunucu_hatasi', mesaj: 'Sunucu hatası' }, 500);
      }
      return jsonYaniti({ hata: 'wiki_sayfa_bulunamadi', mesaj: 'Bulunamadı' }, 404);
    });
    vi.stubGlobal('fetch', fetchTaklidi);

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/ansiklopedi/kavramlar/timar']}>
        <Routes>
          <Route path="/ansiklopedi/:tur/:sayfa" element={<AnsiklopediDetaySayfasi />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tekrar dene' }));
    expect(await screen.findByRole('heading', { name: 'Sayfa bulunamadı' })).toBeInTheDocument();
  });
});

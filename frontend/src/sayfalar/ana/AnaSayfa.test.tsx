import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MaskotAdiSaglayici } from '../../bilesenler';
import AnaSayfa from '../AnaSayfa';

function jsonYanit(veri: unknown, status = 200): Response {
  return new Response(JSON.stringify(veri), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('AnaSayfa', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('bekleyen değişiklik sayısını, en düşük beyin kotasını ve hızlı işlem bağlantılarını gösterir', async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/projeler') {
        return Promise.resolve(jsonYanit([]));
      }
      if (url === '/api/degisiklikler?durum=bekliyor') {
        return Promise.resolve(
          jsonYanit({
            adet: 2,
            degisiklikler: [
              {
                commit: 'a'.repeat(40),
                durum: 'bekliyor',
                mesaj_id: null,
                olusturuldu: 1730000000,
                islem_commit: null,
                kaynak: { citekey: 'inalcik-1973', baslik: 'İnalcık 1973' },
                dosyalar: [
                  {
                    yol: 'wiki/kavramlar/timar.md',
                    ekleme: 20,
                    silme: 0,
                    yeni: true,
                    yeni_sayfa: true,
                  },
                ],
                diff: '',
              },
              {
                commit: 'b'.repeat(40),
                durum: 'bekliyor',
                mesaj_id: 5,
                olusturuldu: 1729990000,
                islem_commit: null,
                kaynak: null,
              },
            ],
          }),
        );
      }
      if (url === '/api/beyin/durum') {
        return Promise.resolve(
          jsonYanit({
            harness: 'codex',
            bagli: true,
            kota: {
              bes_saatlik: { kalan_yuzde: 78, sifirlanma_zamani: null },
              haftalik: { kalan_yuzde: 42, sifirlanma_zamani: null },
            },
          }),
        );
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter>
        <AnaSayfa />
      </MemoryRouter>,
    );

    expect(await screen.findByText('2 değişiklik kartı')).toBeInTheDocument();
    expect(screen.getByText('İnalcık 1973 · 1 yeni wiki sayfası')).toBeInTheDocument();

    const onayKartiBaglantisi = screen.getByRole('link', { name: /Onayını bekliyor/i });
    expect(onayKartiBaglantisi).toHaveAttribute('href', '/degisiklikler');

    // En düşük kalan pencere gösterilir (%42)
    expect(await screen.findByText('Beyin kotası %42')).toBeInTheDocument();

    // Hızlı işlemler
    expect(screen.getByRole('link', { name: 'Kaynak yükle' })).toHaveAttribute(
      'href',
      '/kutuphane?ekle=1',
    );
    expect(screen.getByRole('link', { name: 'Sayfa fotoğrafla' })).toHaveAttribute(
      'href',
      '/kutuphane?ekle=foto',
    );
    expect(screen.getByRole('button', { name: 'Hızlı soru' })).toBeEnabled();
  });

  it('bekleyen değişiklik 0 ise sade hâli gösterir ve kota verisi yoksa göstergeyi gizler', async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/projeler') {
        return Promise.resolve(jsonYanit([]));
      }
      if (url === '/api/degisiklikler?durum=bekliyor') {
        return Promise.resolve(jsonYanit({ adet: 0, degisiklikler: [] }));
      }
      if (url === '/api/beyin/durum') {
        return Promise.resolve(
          jsonYanit({
            harness: 'codex',
            bagli: false,
            kota: { bes_saatlik: null, haftalik: null },
          }),
        );
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter>
        <AnaSayfa />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Onay bekleyen değişiklik yok')).toBeInTheDocument();
    expect(screen.queryByText(/Beyin kotası/i)).not.toBeInTheDocument();
  });

  it('ad yokken daveti gösterir ve "Şimdilik değil" ile bu cihazda kapatır', async () => {
    const kullanici = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/maskot') {
          return Promise.resolve(jsonYanit({ ad: null }));
        }
        if (url === '/api/projeler') {
          return Promise.resolve(jsonYanit([]));
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    render(
      <MemoryRouter>
        <MaskotAdiSaglayici>
          <AnaSayfa />
        </MaskotAdiSaglayici>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Civcivine bir ad vermek ister misin?')).toBeInTheDocument();

    await kullanici.click(screen.getByRole('button', { name: 'Şimdilik değil' }));

    expect(screen.queryByText('Civcivine bir ad vermek ister misin?')).not.toBeInTheDocument();
    expect(localStorage.getItem('maskot-ad-daveti-kapandi')).toBe('1');
  });

  it('davetten ad kaydedilince adı gösterir, daveti kaldırır ve hata durumunda mesajı gösterir', async () => {
    const kullanici = userEvent.setup();
    let adKayitDenemesi = 0;
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/maskot' && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(jsonYanit({ ad: null }));
      }
      if (url === '/api/maskot' && init?.method === 'PUT') {
        adKayitDenemesi += 1;
        if (adKayitDenemesi === 1) {
          return Promise.resolve(
            jsonYanit({ hata: 'gecersiz_ad', mesaj: 'Ad yalnızca harf ve temel işaretler içerebilir.' }, 422),
          );
        }
        return Promise.resolve(jsonYanit({ ad: 'Pıtırcık' }));
      }
      if (url === '/api/projeler') {
        return Promise.resolve(jsonYanit([]));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter>
        <MaskotAdiSaglayici>
          <AnaSayfa />
        </MaskotAdiSaglayici>
      </MemoryRouter>,
    );

    const girdi = await screen.findByLabelText('Civcivin adı');
    await kullanici.type(girdi, '123');
    await kullanici.click(screen.getByRole('button', { name: 'Kaydet' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ad yalnızca harf ve temel işaretler içerebilir.',
    );

    await kullanici.clear(girdi);
    await kullanici.type(girdi, 'Pıtırcık');
    await kullanici.click(screen.getByRole('button', { name: 'Kaydet' }));

    await waitFor(() => {
      expect(screen.queryByText('Civcivine bir ad vermek ister misin?')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Pıtırcık')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/maskot',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({ ad: 'Pıtırcık' }),
      }),
    );
  });

  it('ad varken daveti göstermez ve maskotun altında adı gösterir', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/maskot') {
          return Promise.resolve(jsonYanit({ ad: 'Fındık' }));
        }
        if (url === '/api/projeler') {
          return Promise.resolve(jsonYanit([]));
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    render(
      <MemoryRouter>
        <MaskotAdiSaglayici>
          <AnaSayfa />
        </MaskotAdiSaglayici>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Fındık')).toBeInTheDocument();
    expect(screen.queryByText('Civcivine bir ad vermek ister misin?')).not.toBeInTheDocument();
  });
});

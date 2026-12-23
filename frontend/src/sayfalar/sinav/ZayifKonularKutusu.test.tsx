import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ZayifKonu } from './tipler';
import { ZayifKonularKutusu } from './ZayifKonularKutusu';

function jsonYanit(veri: unknown, status = 200): Response {
  return new Response(JSON.stringify(veri), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderKutu(konular: ZayifKonu[], projeId?: string) {
  return render(
    <MemoryRouter>
      <ZayifKonularKutusu konular={konular} yukleniyor={false} hata={null} projeId={projeId} />
    </MemoryRouter>,
  );
}

const TIMAR: ZayifKonu = {
  konu: 'timar',
  baslik: 'Tımar',
  yol: 'wiki/kavramlar/timar.md',
  oran: 0.4,
  son_tarih: '2026-12-06',
  sinav_sayisi: 2,
  kart: { toplam: 12, calisilan: 5, oran: 0.5 },
  test: { dogru: 3, toplam: 5 },
};

describe('ZayifKonularKutusu', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('üç kaynağın kısa dökümünü gösterir ve kart bağlantısını verir', () => {
    renderKutu([TIMAR], 'osmanli-tarihi-2');

    expect(screen.getByText(/Deneme: 2 sınav/)).toBeInTheDocument();
    expect(screen.getByText(/Kartlar: 5\/12 çalışıldı/)).toBeInTheDocument();
    expect(screen.getByText(/Kendini test: 3\/5 doğru/)).toBeInTheDocument();

    expect(screen.getByRole('link', { name: 'Kartlarını çalış' })).toHaveAttribute(
      'href',
      '/tekrar?konu=timar',
    );
  });

  it('kartı olmayan konuda kart düğmesi görünmez', () => {
    renderKutu(
      [{ ...TIMAR, kart: { toplam: 0, calisilan: 0, oran: null } }],
      'osmanli-tarihi-2',
    );

    expect(screen.queryByRole('link', { name: 'Kartlarını çalış' })).not.toBeInTheDocument();
    expect(screen.getByText(/Kartlar: henüz kart yok/)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Bu konudan deneme hazırla' }),
    ).toBeInTheDocument();
  });

  it('"Bu konudan deneme hazırla" konuyu içeren POST gönderir', async () => {
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/sinavlar/deneme' && init?.method === 'POST') {
        return Promise.resolve(jsonYanit({ is_id: 42 }, 202));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderKutu([TIMAR], 'osmanli-tarihi-2');
    fireEvent.click(screen.getByRole('button', { name: 'Bu konudan deneme hazırla' }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Deneme hazırlanıyor');
    });

    const cagri = fetchMock.mock.calls.find(([u]) => u === '/api/sinavlar/deneme');
    expect(cagri).toBeDefined();
    expect(JSON.parse(String(cagri?.[1]?.body))).toEqual({
      proje_id: 'osmanli-tarihi-2',
      sinav: null,
      soru_sayisi: null,
      sure_dakika: null,
      not: null,
      konular: ['timar'],
    });
  });
});

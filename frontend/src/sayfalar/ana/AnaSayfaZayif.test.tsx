import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AnaSayfa from '../AnaSayfa';

function jsonYanit(veri: unknown, status = 200): Response {
  return new Response(JSON.stringify(veri), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function kur(zayif: () => Response) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url === '/api/projeler') return Promise.resolve(jsonYanit([]));
      if (url === '/api/zayif-konular') return Promise.resolve(zayif());
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    }),
  );
  render(
    <MemoryRouter>
      <AnaSayfa />
    </MemoryRouter>,
  );
}

describe('AnaSayfa — Zayıf konu kartı', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('en zayıf konuyu oranıyla gösterir ve wiki sayfasına gider', async () => {
    kur(() =>
      jsonYanit({
        konular: [
          { konu: 'timar', baslik: 'Tımar', yol: 'wiki/kavramlar/timar.md', oran: 0.4, son_tarih: '2026-12-06', sinav_sayisi: 2 },
          { konu: 'iltizam', baslik: null, yol: null, oran: 0.6, son_tarih: '2026-12-06', sinav_sayisi: 1 },
        ],
      }),
    );
    expect(await screen.findByText('Tımar · %40')).toBeInTheDocument();
    expect(screen.getByText('2 konu tekrar bekliyor')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Zayıf konu/ })).toHaveAttribute(
      'href',
      '/ansiklopedi/kavramlar/timar',
    );
  });

  it('veri yoksa ya da hata olursa bilgi mesajı gösterir', async () => {
    kur(() => jsonYanit({ hata: 'sunucu', mesaj: 'x' }, 500));
    expect(await screen.findByText('Henüz zayıf konu yok')).toBeInTheDocument();
  });
});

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

function kur(ozet: () => Response | Promise<Response>) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url === '/api/projeler') return Promise.resolve(jsonYanit([]));
      if (url === '/api/kartlar/ozet') return Promise.resolve(ozet());
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    }),
  );
  render(
    <MemoryRouter>
      <AnaSayfa />
    </MemoryRouter>,
  );
}

describe('AnaSayfa — Tekrar zamanı kartı', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('vade + yeni sayısını gösterir ve /tekrar’a gider', async () => {
    kur(() => jsonYanit({ vade: 12, yeni: 8, dersler: [] }));
    expect(await screen.findByText('20 kart tekrar bekliyor')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Tekrar zamanı/ })).toHaveAttribute('href', '/tekrar');
  });

  it('0 ise bilgi mesajını gösterir', async () => {
    kur(() => jsonYanit({ vade: 0, yeni: 0, dersler: [] }));
    expect(await screen.findByText('Bugün tekrar edilecek kart yok')).toBeInTheDocument();
  });

  it('özet hata verirse ana ekran çalışmaya devam eder', async () => {
    kur(() => jsonYanit({ hata: 'sunucu', mesaj: 'x' }, 500));
    expect(await screen.findByText('Kartlar şu an alınamadı')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Kaynak yükle' })).toBeInTheDocument();
  });
});

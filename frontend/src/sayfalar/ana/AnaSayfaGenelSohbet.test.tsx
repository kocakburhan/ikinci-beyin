import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AnaSayfa from '../AnaSayfa';

function jsonYanit(veri: unknown, status = 200): Response {
  return new Response(JSON.stringify(veri), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('AnaSayfa — Genel sohbetler bölümü', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('genel sohbet yokken açıklamayı, Yeni sohbet düğmesini ve Tümü bağlantısını gösterir', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/projeler') return Promise.resolve(jsonYanit([]));
        if (url === '/api/sohbetler?tur=genel') return Promise.resolve(jsonYanit([]));
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    render(
      <MemoryRouter>
        <AnaSayfa />
      </MemoryRouter>,
    );

    const bolum = screen.getByRole('region', { name: 'Sohbetler' });
    expect(
      await within(bolum).findByText('Proje açmadan, bütün projelerini bilen beyinle konuş.'),
    ).toBeInTheDocument();
    expect(within(bolum).getByRole('button', { name: 'Yeni sohbet' })).toBeInTheDocument();
    expect(within(bolum).getByRole('link', { name: 'Tümü' })).toHaveAttribute('href', '/sohbetler');
  });

  it('en fazla son 3 genel sohbeti göreli zamanla gösterir ve Yeni sohbet ile /sohbet/:id açar', async () => {
    const kullanici = userEvent.setup();
    const simdiSn = Math.floor(Date.now() / 1000);
    const sohbetler = [
      { id: 11, proje_id: null, ad: 'Osmanlı maliyesi', harness: 'codex', harness_thread_id: null, son_etkinlik: simdiSn - 120, model: null, effort: null, baglam_yuzde: null },
      { id: 12, proje_id: null, ad: 'Tez planı', harness: 'codex', harness_thread_id: null, son_etkinlik: simdiSn - 7200, model: null, effort: null, baglam_yuzde: null },
      { id: 13, proje_id: null, ad: 'Kaynak tarama', harness: 'codex', harness_thread_id: null, son_etkinlik: simdiSn - 86400 * 2, model: null, effort: null, baglam_yuzde: null },
      { id: 14, proje_id: null, ad: 'Dördüncü sohbet', harness: 'codex', harness_thread_id: null, son_etkinlik: simdiSn - 86400 * 5, model: null, effort: null, baglam_yuzde: null },
    ];

    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/projeler') return Promise.resolve(jsonYanit([]));
      if (url === '/api/sohbetler?tur=genel') return Promise.resolve(jsonYanit(sohbetler));
      if (url === '/api/sohbetler' && init?.method === 'POST') {
        return Promise.resolve(
          jsonYanit({
            id: 99,
            proje_id: null,
            ad: 'Yeni sohbet',
            harness: 'codex',
            harness_thread_id: null,
            son_etkinlik: simdiSn,
            model: null,
            effort: null,
            baglam_yuzde: null,
          }),
        );
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<AnaSayfa />} />
          <Route path="/sohbet/:id" element={<div>Sohbet hedefi</div>} />
        </Routes>
      </MemoryRouter>,
    );

    const bolum = screen.getByRole('region', { name: 'Sohbetler' });
    expect(await within(bolum).findByText('Osmanlı maliyesi')).toBeInTheDocument();
    expect(within(bolum).getByText('2 dk önce')).toBeInTheDocument();
    expect(within(bolum).getByText('Tez planı')).toBeInTheDocument();
    expect(within(bolum).getByText('2 saat önce')).toBeInTheDocument();
    expect(within(bolum).getByText('Kaynak tarama')).toBeInTheDocument();
    expect(within(bolum).getByText('2 gün önce')).toBeInTheDocument();
    expect(within(bolum).queryByText('Dördüncü sohbet')).not.toBeInTheDocument();

    await kullanici.click(within(bolum).getByRole('button', { name: 'Yeni sohbet' }));
    expect(await screen.findByText('Sohbet hedefi')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/sohbetler',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ ad: 'Yeni sohbet' }),
      }),
    );
  });
});

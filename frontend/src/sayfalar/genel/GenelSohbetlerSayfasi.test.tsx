import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import GenelSohbetlerSayfasi from '../GenelSohbetlerSayfasi';
import { goreliZaman } from './genelYardimcilari';

function jsonYanit(veri: unknown, status = 200): Response {
  return new Response(JSON.stringify(veri), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('GenelSohbetlerSayfasi', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('boş listede açıklama gösterir ve Yeni sohbet ile /sohbet/:id sayfasına gider', async () => {
    const kullanici = userEvent.setup();
    const simdiSn = Math.floor(Date.now() / 1000);
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/sohbetler?tur=genel') return Promise.resolve(jsonYanit([]));
      if (url === '/api/sohbetler' && init?.method === 'POST') {
        return Promise.resolve(
          jsonYanit({
            id: 42,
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
      <MemoryRouter initialEntries={['/sohbetler']}>
        <Routes>
          <Route path="/sohbetler" element={<GenelSohbetlerSayfasi />} />
          <Route path="/sohbet/:id" element={<div>Açılan sohbet</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByText('Henüz genel sohbet yok. Proje açmadan, bütün projelerini bilen beyinle konuş.'),
    ).toBeInTheDocument();

    await kullanici.click(screen.getByRole('button', { name: 'Yeni sohbet' }));
    expect(await screen.findByText('Açılan sohbet')).toBeInTheDocument();
  });

  it('genel sohbetleri listeler ve sohbet adını günceller', async () => {
    const kullanici = userEvent.setup();
    const simdiSn = Math.floor(Date.now() / 1000);
    const ornek = {
      id: 7,
      proje_id: null,
      ad: 'İlk genel sohbet',
      harness: 'codex',
      harness_thread_id: null,
      son_etkinlik: simdiSn - 180,
      model: null,
      effort: null,
      baglam_yuzde: null,
    };

    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/sohbetler?tur=genel') return Promise.resolve(jsonYanit([ornek]));
      if (url === '/api/sohbetler/7' && init?.method === 'PATCH') {
        return Promise.resolve(jsonYanit({ ...ornek, ad: 'Güncel başlık' }));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/sohbetler']}>
        <GenelSohbetlerSayfasi />
      </MemoryRouter>,
    );

    expect(await screen.findByText('İlk genel sohbet')).toBeInTheDocument();
    expect(screen.getByText('3 dk önce')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /İlk genel sohbet/ })).toHaveAttribute('href', '/sohbet/7');

    await kullanici.click(screen.getByRole('button', { name: 'İlk genel sohbet adını değiştir' }));
    const giris = screen.getByLabelText('Sohbet adı');
    await kullanici.clear(giris);
    await kullanici.click(screen.getByRole('button', { name: 'Kaydet' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Sohbet adı boş olamaz.');

    await kullanici.type(giris, 'Güncel başlık');
    await kullanici.click(screen.getByRole('button', { name: 'Kaydet' }));

    expect(await screen.findByText('Güncel başlık')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/sohbetler/7',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ ad: 'Güncel başlık' }),
      }),
    );
  });

  it('vazgeçince sohbeti korur ve onaylayınca listeden kaldırır', async () => {
    const kullanici = userEvent.setup();
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/sohbetler?tur=genel') {
        return jsonYanit([{ id: 7, ad: 'Tarih sohbeti', son_etkinlik: 0 }]);
      }
      if (url === '/api/sohbetler/7' && init?.method === 'DELETE') return new Response(null, { status: 204 });
      throw new Error('Beklenmeyen istek');
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<MemoryRouter><GenelSohbetlerSayfasi /></MemoryRouter>);
    const sil = await screen.findByRole('button', { name: 'Tarih sohbeti sohbetini sil' });
    await kullanici.click(sil);
    let onay = within(screen.getByRole('dialog', { name: 'Sohbeti sil' }));
    expect(onay.getByText(/Tarih sohbeti.*tüm mesajları/)).toBeInTheDocument();
    await kullanici.click(onay.getByRole('button', { name: 'Vazgeç' }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await kullanici.click(sil);
    onay = within(screen.getByRole('dialog', { name: 'Sohbeti sil' }));
    await kullanici.click(onay.getByRole('button', { name: 'Sil' }));
    expect(await screen.findByText(/Henüz genel sohbet yok/)).toBeInTheDocument();
  });

});

describe('goreliZaman', () => {
  it('dakika, saat ve gün aralıklarını Türkçe biçimler', () => {
    const simdi = new Date('2026-12-09T12:00:00Z');
    const sn = Math.floor(simdi.getTime() / 1000);
    expect(goreliZaman(sn - 20, simdi)).toBe('Az önce');
    expect(goreliZaman(sn - 300, simdi)).toBe('5 dk önce');
    expect(goreliZaman(sn - 3600 * 3, simdi)).toBe('3 saat önce');
    expect(goreliZaman(sn - 86400 * 4, simdi)).toBe('4 gün önce');
  });
});

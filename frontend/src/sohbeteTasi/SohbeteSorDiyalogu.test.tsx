import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Sohbet } from '../api';
import { SohbeteSorDiyalogu } from './SohbeteSorDiyalogu';

function sohbetYap(id: number, ad: string): Sohbet {
  return {
    id,
    proje_id: 'ders-1',
    ad,
    harness: 'codex',
    harness_thread_id: null,
    son_etkinlik: 1700000000,
    model: null,
    effort: null,
    baglam_yuzde: null,
    harita: null,
    ozel: null,
  };
}

function jsonYanit(veri: unknown, durum = 200): Response {
  return new Response(JSON.stringify(veri), {
    status: durum,
    headers: { 'Content-Type': 'application/json' },
  });
}

function diyaloguCiz(ozellikler: Partial<Parameters<typeof SohbeteSorDiyalogu>[0]> = {}) {
  const onKapat = vi.fn();
  const sonuc = render(
    <MemoryRouter initialEntries={['/baslangic']}>
      <Routes>
        <Route
          path="/baslangic"
          element={
            <SohbeteSorDiyalogu
              metin="Tımar düzeni vergi gelirine dayanır."
              etiket="Kaynak: Osmanlı Tarihi · s. 45"
              onKapat={onKapat}
              {...ozellikler}
            />
          }
        />
        <Route path="/sohbet/:id" element={<div>Sohbet ekranı</div>} />
      </Routes>
    </MemoryRouter>,
  );
  return { ...sonuc, onKapat };
}

describe('SohbeteSorDiyalogu', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('projenin son sohbetlerinden birini seçince taslağı bırakır ve sohbete gider', async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/projeler/ders-1/sohbetler') {
        return Promise.resolve(
          jsonYanit([sohbetYap(7, 'Tımar soruları'), sohbetYap(8, 'İltizam notları')]),
        );
      }
      return Promise.resolve(jsonYanit({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    const kullanici = userEvent.setup();
    diyaloguCiz({ projeId: 'ders-1' });

    await kullanici.click(await screen.findByRole('button', { name: 'İltizam notları' }));

    expect(await screen.findByText('Sohbet ekranı')).toBeInTheDocument();
    expect(window.sessionStorage.getItem('sohbet-taslagi:8')).toBe(
      '> Tımar düzeni vergi gelirine dayanır.\nKaynak: Osmanlı Tarihi · s. 45\n',
    );
  });

  it('Yeni sohbet genel sohbet açar, taslağı bırakır ve göndermez', async () => {
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/sohbetler?tur=genel') return Promise.resolve(jsonYanit([]));
      if (url === '/api/sohbetler' && init?.method === 'POST') {
        return Promise.resolve(jsonYanit(sohbetYap(42, 'Yeni sohbet'), 201));
      }
      if (url.startsWith('/api/sohbetler/42/mesajlar')) {
        throw new Error('Mesaj gönderilmemeliydi');
      }
      return Promise.resolve(jsonYanit({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    const kullanici = userEvent.setup();
    diyaloguCiz();

    await kullanici.click(await screen.findByRole('button', { name: 'Yeni sohbet' }));

    expect(await screen.findByText('Sohbet ekranı')).toBeInTheDocument();
    expect(window.sessionStorage.getItem('sohbet-taslagi:42')).toContain(
      '> Tımar düzeni vergi gelirine dayanır.',
    );
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/mesajlar'))).toBe(false);
  });

  it('proje kapsamındaysa yeni sohbeti o projede açar', async () => {
    let acilanAdres: string | null = null;
    let acilanGovde: unknown = null;
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/projeler/ders-1/sohbetler' && init?.method === 'POST') {
        acilanAdres = url;
        acilanGovde = JSON.parse(String(init.body ?? '{}'));
        return Promise.resolve(jsonYanit(sohbetYap(9, 'x'), 201));
      }
      if (url === '/api/projeler/ders-1/sohbetler') return Promise.resolve(jsonYanit([]));
      return Promise.resolve(jsonYanit({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    const kullanici = userEvent.setup();
    diyaloguCiz({ projeId: 'ders-1' });

    await kullanici.click(await screen.findByRole('button', { name: 'Yeni sohbet' }));

    await waitFor(() => expect(screen.getByText('Sohbet ekranı')).toBeInTheDocument());
    expect(acilanAdres).toBe('/api/projeler/ders-1/sohbetler');
    expect(acilanGovde).toEqual(
      expect.objectContaining({ ad: expect.stringContaining('Osmanlı Tarihi') }),
    );
    expect(window.sessionStorage.getItem('sohbet-taslagi:9')).toBeTruthy();
  });

  it('Vazgeç diyaloğu kapatır ve taslak bırakmaz', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(jsonYanit([]))),
    );

    const kullanici = userEvent.setup();
    const { onKapat } = diyaloguCiz();

    await kullanici.click(await screen.findByRole('button', { name: 'Vazgeç' }));
    expect(onKapat).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.length).toBe(0);
  });
});

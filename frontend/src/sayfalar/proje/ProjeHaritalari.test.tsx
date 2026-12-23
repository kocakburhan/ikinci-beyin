import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProjeHaritalari } from './ProjeHaritalari';

function jsonYanit(veri: unknown, status = 200): Response {
  return new Response(JSON.stringify(veri), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const OZETLER = [
  { id: 'h1', baslik: 'Kuruluş', dugum_sayisi: 7, oneri_sayisi: 3, guncellendi: 1700000000 },
  { id: 'h2', baslik: 'Yükseliş', dugum_sayisi: 2, oneri_sayisi: 0, guncellendi: 1700000000 },
];

function goster(arsivli = false) {
  return render(
    <MemoryRouter initialEntries={['/projeler/p1']}>
      <Routes>
        <Route path="/projeler/:id" element={<ProjeHaritalari projeId="p1" arsivli={arsivli} />} />
        <Route path="/projeler/:id/harita/:harita" element={<p>Harita sayfası</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('ProjeHaritalari', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('listeyi, kutu sayısını, öneri çipini ve tarihi gösterir', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonYanit(OZETLER)));
    goster();
    expect(screen.getByText('Zihin haritaları')).toBeInTheDocument();
    expect(await screen.findByText('Kuruluş')).toBeInTheDocument();
    expect(screen.getByText('7 kutu')).toBeInTheDocument();
    expect(screen.getByText('3 öneri')).toBeInTheDocument();
    expect(screen.getAllByText(/öneri/)).toHaveLength(1);
    expect(screen.getAllByText(/2023/)).toHaveLength(2);
    expect(screen.getByRole('link', { name: /Kuruluş/ })).toHaveAttribute('href', '/projeler/p1/harita/h1');
  });

  it('boş durumda açıklamayı gösterir', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonYanit([])));
    goster();
    expect(await screen.findByText('Bir konuyu merkeze yaz, dallarını birlikte kuralım.')).toBeInTheDocument();
  });

  it('yükleme hatasını gösterir', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonYanit({ hata: 'x', mesaj: 'Sunucu yanıt vermedi.' }, 500)));
    goster();
    expect(await screen.findByRole('alert')).toHaveTextContent('Sunucu yanıt vermedi.');
  });

  it('yeni harita oluşturup haritaya gider', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') return jsonYanit({ id: 'yeni', baslik: 'Lale Devri' }, 201);
      return jsonYanit([]);
    });
    vi.stubGlobal('fetch', fetchMock);
    goster();
    await screen.findByText(/dallarını birlikte/);
    fireEvent.click(screen.getByRole('button', { name: 'Yeni harita' }));
    fireEvent.change(screen.getByLabelText('Merkezdeki konu ne?'), { target: { value: ' Lale Devri ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Oluştur' }));
    expect(await screen.findByText('Harita sayfası')).toBeInTheDocument();
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(post?.[0]).toBe('/api/projeler/p1/haritalar');
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ baslik: 'Lale Devri' });
  });

  it('oluşturma hatasını gösterir ve formda kalır', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => (
      init?.method === 'POST' ? jsonYanit({ hata: 'x', mesaj: 'Harita kaydedilemedi.' }, 500) : jsonYanit([])
    )));
    goster();
    await screen.findByText(/dallarını birlikte/);
    fireEvent.click(screen.getByRole('button', { name: 'Yeni harita' }));
    fireEvent.change(screen.getByLabelText('Merkezdeki konu ne?'), { target: { value: 'Konu' } });
    fireEvent.click(screen.getByRole('button', { name: 'Oluştur' }));
    expect(await screen.findByText('Harita kaydedilemedi.')).toBeInTheDocument();
    expect(screen.queryByText('Harita sayfası')).not.toBeInTheDocument();
  });

  it('silmeden önce onay ister; önce getirir, sonra sürümle siler', async () => {
    const cagrilar: string[] = [];
    let silindi = false;
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const yontem = init?.method ?? 'GET';
      cagrilar.push(`${yontem} ${url}`);
      if (url === '/api/projeler/p1/haritalar') return jsonYanit(silindi ? [OZETLER[1]] : OZETLER);
      if (yontem === 'GET' && url === '/api/projeler/p1/haritalar/h1') {
        return jsonYanit({ id: 'h1', proje_id: 'p1', baslik: 'Kuruluş', surum: 'abc123', dugumler: [], oklar: [], uyarilar: [], sohbet_id: null });
      }
      if (yontem === 'DELETE') {
        silindi = true;
        return new Response(null, { status: 204 });
      }
      throw new Error(`Beklenmeyen istek: ${url}`);
    }));
    goster();
    await screen.findByText('Kuruluş');
    fireEvent.click(screen.getByRole('button', { name: 'Kuruluş haritasını sil' }));
    expect(screen.getByText('Bu harita silinsin mi? Gerekirse Değişiklikler sayfasından geri alabilirsin.')).toBeInTheDocument();
    expect(cagrilar.some((c) => c.startsWith('DELETE'))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Evet, sil' }));
    await waitFor(() => expect(screen.queryByText('Kuruluş')).not.toBeInTheDocument());
    const getirSirasi = cagrilar.indexOf('GET /api/projeler/p1/haritalar/h1');
    const silSirasi = cagrilar.indexOf('DELETE /api/projeler/p1/haritalar/h1?surum=abc123');
    expect(getirSirasi).toBeGreaterThan(-1);
    expect(silSirasi).toBeGreaterThan(getirSirasi);
  });

  it('arşivli projede Yeni harita ve silme düğmelerini gizler', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonYanit(OZETLER)));
    goster(true);
    await screen.findByText('Kuruluş');
    expect(screen.queryByRole('button', { name: 'Yeni harita' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /sil$/ })).not.toBeInTheDocument();
  });
});

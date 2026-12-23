import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Proje, TakvimGorevi, TakvimGorunumu } from '../../../api';
import { ProjeGorevleri } from './ProjeGorevleri';

function json(veri: unknown, durum = 200): Response {
  return new Response(JSON.stringify(veri), {
    status: durum,
    headers: { 'Content-Type': 'application/json' },
  });
}

function gorev(ek: Partial<TakvimGorevi>): TakvimGorevi {
  return {
    id: 'g1',
    baslik: 'Görev',
    aciklama: '',
    adimlar: [],
    durum: 'acik',
    gun: null,
    saat: null,
    sure: null,
    son_gun: null,
    tamamlandi: null,
    proje: 'p1',
    hedef: null,
    yazan: 'kullanici',
    oneri: false,
    oneri_gun: null,
    oneri_saat: null,
    calisilan_dk: 0,
    ...ek,
  };
}

function gorunum(gorevler: TakvimGorevi[]): TakvimGorunumu {
  return {
    baslangic: '2026-12-14',
    bitis: '2026-12-20',
    bugun: '2026-12-16',
    etkinlikler: [],
    gorevler,
    hedefler: [],
    kendiliginden: [],
    gunler: [],
    oneri_sayisi: 0,
    uyarilar: [],
  };
}

const PROJE: Proje = {
  id: 'p1',
  ad: 'Osmanlı Tarihi II',
  tur: 'ders',
  arsivli: false,
  olusturuldu: 1,
  guncellendi: 1,
};

describe('ProjeGorevleri', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 16, 12, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('haftalık grafiği gerçek günlere göre çizer ve bugünü ayırt eder', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          json(
            gorunum([
              gorev({ id: 'g1', baslik: 'Vize notlarını tamamla', gun: '2026-12-16' }),
              gorev({ id: 'g2', baslik: 'Tımar kartlarını tekrar et', gun: '2026-12-16' }),
              gorev({ id: 'g3', baslik: 'Deneme sorularını çöz', gun: '2026-12-19' }),
            ]),
          ),
        ),
      ),
    );

    const { container } = render(
      <MemoryRouter>
        <ProjeGorevleri proje={PROJE} className="pj-bolum" />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Vize notlarını tamamla')).toBeInTheDocument();
    expect(screen.queryByText('Osmanlı Tarihi II')).toBeNull();
    expect(screen.getByRole('link', { name: 'Takvimde gör' })).toHaveAttribute('href', '/takvim?gorunum=gorevler&proje=p1');

    const sutunlar = Array.from(container.querySelectorAll('.pj-chart > span'));
    expect(sutunlar).toHaveLength(7);
    expect(sutunlar.map((s) => s.getAttribute('data-gun'))).toEqual([
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
    ]);
    expect(sutunlar.map((s) => s.getAttribute('data-sayi'))).toEqual([
      '0', '0', '2', '0', '0', '1', '0',
    ]);
    const cubuklar = sutunlar.map((s) => s.querySelector('i') as HTMLElement);
    expect(cubuklar.map((c) => c.style.height)).toEqual([
      '2px', '2px', '46px', '2px', '2px', '23px', '2px',
    ]);
    expect(sutunlar[2]).toHaveAttribute('data-bugun', 'true');
    expect(sutunlar[2]).toHaveAttribute('aria-current', 'date');
    expect(screen.getByText('14–20 Aralık · Açık görev sayısı')).toBeInTheDocument();
  });

  it('görevi tamamlar ve yeniden açar', async () => {
    const ilk = gorev({ id: 'g1', baslik: 'Vize notlarını tamamla', gun: '2026-12-16' });
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url.startsWith('/api/takvim?') && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(json(gorunum([ilk])));
      }
      if (url === '/api/takvim/gorevler/g1' && init?.method === 'PATCH') {
        const govde = JSON.parse(String(init.body)) as { durum: string };
        return Promise.resolve(
          json(
            gorev({
              id: 'g1',
              baslik: 'Vize notlarını tamamla',
              gun: '2026-12-16',
              durum: govde.durum === 'tamam' ? 'tamam' : 'acik',
              tamamlandi: govde.durum === 'tamam' ? '2026-12-16' : null,
            }),
          ),
        );
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    const kullanici = userEvent.setup();
    render(
      <MemoryRouter>
        <ProjeGorevleri proje={PROJE} />
      </MemoryRouter>,
    );
    await screen.findByText('Vize notlarını tamamla');

    await kullanici.click(screen.getByRole('button', { name: 'Tamamla' }));
    expect(await screen.findByText('Bitti')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/takvim/gorevler/g1',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ durum: 'tamam' }),
      }),
    );

    await kullanici.click(screen.getByRole('button', { name: 'Yeniden aç' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Tamamla' })).toBeInTheDocument(),
    );
    expect(screen.queryByText('Bitti')).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/takvim/gorevler/g1',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ durum: 'acik' }),
      }),
    );
  });

  it('arşivli projede "Yeni görev" düğmesini göstermez', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          json(
            gorunum([gorev({ id: 'g1', baslik: 'Eski iş', gun: '2026-12-16' })]),
          ),
        ),
      ),
    );

    render(
      <MemoryRouter>
        <ProjeGorevleri proje={{ ...PROJE, arsivli: true }} />
      </MemoryRouter>,
    );
    await screen.findByText('Eski iş');
    expect(screen.queryByRole('button', { name: 'Yeni görev' })).toBeNull();

    const bolum = screen.getByRole('region', { name: 'Görevler' });
    expect(within(bolum).getByText('Eski iş')).toBeInTheDocument();
  });
});

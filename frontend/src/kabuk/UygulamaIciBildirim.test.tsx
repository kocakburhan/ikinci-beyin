import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UygulamaIciBildirim } from './UygulamaIciBildirim';

const api = vi.hoisted(() => ({
  hatirlatmayiErtele: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../api/takvim', () => api);

const ses = vi.hoisted(() => ({
  bildirimSesiAcikMi: vi.fn(() => true),
  bildirimSesiCal: vi.fn(),
}));
vi.mock('./bildirimSesi', () => ses);

function KonumIzleyici() {
  const konum = useLocation();
  return <div data-testid="konum">{`${konum.pathname}${konum.search}`}</div>;
}

describe('UygulamaIciBildirim', () => {
  let dinleyiciler: Array<(olay: MessageEvent) => void>;

  beforeEach(() => {
    dinleyiciler = [];
    api.hatirlatmayiErtele.mockClear();
    ses.bildirimSesiAcikMi.mockReturnValue(true);
    ses.bildirimSesiCal.mockClear();

    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        addEventListener: (_tur: string, fn: (olay: MessageEvent) => void) => {
          dinleyiciler.push(fn);
        },
        removeEventListener: (_tur: string, fn: (olay: MessageEvent) => void) => {
          dinleyiciler = dinleyiciler.filter((d) => d !== fn);
        },
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function mesajGonder(data: unknown) {
    act(() => {
      for (const fn of dinleyiciler) {
        fn({ data } as MessageEvent);
      }
    });
  }

  it('takvim bildirimini gösterir, 12 sn sonra kendiliğinden kapanmaz ve ses çalar', () => {
    vi.useFakeTimers();
    render(
      <MemoryRouter>
        <UygulamaIciBildirim />
      </MemoryRouter>,
    );

    mesajGonder({
      tip: 'beyin-bildirim',
      tur: 'takvim',
      baslik: 'Tez girişini yaz',
      metin: "14:00'te başlıyor · 30 dk sonra",
      hedef: 'https://beyin.example/takvim?gorunum=hafta&ac=gorev:g1',
      anahtar: 'gorev:g1:2026-12-16T14:00',
      eylemler: ['ertele', 'ac'],
    });

    expect(screen.getByText('Tez girişini yaz')).toBeInTheDocument();
    expect(screen.getByText("14:00'te başlıyor · 30 dk sonra")).toBeInTheDocument();
    expect(ses.bildirimSesiCal).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(15000);
    });
    expect(screen.getByText('Tez girişini yaz')).toBeInTheDocument();
  });

  it('10 dk ertele ve Aç düğmelerini çalıştırır', async () => {
    const kullanici = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/']}>
        <UygulamaIciBildirim />
        <KonumIzleyici />
      </MemoryRouter>,
    );

    mesajGonder({
      tip: 'beyin-bildirim',
      tur: 'takvim',
      baslik: 'Seminer',
      metin: 'Şimdi başlıyor',
      hedef: '/takvim?gorunum=hafta&ac=etkinlik:e1',
      anahtar: 'etkinlik:e1:2026-12-16T14:00',
      eylemler: ['ertele', 'ac'],
    });

    await kullanici.click(screen.getByRole('button', { name: '10 dk ertele' }));
    expect(api.hatirlatmayiErtele).toHaveBeenCalledWith('etkinlik:e1:2026-12-16T14:00');
    expect(screen.queryByText('Seminer')).not.toBeInTheDocument();

    mesajGonder({
      tip: 'beyin-bildirim',
      tur: 'takvim',
      baslik: 'Okuma',
      metin: '15:00',
      hedef: `${window.location.origin}/takvim?gorunum=hafta&ac=gorev:g2`,
      anahtar: 'gorev:g2:2026-12-16T15:00',
      eylemler: ['ertele', 'ac'],
    });

    await kullanici.click(screen.getByRole('button', { name: 'Aç' }));
    expect(screen.getByTestId('konum')).toHaveTextContent('/takvim?gorunum=hafta&ac=gorev:g2');
    expect(screen.queryByText('Okuma')).not.toBeInTheDocument();
  });

  it('en çok 3 kart tutar, en yenisi üsttedir ve diğer türlerde kısa kart gösterir', () => {
    render(
      <MemoryRouter>
        <UygulamaIciBildirim />
      </MemoryRouter>,
    );

    mesajGonder({ tip: 'beyin-bildirim', tur: 'tekrar', baslik: 'İkinci Beyin', metin: 'İlk tekrar' });
    mesajGonder({ tip: 'beyin-bildirim', tur: 'takvim', baslik: 'İkinci iş', metin: '10:00', hedef: '/takvim', anahtar: 'k2', eylemler: ['ertele', 'ac'] });
    mesajGonder({ tip: 'beyin-bildirim', tur: 'takvim', baslik: 'Üçüncü iş', metin: '11:00', hedef: '/takvim', anahtar: 'k3', eylemler: ['ertele', 'ac'] });
    mesajGonder({ tip: 'beyin-bildirim', tur: 'takvim', baslik: 'Dördüncü iş', metin: '12:00', hedef: '/takvim', anahtar: 'k4', eylemler: ['ertele', 'ac'] });

    expect(screen.queryByText('İlk tekrar')).not.toBeInTheDocument();
    const basliklar = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(basliklar).toEqual(['Dördüncü iş', 'Üçüncü iş', 'İkinci iş']);
  });

  it('diğer türlerde yalnızca metinli kısa kart gösterir ve kapatılabilir', async () => {
    const kullanici = userEvent.setup();
    render(
      <MemoryRouter>
        <UygulamaIciBildirim />
      </MemoryRouter>,
    );

    mesajGonder({
      tip: 'beyin-bildirim',
      tur: 'tekrar',
      baslik: 'İkinci Beyin',
      metin: 'Bugünkü tekrarların hazır.',
      hedef: '/tekrar',
    });

    expect(screen.getByText('Bugünkü tekrarların hazır.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '10 dk ertele' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aç' })).not.toBeInTheDocument();

    await kullanici.click(screen.getByRole('button', { name: 'Bildirimi kapat' }));
    expect(screen.queryByText('Bugünkü tekrarların hazır.')).not.toBeInTheDocument();
  });
});

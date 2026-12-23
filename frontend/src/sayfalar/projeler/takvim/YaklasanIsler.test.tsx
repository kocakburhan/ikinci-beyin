import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Proje, TakvimGorevi, TakvimGorunumu } from '../../../api';
import { YaklasanIsler } from './YaklasanIsler';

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

const PROJELER: Proje[] = [
  {
    id: 'p1',
    ad: 'Osmanlı Tarihi II',
    tur: 'ders',
    arsivli: false,
    olusturuldu: 1,
    guncellendi: 1,
  },
  {
    id: 'p2',
    ad: 'İpek Yolu Araştırması',
    tur: 'arastirma',
    arsivli: false,
    olusturuldu: 2,
    guncellendi: 2,
  },
  {
    id: 'arsiv',
    ad: 'Eski Proje',
    tur: 'genel',
    arsivli: true,
    olusturuldu: 3,
    guncellendi: 3,
  },
];

describe('YaklasanIsler', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 16, 12, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('ilk üç açık işi, proje bağlantısını ve tarih çiplerini gösterir', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          json(
            gorunum([
              gorev({ id: 'g1', baslik: 'Vize notlarını tamamla', gun: '2026-12-16', proje: 'p1' }),
              gorev({ id: 'g2', baslik: 'Kaynakçayı gözden geçir', gun: '2026-12-17', proje: 'p2' }),
              gorev({ id: 'g3', baslik: 'Danışmana taslak gönder', gun: '2026-12-18', proje: 'p1' }),
              gorev({ id: 'g4', baslik: 'Dördüncü iş', gun: '2026-12-19', proje: 'p2' }),
              gorev({ id: 'arsivli', baslik: 'Arşiv işi', gun: '2026-12-16', proje: 'arsiv' }),
            ]),
          ),
        ),
      ),
    );

    render(
      <MemoryRouter>
        <YaklasanIsler projeler={PROJELER} />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Vize notlarını tamamla')).toBeInTheDocument();
    expect(screen.getByText('Kaynakçayı gözden geçir')).toBeInTheDocument();
    expect(screen.getByText('Danışmana taslak gönder')).toBeInTheDocument();
    expect(screen.queryByText('Dördüncü iş')).toBeNull();
    expect(screen.queryByText('Arşiv işi')).toBeNull();
    expect(screen.getByText('Bugün')).toHaveClass('urgent');
    expect(screen.getByText('Yarın')).toBeInTheDocument();
    expect(screen.getByText('18 Ara')).toBeInTheDocument();
    const projeBaglantilari = screen.getAllByRole('link', { name: 'Osmanlı Tarihi II' });
    expect(projeBaglantilari).toHaveLength(2);
    expect(projeBaglantilari[0]).toHaveAttribute('href', '/projeler/p1');
    expect(screen.getByRole('link', { name: 'Vize notlarını tamamla' })).toHaveAttribute(
      'href',
      '/takvim?ac=gorev:g1',
    );
    const baslik = screen.getByRole('heading', { name: /Yaklaşan işler/ });
    expect(baslik).toHaveTextContent('4');
  });

  it('açık iş yoksa "İş planla" düğmesini gösterir', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.startsWith('/api/takvim?')) return Promise.resolve(json(gorunum([])));
        if (url === '/api/takvim/ayarlar') {
          return Promise.resolve(
            json({
              gunluk_sinir_dk: 360,
              sabah_ozeti: true,
              sabah_saati: '08:30',
              aksam_notu: true,
              aksam_saati: '21:00',
              etkinlik_hatirlat_dk: 15,
              sessiz_baslangic: '23:00',
              sessiz_bitis: '08:00',
              haftalik_davet: true,
              haftalik_davet_saati: '19:00',
              aylik_davet: true,
              sinav_daveti: true,
              calisma_baslangic: '09:00',
              calisma_bitis: '21:00',
            }),
          );
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    const kullanici = userEvent.setup();
    render(
      <MemoryRouter>
        <YaklasanIsler projeler={PROJELER} />
      </MemoryRouter>,
    );

    const planla = await screen.findByRole('button', { name: 'İş planla' });
    await kullanici.click(planla);
    expect(await screen.findByRole('heading', { name: 'Yeni görev' })).toBeInTheDocument();
    expect(screen.getByLabelText('Proje')).toHaveValue('');
  });

  it('"Tüm işleri aç" penceresi bütün açık işleri ve "Görev ekle"yi gösterir', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          json(
            gorunum([
              gorev({ id: 'g1', baslik: 'Birinci iş', gun: '2026-12-16', proje: 'p1' }),
              gorev({ id: 'g2', baslik: 'İkinci iş', gun: '2026-12-17', proje: 'p2' }),
              gorev({ id: 'g3', baslik: 'Üçüncü iş', gun: '2026-12-18', proje: 'p1' }),
              gorev({ id: 'g4', baslik: 'Dördüncü iş', gun: '2026-12-19', proje: 'p2' }),
            ]),
          ),
        ),
      ),
    );

    const kullanici = userEvent.setup();
    render(
      <MemoryRouter>
        <YaklasanIsler projeler={PROJELER} />
      </MemoryRouter>,
    );
    await screen.findByText('Birinci iş');

    await kullanici.click(screen.getByRole('button', { name: 'Tüm işleri aç' }));
    const pencere = await screen.findByRole('dialog', { name: 'Yaklaşan işler' });
    expect(within(pencere).getByText('Birinci iş')).toBeInTheDocument();
    expect(within(pencere).getByText('Dördüncü iş')).toBeInTheDocument();
    expect(within(pencere).getByRole('button', { name: 'Görev ekle' })).toBeInTheDocument();

    await kullanici.click(within(pencere).getByRole('button', { name: 'Kapat' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Yaklaşan işler' })).toBeNull(),
    );
  });
});

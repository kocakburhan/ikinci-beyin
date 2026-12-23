import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BAGLANTI_GEREKLI } from '../../cevrimdisi/useCevrimdisi';
import TekrarSayfasi from '../TekrarSayfasi';

function jsonYanit(veri: unknown, status = 200): Response {
  return new Response(JSON.stringify(veri), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const KART = {
  proje_id: 'osmanli',
  kart_id: 'a1',
  soru: 'Soru a1',
  cevap: 'Cevap a1',
  konu: { id: 'timar', baslik: 'Tımar', yol: 'wiki/kavramlar/timar.md' },
  kaynak: null,
  durum: 'yeni',
  araliklar: { '1': 600, '2': 86400, '3': 259200, '4': 5184000 },
  son_tekrar: null,
  kayitli: false,
};

const OZET = {
  vade: 0,
  yeni: 1,
  kalan_gunluk_yeni: 20,
  sonraki_vade: null,
  dersler: [
    { proje_id: 'osmanli', baslik: 'Osmanlı II', vade: 0, yeni: 1, yeni_ham: 1, toplam: 1, gecersiz: 0, sonraki_vade: null },
  ],
};

function cevrimdisiOlayi(onLine: { mockReturnValue: (d: boolean) => unknown }, cevrimdisi: boolean) {
  onLine.mockReturnValue(!cevrimdisi);
  act(() => {
    window.dispatchEvent(new Event(cevrimdisi ? 'offline' : 'online'));
  });
}

describe('TekrarSayfasi çevrimdışı', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('çevrimdışıyken derece ve "Geri al" düğmeleri devre dışı kalır, çevrimiçi olunca açılır', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/kartlar/ozet') return Promise.resolve(jsonYanit(OZET));
        if (url.startsWith('/api/kartlar/son')) {
          return Promise.resolve(
            jsonYanit({
              son: {
                kayit_id: 7, proje_id: 'osmanli', kart_id: 'z9', ders: 'Osmanlı II', soru: 'Önceki', derece: 3,
                zaman: 1765790000, sonraki: '2030-01-03T09:00:00+00:00', sonraki_gun: '2030-01-03',
                gecmis: [], geri_alinabilir: true,
              },
            }),
          );
        }
        if (url.startsWith('/api/kartlar/istatistik')) return Promise.reject(new Error('yok'));
        if (url === '/api/kartlar/kayitli') return Promise.resolve(jsonYanit({ kartlar: [] }));
        if (url.startsWith('/api/kartlar/sira')) {
          return Promise.resolve(jsonYanit({ kartlar: [KART], kalan_vade: 0, kalan_yeni: 1 }));
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);

    render(
      <MemoryRouter initialEntries={['/tekrar']}>
        <TekrarSayfasi />
      </MemoryRouter>,
    );

    await screen.findByText('Soru a1');
    const gosterDugmesi = screen.getByRole('button', { name: 'Cevabı göster' });
    fireEvent.click(gosterDugmesi);
    const grup = await screen.findByRole('group', { name: 'Derece' });
    const dereceler = Array.from(grup.querySelectorAll('button'));
    expect(dereceler).toHaveLength(4);
    const geriAl = await screen.findByRole('button', { name: /Son değerlendirmeyi geri al/ });
    dereceler.forEach((d) => expect(d).toBeEnabled());
    expect(geriAl).toBeEnabled();

    cevrimdisiOlayi(onLine, true);
    dereceler.forEach((d) => {
      expect(d).toBeDisabled();
      expect(d).toHaveAttribute('aria-describedby', 'cevrimdisi-aciklama');
    });
    expect(screen.getByText(BAGLANTI_GEREKLI)).toHaveAttribute('id', 'cevrimdisi-aciklama');
    expect(geriAl).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Kaydet' })).toBeDisabled();

    cevrimdisiOlayi(onLine, false);
    dereceler.forEach((d) => expect(d).toBeEnabled());
    expect(geriAl).toBeEnabled();
  });
});

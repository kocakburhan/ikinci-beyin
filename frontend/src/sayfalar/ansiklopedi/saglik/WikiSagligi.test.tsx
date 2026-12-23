import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BAGLANTI_GEREKLI } from '../../../cevrimdisi/useCevrimdisi';
import { WikiSagligiOzeti } from './WikiSagligiOzeti';
import WikiSagligiSayfasi from './WikiSagligiSayfasi';

const rapor = {
  tarandi: Date.UTC(2026, 11, 5, 21, 25) / 1000,
  sayfa_sayisi: 2,
  bulgu_sayilari: { kirik_baglanti: 1 },
  bulgular: {
    kirik_baglanti: [{
      mesaj: 'Bağlantının hedefi bulunamadı — dirlik',
      sayfalar: [{
        yol: 'wiki/kavramlar/timar.md',
        baslik: 'Tımar',
        baglanti: '/ansiklopedi/kavramlar/timar',
      }],
    }],
  },
  ajan_raporu: 'Tarihi yeniden doğrulayın.',
  degisiklik_commit: 'ornek',
};

function yanit(veri: unknown, status = 200) {
  return new Response(JSON.stringify(veri), { status, headers: { 'Content-Type': 'application/json' } });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Ansiklopedi sağlığı', () => {
  it('ansiklopedi özetini sağlık ekranına bağlar', async () => {
    const fetch = vi.fn().mockResolvedValue(yanit({ rapor, is: null }));
    vi.stubGlobal('fetch', fetch);
    render(<MemoryRouter><WikiSagligiOzeti /></MemoryRouter>);

    const baglanti = await screen.findByRole('link', { name: /ansiklopedi sağlığı.*1 bulgu/i });
    expect(baglanti).toHaveAttribute('href', '/ansiklopedi/saglik');
    expect(baglanti).toHaveTextContent('00:25');
    expect(fetch).toHaveBeenCalledWith('/api/bakim/son?ozet=true', expect.anything());
  });

  it('bulguları türlere göre gösterir ve elle yeni kontrol başlatır', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(yanit({ rapor, is: null }))
      .mockResolvedValueOnce(yanit({ is_id: 3 }, 202))
      .mockResolvedValueOnce(yanit({ rapor, is: { id: 3, durum: 'bekliyor', ertelendi: 0, sonraki_deneme: null } }));
    vi.stubGlobal('fetch', fetch);
    render(<MemoryRouter><WikiSagligiSayfasi /></MemoryRouter>);

    expect(await screen.findByRole('heading', { name: /kırık bağlantılar/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Tımar' })).toHaveAttribute('href', '/ansiklopedi/kavramlar/timar');
    expect(screen.getByText('Tarihi yeniden doğrulayın.')).toBeInTheDocument();

    const dugme = screen.getByRole('button', { name: 'Şimdi kontrol et' });
    await userEvent.click(dugme);
    expect(await screen.findByText('Kontrol sırada.')).toBeInTheDocument();
    expect(dugme).toBeDisabled();
    expect(fetch).toHaveBeenCalledWith('/api/bakim/calistir', expect.objectContaining({
      method: 'POST', headers: { 'X-Beyin': '1' },
    }));
  });

  it('409 alındığında devam eden kontrolün yenilenme zamanını gösterir', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(yanit({ rapor: null, is: null }))
      .mockResolvedValueOnce(yanit({ hata: 'bakim_suruyor' }, 409))
      .mockResolvedValueOnce(yanit({
        rapor: null,
        is: { id: 1, durum: 'bekliyor', ertelendi: 1, sonraki_deneme: rapor.tarandi },
      }));
    vi.stubGlobal('fetch', fetch);
    render(<MemoryRouter><WikiSagligiSayfasi /></MemoryRouter>);

    await screen.findByText('Henüz kontrol yapılmadı.');
    await userEvent.click(screen.getByRole('button', { name: 'Şimdi kontrol et' }));
    expect(await screen.findByText(/kullanım hakkı yenilenince devam edecek/i)).toHaveTextContent('00:25');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Şimdi kontrol et' })).toBeDisabled());
  });

  it('çevrimdışıyken "Şimdi kontrol et" devre dışı kalır, çevrimiçi olunca açılır', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(yanit({ rapor, is: null })));
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    render(<MemoryRouter><WikiSagligiSayfasi /></MemoryRouter>);

    const dugme = await screen.findByRole('button', { name: 'Şimdi kontrol et' });
    expect(dugme).toBeEnabled();

    onLine.mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(dugme).toBeDisabled();
    expect(dugme).toHaveAttribute('aria-describedby', 'cevrimdisi-aciklama');
    expect(dugme).toHaveAttribute('title', BAGLANTI_GEREKLI);

    onLine.mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(dugme).toBeEnabled();
  });

  it('kontrol sürerken okuyor, bulgusuz raporda mutlu, bulgulu raporda düşünceli maskot gösterir', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        yanit({ rapor: null, is: { id: 1, durum: 'calisiyor', ertelendi: 0, sonraki_deneme: null } }),
      ),
    );
    const calisiyor = render(<MemoryRouter><WikiSagligiSayfasi /></MemoryRouter>);
    expect(await screen.findByText('Kontrol sürüyor.')).toBeInTheDocument();
    expect(calisiyor.container.querySelector('[data-hal="okuyor"]')).not.toBeNull();
    calisiyor.unmount();

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        yanit({
          rapor: { ...rapor, bulgu_sayilari: {}, bulgular: {} },
          is: { id: 2, durum: 'bitti', ertelendi: 0, sonraki_deneme: null },
        }),
      ),
    );
    const temiz = render(<MemoryRouter><WikiSagligiSayfasi /></MemoryRouter>);
    expect(await screen.findByText('Bulgu yok')).toBeInTheDocument();
    expect(temiz.container.querySelector('[data-hal="mutlu"]')).not.toBeNull();
    temiz.unmount();

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(yanit({ rapor, is: null })));
    const bulgulu = render(<MemoryRouter><WikiSagligiSayfasi /></MemoryRouter>);
    expect(await screen.findByText('1 bulgu')).toBeInTheDocument();
    expect(bulgulu.container.querySelector('[data-hal="dusunceli"]')).not.toBeNull();
  });
});

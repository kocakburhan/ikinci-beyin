import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiHatasi } from '../api/istemci';
import type { CalismaOturumu } from '../api/tipler';
import { CALISMA_OLAYI } from '../api/takvim';
import { OdakBandi, ODAK_KUCUK_ANAHTARI, sureyiYaz } from './OdakBandi';

const api = vi.hoisted(() => ({
  aktifCalismayiGetir: vi.fn(),
  calismaBitir: vi.fn(),
  gorevGuncelle: vi.fn(),
  istek: vi.fn(),
}));

vi.mock('../api/istemci', async (onceki) => ({
  ...(await onceki<typeof import('../api/istemci')>()),
  istek: api.istek,
}));

vi.mock('../api/takvim', async (onceki) => ({
  ...(await onceki<typeof import('../api/takvim')>()),
  aktifCalismayiGetir: api.aktifCalismayiGetir,
  calismaBitir: api.calismaBitir,
  gorevGuncelle: api.gorevGuncelle,
}));

function oturum(ek: Partial<CalismaOturumu> = {}, gecenSaniye = 1453): CalismaOturumu {
  return {
    id: 1,
    baslangic: Math.floor(Date.now() / 1000) - gecenSaniye,
    bitis: null,
    gorev_id: 'g1',
    proje_id: null,
    gorev_basligi: 'Mohaç bölümünü oku',
    ...ek,
  };
}

describe('OdakBandi', () => {
  beforeEach(() => {
    localStorage.clear();
    api.aktifCalismayiGetir.mockReset();
    api.calismaBitir.mockReset();
    api.gorevGuncelle.mockReset();
    api.istek.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('sureyiYaz saat sınırında biçim değiştirir', () => {
    expect(sureyiYaz(1453)).toBe('24:13');
    expect(sureyiYaz(5053)).toBe('1:24:13');
    expect(sureyiYaz(-4)).toBe('00:00');
  });

  it('aktif oturum yoksa görünmez', async () => {
    api.aktifCalismayiGetir.mockResolvedValue(null);
    const { container } = render(<OdakBandi />);
    await waitFor(() => expect(api.aktifCalismayiGetir).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('görev başlığını ve süreyi gösterir; saat geçince saat de yazılır', async () => {
    api.aktifCalismayiGetir.mockResolvedValue(oturum({}, 5053));
    render(<OdakBandi />);
    expect(await screen.findByText('Mohaç bölümünü oku')).toBeInTheDocument();
    expect(screen.getByText(/^1:24:1\d$/)).toBeInTheDocument();
  });

  it('görev yoksa "Serbest çalışma" yazar ve süre her saniye ilerler', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.aktifCalismayiGetir.mockResolvedValue(oturum({ gorev_id: null, gorev_basligi: null }, 60));
    render(<OdakBandi />);
    expect(await screen.findByText('Serbest çalışma')).toBeInTheDocument();
    const once = screen.getByText(/^\d\d:\d\d$/).textContent;
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    await waitFor(() => expect(screen.getByText(/^\d\d:\d\d$/).textContent).not.toBe(once));
  });

  it('çalışma olayında yeniden yükler', async () => {
    api.aktifCalismayiGetir.mockResolvedValueOnce(null);
    render(<OdakBandi />);
    await waitFor(() => expect(api.aktifCalismayiGetir).toHaveBeenCalledTimes(1));
    api.aktifCalismayiGetir.mockResolvedValueOnce(oturum());
    act(() => {
      window.dispatchEvent(new Event(CALISMA_OLAYI));
    });
    expect(await screen.findByText('Mohaç bölümünü oku')).toBeInTheDocument();
    expect(api.aktifCalismayiGetir).toHaveBeenCalledTimes(2);
  });

  it('bitir: not sorar, bitirir, görev tamam sorusunda Evet görevi tamamlar', async () => {
    const kullanici = userEvent.setup();
    api.aktifCalismayiGetir.mockResolvedValue(oturum());
    api.calismaBitir.mockResolvedValue({ ...oturum(), bitis: 1 });
    api.gorevGuncelle.mockResolvedValue({});
    const olay = vi.fn();
    window.addEventListener(CALISMA_OLAYI, olay);
    render(<OdakBandi />);
    await kullanici.click(await screen.findByRole('button', { name: 'Bitir' }));
    await kullanici.type(screen.getByLabelText(/Kısa bir not/), 'Üç sayfa okudum');
    await kullanici.click(screen.getByRole('button', { name: 'Bitir' }));
    expect(api.calismaBitir).toHaveBeenCalledWith('Üç sayfa okudum');
    expect(await screen.findByText(/görevi tamamlandı mı\?/)).toBeInTheDocument();
    await kullanici.click(screen.getByRole('button', { name: 'Evet' }));
    expect(api.gorevGuncelle).toHaveBeenCalledWith('g1', { durum: 'tamam' });
    await waitFor(() => expect(screen.queryByText(/tamamlandı mı/)).not.toBeInTheDocument());
    expect(olay).toHaveBeenCalled();
    window.removeEventListener(CALISMA_OLAYI, olay);
  });

  it('Hayır görevi güncellemeden kapatır; not boşsa notsuz bitirir', async () => {
    const kullanici = userEvent.setup();
    api.aktifCalismayiGetir.mockResolvedValue(oturum());
    api.calismaBitir.mockImplementation(() => {
      api.aktifCalismayiGetir.mockResolvedValue(null);
      return Promise.resolve({ ...oturum(), bitis: 1 });
    });
    render(<OdakBandi />);
    await kullanici.click(await screen.findByRole('button', { name: 'Bitir' }));
    await kullanici.click(screen.getByRole('button', { name: 'Bitir' }));
    expect(api.calismaBitir).toHaveBeenCalledWith(undefined);
    await kullanici.click(await screen.findByRole('button', { name: 'Hayır' }));
    expect(api.gorevGuncelle).not.toHaveBeenCalled();
    expect(screen.queryByRole('region', { name: 'Odak sayacı' })).not.toBeInTheDocument();
  });

  it('görevsiz oturum bitince soru sorulmaz', async () => {
    const kullanici = userEvent.setup();
    api.aktifCalismayiGetir.mockResolvedValue(oturum({ gorev_id: null, gorev_basligi: null }));
    api.calismaBitir.mockResolvedValue({});
    render(<OdakBandi />);
    await kullanici.click(await screen.findByRole('button', { name: 'Bitir' }));
    await kullanici.click(screen.getByRole('button', { name: 'Bitir' }));
    await waitFor(() => expect(api.calismaBitir).toHaveBeenCalled());
    expect(screen.queryByText(/tamamlandı mı/)).not.toBeInTheDocument();
  });

  it('bitirme hatasında hata metnini gösterir', async () => {
    const kullanici = userEvent.setup();
    api.aktifCalismayiGetir.mockResolvedValue(oturum());
    api.calismaBitir.mockRejectedValue(new ApiHatasi(409, 'calisma_yok', 'Süren bir çalışma yok.'));
    render(<OdakBandi />);
    await kullanici.click(await screen.findByRole('button', { name: 'Bitir' }));
    await kullanici.click(screen.getByRole('button', { name: 'Bitir' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Süren bir çalışma yok.');
  });

  it('küçültünce yalnızca süre çipi kalır ve tercih saklanır', async () => {
    const kullanici = userEvent.setup();
    api.aktifCalismayiGetir.mockResolvedValue(oturum());
    render(<OdakBandi />);
    await kullanici.click(await screen.findByRole('button', { name: 'Küçült' }));
    expect(screen.queryByText('Mohaç bölümünü oku')).not.toBeInTheDocument();
    expect(localStorage.getItem(ODAK_KUCUK_ANAHTARI)).toBe('1');
    const cip = screen.getByRole('button', { name: /Odak sayacı 24:1\d, genişlet/ });
    await kullanici.click(cip);
    expect(screen.getByText('Mohaç bölümünü oku')).toBeInTheDocument();
    expect(localStorage.getItem(ODAK_KUCUK_ANAHTARI)).toBe('0');
  });

  it('kayıtlı küçük tercihle çip olarak açılır', async () => {
    localStorage.setItem(ODAK_KUCUK_ANAHTARI, '1');
    api.aktifCalismayiGetir.mockResolvedValue(oturum());
    render(<OdakBandi />);
    expect(await screen.findByRole('button', { name: /genişlet/ })).toBeInTheDocument();
  });

  it('duraklatınca süre donar ve "Duraklatıldı" gösterir, devam edince kaldığı yerden sürer', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const kullanici = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const bas = Math.floor(Date.now() / 1000) - 120; // 02:00
    const aktif = { ...oturum(), baslangic: bas, duraklatildi_an: null, duraklama_saniye: 0 };
    const durakli = { ...aktif, duraklatildi_an: bas + 120 };
    const devamli = { ...aktif, duraklatildi_an: null, duraklama_saniye: 300 };

    api.aktifCalismayiGetir.mockResolvedValue(aktif);
    api.istek.mockImplementation((url: string) => {
      if (url.endsWith('/duraklat')) {
        api.aktifCalismayiGetir.mockResolvedValue(durakli);
        return Promise.resolve(durakli);
      }
      api.aktifCalismayiGetir.mockResolvedValue(devamli);
      return Promise.resolve(devamli);
    });

    render(<OdakBandi />);
    expect(await screen.findByText('02:00')).toBeInTheDocument();

    await kullanici.click(screen.getByRole('button', { name: 'Duraklat' }));
    expect(api.istek).toHaveBeenCalledWith('/api/takvim/calisma/duraklat', { yontem: 'POST' });
    expect(await screen.findByText('Duraklatıldı')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Devam et' })).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(15_000);
    });
    expect(screen.getByText('02:00')).toBeInTheDocument();

    await kullanici.click(screen.getByRole('button', { name: 'Devam et' }));
    expect(api.istek).toHaveBeenCalledWith('/api/takvim/calisma/devam', { yontem: 'POST' });
    expect(screen.queryByText('Duraklatıldı')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Duraklat' })).toBeInTheDocument();
  });

  it('yeniden açıldığında duraklatılmış oturumu doğru süreyle ve "Duraklatıldı" olarak gösterir', async () => {
    const simdiSn = Math.floor(Date.now() / 1000);
    api.aktifCalismayiGetir.mockResolvedValue({
      ...oturum(),
      baslangic: simdiSn - 1000,
      duraklatildi_an: simdiSn - 300,
      duraklama_saniye: 100,
    });
    // Net süre: (simdiSn - 300) - (simdiSn - 1000) - 100 = 600 sn = 10:00
    render(<OdakBandi />);
    expect(await screen.findByText('Duraklatıldı')).toBeInTheDocument();
    expect(screen.getByText('10:00')).toBeInTheDocument();
  });
});

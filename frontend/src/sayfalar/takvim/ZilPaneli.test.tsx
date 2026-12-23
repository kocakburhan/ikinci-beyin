import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TakvimHatirlatmasi } from '../../api';
import { ZilPaneli } from './ZilPaneli';

const apiMock = vi.hoisted(() => ({
  hatirlatmalariGetir: vi.fn(),
  ertelemeyiKaldir: vi.fn(),
}));

vi.mock('../../api', async (orijinal) => {
  const gercek = await orijinal<typeof import('../../api')>();
  return {
    ...gercek,
    hatirlatmalariGetir: apiMock.hatirlatmalariGetir,
    ertelemeyiKaldir: apiMock.ertelemeyiKaldir,
  };
});

// 2026-12-14 13:30 Europe/Istanbul (UTC+3) = 2026-12-14T10:30:00Z
const ZAMAN_1330 = Math.floor(Date.UTC(2026, 11, 14, 10, 30, 0) / 1000);
// 2026-12-14 14:10 Europe/Istanbul (UTC+3) = 2026-12-14T11:10:00Z
const ZAMAN_1410 = Math.floor(Date.UTC(2026, 11, 14, 11, 10, 0) / 1000);

const ORNEK_HATIRLATMALAR: TakvimHatirlatmasi[] = [
  {
    anahtar: 'gorev:g1:2026-12-14T14:00',
    tur: 'gorev',
    id: 'g1',
    baslik: 'Tez girişini yaz',
    proje: null,
    gun: '2026-12-14',
    saat: '14:00',
    dk: 30,
    zaman: ZAMAN_1330,
    ertelendi: false,
    sessiz: false,
  },
  {
    anahtar: 'etkinlik:e1:2026-12-14T23:30',
    tur: 'etkinlik',
    id: 'e1',
    baslik: 'Gece okuması',
    proje: null,
    gun: '2026-12-14',
    saat: '23:30',
    dk: 0,
    zaman: ZAMAN_1410,
    ertelendi: true,
    sessiz: true,
  },
];

describe('ZilPaneli', () => {
  beforeEach(() => {
    apiMock.hatirlatmalariGetir.mockReset();
    apiMock.ertelemeyiKaldir.mockReset();
    vi.stubGlobal('Notification', { permission: 'denied' });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('yaklaşan, ertelenmiş ve sessiz hatırlatmaları listeler; Aç ve Ertelemeyi kaldır çalışır', async () => {
    const user = userEvent.setup();
    const onOgeAc = vi.fn();
    apiMock.hatirlatmalariGetir.mockResolvedValue(ORNEK_HATIRLATMALAR);
    apiMock.ertelemeyiKaldir.mockResolvedValue(undefined);

    render(
      <MemoryRouter>
        <ZilPaneli
          acik
          projeler={[]}
          bugun="2026-12-14"
          onOgeAc={onOgeAc}
          onKapat={vi.fn()}
        />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Tez girişini yaz')).toBeInTheDocument();
    });

    expect(screen.getByText(/Bugün 13:30 · 30 dk önce/)).toBeInTheDocument();
    expect(screen.getByText(/Ertelendi · 14:10/)).toBeInTheDocument();
    expect(screen.getByText('Sessiz saatte, gönderilmeyecek')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Bildirimler kapalı/ })).toHaveAttribute(
      'href',
      '/ayarlar',
    );

    await user.click(screen.getByRole('button', { name: 'Ertelemeyi kaldır' }));
    await waitFor(() => {
      expect(apiMock.ertelemeyiKaldir).toHaveBeenCalledWith('etkinlik:e1:2026-12-14T23:30');
    });

    await user.click(screen.getAllByRole('button', { name: 'Aç' })[0]);
    expect(onOgeAc).toHaveBeenCalledWith({ tur: 'gorev', id: 'g1', tekrarGunu: undefined });
  });

  it('boş ve hata durumlarını gösterir', async () => {
    apiMock.hatirlatmalariGetir.mockResolvedValueOnce([]);
    const { unmount } = render(
      <MemoryRouter>
        <ZilPaneli acik projeler={[]} bugun="2026-12-14" onOgeAc={vi.fn()} onKapat={vi.fn()} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Yaklaşan hatırlatma yok.')).toBeInTheDocument();
    });
    unmount();

    apiMock.hatirlatmalariGetir.mockRejectedValueOnce(new Error('Ağ hatası'));
    render(
      <MemoryRouter>
        <ZilPaneli acik projeler={[]} bugun="2026-12-14" onOgeAc={vi.fn()} onKapat={vi.fn()} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Hatırlatmalar yüklenemedi.');
    });
  });
});

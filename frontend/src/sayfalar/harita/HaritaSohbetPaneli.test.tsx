import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mesaj } from '../../api';
import type { GenisSohbetAkisOlayi } from '../sohbet/useSohbetAkisi';
import { HaritaSohbetPaneli } from './HaritaSohbetPaneli';

type Dinleyici = (olay: unknown) => void;

class TaklitWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static ornekler: TaklitWebSocket[] = [];

  readonly url: string;
  readyState = TaklitWebSocket.CONNECTING;
  private dinleyiciler = new Map<string, Set<Dinleyici>>();

  constructor(url: string) {
    this.url = url;
    TaklitWebSocket.ornekler.push(this);
  }

  addEventListener(tur: string, fn: Dinleyici) {
    let kume = this.dinleyiciler.get(tur);
    if (!kume) {
      kume = new Set();
      this.dinleyiciler.set(tur, kume);
    }
    kume.add(fn);
  }

  removeEventListener(tur: string, fn: Dinleyici) {
    this.dinleyiciler.get(tur)?.delete(fn);
  }

  close(code = 1000) {
    if (this.readyState === TaklitWebSocket.CLOSED) return;
    this.readyState = TaklitWebSocket.CLOSED;
    this.tetikle('close', { code });
  }

  ac() {
    this.readyState = TaklitWebSocket.OPEN;
    this.tetikle('open', {});
  }

  olayGonder(olay: GenisSohbetAkisOlayi) {
    this.tetikle('message', { data: JSON.stringify(olay) });
  }

  private tetikle(tur: string, olay: unknown) {
    for (const fn of this.dinleyiciler.get(tur) ?? []) {
      fn(olay);
    }
  }
}

const apiMock = vi.hoisted(() => ({
  mesajlariGetir: vi.fn(),
  mesajGonder: vi.fn(),
  sohbetiDurdur: vi.fn(),
}));

vi.mock('../../api', async (orijinal) => {
  const gercek = await orijinal<typeof import('../../api')>();
  return {
    ...gercek,
    mesajlariGetir: apiMock.mesajlariGetir,
    mesajGonder: apiMock.mesajGonder,
    sohbetiDurdur: apiMock.sohbetiDurdur,
  };
});

const ORNEK_MESAJ: Mesaj = {
  id: 1,
  sohbet_id: 42,
  rol: 'asistan',
  icerik: 'Haritaya bakalım.',
  ek_veriler: {},
  zaman: 1700000000,
};

describe('HaritaSohbetPaneli', () => {
  const orijinalWS = globalThis.WebSocket;

  beforeEach(() => {
    TaklitWebSocket.ornekler = [];
    vi.stubGlobal('WebSocket', TaklitWebSocket);
    apiMock.mesajlariGetir.mockReset();
    apiMock.mesajGonder.mockReset();
    apiMock.sohbetiDurdur.mockReset();
    apiMock.mesajlariGetir.mockResolvedValue({ mesajlar: [ORNEK_MESAJ], sonraki_once: null });
    apiMock.mesajGonder.mockResolvedValue({ mesaj_id: 2, tur_id: 99 });
    apiMock.sohbetiDurdur.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.stubGlobal('WebSocket', orijinalWS);
  });

  it('tam ekran bağlantısını /sohbet/:id adresine kurar ve proje türüne göre hazır çipleri gösterir', async () => {
    const { rerender } = render(
      <MemoryRouter>
        <HaritaSohbetPaneli sohbetId={42} projeTuru="ders" onTurDurumu={vi.fn()} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Haritaya bakalım.')).toBeInTheDocument();
    });

    const tamEkran = screen.getByRole('link', { name: 'Sohbeti tam ekran aç' });
    expect(tamEkran).toHaveAttribute('href', '/sohbet/42');

    // Ders projesi: Eksikleri sor, Taslak öner, Kart hazırla
    expect(screen.getByRole('button', { name: 'Eksikleri sor' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Taslak öner' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kart hazırla' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Bölüm planına çevir' })).not.toBeInTheDocument();

    // Yazım projesi: Bölüm planına çevir görünür, Kart hazırla gizlenir
    rerender(
      <MemoryRouter>
        <HaritaSohbetPaneli sohbetId={42} projeTuru="yazim" onTurDurumu={vi.fn()} />
      </MemoryRouter>,
    );

    expect(screen.getByRole('button', { name: 'Bölüm planına çevir' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Kart hazırla' })).not.toBeInTheDocument();

    // Genel projede yalnızca ortak iki çip
    rerender(
      <MemoryRouter>
        <HaritaSohbetPaneli sohbetId={42} projeTuru="genel" onTurDurumu={vi.fn()} />
      </MemoryRouter>,
    );

    expect(screen.getByRole('button', { name: 'Eksikleri sor' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Taslak öner' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Kart hazırla' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Bölüm planına çevir' })).not.toBeInTheDocument();
  });

  it('hazır öneri çipine dokununca tam sözleşme metnini gönderir', async () => {
    const user = userEvent.setup();
    const onTurDurumu = vi.fn();

    render(
      <MemoryRouter>
        <HaritaSohbetPaneli sohbetId={42} projeTuru="ders" onTurDurumu={onTurDurumu} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Eksikleri sor' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Eksikleri sor' }));

    expect(apiMock.mesajGonder).toHaveBeenCalledWith(
      42,
      'Haritama bak; eksik gördüğün yerleri bana soru olarak sor, henüz bir şey ekleme.',
    );
    expect(onTurDurumu).toHaveBeenCalledWith(true);
  });

  it('akış olaylarıyla tur durumunu bildirir ve kota doldu bandını gösterir', async () => {
    const onTurDurumu = vi.fn();

    render(
      <MemoryRouter>
        <HaritaSohbetPaneli sohbetId={42} projeTuru="yazim" onTurDurumu={onTurDurumu} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(TaklitWebSocket.ornekler.length).toBe(1);
    });

    const ws = TaklitWebSocket.ornekler[0];
    act(() => {
      ws.ac();
      ws.olayGonder({ tur: 'tur_basladi', tur_id: 10, durum: 'suruyor' });
    });

    expect(onTurDurumu).toHaveBeenCalledWith(true);

    act(() => {
      ws.olayGonder({ tur: 'kota_doldu', tur_id: 10, harness: 'codex', yenilenme: null });
      ws.olayGonder({ tur: 'tur_bitti', tur_id: 10, durum: 'tamamlandi', metin: 'Tamam' });
    });

    expect(onTurDurumu).toHaveBeenCalledWith(false);
    expect(screen.getByText(/ChatGPT kotası doldu/i)).toBeInTheDocument();
  });
});

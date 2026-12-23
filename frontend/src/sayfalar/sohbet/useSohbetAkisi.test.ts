import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ARKA_PLAN_SINIRI_MS,
  SESSIZLIK_SINIRI_MS,
  YOKLAMA_ARALIGI_MS,
  useSohbetAkisi,
} from './useSohbetAkisi';

type Dinleyici = (olay: unknown) => void;

class SahteSoket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static ornekler: SahteSoket[] = [];

  readyState = SahteSoket.CONNECTING;
  gonderilenler: string[] = [];
  private dinleyiciler = new Map<string, Set<Dinleyici>>();

  constructor(readonly url: string) {
    SahteSoket.ornekler.push(this);
  }

  addEventListener(tur: string, fn: Dinleyici) {
    const kume = this.dinleyiciler.get(tur) ?? new Set();
    kume.add(fn);
    this.dinleyiciler.set(tur, kume);
  }

  send(veri: string) {
    this.gonderilenler.push(veri);
  }

  // Ölü soket gibi: kapatılınca kapanış olayı gelmez.
  close() {
    this.readyState = SahteSoket.CLOSED;
  }

  ac() {
    this.readyState = SahteSoket.OPEN;
    this.tetikle('open', {});
  }

  mesaj(veri: unknown) {
    this.tetikle('message', { data: JSON.stringify(veri) });
  }

  private tetikle(tur: string, olay: unknown) {
    for (const fn of this.dinleyiciler.get(tur) ?? []) fn(olay);
  }
}

function gorunurluk(durum: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: durum });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('useSohbetAkisi', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    SahteSoket.ornekler = [];
    vi.stubGlobal('WebSocket', SahteSoket);
  });

  afterEach(() => {
    gorunurluk('visible');
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('düzenli yoklar, yanıtı olaylara geçirmez ve sessiz kalan bağlantıyı yeniler', () => {
    const olaylar: unknown[] = [];
    const { result } = renderHook(() => useSohbetAkisi(8, true, (o) => olaylar.push(o)));
    const ilk = SahteSoket.ornekler[0];
    act(() => ilk.ac());
    expect(result.current.baglantiDurumu).toBe('acik');

    act(() => vi.advanceTimersByTime(YOKLAMA_ARALIGI_MS));
    expect(ilk.gonderilenler).toEqual(['ping']);
    act(() => ilk.mesaj({ tur: 'pong' }));
    expect(olaylar).toEqual([]);

    // Bağlantı sessizce öldü: ne yanıt ne kapanış olayı gelir.
    act(() => vi.advanceTimersByTime(SESSIZLIK_SINIRI_MS + YOKLAMA_ARALIGI_MS));
    expect(SahteSoket.ornekler).toHaveLength(2);
    expect(ilk.readyState).toBe(SahteSoket.CLOSED);

    const ikinci = SahteSoket.ornekler[1];
    act(() => ikinci.ac());
    act(() => ikinci.mesaj({ tur: 'tur_bitti', tur_id: 3, mesaj_id: 9 }));
    expect(olaylar).toEqual([{ tur: 'tur_bitti', tur_id: 3, mesaj_id: 9 }]);
    // Eski soketten gelen geç ileti yok sayılır.
    act(() => ilk.mesaj({ tur: 'tur_bitti', tur_id: 4 }));
    expect(olaylar).toHaveLength(1);
  });

  it('veri geldikçe bağlantıyı canlı sayar', () => {
    renderHook(() => useSohbetAkisi(8, true, () => {}));
    const ws = SahteSoket.ornekler[0];
    act(() => ws.ac());
    for (let i = 0; i < 6; i += 1) {
      act(() => vi.advanceTimersByTime(YOKLAMA_ARALIGI_MS));
      act(() => ws.mesaj({ tur: 'pong' }));
    }
    expect(SahteSoket.ornekler).toHaveLength(1);
  });

  it('uzun süre arka planda kalınca geri dönüşte bağlantıyı tazeler, kısa sürede tazelemez', () => {
    renderHook(() => useSohbetAkisi(8, true, () => {}));
    act(() => SahteSoket.ornekler[0].ac());

    act(() => gorunurluk('hidden'));
    act(() => vi.advanceTimersByTime(ARKA_PLAN_SINIRI_MS / 2));
    act(() => gorunurluk('visible'));
    expect(SahteSoket.ornekler).toHaveLength(1);

    act(() => gorunurluk('hidden'));
    act(() => vi.advanceTimersByTime(ARKA_PLAN_SINIRI_MS + 1));
    act(() => gorunurluk('visible'));
    expect(SahteSoket.ornekler).toHaveLength(2);
    expect(SahteSoket.ornekler[0].readyState).toBe(SahteSoket.CLOSED);
  });
});

import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Proje, TakvimGorevi, TakvimGorunumu } from '../../../api';
import {
  PROJE_GOREVLERI_OLAYI,
  projeGorevleriDegistiBildir,
  useProjeGorevleri,
} from './useProjeGorevleri';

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
    ad: 'Tımar Tezi',
    tur: 'yazim',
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

describe('useProjeGorevleri', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 16, 12, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('proje süzgecine uyar, arşivli projeleri atar ve tarihsiz görevleri sona koyar', async () => {
    const gorevler = [
      gorev({ id: 'sonra', gun: '2026-12-18', proje: 'p1' }),
      gorev({ id: 'tarihsiz', gun: null, son_gun: null, proje: 'p1' }),
      gorev({ id: 'bugun', gun: '2026-12-16', proje: 'p1' }),
      gorev({ id: 'arsivde', gun: '2026-12-15', proje: 'arsiv' }),
      gorev({ id: 'diger', gun: '2026-12-16', proje: 'p2' }),
    ];
    const fetchMock = vi.fn((url: string) => {
      if (url.startsWith('/api/takvim?')) return Promise.resolve(json(gorunum(gorevler)));
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() =>
      useProjeGorevleri({ arsivliProjeler: ['arsiv'] }),
    );

    await waitFor(() => expect(result.current.yukleniyor).toBe(false));
    expect(result.current.gorevler.map((g) => g.id)).toEqual([
      'bugun',
      'diger',
      'sonra',
      'tarihsiz',
    ]);
    expect(result.current.gorevler.some((g) => g.proje === 'arsiv')).toBe(false);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/takvim?baslangic=2026-12-14&bitis=2026-12-20',
      expect.anything(),
    );
  });

  it('projeId verilince yalnızca o projenin görevlerini döndürür', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        json(
          gorunum([
            gorev({ id: 'p1-gorev', proje: 'p1', gun: '2026-12-16' }),
            gorev({ id: 'p2-gorev', proje: 'p2', gun: '2026-12-16' }),
            gorev({ id: 'projesiz', proje: null, gun: '2026-12-16' }),
          ]),
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() =>
      useProjeGorevleri({ projeId: 'p1' }),
    );

    await waitFor(() => expect(result.current.yukleniyor).toBe(false));
    expect(result.current.gorevler.map((g) => g.id)).toEqual(['p1-gorev']);
    expect(result.current.acikSayisi).toBe(1);
  });

  it('haftalık sayımı gerçek yerel haftaya ve yalnızca açık görevlere göre yapar', async () => {
    const gorevler = [
      gorev({ id: 'pzt', gun: '2026-12-14' }),
      gorev({ id: 'sal-1', gun: '2026-12-15' }),
      gorev({ id: 'car-1', gun: '2026-12-16' }),
      gorev({ id: 'car-2', gun: '2026-12-16' }),
      gorev({ id: 'paz', gun: '2026-12-20' }),
      gorev({ id: 'gelecek-hafta', gun: '2026-12-21' }),
      gorev({ id: 'tarihsiz', gun: null }),
      gorev({
        id: 'bu-hafta-bitti',
        gun: '2026-12-15',
        durum: 'tamam',
        tamamlandi: '2026-12-15',
      }),
      gorev({
        id: 'gecen-hafta-bitti',
        gun: '2026-12-10',
        durum: 'tamam',
        tamamlandi: '2026-12-10',
      }),
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(json(gorunum(gorevler)))),
    );

    const { result } = renderHook(() =>
      useProjeGorevleri({ projeId: 'p1' }),
    );

    await waitFor(() => expect(result.current.yukleniyor).toBe(false));
    expect(result.current.haftalik).toEqual([
      { gun: '2026-12-14', sayi: 1 },
      { gun: '2026-12-15', sayi: 1 },
      { gun: '2026-12-16', sayi: 2 },
      { gun: '2026-12-17', sayi: 0 },
      { gun: '2026-12-18', sayi: 0 },
      { gun: '2026-12-19', sayi: 0 },
      { gun: '2026-12-20', sayi: 1 },
    ]);
    expect(result.current.gorevler.map((g) => g.id)).toContain('bu-hafta-bitti');
    expect(result.current.gorevler.map((g) => g.id)).not.toContain('gecen-hafta-bitti');
    expect(result.current.acikSayisi).toBe(7);
  });

  it('arşivli projeleri proje listesinden de süzer', async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url.startsWith('/api/takvim?')) {
        return Promise.resolve(
          json(
            gorunum([
              gorev({ id: 'aktif', proje: 'p1', gun: '2026-12-16' }),
              gorev({ id: 'arsiv', proje: 'arsiv', gun: '2026-12-16' }),
            ]),
          ),
        );
      }
      if (url === '/api/projeler') return Promise.resolve(json(PROJELER));
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => useProjeGorevleri());

    await waitFor(() => expect(result.current.yukleniyor).toBe(false));
    expect(result.current.gorevler.map((g) => g.id)).toEqual(['aktif']);
  });

  it('tamamla iyimser günceller, doğru PATCH gövdesini gönderir ve olay yayınlar', async () => {
    const ilk = gorev({ id: 'g1', gun: '2026-12-16' });
    const guncel = gorev({
      id: 'g1',
      gun: '2026-12-16',
      durum: 'tamam',
      tamamlandi: '2026-12-16',
    });
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url.startsWith('/api/takvim?') && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(json(gorunum([ilk])));
      }
      if (url === '/api/takvim/gorevler/g1' && init?.method === 'PATCH') {
        return Promise.resolve(json(guncel));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);
    const olayDinleyici = vi.fn();
    window.addEventListener(PROJE_GOREVLERI_OLAYI, olayDinleyici);

    const { result } = renderHook(() =>
      useProjeGorevleri({ projeId: 'p1' }),
    );
    await waitFor(() => expect(result.current.yukleniyor).toBe(false));

    await act(async () => {
      await result.current.tamamla('g1');
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/takvim/gorevler/g1',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ durum: 'tamam' }),
      }),
    );
    expect(olayDinleyici).toHaveBeenCalledTimes(1);
    expect(result.current.gorevler[0].durum).toBe('tamam');
    expect(result.current.acikSayisi).toBe(0);
    expect(result.current.haftalik.find((g) => g.gun === '2026-12-16')?.sayi).toBe(0);

    window.removeEventListener(PROJE_GOREVLERI_OLAYI, olayDinleyici);
  });

  it('yeniden aç PATCH gönderir ve görevi tekrar açık yapar', async () => {
    const tamam = gorev({
      id: 'g1',
      gun: '2026-12-16',
      durum: 'tamam',
      tamamlandi: '2026-12-16',
    });
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url.startsWith('/api/takvim?') && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(json(gorunum([tamam])));
      }
      if (url === '/api/takvim/gorevler/g1' && init?.method === 'PATCH') {
        return Promise.resolve(json(gorev({ id: 'g1', gun: '2026-12-16' })));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() =>
      useProjeGorevleri({ projeId: 'p1' }),
    );
    await waitFor(() => expect(result.current.yukleniyor).toBe(false));
    expect(result.current.acikSayisi).toBe(0);

    await act(async () => {
      await result.current.yenidenAc('g1');
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/takvim/gorevler/g1',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ durum: 'acik' }),
      }),
    );
    expect(result.current.gorevler[0].durum).toBe('acik');
    expect(result.current.acikSayisi).toBe(1);
    expect(result.current.haftalik.find((g) => g.gun === '2026-12-16')?.sayi).toBe(1);
  });

  it('sunucu hatasında eski hâle döner ve hatayı doldurur', async () => {
    const ilk = gorev({ id: 'g1', gun: '2026-12-16' });
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url.startsWith('/api/takvim?') && (!init?.method || init.method === 'GET')) {
          return Promise.resolve(json(gorunum([ilk])));
        }
        if (url === '/api/takvim/gorevler/g1' && init?.method === 'PATCH') {
          return Promise.resolve(
            json({ hata: 'yazilamadi', mesaj: 'Görev kaydedilemedi.' }, 500),
          );
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    const { result } = renderHook(() =>
      useProjeGorevleri({ projeId: 'p1' }),
    );
    await waitFor(() => expect(result.current.yukleniyor).toBe(false));

    await act(async () => {
      await result.current.tamamla('g1');
    });

    expect(result.current.gorevler[0].durum).toBe('acik');
    expect(result.current.gorevler[0].tamamlandi).toBeNull();
    expect(result.current.acikSayisi).toBe(1);
    expect(result.current.hata).toBe('Görev kaydedilemedi.');
  });

  it('olay gelince listeyi yeniler', async () => {
    let sayac = 0;
    const fetchMock = vi.fn(() => {
      sayac += 1;
      if (sayac === 1) {
        return Promise.resolve(
          json(gorunum([gorev({ id: 'g1', gun: '2026-12-16' })])),
        );
      }
      return Promise.resolve(
        json(
          gorunum([
            gorev({ id: 'g1', gun: '2026-12-16' }),
            gorev({ id: 'g2', gun: '2026-12-17', baslik: 'Yeni görev' }),
          ]),
        ),
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() =>
      useProjeGorevleri({ projeId: 'p1' }),
    );
    await waitFor(() => expect(result.current.yukleniyor).toBe(false));
    expect(result.current.gorevler.map((g) => g.id)).toEqual(['g1']);

    act(() => {
      projeGorevleriDegistiBildir();
    });

    await waitFor(() =>
      expect(result.current.gorevler.map((g) => g.id)).toEqual(['g1', 'g2']),
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('sayfa görünür olunca yeniler', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(json(gorunum([gorev({ id: 'g1', gun: '2026-12-16' })]))),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() =>
      useProjeGorevleri({ projeId: 'p1' }),
    );
    await waitFor(() => expect(result.current.yukleniyor).toBe(false));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });
});

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  BeyinDurumu,
  DegisiklikKartiVerisi,
  Mesaj,
  ModelListesi,
  Proje,
  Sohbet,
} from '../../api';
import SohbetSayfasi from '../SohbetSayfasi';
import { BAGLANTI_GEREKLI } from '../../cevrimdisi/useCevrimdisi';
import type { GenisSohbetAkisOlayi } from './useSohbetAkisi';

const kaynakYukleMock = vi.hoisted(() => ({
  kaynakDosyalariYukle: vi.fn(),
}));

const gorselYukleMock = vi.hoisted(() => ({
  sohbetGorseliYukle: vi.fn(),
}));

vi.mock('../../api/kaynaklar', async (orijinal) => {
  const gercek = await orijinal<typeof import('../../api/kaynaklar')>();
  return {
    ...gercek,
    kaynakDosyalariYukle: kaynakYukleMock.kaynakDosyalariYukle,
  };
});

vi.mock('../../api/sohbet', async (orijinal) => {
  const gercek = await orijinal<typeof import('../../api/sohbet')>();
  return {
    ...gercek,
    sohbetGorseliYukle: gorselYukleMock.sohbetGorseliYukle,
  };
});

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

  kapat(code = 1006) {
    this.readyState = TaklitWebSocket.CLOSED;
    this.tetikle('close', { code });
  }

  private tetikle(tur: string, olay: unknown) {
    for (const fn of this.dinleyiciler.get(tur) ?? []) {
      fn(olay);
    }
  }
}

const ORNEK_SOHBET: Sohbet = {
  id: 7,
  proje_id: 'osmanli-tarihi',
  ad: 'Tımar soruları',
  harness: 'codex',
  harness_thread_id: 'thr_123',
  son_etkinlik: 1700000000,
  model: null,
  effort: null,
  baglam_yuzde: null, harita: null, ozel: null
};

const ORNEK_MODELLER: ModelListesi = {
  opencode: null,
  modeller: [
    {
      id: 'gpt-6-luna',
      ad: 'GPT-6-Luna',
      aile: 'luna',
      effortlar: ['low', 'medium', 'high'],
      aciklama: 'Fast model',
    },
    {
      id: 'gpt-6.2-sol',
      ad: 'GPT-6.2-Sol',
      aile: 'sol',
      effortlar: ['low', 'medium', 'high', 'xhigh', 'max'],
      aciklama: 'Balanced model',
    },
    {
      id: 'gpt-6.2-astra',
      ad: 'GPT-6.2-Astra',
      aile: 'astra',
      effortlar: ['low', 'medium', 'high', 'xhigh', 'max'],
      aciklama: 'Deep reasoning model',
    },
  ],
  varsayilan: { model: 'gpt-6.2-sol', effort: 'medium' },
};

const ORNEK_PROJE: Proje = {
  id: 'osmanli-tarihi',
  ad: 'Osmanlı Tarihi II',
  tur: 'ders',
  arsivli: false,
  olusturuldu: 1700000000,
  guncellendi: 1700000000,
};

const ORNEK_BEYIN: BeyinDurumu = {
  harness: 'codex',
  bagli: true,
  kota: {
    bes_saatlik: { kalan_yuzde: 62, sifirlanma_zamani: 1700010000 },
    haftalik: { kalan_yuzde: 85, sifirlanma_zamani: 1700500000 },
  },
};

const ORNEK_COMMIT = 'a'.repeat(40);

const ORNEK_KART: DegisiklikKartiVerisi = {
  commit: ORNEK_COMMIT,
  dosyalar: [
    {
      yol: 'wiki/timar-sistemi.md',
      ekleme: 12,
      silme: 3,
      yeni: false,
      yeni_sayfa: false,
    },
    {
      yol: 'wiki/iltizam-duzeni.md',
      ekleme: 24,
      silme: 0,
      yeni: true,
      yeni_sayfa: true,
    },
  ],
  diff: '--- a/wiki/timar-sistemi.md\n+++ b/wiki/timar-sistemi.md\n@@ -1 +1 @@\n+Yeni not',
  durum: 'bekliyor',
};

function jsonYanit(veri: unknown, durum = 200): Response {
  return new Response(JSON.stringify(veri), {
    status: durum,
    headers: { 'Content-Type': 'application/json' },
  });
}

function sohbetiCiz(yol = '/sohbet/7') {
  return render(
    <MemoryRouter initialEntries={[yol]}>
      <Routes>
        <Route path="/sohbet/:id" element={<SohbetSayfasi />} />
        <Route path="/sohbetler" element={<div>Genel sohbetler listesi</div>} />
        <Route path="/projeler/:id" element={<div>Proje sayfası</div>} />
        <Route path="/projeler" element={<div>Projeler sayfası</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('SohbetSayfasi', () => {
  beforeEach(() => {
    TaklitWebSocket.ornekler = [];
    vi.stubGlobal('WebSocket', TaklitWebSocket);
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('mesaj geçmişini yükler, üst çubukta proje ve kotayı gösterir ve eski mesajları sayfalar', async () => {
    const kullanici = userEvent.setup();
    const ilkSayfa: Mesaj[] = [
      {
        id: 21,
        sohbet_id: 7,
        rol: 'asistan',
        icerik: '**İltizam** peşin nakit karşılığıdır.',
        ek_veriler: {},
        zaman: 1700000200,
      },
      {
        id: 20,
        sohbet_id: 7,
        rol: 'kullanici',
        icerik: 'Tımar ile iltizam farkı nedir?',
        ek_veriler: {},
        zaman: 1700000100,
      },
    ];
    const eskiSayfa: Mesaj[] = [
      {
        id: 10,
        sohbet_id: 7,
        rol: 'kullanici',
        icerik: 'Daha eski bir soru',
        ek_veriler: {},
        zaman: 1700000010,
      },
    ];

    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/sohbetler/7') return Promise.resolve(jsonYanit(ORNEK_SOHBET));
      if (url === '/api/projeler/osmanli-tarihi') return Promise.resolve(jsonYanit(ORNEK_PROJE));
      if (url === '/api/beyin/durum') return Promise.resolve(jsonYanit(ORNEK_BEYIN));
      if (url === '/api/beyin/modeller') return Promise.resolve(jsonYanit(ORNEK_MODELLER));
      if (url === '/api/sohbetler/7/mesajlar?limit=30') {
        return Promise.resolve(jsonYanit({ mesajlar: ilkSayfa, sonraki_once: 20 }));
      }
      if (url === '/api/sohbetler/7/mesajlar?once=20&limit=30') {
        return Promise.resolve(jsonYanit({ mesajlar: eskiSayfa, sonraki_once: null }));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    sohbetiCiz();

    expect(await screen.findByText('Tımar ile iltizam farkı nedir?')).toBeInTheDocument();
    expect(screen.getByText('peşin nakit karşılığıdır.')).toBeInTheDocument();
    // Eski üst çubuk kota rozeti kaldırıldı; kota artık alttaki halkada
    expect(screen.queryByText(/Beyin %/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kota durumu: yüzde 62 kaldı' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Osmanlı Tarihi II/ })[0]).toHaveAttribute(
      'href',
      '/projeler/osmanli-tarihi',
    );

    const eskiDugme = screen.getByRole('button', { name: 'Eski mesajları yükle' });
    await kullanici.click(eskiDugme);

    expect(await screen.findByText('Daha eski bir soru')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Eski mesajları yükle' })).not.toBeInTheDocument();
  });

  it('"Sohbette sor" taslağını açılışta bir kez alır, kutuya yazar ve imleci sona koyar', async () => {
    window.sessionStorage.clear();
    window.sessionStorage.setItem('sohbet-taslagi:7', '> Tımar alıntısı\nKaynak: Osmanlı Tarihi\n');

    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/sohbetler/7') return Promise.resolve(jsonYanit(ORNEK_SOHBET));
      if (url === '/api/projeler/osmanli-tarihi') return Promise.resolve(jsonYanit(ORNEK_PROJE));
      if (url === '/api/beyin/durum') return Promise.resolve(jsonYanit(ORNEK_BEYIN));
      if (url === '/api/beyin/modeller') return Promise.resolve(jsonYanit(ORNEK_MODELLER));
      if (url === '/api/sohbetler/7/mesajlar?limit=30') {
        return Promise.resolve(jsonYanit({ mesajlar: [], sonraki_once: null }));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    sohbetiCiz();

    const kutu = (await screen.findByLabelText('Mesaj')) as HTMLTextAreaElement;
    await waitFor(() => {
      expect(kutu).toHaveValue('> Tımar alıntısı\nKaynak: Osmanlı Tarihi\n');
    });
    expect(window.sessionStorage.getItem('sohbet-taslagi:7')).toBeNull();
    expect(kutu.selectionStart).toBe(kutu.value.length);
    expect(kutu.selectionEnd).toBe(kutu.value.length);
  });

  it('mesaj gönderir, akış parçalarını biriktirir, araç adımını gösterir ve tur_bitti sonrası sunucudan yeniler', async () => {
    const kullanici = userEvent.setup();
    let yenilendi = false;

    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/sohbetler/7') return Promise.resolve(jsonYanit(ORNEK_SOHBET));
      if (url === '/api/projeler/osmanli-tarihi') return Promise.resolve(jsonYanit(ORNEK_PROJE));
      if (url === '/api/beyin/durum') {
        return Promise.resolve(
          jsonYanit({ harness: 'codex', bagli: false, kota: { bes_saatlik: null, haftalik: null } }),
        );
      }
      if (url === '/api/beyin/modeller') return Promise.resolve(jsonYanit(ORNEK_MODELLER));
      if (url === '/api/sohbetler/7/mesajlar?limit=30' && (!init?.method || init.method === 'GET')) {
        if (!yenilendi) {
          return Promise.resolve(jsonYanit({ mesajlar: [], sonraki_once: null }));
        }
        return Promise.resolve(
          jsonYanit({
            mesajlar: [
              {
                id: 32,
                sohbet_id: 7,
                rol: 'asistan',
                icerik: 'Veritabanından gelen kesin yanıt.',
                ek_veriler: { tur_id: 5, durum: 'tamamlandi' },
                zaman: 1700000305,
              },
              {
                id: 31,
                sohbet_id: 7,
                rol: 'kullanici',
                icerik: 'Selçuklu mirası nedir?',
                ek_veriler: {},
                zaman: 1700000300,
              },
            ],
            sonraki_once: null,
          }),
        );
      }
      if (url === '/api/sohbetler/7/mesajlar' && init?.method === 'POST') {
        return Promise.resolve(jsonYanit({ mesaj_id: 31, tur_id: 5 }, 202));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    sohbetiCiz();

    expect(await screen.findByText('Sohbete başlamaya hazırsın')).toBeInTheDocument();
    // Kota verisi yokken gösterge gizli
    expect(screen.queryByText(/Beyin %/)).not.toBeInTheDocument();

    const ws = TaklitWebSocket.ornekler[0];
    expect(ws).toBeDefined();
    expect(ws.url).toContain('/api/sohbetler/7/akis');

    act(() => {
      ws.ac();
    });

    const kutu = screen.getByLabelText('Mesaj');
    await kullanici.type(kutu, 'Selçuklu mirası nedir?{Enter}');

    expect(await screen.findByText('Selçuklu mirası nedir?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Durdur' })).toBeInTheDocument();

    act(() => {
      ws.olayGonder({ tur: 'arac_adimi', tur_id: 5, metin: "Wiki'de arıyor…" });
      ws.olayGonder({ tur: 'metin_parcasi', tur_id: 5, metin: 'İlk parça ' });
      ws.olayGonder({ tur: 'metin_parcasi', tur_id: 5, metin: 've ikinci parça.' });
    });

    expect(screen.getByText("Wiki'de arıyor…")).toBeInTheDocument();
    expect(screen.getByText('İlk parça ve ikinci parça.')).toBeInTheDocument();

    yenilendi = true;
    act(() => {
      ws.olayGonder({
        tur: 'tur_bitti',
        tur_id: 5,
        durum: 'tamamlandi',
        metin: 'İlk parça ve ikinci parça.',
        mesaj_id: 32,
      });
    });

    expect(await screen.findByText('Veritabanından gelen kesin yanıt.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Durdur' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gönder' })).toBeInTheDocument();
  });

  it('canlı bağlantı kurulamazsa turun sonucunu mesaj listesinden yoklayarak alır', async () => {
    const kullanici = userEvent.setup();
    let yenilendi = false;
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/sohbetler/7') return Promise.resolve(jsonYanit(ORNEK_SOHBET));
      if (url === '/api/projeler/osmanli-tarihi') return Promise.resolve(jsonYanit(ORNEK_PROJE));
      if (url === '/api/beyin/durum') return Promise.resolve(jsonYanit(ORNEK_BEYIN));
      if (url === '/api/sohbetler/7/mesajlar?limit=30' && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(
          jsonYanit({
            mesajlar: yenilendi
              ? [
                  {
                    id: 42,
                    sohbet_id: 7,
                    rol: 'asistan',
                    icerik: 'Yoklamayla gelen yanıt.',
                    ek_veriler: { tur_id: 9, durum: 'tamamlandi' },
                    zaman: 1700000405,
                  },
                ]
              : [],
            sonraki_once: null,
          }),
        );
      }
      if (url === '/api/sohbetler/7/mesajlar' && init?.method === 'POST') {
        return Promise.resolve(jsonYanit({ mesaj_id: 41, tur_id: 9 }, 202));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    sohbetiCiz();
    expect(await screen.findByText('Sohbete başlamaya hazırsın')).toBeInTheDocument();
    // Bağlantı hiç açılmaz.
    await kullanici.type(screen.getByLabelText('Mesaj'), 'Soru{Enter}');
    expect(await screen.findByRole('button', { name: 'Durdur' })).toBeInTheDocument();

    yenilendi = true;
    expect(
      await screen.findByText('Yoklamayla gelen yanıt.', undefined, { timeout: 6000 }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Durdur' })).not.toBeInTheDocument();
  }, 10000);

  it('yeniden bağlanınca tur_durumu ile yarım kalmış turu sürdürür ve durdurma isteği gönderir', async () => {
    const kullanici = userEvent.setup();
    let durduruldu = false;

    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/sohbetler/7') return Promise.resolve(jsonYanit(ORNEK_SOHBET));
      if (url === '/api/projeler/osmanli-tarihi') return Promise.resolve(jsonYanit(ORNEK_PROJE));
      if (url === '/api/beyin/durum') return Promise.resolve(jsonYanit(ORNEK_BEYIN));
      if (url === '/api/beyin/modeller') return Promise.resolve(jsonYanit(ORNEK_MODELLER));
      if (url === '/api/sohbetler/7/mesajlar?limit=30') {
        return Promise.resolve(jsonYanit({ mesajlar: [], sonraki_once: null }));
      }
      if (url === '/api/sohbetler/7/durdur' && init?.method === 'POST') {
        durduruldu = true;
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    sohbetiCiz();

    await screen.findByText('Tımar soruları');

    const ilkWs = TaklitWebSocket.ornekler[0];
    act(() => {
      ilkWs.ac();
      ilkWs.kapat(1006);
    });

    // Sayfa görünür olunca hemen yeniden bağlanmayı dener
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(TaklitWebSocket.ornekler.length).toBeGreaterThanOrEqual(2);
    const ikinciWs = TaklitWebSocket.ornekler[TaklitWebSocket.ornekler.length - 1];

    act(() => {
      ikinciWs.ac();
      ikinciWs.olayGonder({
        tur: 'tur_durumu',
        tur_id: 9,
        durum: 'suruyor',
        mesaj_id: 40,
        metin: 'Yarım kalan yanıt ',
      });
      ikinciWs.olayGonder({
        tur: 'metin_parcasi',
        tur_id: 9,
        metin: 'devam ediyor.',
      });
    });

    expect(screen.getByText('Yarım kalan yanıt devam ediyor.')).toBeInTheDocument();

    const durdurDugmesi = screen.getByRole('button', { name: 'Durdur' });
    await kullanici.click(durdurDugmesi);

    await waitFor(() => {
      expect(durduruldu).toBe(true);
    });
  });

  it('409 yanıtında sade Türkçe açıklama gösterir ve kota/hata/sırada olaylarını işler', async () => {
    const kullanici = userEvent.setup();

    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/sohbetler/7') return Promise.resolve(jsonYanit(ORNEK_SOHBET));
      if (url === '/api/projeler/osmanli-tarihi') return Promise.resolve(jsonYanit(ORNEK_PROJE));
      if (url === '/api/beyin/durum') return Promise.resolve(jsonYanit(ORNEK_BEYIN));
      if (url === '/api/beyin/modeller') return Promise.resolve(jsonYanit(ORNEK_MODELLER));
      if (url === '/api/sohbetler/7/mesajlar?limit=30') {
        return Promise.resolve(jsonYanit({ mesajlar: [], sonraki_once: null }));
      }
      if (url === '/api/sohbetler/7/mesajlar' && init?.method === 'POST') {
        return Promise.resolve(
          jsonYanit({ hata: 'tur_suruyor', mesaj: 'Bu sohbette bir cevap hazırlanıyor.' }, 409),
        );
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    sohbetiCiz();
    await screen.findByText('Tımar soruları');

    await kullanici.type(screen.getByLabelText('Mesaj'), 'Yeni soru{Enter}');
    expect(
      await screen.findByText('Önceki cevap bitmeden yeni mesaj gönderilemez.'),
    ).toBeInTheDocument();

    const ws = TaklitWebSocket.ornekler[0];
    act(() => {
      ws.ac();
      ws.olayGonder({
        tur: 'sirada',
        tur_id: 11,
        metin: 'Beyin başka bir cevap hazırlıyor. Bu sohbet sırada.',
      });
      ws.olayGonder({
        tur: 'kota',
        tur_id: 11,
        kota: {
          bes_saatlik: { kalan_yuzde: 8, sifirlanma_zamani: null },
          haftalik: { kalan_yuzde: 40, sifirlanma_zamani: null },
        },
        metin: 'Beyin kotası azalıyor. Yedek bağlantı hazır değil.',
      });
      ws.olayGonder({
        tur: 'hata',
        tur_id: 11,
        metin: 'Cevap hazırlanırken bir sorun oluştu.',
      });
    });

    expect(
      screen.getByText('Beyin başka bir cevap hazırlıyor. Bu sohbet sırada.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Beyin kotası azalıyor. Yedek bağlantı hazır değil.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kota durumu: yüzde 8 kaldı' })).toBeInTheDocument();
    expect(screen.getByText('Cevap hazırlanırken bir sorun oluştu.')).toBeInTheDocument();
  });

  it('değişiklik kartında onaylama ve onay sorulu geri alma çalışır, teknik terimler görünmez', async () => {
    const kullanici = userEvent.setup();
    const onayKart: DegisiklikKartiVerisi = { ...ORNEK_KART };
    const geriAlKart: DegisiklikKartiVerisi = {
      ...ORNEK_KART,
      commit: 'b'.repeat(40),
    };

    const mesajlar: Mesaj[] = [
      {
        id: 51,
        sohbet_id: 7,
        rol: 'asistan',
        icerik: 'İkinci güncelleme hazır.',
        ek_veriler: { tur_id: 2, durum: 'tamamlandi', degisiklik: geriAlKart },
        zaman: 1700000501,
      },
      {
        id: 50,
        sohbet_id: 7,
        rol: 'asistan',
        icerik: 'Tımar ve iltizam sayfalarını güncelledim.',
        ek_veriler: { tur_id: 1, durum: 'tamamlandi', degisiklik: onayKart },
        zaman: 1700000500,
      },
    ];

    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/sohbetler/7') return Promise.resolve(jsonYanit(ORNEK_SOHBET));
      if (url === '/api/projeler/osmanli-tarihi') return Promise.resolve(jsonYanit(ORNEK_PROJE));
      if (url === '/api/beyin/durum') return Promise.resolve(jsonYanit(ORNEK_BEYIN));
      if (url === '/api/beyin/modeller') return Promise.resolve(jsonYanit(ORNEK_MODELLER));
      if (url === '/api/sohbetler/7/mesajlar?limit=30') {
        return Promise.resolve(jsonYanit({ mesajlar, sonraki_once: null }));
      }
      if (url === `/api/degisiklikler/${ORNEK_COMMIT}/onayla` && init?.method === 'POST') {
        return Promise.resolve(
          jsonYanit({ commit: ORNEK_COMMIT, durum: 'onaylandi', islem_commit: 'c'.repeat(40) }),
        );
      }
      if (url === `/api/degisiklikler/${'b'.repeat(40)}/geri-al` && init?.method === 'POST') {
        return Promise.resolve(
          jsonYanit({ commit: 'b'.repeat(40), durum: 'geri_alindi', islem_commit: 'd'.repeat(40) }),
        );
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container } = sohbetiCiz();

    expect(await screen.findByText('Tımar ve iltizam sayfalarını güncelledim.')).toBeInTheDocument();
    expect(screen.getAllByText('Timar sistemi').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Yeni sayfa').length).toBeGreaterThan(0);
    expect(screen.getAllByText('+12').length).toBeGreaterThan(0);
    expect(screen.getAllByText('−3').length).toBeGreaterThan(0);

    // Kullanıcıya teknik terim gösterilmez
    const gorunenMetin = container.textContent ?? '';
    expect(gorunenMetin).not.toMatch(/\b(commit|harness|thread|token|json)\b/i);

    // İlk kartı onayla
    const onaylaDugmeleri = screen.getAllByRole('button', { name: 'Onayla' });
    await kullanici.click(onaylaDugmeleri[0]);
    expect(await screen.findByText('Onaylandı')).toBeInTheDocument();

    // İkinci kartta geri al -> önce onay sorusu çıkar
    const geriAlDugmesi = screen.getByRole('button', { name: 'Geri al' });
    await kullanici.click(geriAlDugmesi);
    expect(screen.getByText('Bu değişiklikler geri alınsın mı?')).toBeInTheDocument();

    await kullanici.click(screen.getByRole('button', { name: 'Evet, geri al' }));
    expect(await screen.findByText('Geri alındı')).toBeInTheDocument();
  });

  it('sohbet adını yeniden adlandırır ve sohbet bulunamadığında uygun ekranı gösterir', async () => {
    const kullanici = userEvent.setup();

    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/sohbetler/7' && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(jsonYanit(ORNEK_SOHBET));
      }
      if (url === '/api/sohbetler/7' && init?.method === 'PATCH') {
        const govde = JSON.parse(String(init.body)) as { ad: string };
        return Promise.resolve(jsonYanit({ ...ORNEK_SOHBET, ad: govde.ad }));
      }
      if (url === '/api/projeler/osmanli-tarihi') return Promise.resolve(jsonYanit(ORNEK_PROJE));
      if (url === '/api/beyin/durum') return Promise.resolve(jsonYanit(ORNEK_BEYIN));
      if (url === '/api/beyin/modeller') return Promise.resolve(jsonYanit(ORNEK_MODELLER));
      if (url === '/api/sohbetler/7/mesajlar?limit=30') {
        return Promise.resolve(jsonYanit({ mesajlar: [], sonraki_once: null }));
      }
      if (url === '/api/sohbetler/999') {
        return Promise.resolve(
          jsonYanit({ hata: 'sohbet_bulunamadi', mesaj: 'Sohbet bulunamadı.' }, 404),
        );
      }
      if (url === '/api/sohbetler/999/mesajlar?limit=30') {
        return Promise.resolve(
          jsonYanit({ hata: 'sohbet_bulunamadi', mesaj: 'Sohbet bulunamadı.' }, 404),
        );
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    const { unmount } = sohbetiCiz('/sohbet/7');

    const adDugmesi = await screen.findByRole('button', { name: /Sohbet adı: Tımar soruları/ });
    await kullanici.click(adDugmesi);

    const adGiris = screen.getByLabelText('Sohbet adı');
    await kullanici.clear(adGiris);
    await kullanici.type(adGiris, 'Tımar ve İltizam');
    await kullanici.click(screen.getByRole('button', { name: 'Kaydet' }));

    expect(await screen.findByRole('heading', { name: 'Tımar ve İltizam' })).toBeInTheDocument();

    unmount();
    sohbetiCiz('/sohbet/999');

    expect(await screen.findByRole('heading', { name: 'Sohbet bulunamadı' })).toBeInTheDocument();
  });

  it('kullanıcı yukarı kaydırmışken yeni mesaj geldiğinde Yeni mesaj düğmesini gösterir', async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/sohbetler/7') return Promise.resolve(jsonYanit(ORNEK_SOHBET));
      if (url === '/api/projeler/osmanli-tarihi') return Promise.resolve(jsonYanit(ORNEK_PROJE));
      if (url === '/api/beyin/durum') return Promise.resolve(jsonYanit(ORNEK_BEYIN));
      if (url === '/api/beyin/modeller') return Promise.resolve(jsonYanit(ORNEK_MODELLER));
      if (url === '/api/sohbetler/7/mesajlar?limit=30') {
        return Promise.resolve(
          jsonYanit({
            mesajlar: [
              {
                id: 1,
                sohbet_id: 7,
                rol: 'kullanici',
                icerik: 'İlk mesaj',
                ek_veriler: {},
                zaman: 1700000001,
              },
            ],
            sonraki_once: null,
          }),
        );
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    sohbetiCiz();
    await screen.findByText('İlk mesaj');

    const liste = screen.getByLabelText('Mesaj geçmişi');
    Object.defineProperty(liste, 'scrollHeight', { configurable: true, value: 1000 });
    Object.defineProperty(liste, 'clientHeight', { configurable: true, value: 400 });
    Object.defineProperty(liste, 'scrollTop', { configurable: true, writable: true, value: 100 });
    fireEvent.scroll(liste);

    const ws = TaklitWebSocket.ornekler[0];
    act(() => {
      ws.ac();
      ws.olayGonder({ tur: 'metin_parcasi', tur_id: 12, metin: 'Yeni gelen yanıt' });
    });

    expect(screen.getByRole('button', { name: /Yeni mesaj/ })).toBeInTheDocument();
  });

  it('çevrimdışıyken yazma düğmelerini devre dışı bırakır, çevrimiçi olunca açar', async () => {
    const kullanici = userEvent.setup();

    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/sohbetler/7') return Promise.resolve(jsonYanit(ORNEK_SOHBET));
      if (url === '/api/projeler/osmanli-tarihi') return Promise.resolve(jsonYanit(ORNEK_PROJE));
      if (url === '/api/beyin/durum') return Promise.resolve(jsonYanit(ORNEK_BEYIN));
      if (url === '/api/beyin/modeller') return Promise.resolve(jsonYanit(ORNEK_MODELLER));
      if (url === '/api/sohbetler/7/mesajlar?limit=30') {
        return Promise.resolve(
          jsonYanit({
            mesajlar: [
              {
                id: 1,
                sohbet_id: 7,
                rol: 'asistan',
                icerik: 'Düzenleme hazır.',
                ek_veriler: { degisiklik: ORNEK_KART },
                zaman: 1700000001,
              },
            ],
            sonraki_once: null,
          }),
        );
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    sohbetiCiz();
    await screen.findByText('Düzenleme hazır.');

    await kullanici.type(screen.getByLabelText('Mesaj'), 'Yeni soru');
    await kullanici.click(screen.getByRole('button', { name: /Sohbet adı: Tımar soruları/ }));

    const gonderDugmesi = screen.getByRole('button', { name: 'Gönder' });
    const onaylaDugmesi = screen.getByRole('button', { name: 'Onayla' });
    const geriAlDugmesi = screen.getByRole('button', { name: 'Geri al' });
    const kaydetDugmesi = screen.getByRole('button', { name: 'Kaydet' });
    const farkDugmesi = screen.getByRole('button', { name: 'Farkı gör' });

    expect(gonderDugmesi).toBeEnabled();
    expect(onaylaDugmesi).toBeEnabled();
    expect(geriAlDugmesi).toBeEnabled();
    expect(kaydetDugmesi).toBeEnabled();

    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });

    for (const dugme of [gonderDugmesi, onaylaDugmesi, geriAlDugmesi, kaydetDugmesi]) {
      expect(dugme).toBeDisabled();
      expect(dugme).toHaveAttribute('aria-describedby', 'cevrimdisi-aciklama');
      expect(dugme).toHaveAttribute('title', BAGLANTI_GEREKLI);
    }
    expect(farkDugmesi).toBeEnabled();

    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    act(() => {
      window.dispatchEvent(new Event('online'));
    });

    for (const dugme of [gonderDugmesi, onaylaDugmesi, geriAlDugmesi, kaydetDugmesi]) {
      expect(dugme).toBeEnabled();
      expect(dugme).not.toHaveAttribute('aria-describedby');
      expect(dugme).not.toHaveAttribute('title', BAGLANTI_GEREKLI);
    }
  });

  it('canlı turda adımları biriktirir, son adımı üstte gösterir ve liste açılıp kapanır', async () => {
    const kullanici = userEvent.setup();

    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/sohbetler/7') return Promise.resolve(jsonYanit(ORNEK_SOHBET));
        if (url === '/api/projeler/osmanli-tarihi') return Promise.resolve(jsonYanit(ORNEK_PROJE));
        if (url === '/api/beyin/durum') return Promise.resolve(jsonYanit(ORNEK_BEYIN));
        if (url === '/api/sohbetler/7/mesajlar?limit=30') {
          return Promise.resolve(jsonYanit({ mesajlar: [], sonraki_once: null }));
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    sohbetiCiz();
    await screen.findByText('Tımar soruları');

    const ws = TaklitWebSocket.ornekler[0];
    act(() => {
      ws.ac();
      ws.olayGonder({ tur: 'tur_basladi', tur_id: 21, durum: 'suruyor' });
      ws.olayGonder({ tur: 'arac_adimi', tur_id: 21, metin: 'Notlarında arıyor' });
      ws.olayGonder({ tur: 'arac_adimi', tur_id: 21, metin: 'Notlarında arıyor' });
      ws.olayGonder({ tur: 'arac_adimi', tur_id: 21, metin: 'Dosyalara bakıyor' });
    });

    expect(screen.getByRole('status')).toHaveTextContent('Dosyalara bakıyor');
    const adimDugmesi = screen.getByRole('button', { name: /Çalışma adımları · 2/ });
    expect(adimDugmesi).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list', { name: 'Çalışma adımları' })).not.toBeInTheDocument();

    await kullanici.click(adimDugmesi);
    expect(adimDugmesi).toHaveAttribute('aria-expanded', 'true');
    const liste = screen.getByRole('list', { name: 'Çalışma adımları' });
    expect(liste).toHaveTextContent('Notlarında arıyor');
    expect(liste).toHaveTextContent('Dosyalara bakıyor');
  });

  it('cevap bittikten sonra da çalışma adımlarını varsayılan kapalı olarak gösterir', async () => {
    const kullanici = userEvent.setup();

    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/sohbetler/7') return Promise.resolve(jsonYanit(ORNEK_SOHBET));
        if (url === '/api/projeler/osmanli-tarihi') return Promise.resolve(jsonYanit(ORNEK_PROJE));
        if (url === '/api/beyin/durum') return Promise.resolve(jsonYanit(ORNEK_BEYIN));
        if (url === '/api/sohbetler/7/mesajlar?limit=30') {
          return Promise.resolve(
            jsonYanit({
              mesajlar: [
                {
                  id: 10,
                  sohbet_id: 7,
                  rol: 'asistan',
                  icerik: 'Tımar düzeni özetlendi.',
                  ek_veriler: {
                    tur_id: 3,
                    durum: 'tamamlandi',
                    adimlar: [
                      'Notlarında arıyor',
                      'Dosyalara bakıyor',
                      'Tımar sayfasını düzenliyor',
                      'Bağlantıları kontrol ediyor',
                    ],
                  },
                  zaman: 1700000010,
                },
              ],
              sonraki_once: null,
            }),
          );
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    sohbetiCiz();
    await screen.findByText('Tımar düzeni özetlendi.');

    const dugme = screen.getByRole('button', { name: /Çalışma adımları · 4/ });
    expect(dugme).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list', { name: 'Çalışma adımları' })).not.toBeInTheDocument();

    await kullanici.click(dugme);
    expect(dugme).toHaveAttribute('aria-expanded', 'true');
    const liste = screen.getByRole('list', { name: 'Çalışma adımları' });
    expect(liste).toHaveTextContent('Notlarında arıyor');
    expect(liste).toHaveTextContent('Tımar sayfasını düzenliyor');

    await kullanici.click(dugme);
    expect(dugme).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list', { name: 'Çalışma adımları' })).not.toBeInTheDocument();
  });

  it('proje sohbetinde dosya yükler, çipten kaldırır, gönderince mesaj balonunda kaynağa bağlar', async () => {
    const kullanici = userEvent.setup();
    let gonderilenIcerik = '';
    kaynakYukleMock.kaynakDosyalariYukle.mockReset();
    kaynakYukleMock.kaynakDosyalariYukle.mockResolvedValue([
      {
        alim_id: 21,
        citekey: 'rumeli-defterleri',
        durum: 'hazir',
        mukerrer: false,
        is_id: null,
        is: null,
        hata: null,
      },
    ]);

    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, secenekler?: RequestInit) => {
        if (url === '/api/sohbetler/7') return Promise.resolve(jsonYanit(ORNEK_SOHBET));
        if (url === '/api/projeler/osmanli-tarihi') return Promise.resolve(jsonYanit(ORNEK_PROJE));
        if (url === '/api/beyin/durum') return Promise.resolve(jsonYanit(ORNEK_BEYIN));
        if (url === '/api/beyin/modeller') return Promise.resolve(jsonYanit(ORNEK_MODELLER));
        if (url === '/api/sohbetler/7/mesajlar?limit=30') {
          return Promise.resolve(jsonYanit({ mesajlar: [], sonraki_once: null }));
        }
        if (url === '/api/sohbetler/7/mesajlar' && secenekler?.method === 'POST') {
          const govde = JSON.parse(String(secenekler.body)) as { icerik: string };
          gonderilenIcerik = govde.icerik;
          return Promise.resolve(jsonYanit({ mesaj_id: 55, tur_id: 9 }));
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    sohbetiCiz();
    await screen.findByText('Sohbete başlamaya hazırsın');

    // Alt sıra: Dosya ekle (+) solda, model seçici kotanın solunda, kota gönderin solunda
    const modelDugme = await screen.findByRole('button', { name: /Model ve effort seçimi:/ });
    const dosyaEkle = screen.getByRole('button', { name: 'Dosya ekle' });
    const kotaDugme = screen.getByRole('button', { name: /Kota durumu:/ });
    const gonderDugme = screen.getByRole('button', { name: 'Gönder' });
    expect(dosyaEkle.compareDocumentPosition(modelDugme) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(modelDugme.compareDocumentPosition(kotaDugme) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(kotaDugme.compareDocumentPosition(gonderDugme) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const girdi = screen.getByLabelText('Sohbete dosya seç') as HTMLInputElement;
    const dosya = new File(['%PDF'], 'rumeli-defterleri.pdf', { type: 'application/pdf' });
    fireEvent.change(girdi, { target: { files: [dosya] } });

    await waitFor(() => {
      expect(kaynakYukleMock.kaynakDosyalariYukle).toHaveBeenCalledWith(
        [dosya],
        expect.objectContaining({ projeId: 'osmanli-tarihi' }),
      );
    });

    expect(await screen.findByText('rumeli-defterleri.pdf')).toBeInTheDocument();
    expect(screen.queryByText('Kütüphanene eklendi')).not.toBeInTheDocument();

    // Kaldır düğmesi çalışmalı
    await kullanici.click(screen.getByRole('button', { name: 'rumeli-defterleri.pdf ekini kaldır' }));
    expect(screen.queryByText('rumeli-defterleri.pdf')).not.toBeInTheDocument();

    // Yeniden yükle ve mesajla gönder
    fireEvent.change(girdi, { target: { files: [dosya] } });
    await screen.findByText('rumeli-defterleri.pdf');

    await kullanici.type(screen.getByRole('textbox', { name: 'Mesaj' }), 'Bu defteri incele');
    await kullanici.click(screen.getByRole('button', { name: 'Gönder' }));

    await waitFor(() => {
      expect(gonderilenIcerik).toBe(
        'Bu defteri incele\n\nEk: rumeli-defterleri.pdf (kaynak: rumeli-defterleri)',
      );
    });

    const kaynakLinki = await screen.findByRole('link', { name: 'rumeli-defterleri.pdf' });
    expect(kaynakLinki).toHaveAttribute('href', '/kutuphane?kaynak=rumeli-defterleri');
  });

  it('genel sohbette sürükle-bırak ile yükler ve Kütüphanene eklendi notunu gösterir', async () => {
    kaynakYukleMock.kaynakDosyalariYukle.mockReset();
    kaynakYukleMock.kaynakDosyalariYukle.mockResolvedValue([
      {
        alim_id: 31,
        citekey: 'rumeli-defterleri',
        durum: 'hazir',
        mukerrer: false,
        is_id: null,
        is: null,
        hata: null,
      },
    ]);

    const genelSohbet: Sohbet = { ...ORNEK_SOHBET, proje_id: null, ad: 'Genel Sohbet' };
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/sohbetler/7') return Promise.resolve(jsonYanit(genelSohbet));
        if (url === '/api/beyin/durum') return Promise.resolve(jsonYanit(ORNEK_BEYIN));
        if (url === '/api/beyin/modeller') return Promise.resolve(jsonYanit(ORNEK_MODELLER));
        if (url === '/api/sohbetler/7/mesajlar?limit=30') {
          return Promise.resolve(jsonYanit({ mesajlar: [], sonraki_once: null }));
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    sohbetiCiz();
    await screen.findByText('Sohbete başlamaya hazırsın');

    const dosya = new File(['%PDF'], 'rumeli-defterleri.pdf', { type: 'application/pdf' });
    const form = screen.getByRole('textbox', { name: 'Mesaj' }).closest('form')!;
    fireEvent.drop(form, { dataTransfer: { files: [dosya] } });

    await waitFor(() => {
      expect(kaynakYukleMock.kaynakDosyalariYukle).toHaveBeenCalledWith(
        [dosya],
        expect.objectContaining({ projeId: null }),
      );
    });

    expect(await screen.findByText('rumeli-defterleri.pdf')).toBeInTheDocument();
    expect(screen.getByText('Kütüphanene eklendi')).toBeInTheDocument();
  });

  it('görseli sohbete yükler, boş metinle gönderir, balonda küçük resim ve kütüphane kartını gösterir', async () => {
    const kullanici = userEvent.setup();
    kaynakYukleMock.kaynakDosyalariYukle.mockReset();
    gorselYukleMock.sohbetGorseliYukle.mockReset();
    gorselYukleMock.sohbetGorseliYukle.mockResolvedValue({
      id: 88,
      ad: 'ferman.png',
      kutuphane: null,
      alim_id: null,
      adres: '/api/sohbet-gorselleri/88',
    });

    let gonderilenGovde: { icerik: string; gorseller?: number[] } | null = null;
    let kutuphaneKararGovdesi: { ekle: boolean } | null = null;

    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, secenekler?: RequestInit) => {
        if (url === '/api/sohbetler/7') return Promise.resolve(jsonYanit(ORNEK_SOHBET));
        if (url === '/api/projeler/osmanli-tarihi') return Promise.resolve(jsonYanit(ORNEK_PROJE));
        if (url === '/api/beyin/durum') return Promise.resolve(jsonYanit(ORNEK_BEYIN));
        if (url === '/api/beyin/modeller') return Promise.resolve(jsonYanit(ORNEK_MODELLER));
        if (url === '/api/sohbetler/7/mesajlar?limit=30') {
          return Promise.resolve(jsonYanit({ mesajlar: [], sonraki_once: null }));
        }
        if (url === '/api/sohbetler/7/mesajlar' && secenekler?.method === 'POST') {
          gonderilenGovde = JSON.parse(String(secenekler.body)) as {
            icerik: string;
            gorseller?: number[];
          };
          return Promise.resolve(jsonYanit({ mesaj_id: 91, tur_id: 14 }, 202));
        }
        if (url === '/api/sohbet-gorselleri/88/kutuphane' && secenekler?.method === 'POST') {
          kutuphaneKararGovdesi = JSON.parse(String(secenekler.body)) as { ekle: boolean };
          return Promise.resolve(
            jsonYanit({
              id: 88,
              ad: 'ferman.png',
              kutuphane: 'eklendi',
              alim_id: 301,
              adres: '/api/sohbet-gorselleri/88',
            }),
          );
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    sohbetiCiz();
    await screen.findByText('Sohbete başlamaya hazırsın');

    const girdi = screen.getByLabelText('Sohbete dosya seç') as HTMLInputElement;
    const gorselDosya = new File(['png-bytes'], 'ferman.png', { type: 'image/png' });
    fireEvent.change(girdi, { target: { files: [gorselDosya] } });

    await waitFor(() => {
      expect(gorselYukleMock.sohbetGorseliYukle).toHaveBeenCalledWith(
        7,
        gorselDosya,
        expect.any(Object),
      );
    });
    expect(kaynakYukleMock.kaynakDosyalariYukle).not.toHaveBeenCalled();

    expect(await screen.findByText('ferman.png')).toBeInTheDocument();
    expect(screen.getByText('Hazır')).toBeInTheDocument();

    // Metin yazmadan yalnızca görselle gönderilebilir
    const gonderDugme = screen.getByRole('button', { name: 'Gönder' });
    expect(gonderDugme).toBeEnabled();
    await kullanici.click(gonderDugme);

    await waitFor(() => {
      expect(gonderilenGovde).toEqual({ icerik: '', gorseller: [88] });
    });

    // Balonda küçük resim yeni sekmede açılan bağlantıyla görünür
    const kucukResim = await screen.findByRole('img', { name: 'ferman.png' });
    expect(kucukResim).toHaveAttribute('src', '/api/sohbet-gorselleri/88');
    const resimLinki = kucukResim.closest('a');
    expect(resimLinki).toHaveAttribute('href', '/api/sohbet-gorselleri/88');
    expect(resimLinki).toHaveAttribute('target', '_blank');
    expect(resimLinki).toHaveAttribute('rel', 'noopener noreferrer');

    // Kütüphaneye ekleme kartı görünür ve Evet, ekle çalışır
    expect(
      screen.getByText('Yüklediğin görsel kütüphaneye kaynak olarak da eklensin mi?'),
    ).toBeInTheDocument();
    await kullanici.click(screen.getByRole('button', { name: 'Evet, ekle' }));

    await waitFor(() => {
      expect(kutuphaneKararGovdesi).toEqual({ ekle: true });
    });
    expect(await screen.findByText('Kütüphaneye eklendi')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Kütüphaneyi aç' })).toHaveAttribute(
      'href',
      '/kutuphane',
    );
  });

  it('yenilemede önceden karar verilmiş görseller için kütüphane kartını tekrar sormaz', async () => {
    const mesajlar: Mesaj[] = [
      {
        id: 101,
        sohbet_id: 7,
        rol: 'kullanici',
        icerik: 'İki harita',
        ek_veriler: {},
        zaman: 1700000100,
        gorseller: [
          {
            id: 201,
            ad: 'harita-1.jpg',
            kutuphane: 'eklendi',
            alim_id: 12,
            adres: '/api/sohbet-gorselleri/201',
          },
          {
            id: 202,
            ad: 'harita-2.jpg',
            kutuphane: 'hayir',
            alim_id: null,
            adres: '/api/sohbet-gorselleri/202',
          },
        ],
      },
    ];

    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/sohbetler/7') return Promise.resolve(jsonYanit(ORNEK_SOHBET));
        if (url === '/api/projeler/osmanli-tarihi') return Promise.resolve(jsonYanit(ORNEK_PROJE));
        if (url === '/api/beyin/durum') return Promise.resolve(jsonYanit(ORNEK_BEYIN));
        if (url === '/api/beyin/modeller') return Promise.resolve(jsonYanit(ORNEK_MODELLER));
        if (url === '/api/sohbetler/7/mesajlar?limit=30') {
          return Promise.resolve(jsonYanit({ mesajlar, sonraki_once: null }));
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    sohbetiCiz();
    await screen.findByText('İki harita');

    expect(screen.getByRole('img', { name: 'harita-1.jpg' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'harita-2.jpg' })).toBeInTheDocument();
    expect(
      screen.queryByText('Yüklediğin görsel kütüphaneye kaynak olarak da eklensin mi?'),
    ).not.toBeInTheDocument();
    expect(screen.getByText('Kütüphaneye eklendi')).toBeInTheDocument();
  });
});

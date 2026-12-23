import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BeyinDurumu, Mesaj, ModelListesi, Proje, Sohbet } from '../../api';
import SohbetSayfasi from '../SohbetSayfasi';
import type { GenisSohbetAkisOlayi } from './useSohbetAkisi';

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

const MODELLER: ModelListesi = {
  opencode: null,
  modeller: [
    {
      id: 'gpt-6-luna',
      ad: 'GPT-6-Luna',
      aile: 'luna',
      effortlar: ['low', 'medium', 'high'],
      aciklama: 'Fast',
    },
    {
      id: 'gpt-6.2-sol',
      ad: 'GPT-6.2-Sol',
      aile: 'sol',
      effortlar: ['low', 'medium', 'high', 'xhigh', 'max'],
      aciklama: 'Balanced',
    },
    {
      id: 'gpt-6.2-astra',
      ad: 'GPT-6.2-Astra',
      aile: 'astra',
      effortlar: ['low', 'medium', 'high', 'xhigh', 'max'],
      aciklama: 'Deep',
    },
  ],
  varsayilan: { model: 'gpt-6.2-sol', effort: 'medium' },
};

const MODELLER_OPENCODE: ModelListesi = {
  ...MODELLER,
  opencode: {
    bagli: true,
    modeller: [
      {
        id: 'opencode-go/muse-spark-1.3-contributor',
        ad: 'Muse Spark 1.3 Contributor',
        effortlar: ['minimal', 'low', 'medium', 'high', 'xhigh'],
      },
      {
        id: 'opencode-go/step-5',
        ad: 'Step 5',
        effortlar: [],
      },
    ],
    varsayilan: {
      model: 'opencode-go/muse-spark-1.3-contributor',
      effort: 'xhigh',
    },
  },
};

const OPENCODE_SOHBETI: Sohbet = {
  id: 21,
  proje_id: 'osmanli-tarihi',
  ad: 'OpenCode incelemesi',
  harness: 'opencode',
  harness_thread_id: 'oc_1',
  son_etkinlik: 1700000000,
  model: 'opencode-go/muse-spark-1.3-contributor',
  effort: 'xhigh',
  baglam_yuzde: null, harita: null, ozel: null
};

const PROJE: Proje = {
  id: 'osmanli-tarihi',
  ad: 'Osmanlı Tarihi II',
  tur: 'ders',
  arsivli: false,
  olusturuldu: 1700000000,
  guncellendi: 1700000000,
};

const PROJE_SOHBETI: Sohbet = {
  id: 7,
  proje_id: 'osmanli-tarihi',
  ad: 'Tımar soruları',
  harness: 'codex',
  harness_thread_id: 'thr_123',
  son_etkinlik: 1700000000,
  model: null,
  effort: null,
  baglam_yuzde: 42, harita: null, ozel: null
};

const GENEL_SOHBET: Sohbet = {
  id: 12,
  proje_id: null,
  ad: 'Tez konusu tartışması',
  harness: 'codex',
  harness_thread_id: null,
  son_etkinlik: 1700000000,
  model: 'gpt-6.2-sol',
  effort: 'high',
  baglam_yuzde: null, harita: null, ozel: null
};

const ORNEK_MESAJ: Mesaj = {
  id: 1,
  sohbet_id: 7,
  rol: 'kullanici',
  icerik: 'Tımar nedir?',
  ek_veriler: {},
  zaman: 1700000010,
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
        <Route path="/sohbetler" element={<div>Genel sohbetler</div>} />
        <Route path="/projeler/:id" element={<div>Proje sayfası</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Model seçici, model değişim uyarısı, bağlam ve kota paneli', () => {
  beforeEach(() => {
    TaklitWebSocket.ornekler = [];
    vi.stubGlobal('WebSocket', TaklitWebSocket);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('seçici menüsünde modelleri ve effortları işaretli gösterir, mesajsız sohbette model değişimini uyarısız kaydeder', async () => {
    const kullanici = userEvent.setup();
    const guncellemeler: Array<Record<string, unknown>> = [];
    let aktifSohbet: Sohbet = { ...PROJE_SOHBETI };

    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url === '/api/sohbetler/7' && (!init?.method || init.method === 'GET')) {
          return Promise.resolve(jsonYanit(aktifSohbet));
        }
        if (url === '/api/sohbetler/7' && init?.method === 'PATCH') {
          const govde = JSON.parse(String(init.body)) as { model?: string; effort?: string };
          guncellemeler.push(govde);
          aktifSohbet = {
            ...aktifSohbet,
            model: govde.model ?? aktifSohbet.model,
            effort: govde.effort ?? aktifSohbet.effort,
          };
          return Promise.resolve(jsonYanit(aktifSohbet));
        }
        if (url === '/api/projeler/osmanli-tarihi') return Promise.resolve(jsonYanit(PROJE));
        if (url === '/api/beyin/modeller') return Promise.resolve(jsonYanit(MODELLER));
        if (url === '/api/beyin/durum') {
          return Promise.resolve(
            jsonYanit({
              harness: 'codex',
              bagli: true,
              kota: {
                bes_saatlik: { kalan_yuzde: 70, sifirlanma_zamani: null },
                haftalik: { kalan_yuzde: 90, sifirlanma_zamani: null },
              },
            } satisfies BeyinDurumu),
          );
        }
        if (url === '/api/sohbetler/7/mesajlar?limit=30') {
          return Promise.resolve(jsonYanit({ mesajlar: [], sonraki_once: null }));
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    sohbetiCiz();

    // sohbet.model/effort null iken varsayılan gösterilir
    const seciciDugme = await screen.findByRole('button', {
      name: 'Model ve effort seçimi: GPT-6.2-Sol · medium',
    });
    expect(seciciDugme).toHaveTextContent('GPT-6.2-Sol · medium');

    await kullanici.click(seciciDugme);

    const solSecenek = screen.getByRole('menuitemradio', { name: 'GPT-6.2-Sol' });
    const astraSecenek = screen.getByRole('menuitemradio', { name: 'GPT-6.2-Astra' });
    const mediumSecenek = screen.getByRole('menuitemradio', { name: 'medium' });
    expect(solSecenek).toHaveAttribute('aria-checked', 'true');
    expect(astraSecenek).toHaveAttribute('aria-checked', 'false');
    expect(mediumSecenek).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('menuitemradio', { name: 'xhigh' })).toBeInTheDocument();

    // Mesajsız sohbette model değişimi uyarısız kaydedilir
    await kullanici.click(astraSecenek);
    expect(screen.queryByRole('dialog', { name: 'Model değiştirilsin mi?' })).not.toBeInTheDocument();

    await waitFor(() => {
      expect(guncellemeler).toEqual([{ model: 'gpt-6.2-astra', effort: 'medium' }]);
    });
    expect(
      screen.getByRole('button', { name: 'Model ve effort seçimi: GPT-6.2-Astra · medium' }),
    ).toBeInTheDocument();
  });

  it('mesaj varken model değişiminde uyarı diyaloğu gösterir; effort değişiminde uyarı çıkmaz', async () => {
    const kullanici = userEvent.setup();
    const guncellemeler: Array<Record<string, unknown>> = [];
    let aktifSohbet: Sohbet = { ...PROJE_SOHBETI };

    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url === '/api/sohbetler/7' && (!init?.method || init.method === 'GET')) {
          return Promise.resolve(jsonYanit(aktifSohbet));
        }
        if (url === '/api/sohbetler/7' && init?.method === 'PATCH') {
          const govde = JSON.parse(String(init.body)) as { model?: string; effort?: string };
          guncellemeler.push(govde);
          aktifSohbet = {
            ...aktifSohbet,
            model: govde.model ?? aktifSohbet.model,
            effort: govde.effort ?? aktifSohbet.effort,
          };
          return Promise.resolve(jsonYanit(aktifSohbet));
        }
        if (url === '/api/projeler/osmanli-tarihi') return Promise.resolve(jsonYanit(PROJE));
        if (url === '/api/beyin/modeller') return Promise.resolve(jsonYanit(MODELLER));
        if (url === '/api/beyin/durum') {
          return Promise.resolve(
            jsonYanit({
              harness: 'codex',
              bagli: true,
              kota: { bes_saatlik: null, haftalik: null },
            }),
          );
        }
        if (url === '/api/sohbetler/7/mesajlar?limit=30') {
          return Promise.resolve(jsonYanit({ mesajlar: [ORNEK_MESAJ], sonraki_once: null }));
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    sohbetiCiz();
    await screen.findByText('Tımar nedir?');

    // Effort değişimi uyarısız
    await kullanici.click(
      screen.getByRole('button', { name: 'Model ve effort seçimi: GPT-6.2-Sol · medium' }),
    );
    await kullanici.click(screen.getByRole('menuitemradio', { name: 'high' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(guncellemeler).toEqual([{ model: 'gpt-6.2-sol', effort: 'high' }]);
    });

    // Model değişimi -> uyarı diyaloğu çıkar, Vazgeç hiçbir şey yapmaz
    await kullanici.click(
      screen.getByRole('button', { name: 'Model ve effort seçimi: GPT-6.2-Sol · high' }),
    );
    await kullanici.click(screen.getByRole('menuitemradio', { name: 'GPT-6.2-Astra' }));

    const diyalog = screen.getByRole('dialog', { name: 'Model değiştirilsin mi?' });
    expect(diyalog).toHaveTextContent(
      'Sohbetin ortasında model değiştirmek kotadan daha çok yer: yeni model bu sohbetteki her şeyi baştan okumak zorunda kalır. Gerçekten gerekmiyorsa, aynı projede istediğin modelle yeni bir sohbet açmak daha iyi.',
    );

    await kullanici.click(screen.getByRole('button', { name: 'Vazgeç' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(guncellemeler).toHaveLength(1);

    // Tekrar seç -> "Yine de değiştir" kaydeder
    await kullanici.click(
      screen.getByRole('button', { name: 'Model ve effort seçimi: GPT-6.2-Sol · high' }),
    );
    await kullanici.click(screen.getByRole('menuitemradio', { name: 'GPT-6.2-Astra' }));
    await kullanici.click(screen.getByRole('button', { name: 'Yine de değiştir' }));

    await waitFor(() => {
      expect(guncellemeler).toEqual([
        { model: 'gpt-6.2-sol', effort: 'high' },
        { model: 'gpt-6.2-astra', effort: 'high' },
      ]);
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('"Yeni sohbet aç" proje sohbetinde aynı projede, genel sohbette genel olarak yeni sohbet açıp ona gider', async () => {
    const kullanici = userEvent.setup();
    const olusturmaIstekleri: Array<{ url: string; govde: unknown }> = [];

    const yeniProjeSohbeti: Sohbet = {
      id: 99,
      proje_id: 'osmanli-tarihi',
      ad: 'Yeni sohbet',
      harness: 'codex',
      harness_thread_id: null,
      son_etkinlik: 1700001000,
      model: 'gpt-6-luna',
      effort: 'medium',
      baglam_yuzde: null, harita: null, ozel: null
    };
    const yeniGenelSohbet: Sohbet = {
      id: 100,
      proje_id: null,
      ad: 'Yeni sohbet',
      harness: 'codex',
      harness_thread_id: null,
      son_etkinlik: 1700002000,
      model: 'gpt-6.2-astra',
      effort: 'high',
      baglam_yuzde: null, harita: null, ozel: null
    };

    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url === '/api/sohbetler/7') return Promise.resolve(jsonYanit(PROJE_SOHBETI));
        if (url === '/api/sohbetler/99') return Promise.resolve(jsonYanit(yeniProjeSohbeti));
        if (url === '/api/sohbetler/12') return Promise.resolve(jsonYanit(GENEL_SOHBET));
        if (url === '/api/sohbetler/100') return Promise.resolve(jsonYanit(yeniGenelSohbet));
        if (url === '/api/projeler/osmanli-tarihi') return Promise.resolve(jsonYanit(PROJE));
        if (url === '/api/beyin/modeller') return Promise.resolve(jsonYanit(MODELLER));
        if (url === '/api/beyin/durum') {
          return Promise.resolve(
            jsonYanit({ harness: 'codex', bagli: true, kota: { bes_saatlik: null, haftalik: null } }),
          );
        }
        if (url === '/api/sohbetler/7/mesajlar?limit=30') {
          return Promise.resolve(jsonYanit({ mesajlar: [ORNEK_MESAJ], sonraki_once: null }));
        }
        if (url === '/api/sohbetler/12/mesajlar?limit=30') {
          return Promise.resolve(
            jsonYanit({ mesajlar: [{ ...ORNEK_MESAJ, sohbet_id: 12 }], sonraki_once: null }),
          );
        }
        if (url === '/api/sohbetler/99/mesajlar?limit=30' || url === '/api/sohbetler/100/mesajlar?limit=30') {
          return Promise.resolve(jsonYanit({ mesajlar: [], sonraki_once: null }));
        }
        if (url === '/api/projeler/osmanli-tarihi/sohbetler' && init?.method === 'POST') {
          olusturmaIstekleri.push({ url, govde: JSON.parse(String(init.body)) });
          return Promise.resolve(jsonYanit(yeniProjeSohbeti, 201));
        }
        if (url === '/api/sohbetler' && init?.method === 'POST') {
          olusturmaIstekleri.push({ url, govde: JSON.parse(String(init.body)) });
          return Promise.resolve(jsonYanit(yeniGenelSohbet, 201));
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    const { unmount } = sohbetiCiz('/sohbet/7');
    await screen.findByText('Tımar nedir?');

    await kullanici.click(
      screen.getByRole('button', { name: 'Model ve effort seçimi: GPT-6.2-Sol · medium' }),
    );
    await kullanici.click(screen.getByRole('menuitemradio', { name: 'GPT-6-Luna' }));
    await kullanici.click(screen.getByRole('button', { name: 'Yeni sohbet aç' }));

    expect(
      await screen.findByRole('button', { name: 'Model ve effort seçimi: GPT-6-Luna · medium' }),
    ).toBeInTheDocument();
    expect(olusturmaIstekleri[0]).toEqual({
      url: '/api/projeler/osmanli-tarihi/sohbetler',
      govde: { ad: 'Yeni sohbet', harness: 'codex', model: 'gpt-6-luna', effort: 'medium' },
    });

    unmount();

    // Genel sohbet: başlıkta "Genel sohbet" ve /sohbetler bağlantısı, yeni sohbet genel açılır
    sohbetiCiz('/sohbet/12');
    expect(await screen.findByText('Tez konusu tartışması')).toBeInTheDocument();
    const genelLinkler = screen.getAllByRole('link', { name: /Genel sohbet|Sohbetlere dön/ });
    expect(genelLinkler[0]).toHaveAttribute('href', '/sohbetler');
    expect(screen.getAllByText('Genel sohbet').length).toBeGreaterThan(0);

    await kullanici.click(
      screen.getByRole('button', { name: 'Model ve effort seçimi: GPT-6.2-Sol · high' }),
    );
    await kullanici.click(screen.getByRole('menuitemradio', { name: 'GPT-6.2-Astra' }));
    await kullanici.click(screen.getByRole('button', { name: 'Yeni sohbet aç' }));

    expect(
      await screen.findByRole('button', { name: 'Model ve effort seçimi: GPT-6.2-Astra · high' }),
    ).toBeInTheDocument();
    expect(olusturmaIstekleri[1]).toEqual({
      url: '/api/sohbetler',
      govde: { ad: 'Yeni sohbet', harness: 'codex', model: 'gpt-6.2-astra', effort: 'high' },
    });
  });

  it('bağlam olayı ile yüzdeyi günceller, %80 üstünde ipucu gösterir ve kota panelini açar', async () => {
    const kullanici = userEvent.setup();
    const simdi = new Date();
    const bugunYenilenme = Math.floor(
      new Date(simdi.getFullYear(), simdi.getMonth(), simdi.getDate(), 14, 30, 0).getTime() / 1000,
    );
    const gelecek = new Date(simdi.getFullYear(), simdi.getMonth(), simdi.getDate() + 3, 14, 30, 0);
    const haftalikYenilenme = Math.floor(gelecek.getTime() / 1000);

    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/sohbetler/7') return Promise.resolve(jsonYanit(PROJE_SOHBETI));
        if (url === '/api/projeler/osmanli-tarihi') return Promise.resolve(jsonYanit(PROJE));
        if (url === '/api/beyin/modeller') return Promise.resolve(jsonYanit(MODELLER));
        if (url === '/api/beyin/durum') {
          return Promise.resolve(
            jsonYanit({
              harness: 'codex',
              bagli: true,
              kota: {
                bes_saatlik: { kalan_yuzde: 18, sifirlanma_zamani: bugunYenilenme },
                haftalik: { kalan_yuzde: 85, sifirlanma_zamani: haftalikYenilenme },
              },
            } satisfies BeyinDurumu),
          );
        }
        if (url === '/api/sohbetler/7/mesajlar?limit=30') {
          return Promise.resolve(jsonYanit({ mesajlar: [], sonraki_once: null }));
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    sohbetiCiz();

    // Başlangıç bağlam yüzdesi sohbet.baglam_yuzde'den gelir
    expect(await screen.findByText('bağlam %42')).toBeInTheDocument();

    // Akıştan bağlam olayı gelince güncellenir (%80 üstünde uyarı + ipucu)
    const ws = TaklitWebSocket.ornekler[0];
    act(() => {
      ws.ac();
      ws.olayGonder({ tur: 'baglam', yuzde: 86 });
    });

    const baglamDugme = screen.getByRole('button', {
      name: /Bağlam doluluğu yüzde 86\. Sohbet uzadı; yeni sohbet açmak cevapları hızlandırır\./,
    });
    expect(baglamDugme).toHaveTextContent('bağlam %86');
    await kullanici.click(baglamDugme);
    expect(
      screen.getByText('Sohbet uzadı; yeni sohbet açmak cevapları hızlandırır.'),
    ).toBeInTheDocument();

    // Kota halkasına dokununca 5 saatlik ve Haftalık paneli açılır
    const kotaDugme = screen.getByRole('button', { name: 'Kota durumu: yüzde 18 kaldı' });
    await kullanici.click(kotaDugme);

    const panel = screen.getByRole('dialog', { name: 'Kota ayrıntıları' });
    expect(panel).toHaveTextContent('ChatGPT kotası');
    expect(panel).toHaveTextContent('5 saatlik');
    expect(panel).toHaveTextContent('%18');
    expect(panel).toHaveTextContent('Yenilenme: bugün 14:30');
    expect(panel).toHaveTextContent('Haftalık');
    expect(panel).toHaveTextContent('%85');
    expect(panel).toHaveTextContent(/Yenilenme: \d{1,2} .+ 14:30/);
  });

  it('OpenCode sekmesi, açılış sekmesi, effortsuz model ve etiketleri doğru gösterir', async () => {
    const kullanici = userEvent.setup();
    const guncellemeler: Array<Record<string, unknown>> = [];
    let aktifSohbet: Sohbet = { ...OPENCODE_SOHBETI };

    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url === '/api/sohbetler/21' && (!init?.method || init.method === 'GET')) {
          return Promise.resolve(jsonYanit(aktifSohbet));
        }
        if (url === '/api/sohbetler/21' && init?.method === 'PATCH') {
          const govde = JSON.parse(String(init.body)) as {
            harness?: 'codex' | 'opencode';
            model?: string | null;
            effort?: string | null;
          };
          guncellemeler.push(govde);
          aktifSohbet = {
            ...aktifSohbet,
            harness: govde.harness ?? aktifSohbet.harness,
            model: govde.model !== undefined ? govde.model : aktifSohbet.model,
            effort: govde.effort !== undefined ? govde.effort : aktifSohbet.effort,
          };
          return Promise.resolve(jsonYanit(aktifSohbet));
        }
        if (url === '/api/projeler/osmanli-tarihi') return Promise.resolve(jsonYanit(PROJE));
        if (url === '/api/beyin/modeller') return Promise.resolve(jsonYanit(MODELLER_OPENCODE));
        if (url === '/api/beyin/durum') {
          return Promise.resolve(
            jsonYanit({
              harness: 'codex',
              bagli: true,
              kota: { bes_saatlik: { kalan_yuzde: 60, sifirlanma_zamani: null }, haftalik: null },
              yedek: {
                harness: 'opencode',
                bagli: true,
                kota: { bes_saatlik: { kalan_yuzde: 88, sifirlanma_zamani: null }, haftalik: null },
              },
            } satisfies BeyinDurumu),
          );
        }
        if (url === '/api/sohbetler/21/mesajlar?limit=30') {
          return Promise.resolve(jsonYanit({ mesajlar: [], sonraki_once: null }));
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    sohbetiCiz('/sohbet/21');

    const secici = await screen.findByRole('button', {
      name: 'Model ve effort seçimi: OpenCode · Muse Spark 1.3 Contributor · xhigh',
    });
    expect(secici).toHaveTextContent('OpenCode · Muse Spark 1.3 Contributor · xhigh');

    // Açılışta OpenCode sekmesi seçili gelir
    await kullanici.click(secici);
    expect(screen.getByRole('tab', { name: 'OpenCode' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'ChatGPT' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('menuitemradio', { name: 'xhigh' })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    // Effortsuz model seçilince effort: null gönderilir ve etikette effort olmaz
    await kullanici.click(screen.getByRole('menuitemradio', { name: 'Step 5' }));
    await waitFor(() => {
      expect(guncellemeler).toEqual([{ model: 'opencode-go/step-5', effort: null }]);
    });

    const yeniSecici = screen.getByRole('button', {
      name: 'Model ve effort seçimi: OpenCode · Step 5',
    });
    expect(yeniSecici).toHaveTextContent('OpenCode · Step 5');

    // Effortsuz modelde Effort satırı gizlidir
    await kullanici.click(yeniSecici);
    expect(screen.queryByText('Effort')).not.toBeInTheDocument();
  });

  it('opencode null ise OpenCode sekmesini göstermez; bagli:false ise listeyi pasif ve uyarılı gösterir', async () => {
    const kullanici = userEvent.setup();
    const guncellemeler: unknown[] = [];

    const bagliDegilModeller: ModelListesi = {
      ...MODELLER,
      opencode: {
        ...MODELLER_OPENCODE.opencode!,
        bagli: false,
      },
    };

    let aktifListe: ModelListesi = MODELLER;

    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url === '/api/sohbetler/7' && (!init?.method || init.method === 'GET')) {
          return Promise.resolve(jsonYanit(PROJE_SOHBETI));
        }
        if (url === '/api/sohbetler/7' && init?.method === 'PATCH') {
          guncellemeler.push(JSON.parse(String(init.body)));
          return Promise.resolve(jsonYanit(PROJE_SOHBETI));
        }
        if (url === '/api/projeler/osmanli-tarihi') return Promise.resolve(jsonYanit(PROJE));
        if (url === '/api/beyin/modeller') return Promise.resolve(jsonYanit(aktifListe));
        if (url === '/api/beyin/durum') {
          return Promise.resolve(
            jsonYanit({
              harness: 'codex',
              bagli: true,
              kota: { bes_saatlik: null, haftalik: null },
            } satisfies BeyinDurumu),
          );
        }
        if (url === '/api/sohbetler/7/mesajlar?limit=30') {
          return Promise.resolve(jsonYanit({ mesajlar: [], sonraki_once: null }));
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    // 1) opencode: null -> OpenCode sekmesi yok
    const { unmount } = sohbetiCiz('/sohbet/7');
    await kullanici.click(
      await screen.findByRole('button', {
        name: 'Model ve effort seçimi: GPT-6.2-Sol · medium',
      }),
    );
    expect(screen.queryByRole('tab', { name: 'OpenCode' })).not.toBeInTheDocument();
    unmount();

    // 2) opencode.bagli: false -> sekme var ama uyarı + pasif liste
    aktifListe = bagliDegilModeller;
    sohbetiCiz('/sohbet/7');
    await kullanici.click(
      await screen.findByRole('button', {
        name: 'Model ve effort seçimi: GPT-6.2-Sol · medium',
      }),
    );
    expect(screen.getByRole('tab', { name: 'ChatGPT' })).toHaveAttribute('aria-selected', 'true');
    await kullanici.click(screen.getByRole('tab', { name: 'OpenCode' }));

    expect(screen.getByText('OpenCode şu an bağlı değil.')).toBeInTheDocument();
    const museSecenek = screen.getByRole('menuitemradio', { name: 'Muse Spark 1.3 Contributor' });
    expect(museSecenek).toBeDisabled();
    await kullanici.click(museSecenek);
    expect(guncellemeler).toHaveLength(0);
  });

  it('mesajlı sohbette bağlantı değişimi uyarısının üç yolunu (Vazgeç, Yine de değiştir, Yeni sohbet aç) çalıştırır', async () => {
    const kullanici = userEvent.setup();
    const guncellemeler: Array<Record<string, unknown>> = [];
    const olusturmalar: Array<{ url: string; govde: unknown }> = [];
    let aktifSohbet: Sohbet = { ...PROJE_SOHBETI };

    const yeniOpencodeProjeSohbeti: Sohbet = {
      id: 201,
      proje_id: 'osmanli-tarihi',
      ad: 'Yeni sohbet',
      harness: 'opencode',
      harness_thread_id: null,
      son_etkinlik: 1700001000,
      model: 'opencode-go/muse-spark-1.3-contributor',
      effort: 'xhigh',
      baglam_yuzde: null, harita: null, ozel: null
    };

    const yeniOpencodeGenelSohbet: Sohbet = {
      id: 202,
      proje_id: null,
      ad: 'Yeni sohbet',
      harness: 'opencode',
      harness_thread_id: null,
      son_etkinlik: 1700002000,
      model: 'opencode-go/step-5',
      effort: null,
      baglam_yuzde: null, harita: null, ozel: null
    };

    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url === '/api/sohbetler/7' && (!init?.method || init.method === 'GET')) {
          return Promise.resolve(jsonYanit(aktifSohbet));
        }
        if (url === '/api/sohbetler/7' && init?.method === 'PATCH') {
          const govde = JSON.parse(String(init.body)) as {
            harness?: 'codex' | 'opencode';
            model?: string | null;
            effort?: string | null;
          };
          guncellemeler.push(govde);
          aktifSohbet = {
            ...aktifSohbet,
            harness: govde.harness ?? aktifSohbet.harness,
            model: govde.model !== undefined ? govde.model : aktifSohbet.model,
            effort: govde.effort !== undefined ? govde.effort : aktifSohbet.effort,
          };
          return Promise.resolve(jsonYanit(aktifSohbet));
        }
        if (url === '/api/sohbetler/12') return Promise.resolve(jsonYanit(GENEL_SOHBET));
        if (url === '/api/sohbetler/201') return Promise.resolve(jsonYanit(yeniOpencodeProjeSohbeti));
        if (url === '/api/sohbetler/202') return Promise.resolve(jsonYanit(yeniOpencodeGenelSohbet));
        if (url === '/api/projeler/osmanli-tarihi') return Promise.resolve(jsonYanit(PROJE));
        if (url === '/api/beyin/modeller') return Promise.resolve(jsonYanit(MODELLER_OPENCODE));
        if (url === '/api/beyin/durum') {
          return Promise.resolve(
            jsonYanit({
              harness: 'codex',
              bagli: true,
              kota: { bes_saatlik: null, haftalik: null },
            } satisfies BeyinDurumu),
          );
        }
        if (url === '/api/sohbetler/7/mesajlar?limit=30') {
          return Promise.resolve(jsonYanit({ mesajlar: [ORNEK_MESAJ], sonraki_once: null }));
        }
        if (url === '/api/sohbetler/12/mesajlar?limit=30') {
          return Promise.resolve(
            jsonYanit({ mesajlar: [{ ...ORNEK_MESAJ, sohbet_id: 12 }], sonraki_once: null }),
          );
        }
        if (
          url === '/api/sohbetler/201/mesajlar?limit=30' ||
          url === '/api/sohbetler/202/mesajlar?limit=30'
        ) {
          return Promise.resolve(jsonYanit({ mesajlar: [], sonraki_once: null }));
        }
        if (url === '/api/projeler/osmanli-tarihi/sohbetler' && init?.method === 'POST') {
          olusturmalar.push({ url, govde: JSON.parse(String(init.body)) });
          return Promise.resolve(jsonYanit(yeniOpencodeProjeSohbeti, 201));
        }
        if (url === '/api/sohbetler' && init?.method === 'POST') {
          olusturmalar.push({ url, govde: JSON.parse(String(init.body)) });
          return Promise.resolve(jsonYanit(yeniOpencodeGenelSohbet, 201));
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    const { unmount } = sohbetiCiz('/sohbet/7');
    await screen.findByText('Tımar nedir?');

    // 1) Vazgeç
    await kullanici.click(
      screen.getByRole('button', { name: 'Model ve effort seçimi: GPT-6.2-Sol · medium' }),
    );
    await kullanici.click(screen.getByRole('tab', { name: 'OpenCode' }));
    await kullanici.click(screen.getByRole('menuitemradio', { name: 'Muse Spark 1.3 Contributor' }));

    const diyalog = screen.getByRole('dialog', { name: 'Bağlantı değiştirilsin mi?' });
    expect(diyalog).toHaveTextContent(
      "OpenCode'a geçince bu sohbetin önceki kısmı yeni modele özet olarak aktarılır; ayrıntıların bir kısmı kaybolabilir. Aynı projede OpenCode ile yeni bir sohbet açmak daha temiz olur.",
    );
    await kullanici.click(screen.getByRole('button', { name: 'Vazgeç' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(guncellemeler).toHaveLength(0);

    // 2) Yine de değiştir -> PATCH { harness, model, effort }
    await kullanici.click(
      screen.getByRole('button', { name: 'Model ve effort seçimi: GPT-6.2-Sol · medium' }),
    );
    await kullanici.click(screen.getByRole('tab', { name: 'OpenCode' }));
    await kullanici.click(screen.getByRole('menuitemradio', { name: 'Muse Spark 1.3 Contributor' }));
    await kullanici.click(screen.getByRole('button', { name: 'Yine de değiştir' }));

    await waitFor(() => {
      expect(guncellemeler).toEqual([
        {
          harness: 'opencode',
          model: 'opencode-go/muse-spark-1.3-contributor',
          effort: 'xhigh',
        },
      ]);
    });

    // Ters yön (OpenCode -> ChatGPT) metinde ChatGPT gösterir
    await kullanici.click(
      screen.getByRole('button', {
        name: 'Model ve effort seçimi: OpenCode · Muse Spark 1.3 Contributor · xhigh',
      }),
    );
    await kullanici.click(screen.getByRole('tab', { name: 'ChatGPT' }));
    await kullanici.click(screen.getByRole('menuitemradio', { name: 'GPT-6.2-Sol' }));
    const donusDiyalog = screen.getByRole('dialog', { name: 'Bağlantı değiştirilsin mi?' });
    expect(donusDiyalog).toHaveTextContent("ChatGPT'ye geçince");
    await kullanici.click(screen.getByRole('button', { name: 'Vazgeç' }));

    unmount();

    // 3a) Yeni sohbet aç (proje sohbeti)
    aktifSohbet = { ...PROJE_SOHBETI };
    const { unmount: unmount2 } = sohbetiCiz('/sohbet/7');
    await screen.findByText('Tımar nedir?');
    await kullanici.click(
      screen.getByRole('button', { name: 'Model ve effort seçimi: GPT-6.2-Sol · medium' }),
    );
    await kullanici.click(screen.getByRole('tab', { name: 'OpenCode' }));
    await kullanici.click(screen.getByRole('menuitemradio', { name: 'Muse Spark 1.3 Contributor' }));
    await kullanici.click(screen.getByRole('button', { name: 'Yeni sohbet aç' }));

    expect(
      await screen.findByRole('button', {
        name: 'Model ve effort seçimi: OpenCode · Muse Spark 1.3 Contributor · xhigh',
      }),
    ).toBeInTheDocument();
    expect(olusturmalar[0]).toEqual({
      url: '/api/projeler/osmanli-tarihi/sohbetler',
      govde: {
        ad: 'Yeni sohbet',
        harness: 'opencode',
        model: 'opencode-go/muse-spark-1.3-contributor',
        effort: 'xhigh',
      },
    });
    unmount2();

    // 3b) Yeni sohbet aç (genel sohbet + effortsuz model)
    sohbetiCiz('/sohbet/12');
    await screen.findByText('Tımar nedir?');
    await kullanici.click(
      screen.getByRole('button', { name: 'Model ve effort seçimi: GPT-6.2-Sol · high' }),
    );
    await kullanici.click(screen.getByRole('tab', { name: 'OpenCode' }));
    await kullanici.click(screen.getByRole('menuitemradio', { name: 'Step 5' }));
    await kullanici.click(screen.getByRole('button', { name: 'Yeni sohbet aç' }));

    expect(
      await screen.findByRole('button', { name: 'Model ve effort seçimi: OpenCode · Step 5' }),
    ).toBeInTheDocument();
    expect(olusturmalar[1]).toEqual({
      url: '/api/sohbetler',
      govde: {
        ad: 'Yeni sohbet',
        harness: 'opencode',
        model: 'opencode-go/step-5',
        effort: null,
      },
    });
  });

  it('kota halkasını sohbetin bağlantısına göre gösterir, kota bilinmiyorsa gizler', async () => {
    const kullanici = userEvent.setup();
    let beyinDurumu: BeyinDurumu = {
      harness: 'codex',
      bagli: true,
      kota: {
        bes_saatlik: { kalan_yuzde: 24, sifirlanma_zamani: null },
        haftalik: { kalan_yuzde: 70, sifirlanma_zamani: null },
      },
      yedek: {
        harness: 'opencode',
        bagli: true,
        kota: {
          bes_saatlik: { kalan_yuzde: 91, sifirlanma_zamani: null },
          haftalik: { kalan_yuzde: 95, sifirlanma_zamani: null },
        },
      },
    };

    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/sohbetler/21') return Promise.resolve(jsonYanit(OPENCODE_SOHBETI));
        if (url === '/api/projeler/osmanli-tarihi') return Promise.resolve(jsonYanit(PROJE));
        if (url === '/api/beyin/modeller') return Promise.resolve(jsonYanit(MODELLER_OPENCODE));
        if (url === '/api/beyin/durum') return Promise.resolve(jsonYanit(beyinDurumu));
        if (url === '/api/sohbetler/21/mesajlar?limit=30') {
          return Promise.resolve(jsonYanit({ mesajlar: [], sonraki_once: null }));
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    // OpenCode sohbeti yedek.kota'yı ve "OpenCode kotası" başlığını gösterir
    const { unmount } = sohbetiCiz('/sohbet/21');
    const kotaDugme = await screen.findByRole('button', { name: 'Kota durumu: yüzde 91 kaldı' });
    await kullanici.click(kotaDugme);
    const panel = screen.getByRole('dialog', { name: 'Kota ayrıntıları' });
    expect(panel).toHaveTextContent('OpenCode kotası');
    expect(panel).toHaveTextContent('%91');
    unmount();

    // OpenCode kotası bilinmiyorsa halka gizli
    beyinDurumu = {
      ...beyinDurumu,
      yedek: {
        harness: 'opencode',
        bagli: true,
        kota: { bes_saatlik: null, haftalik: null },
      },
    };
    sohbetiCiz('/sohbet/21');
    await screen.findByRole('button', {
      name: 'Model ve effort seçimi: OpenCode · Muse Spark 1.3 Contributor · xhigh',
    });
    expect(screen.queryByRole('button', { name: /Kota durumu:/ })).not.toBeInTheDocument();
  });

  it('kota_doldu olayında iki düğmeli ve tek düğmeli bandı gösterir, OpenCode ile yeni sohbet açar', async () => {
    const kullanici = userEvent.setup();
    const simdi = new Date();
    const bugun1430 = Math.floor(
      new Date(simdi.getFullYear(), simdi.getMonth(), simdi.getDate(), 14, 30, 0).getTime() / 1000,
    );
    const olusturmalar: Array<{ url: string; govde: unknown }> = [];
    let aktifListe: ModelListesi = MODELLER_OPENCODE;

    const yeniOpencodeSohbet: Sohbet = {
      id: 301,
      proje_id: 'osmanli-tarihi',
      ad: 'Yeni sohbet',
      harness: 'opencode',
      harness_thread_id: null,
      son_etkinlik: 1700003000,
      model: 'opencode-go/muse-spark-1.3-contributor',
      effort: 'xhigh',
      baglam_yuzde: null, harita: null, ozel: null
    };

    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url === '/api/sohbetler/7') return Promise.resolve(jsonYanit(PROJE_SOHBETI));
        if (url === '/api/sohbetler/301') return Promise.resolve(jsonYanit(yeniOpencodeSohbet));
        if (url === '/api/projeler/osmanli-tarihi') return Promise.resolve(jsonYanit(PROJE));
        if (url === '/api/beyin/modeller') return Promise.resolve(jsonYanit(aktifListe));
        if (url === '/api/beyin/durum') {
          return Promise.resolve(
            jsonYanit({
              harness: 'codex',
              bagli: true,
              kota: { bes_saatlik: { kalan_yuzde: 0, sifirlanma_zamani: bugun1430 }, haftalik: null },
            } satisfies BeyinDurumu),
          );
        }
        if (
          url === '/api/sohbetler/7/mesajlar?limit=30' ||
          url === '/api/sohbetler/301/mesajlar?limit=30'
        ) {
          return Promise.resolve(jsonYanit({ mesajlar: [], sonraki_once: null }));
        }
        if (url === '/api/projeler/osmanli-tarihi/sohbetler' && init?.method === 'POST') {
          olusturmalar.push({ url, govde: JSON.parse(String(init.body)) });
          return Promise.resolve(jsonYanit(yeniOpencodeSohbet, 201));
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    // 1) ChatGPT kotası doldu + OpenCode bağlı -> iki düğmeli bant
    const { unmount } = sohbetiCiz('/sohbet/7');
    await screen.findByRole('button', {
      name: 'Model ve effort seçimi: GPT-6.2-Sol · medium',
    });

    const ws1 = TaklitWebSocket.ornekler[0];
    act(() => {
      ws1.ac();
      ws1.olayGonder({ tur: 'kota_doldu', tur_id: 1, harness: 'codex', yenilenme: bugun1430 });
    });

    expect(
      screen.getByText("ChatGPT kotası doldu. Bugün 14:30'da yenilenecek."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'OpenCode ile yeni sohbet aç' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bekle' })).toBeInTheDocument();

    // Bekle bandı kapatır
    await kullanici.click(screen.getByRole('button', { name: 'Bekle' }));
    expect(
      screen.queryByText("ChatGPT kotası doldu. Bugün 14:30'da yenilenecek."),
    ).not.toBeInTheDocument();

    // Tekrar gelince "OpenCode ile yeni sohbet aç" varsayılan modelle yeni sohbet açar
    act(() => {
      ws1.olayGonder({ tur: 'kota_doldu', tur_id: 2, harness: 'codex', yenilenme: bugun1430 });
    });
    await kullanici.click(screen.getByRole('button', { name: 'OpenCode ile yeni sohbet aç' }));

    expect(
      await screen.findByRole('button', {
        name: 'Model ve effort seçimi: OpenCode · Muse Spark 1.3 Contributor · xhigh',
      }),
    ).toBeInTheDocument();
    expect(olusturmalar[0]).toEqual({
      url: '/api/projeler/osmanli-tarihi/sohbetler',
      govde: {
        ad: 'Yeni sohbet',
        harness: 'opencode',
        model: 'opencode-go/muse-spark-1.3-contributor',
        effort: 'xhigh',
      },
    });
    unmount();

    // 2) OpenCode yok (opencode: null) + yenilenme: null -> tek düğmeli bant ([Tamam])
    aktifListe = MODELLER;
    TaklitWebSocket.ornekler = [];
    sohbetiCiz('/sohbet/7');
    await screen.findByRole('button', {
      name: 'Model ve effort seçimi: GPT-6.2-Sol · medium',
    });

    const ws2 = TaklitWebSocket.ornekler[0];
    act(() => {
      ws2.ac();
      ws2.olayGonder({ tur: 'kota_doldu', tur_id: 3, harness: 'codex', yenilenme: null });
    });

    expect(screen.getByText('ChatGPT kotası doldu.')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'OpenCode ile yeni sohbet aç' }),
    ).not.toBeInTheDocument();
    await kullanici.click(screen.getByRole('button', { name: 'Tamam' }));
    expect(screen.queryByText('ChatGPT kotası doldu.')).not.toBeInTheDocument();
  });
});

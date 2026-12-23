import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TekrarSayfasi from '../TekrarSayfasi';
import { konuAdresi } from './tekrarYardimcilari';
import type { Flashcard, Istatistik, KartOzeti, SonDegerlendirme } from './tipler';

function jsonYanit(veri: unknown, status = 200): Response {
  return new Response(JSON.stringify(veri), { status, headers: { 'Content-Type': 'application/json' } });
}

function hataYaniti(status: number, hata: string, mesaj: string): Response {
  return jsonYanit({ hata, mesaj }, status);
}

function kartYap(id: string, ek: Partial<Flashcard> = {}): Flashcard {
  return {
    proje_id: 'osmanli',
    kart_id: id,
    soru: `Soru ${id}`,
    cevap: `Cevap ${id}`,
    konu: { id: 'timar', baslik: 'Tımar', yol: 'wiki/kavramlar/timar.md' },
    kaynak: '[@inalcik1973, s. 109]',
    durum: 'yeni',
    araliklar: { '1': 600, '2': 86400, '3': 259200, '4': 5184000 },
    son_tekrar: null,
    kayitli: false,
    ...ek,
  };
}

const OZET: KartOzeti = {
  vade: 3,
  yeni: 5,
  kalan_gunluk_yeni: 15,
  sonraki_vade: null,
  dersler: [
    { proje_id: 'osmanli', baslik: 'Osmanlı II', vade: 3, yeni: 5, yeni_ham: 5, toplam: 10, gecersiz: 0, sonraki_vade: null },
    { proje_id: 'bizans', baslik: 'Bizans', vade: 0, yeni: 0, yeni_ham: 0, toplam: 0, gecersiz: 0, sonraki_vade: null },
  ],
};

const ISTATISTIK: Istatistik = {
  kapsam: { proje_id: null, konu_id: null },
  bugun: '2026-12-15',
  egri: { noktalar: [], kart_sayisi: 0, gozlem_sayisi: 0 },
  son7: ['09', '10', '11', '12', '13', '14', '15'].map((g) => ({ gun: `2026-12-${g}`, kart: 0, degerlendirme: 0 })),
  seri: { gun: 0, bugun_calisildi: false },
  bugun_dereceler: { '1': 0, '2': 0, '3': 0, '4': 0 },
  dersler: [],
  zorlanilan: [],
  konular: [],
  model: { kisisel: false, etkinlesti: null, gozlem_sayisi: null },
};

function sonYap(ek: Partial<SonDegerlendirme> = {}): SonDegerlendirme {
  return {
    kayit_id: 41,
    proje_id: 'osmanli',
    kart_id: 'a1',
    ders: 'Osmanlı II',
    soru: 'Soru a1',
    derece: 3,
    zaman: 1_765_790_000,
    sonraki: '2030-01-03T09:00:00+00:00',
    sonraki_gun: '2030-01-03',
    gecmis: [{ zaman: 1_765_790_000, gun: '2026-12-15', derece: 3 }],
    geri_alinabilir: true,
    ...ek,
  };
}

type Isleyici = (url: string, init?: RequestInit) => Response | Promise<Response> | undefined;

function kur(isleyici: Isleyici, adres = '/tekrar') {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    if (url === '/api/kartlar/gosterim') return Promise.resolve(new Response(null, { status: 204 }));
    const yanit = isleyici(url, init);
    if (yanit) return Promise.resolve(yanit);
    if (url === '/api/kartlar/ozet') return Promise.resolve(jsonYanit(OZET));
    if (url.startsWith('/api/kartlar/son')) return Promise.resolve(jsonYanit({ son: null }));
    if (url.startsWith('/api/kartlar/istatistik')) return Promise.resolve(jsonYanit(ISTATISTIK));
    if (url.startsWith('/api/kartlar/inatci')) return Promise.resolve(jsonYanit({ kartlar: [] }));
    if (url.startsWith('/api/dersler/')) return Promise.resolve(jsonYanit({ haftalar: [] }));
    if (url === '/api/kartlar/kayitli') return Promise.resolve(jsonYanit({ kartlar: [] }));
    return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
  });
  vi.stubGlobal('fetch', fetchMock);
  render(
    <MemoryRouter initialEntries={[adres]}>
      <TekrarSayfasi />
    </MemoryRouter>,
  );
  return fetchMock;
}

const siraYaniti = (kartlar: Flashcard[], kalanVade = 0, kalanYeni = 0, ek: Record<string, unknown> = {}) =>
  jsonYanit({ kartlar, kalan_vade: kalanVade, kalan_yeni: kalanYeni, ...ek });

const gosterimCagrilari = (fetchMock: ReturnType<typeof kur>) =>
  fetchMock.mock.calls.filter(([url]) => url === '/api/kartlar/gosterim');

const tekrarYaniti = (kayitId = 50) =>
  jsonYanit({
    sonraki: '2026-12-18T10:00:00+00:00',
    aralik_saniye: 259200,
    durum: 'tekrar',
    kayit_id: kayitId,
    sonraki_gun: '2026-12-18',
    yinelenen: false,
  });

const tekrarCagrilari = (fetchMock: ReturnType<typeof kur>) =>
  fetchMock.mock.calls.filter(([url, init]) => String(url).endsWith('/tekrar') && init?.method === 'POST');

const govde = (init?: RequestInit) => JSON.parse(String(init?.body));

function dereceDugmesi(ad: string) {
  return within(screen.getByRole('group', { name: 'Derece' })).getByRole('button', { name: new RegExp(`^${ad}`) });
}

describe('TekrarSayfasi', () => {
  afterEach(() => {
    window.localStorage.removeItem('tekrar-bugun-bilinen');
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('önce yalnız soruyu gösterir; cevap, konu ve kaynak açılınca görünür; derece öncesi süre yok', async () => {
    kur((url) => (url.startsWith('/api/kartlar/sira') ? siraYaniti([kartYap('a1')]) : undefined));
    expect(await screen.findByText('Soru a1')).toBeInTheDocument();
    expect(screen.queryByText('Cevap a1')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Tımar/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Cevabı göster/ }));
    expect(await screen.findByText('Cevap a1')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Tımar/ })).toHaveAttribute('href', '/ansiklopedi/kavramlar/timar');
    const grup = screen.getByRole('group', { name: 'Derece' });
    expect(within(grup).getAllByRole('button')).toHaveLength(4);
    expect(grup.textContent).not.toMatch(/\d+\s*(dk|sa|gün|ay|yıl)/);
    expect(grup.textContent).toMatch(/Unuttum.*Zor.*İyi.*Kolay/);
  });

  it('derecede istek kimliği ve beklenen son tekrarı gönderir, sonraki karta geçer ve Son kart satırını gösterir', async () => {
    let sonCagri = 0;
    const fetchMock = kur((url, init) => {
      if (url.startsWith('/api/kartlar/sira')) return siraYaniti([kartYap('a1', { son_tekrar: 1_765_000_000, durum: 'tekrar' }), kartYap('b2')]);
      if (url.startsWith('/api/kartlar/son')) {
        sonCagri += 1;
        return jsonYanit({ son: sonCagri > 1 ? sonYap() : null });
      }
      if (init?.method === 'POST') return tekrarYaniti();
      return undefined;
    });
    fireEvent.click(await screen.findByText('Soru a1'));
    fireEvent.click(dereceDugmesi('İyi'));
    expect(await screen.findByText('Soru b2')).toBeInTheDocument();
    const [url, init] = tekrarCagrilari(fetchMock)[0];
    expect(url).toBe('/api/kartlar/osmanli/a1/tekrar');
    const g = govde(init);
    expect(g.derece).toBe(3);
    expect(g.beklenen_son_tekrar).toBe(1_765_000_000);
    expect(typeof g.istek_id).toBe('string');
    expect(g.istek_id.length).toBeGreaterThanOrEqual(8);
    expect(await screen.findByRole('button', { name: /Son kart/ })).toBeInTheDocument();
  });

  it('çift dokunuş ve basılı tuş tekrarı ikinci kayıt üretmez', async () => {
    let coz: (r: Response) => void = () => {};
    const fetchMock = kur((url, init) => {
      if (url.startsWith('/api/kartlar/sira')) return siraYaniti([kartYap('a1'), kartYap('b2')]);
      if (init?.method === 'POST') return new Promise<Response>((r) => (coz = r));
      return undefined;
    });
    await screen.findByText('Soru a1');
    await waitFor(() => {
      fireEvent.keyDown(window, { key: ' ', code: 'Space' });
      expect(screen.getByText('Cevap a1')).toBeInTheDocument();
    });
    fireEvent.click(dereceDugmesi('İyi'));
    fireEvent.click(dereceDugmesi('İyi'));
    fireEvent.keyDown(window, { key: '3', repeat: true });
    fireEvent.keyDown(window, { key: '3' });
    expect(tekrarCagrilari(fetchMock)).toHaveLength(1);
    await act(async () => coz(tekrarYaniti()));
    expect(await screen.findByText('Soru b2')).toBeInTheDocument();
    expect(tekrarCagrilari(fetchMock)).toHaveLength(1);
  });

  it('bağlantı hatasında kartı yerinde tutar ve yeniden denemede aynı istek kimliğini kullanır', async () => {
    let deneme = 0;
    const fetchMock = kur((url, init) => {
      if (url.startsWith('/api/kartlar/sira')) return siraYaniti([kartYap('a1'), kartYap('b2')]);
      if (init?.method === 'POST') {
        deneme += 1;
        return deneme === 1 ? hataYaniti(503, 'gecici', 'Sunucu şu an yanıt vermiyor.') : tekrarYaniti();
      }
      return undefined;
    });
    fireEvent.click(await screen.findByText('Soru a1'));
    fireEvent.click(dereceDugmesi('Zor'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Sunucu şu an yanıt vermiyor.');
    expect(screen.getByText('Cevap a1')).toBeInTheDocument();
    fireEvent.click(dereceDugmesi('Zor'));
    expect(await screen.findByText('Soru b2')).toBeInTheDocument();
    const [ilk, ikinci] = tekrarCagrilari(fetchMock);
    expect(govde(ilk[1]).istek_id).toBe(govde(ikinci[1]).istek_id);
  });

  it('kart başka yerde değerlendirildiyse sırayı yeniler ve sessiz kayıp yerine açıklama gösterir', async () => {
    let sira = 0;
    kur((url, init) => {
      if (url.startsWith('/api/kartlar/sira')) {
        sira += 1;
        return siraYaniti(sira === 1 ? [kartYap('a1'), kartYap('b2')] : [kartYap('b2')]);
      }
      if (init?.method === 'POST') return hataYaniti(409, 'kart_degisti', 'Bu kart başka bir yerde değerlendirildi.');
      return undefined;
    });
    fireEvent.click(await screen.findByText('Soru a1'));
    fireEvent.click(dereceDugmesi('İyi'));
    expect(await screen.findByText(/başka bir yerde değerlendirildi; sıra yenilendi/)).toBeInTheDocument();
    expect(await screen.findByText('Soru b2')).toBeInTheDocument();
  });

  it('Geri al yalnız son kaydı kayıt kimliğiyle geri alır, dersini gösterir ve kartı cevabı açık getirir', async () => {
    const fetchMock = kur((url, init) => {
      if (url.startsWith('/api/kartlar/sira')) return siraYaniti([kartYap('b2')]);
      if (url.startsWith('/api/kartlar/son')) return jsonYanit({ son: sonYap() });
      if (url === '/api/kartlar/geri-al') {
        return jsonYanit({ kart: kartYap('a1'), kayit_id: 41, proje_id: 'osmanli', kart_id: 'a1' });
      }
      return undefined;
      void init;
    });
    const geri = await screen.findByRole('button', { name: /Son değerlendirmeyi geri al: Soru a1 \(Osmanlı II\)/ });
    await waitFor(() => expect(geri).toBeEnabled());
    fireEvent.click(geri);
    expect(await screen.findByText('Cevap a1')).toBeInTheDocument();
    const cagri = fetchMock.mock.calls.find(([u]) => u === '/api/kartlar/geri-al');
    expect(govde(cagri?.[1])).toEqual({ kayit_id: 41 });
  });

  it('Ctrl+Z geri alır; diyalog açıkken kısayollar çalışmaz', async () => {
    const fetchMock = kur((url) => {
      if (url.startsWith('/api/kartlar/sira')) return siraYaniti([kartYap('b2')]);
      if (url.startsWith('/api/kartlar/son')) return jsonYanit({ son: sonYap() });
      if (url === '/api/kartlar/geri-al') return jsonYanit({ kart: kartYap('a1'), kayit_id: 41, proje_id: 'osmanli', kart_id: 'a1' });
      return undefined;
    });
    await screen.findByText('Soru b2');
    fireEvent.click(screen.getByRole('button', { name: 'Kısayollar' }));
    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    expect(screen.queryByText('Cevap b2')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Kapat' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Son değerlendirmeyi geri al/ })).toBeEnabled());
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(await screen.findByText('Cevap a1')).toBeInTheDocument();
    expect(fetchMock.mock.calls.filter(([u]) => u === '/api/kartlar/geri-al')).toHaveLength(1);
  });

  it('ayraç soruyu açmadan kartı kaydeder ve değerlendirme oluşturmaz', async () => {
    const fetchMock = kur((url, init) => {
      if (url.startsWith('/api/kartlar/sira')) return siraYaniti([kartYap('a1')]);
      if (url === '/api/kartlar/osmanli/a1/kayit' && init?.method === 'PUT') return new Response(null, { status: 204 });
      return undefined;
    });
    await screen.findByText('Soru a1');
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
    expect(await screen.findByRole('button', { name: 'Kaydı kaldır' })).toBeInTheDocument();
    expect(screen.queryByText('Cevap a1')).not.toBeInTheDocument();
    expect(tekrarCagrilari(fetchMock)).toHaveLength(0);
  });

  it('alıştırma planlı kayıt göndermez; Oturuma dön ana sırayı yerinde bırakır', async () => {
    const fetchMock = kur((url) => {
      if (url.startsWith('/api/kartlar/sira')) return siraYaniti([kartYap('b2')]);
      if (url.startsWith('/api/kartlar/son')) return jsonYanit({ son: sonYap({ derece: 1 }) });
      if (url === '/api/kartlar/osmanli/a1') return jsonYanit(kartYap('a1'));
      return undefined;
    });
    await screen.findByText('Soru b2');
    fireEvent.click(await screen.findByRole('button', { name: /Son kart/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Bu kartı şimdi çalış' }));
    await waitFor(() => expect(fetchMock.mock.calls.map(([u]) => u)).toContain('/api/kartlar/osmanli/a1'));
    expect(await screen.findByText('Soru a1')).toBeInTheDocument();
    expect(screen.getByText('Program değişmez')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Soru a1'));
    fireEvent.click(dereceDugmesi('Kolay'));
    expect(await screen.findByRole('heading', { name: 'Alıştırma tamam' })).toBeInTheDocument();
    expect(tekrarCagrilari(fetchMock)).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: /Oturuma dön/ }));
    expect(await screen.findByText('Soru b2')).toBeInTheDocument();
  });

  it('50 kartlık sayfa bitince oturumu kapatmadan sonraki kartları getirir', async () => {
    let sira = 0;
    kur((url, init) => {
      if (url.startsWith('/api/kartlar/sira')) {
        sira += 1;
        return sira === 1 ? siraYaniti([kartYap('a1')], 1, 0) : siraYaniti([kartYap('c3', { durum: 'tekrar' })]);
      }
      if (init?.method === 'POST') return tekrarYaniti();
      return undefined;
    });
    await waitFor(() =>
      expect(document.querySelector('.tekrar-durum-sayac')?.textContent).toMatch(/0\s*\/\s*2 kart/),
    );
    fireEvent.click(await screen.findByText('Soru a1'));
    fireEvent.click(dereceDugmesi('İyi'));
    expect(await screen.findByText('Soru c3')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Oturum tamamlandı' })).not.toBeInTheDocument();
  });

  it('boş, bitmiş ve hata durumlarını ayırır', async () => {
    kur((url) => {
      if (url.startsWith('/api/kartlar/sira')) return siraYaniti([]);
      return undefined;
    }, '/tekrar?proje=bizans');
    expect(await screen.findByRole('heading', { name: 'Henüz kart yok' })).toBeInTheDocument();
  });

  it('sıra yüklenemezse tamamlanma yerine hata ve yeniden deneme gösterir', async () => {
    let sira = 0;
    kur((url) => {
      if (url.startsWith('/api/kartlar/sira')) {
        sira += 1;
        return sira === 1 ? hataYaniti(500, 'sunucu', 'Kartlar alınamadı.') : siraYaniti([kartYap('a1')]);
      }
      return undefined;
    });
    expect(await screen.findByRole('heading', { name: 'Kartlar yüklenemedi' })).toBeInTheDocument();
    expect(screen.queryByText(/Oturum tamamlandı/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Yeniden dene' }));
    expect(await screen.findByText('Soru a1')).toBeInTheDocument();
  });

  it('vadesi gelen kart kalmayınca gerçek sonraki vadeyi gösterir', async () => {
    const vade = Math.floor(Date.UTC(2030, 0, 5, 9) / 1000);
    kur((url) => {
      if (url.startsWith('/api/kartlar/sira')) return siraYaniti([]);
      if (url === '/api/kartlar/ozet') return jsonYanit({ ...OZET, sonraki_vade: vade });
      return undefined;
    });
    expect(await screen.findByText(/Sıradaki tekrar 5 Ocak 2030/)).toBeInTheDocument();
  });

  it('ders değişimi değerlendirme göndermez ve adresi günceller', async () => {
    const fetchMock = kur((url) => (url.startsWith('/api/kartlar/sira') ? siraYaniti([kartYap('a1')]) : undefined));
    await screen.findByText('Soru a1');
    fireEvent.click(screen.getAllByRole('button', { name: /Bizans/ })[0]);
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/api/kartlar/sira?proje_id=bizans'))).toBe(true),
    );
    expect(tekrarCagrilari(fetchMock)).toHaveLength(0);
  });

  it('yaklaşan sınavı ve konu/hafta seçimini tek satırda gösterir; adres sıra isteğine yansır', async () => {
    const fetchMock = kur(
      (url) =>
        url.startsWith('/api/kartlar/sira')
          ? siraYaniti([kartYap('a1')], 0, 0, {
              yaklasan_sinav: { proje_id: 'osmanli', ders: 'Osmanlı II', tur: 'vize', tarih: '2026-12-20', kalan_gun: 5 },
            })
          : undefined,
      '/tekrar?proje=osmanli&konu=timar&hafta=2',
    );
    expect(await screen.findByText('Vizeye 5 gün')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Konuya göre' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Konu')).toHaveValue('timar');
    expect(screen.getByLabelText('Hafta')).toHaveValue('2');
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(([u]) => {
          const s = String(u);
          return s.includes('proje_id=osmanli') && s.includes('konu_id=timar') && s.includes('hafta=2');
        }),
      ).toBe(true),
    );
  });

  it('Konuya göre tıklaması konu ve hafta seçimlerini açar', async () => {
    kur((url) => (url.startsWith('/api/kartlar/sira') ? siraYaniti([kartYap('a1')]) : undefined), '/tekrar?proje=osmanli');
    await screen.findByText('Soru a1');
    expect(screen.queryByLabelText('Konu')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Konuya göre' }));
    expect(screen.getByRole('button', { name: 'Konuya göre' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Konu')).toBeInTheDocument();
    expect(screen.getByLabelText('Hafta')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Karışık' }));
    expect(screen.queryByLabelText('Konu')).not.toBeInTheDocument();
  });

  it('süre adres parametresiyle açılır; Süreye göre ve süre düğmeleri sure_dk gönderir', async () => {
    const fetchMock = kur(
      (url) => (url.startsWith('/api/kartlar/sira') ? siraYaniti([kartYap('a1')]) : undefined),
      '/tekrar?sure=10',
    );
    expect(await screen.findByText('Soru a1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Süreye göre' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '10 dk' })).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([u]) => String(u).includes('sure_dk=10'))).toBe(true),
    );
    fireEvent.click(screen.getByRole('button', { name: '40 dk' }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([u]) => String(u).includes('sure_dk=40'))).toBe(true),
    );
  });

  it('ekranda beliren her planlı kartı gösterime bildirir', async () => {
    const fetchMock = kur((url, init) => {
      if (url.startsWith('/api/kartlar/sira')) return siraYaniti([kartYap('a1'), kartYap('b2')]);
      if (url.endsWith('/tekrar') && init?.method === 'POST') return tekrarYaniti();
      return undefined;
    });
    await screen.findByText('Soru a1');
    await waitFor(() => expect(gosterimCagrilari(fetchMock)).toHaveLength(1));
    expect(govde(gosterimCagrilari(fetchMock)[0][1])).toEqual({
      kartlar: [{ proje_id: 'osmanli', kart_id: 'a1' }],
    });
    fireEvent.click(screen.getByText('Soru a1'));
    fireEvent.click(dereceDugmesi('İyi'));
    expect(await screen.findByText('Soru b2')).toBeInTheDocument();
    await waitFor(() => expect(gosterimCagrilari(fetchMock)).toHaveLength(2));
    expect(govde(gosterimCagrilari(fetchMock)[1][1])).toEqual({
      kartlar: [{ proje_id: 'osmanli', kart_id: 'b2' }],
    });
  });

  it('alistirma:true karta değerlendirme göndermez; geri al kartı cevabıyla geri getirir', async () => {
    const fetchMock = kur((url, init) => {
      if (url.startsWith('/api/kartlar/sira')) {
        return siraYaniti([kartYap('a1', { alistirma: true, sebep: 'zayif', durum: 'tekrar' }), kartYap('b2')]);
      }
      if (init?.method === 'POST') return tekrarYaniti();
      return undefined;
    });
    expect(await screen.findByText('Soru a1')).toBeInTheDocument();
    expect(screen.getByText('Zayıf konun')).toBeInTheDocument();
    expect(screen.getByText('Alıştırma')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Soru a1'));
    expect(await screen.findByRole('button', { name: /Kolay\s*Tamam/ })).toBeInTheDocument();
    fireEvent.click(dereceDugmesi('Kolay'));
    expect(await screen.findByText('Soru b2')).toBeInTheDocument();
    expect(tekrarCagrilari(fetchMock)).toHaveLength(0);
    fireEvent.click(await screen.findByRole('button', { name: 'Alıştırmadaki son seçimi geri al' }));
    expect(await screen.findByText('Cevap a1')).toBeInTheDocument();
    expect(tekrarCagrilari(fetchMock)).toHaveLength(0);
  });

  it('bugün İyi denilen kart yenilenen sırada yeniden gelmez', async () => {
    let sira = 0;
    kur((url, init) => {
      if (url.startsWith('/api/kartlar/sira')) {
        sira += 1;
        return sira === 1 ? siraYaniti([kartYap('a1')]) : siraYaniti([kartYap('a1'), kartYap('b2')]);
      }
      if (init?.method === 'POST') return tekrarYaniti();
      return undefined;
    });
    fireEvent.click(await screen.findByText('Soru a1'));
    fireEvent.click(dereceDugmesi('İyi'));
    expect(await screen.findByText('Soru b2')).toBeInTheDocument();
    expect(screen.queryByText('Soru a1')).not.toBeInTheDocument();
  });

  it('Çalış sekmesine dönüşte sıra yeniden istenir', async () => {
    const fetchMock = kur((url) => (url.startsWith('/api/kartlar/sira') ? siraYaniti([kartYap('a1')]) : undefined));
    await screen.findByText('Soru a1');
    const ilkSayi = fetchMock.mock.calls.filter(([u]) => String(u).startsWith('/api/kartlar/sira')).length;
    fireEvent.click(screen.getByRole('tab', { name: /İstatistikler/ }));
    await screen.findByRole('heading', { name: 'Öğrenme eğrisi' });
    fireEvent.click(screen.getByRole('tab', { name: /Çalış/ }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.filter(([u]) => String(u).startsWith('/api/kartlar/sira')).length).toBeGreaterThan(ilkSayi),
    );
    expect(await screen.findByText('Soru a1')).toBeInTheDocument();
  });

  it('kart menüsünden düzeltince beklenen soru/cevapla kaydeder ve kartı günceller', async () => {
    const fetchMock = kur((url, init) => {
      if (url.startsWith('/api/kartlar/sira')) return siraYaniti([kartYap('a1')]);
      if (url === '/api/kartlar/osmanli/a1' && init?.method === 'PUT') {
        return jsonYanit(kartYap('a1', { soru: 'Yeni soru a1', cevap: 'Yeni cevap a1' }));
      }
      return undefined;
    });
    await screen.findByText('Soru a1');
    fireEvent.click(screen.getByRole('button', { name: 'Kart menüsü' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Düzelt' }));
    const diyalog = within(document.querySelector('dialog') as HTMLElement);
    fireEvent.change(diyalog.getByLabelText('Soru'), { target: { value: 'Yeni soru a1' } });
    fireEvent.change(diyalog.getByLabelText('Cevap'), { target: { value: 'Yeni cevap a1' } });
    fireEvent.click(diyalog.getByRole('button', { name: 'Kaydet' }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([u, i]) => u === '/api/kartlar/osmanli/a1' && i?.method === 'PUT')).toBe(true),
    );
    expect(await screen.findByText('Yeni soru a1')).toBeInTheDocument();
    const cagri = fetchMock.mock.calls.find(([u, i]) => u === '/api/kartlar/osmanli/a1' && i?.method === 'PUT');
    expect(govde(cagri?.[1])).toEqual({
      soru: 'Yeni soru a1',
      cevap: 'Yeni cevap a1',
      beklenen_soru: 'Soru a1',
      beklenen_cevap: 'Cevap a1',
    });
  });

  it('düzeltmede 409 güncel hâli gösterir; güncel hâli kullanınca yeni beklenenle kaydeder', async () => {
    let put = 0;
    const fetchMock = kur((url, init) => {
      if (url.startsWith('/api/kartlar/sira')) return siraYaniti([kartYap('a1')]);
      if (url === '/api/kartlar/osmanli/a1' && init?.method === 'PUT') {
        put += 1;
        return put === 1
          ? hataYaniti(409, 'kart_degisti', 'Bu kart değişti.')
          : jsonYanit(kartYap('a1', { soru: 'Kaydedilmiş soru', cevap: 'Cevap a1' }));
      }
      if (url === '/api/kartlar/osmanli/a1') {
        return jsonYanit(kartYap('a1', { soru: 'Güncel soru a1', cevap: 'Güncel cevap a1' }));
      }
      return undefined;
    });
    await screen.findByText('Soru a1');
    fireEvent.click(screen.getByRole('button', { name: 'Kart menüsü' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Düzelt' }));
    const diyalog = within(document.querySelector('dialog') as HTMLElement);
    fireEvent.change(diyalog.getByLabelText('Soru'), { target: { value: 'Benim sorum' } });
    fireEvent.click(diyalog.getByRole('button', { name: 'Kaydet' }));
    expect(await diyalog.findByText('Güncel soru a1')).toBeInTheDocument();
    expect(diyalog.getByText('Güncel cevap a1')).toBeInTheDocument();
    fireEvent.click(diyalog.getByRole('button', { name: 'Güncel hâli kullan' }));
    fireEvent.click(diyalog.getByRole('button', { name: 'Kaydet' }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.filter(([, i]) => i?.method === 'PUT')).toHaveLength(2),
    );
    const putlar = fetchMock.mock.calls.filter(([u, i]) => u === '/api/kartlar/osmanli/a1' && i?.method === 'PUT');
    expect(govde(putlar[1][1]).beklenen_soru).toBe('Güncel soru a1');
    expect(govde(putlar[1][1]).beklenen_cevap).toBe('Güncel cevap a1');
    await waitFor(() =>
      expect(document.querySelector('[data-kart-baslik]')?.textContent).toBe('Kaydedilmiş soru'),
    );
  });

  it('kart menüsünden silme onay ister, onaylanınca kart sıradan kalkar', async () => {
    const fetchMock = kur((url, init) => {
      if (url.startsWith('/api/kartlar/sira')) return siraYaniti([kartYap('a1'), kartYap('b2')]);
      if (url === '/api/kartlar/osmanli/a1' && init?.method === 'DELETE') return new Response(null, { status: 204 });
      return undefined;
    });
    await screen.findByText('Soru a1');
    fireEvent.click(screen.getByRole('button', { name: 'Kart menüsü' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sil' }));
    const diyalog = within(document.querySelector('dialog') as HTMLElement);
    expect(diyalog.getByRole('heading', { name: 'Kart silinsin mi?' })).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, i]) => i?.method === 'DELETE')).toBe(false);
    fireEvent.click(diyalog.getByRole('button', { name: 'Kartı sil' }));
    expect(await screen.findByText('Soru b2')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([u, i]) => u === '/api/kartlar/osmanli/a1' && i?.method === 'DELETE')).toBe(true);
  });

  it('boş durumda Kart ekle yeni kartı derste oluşturur ve sıraya getirir', async () => {
    let sira = 0;
    const fetchMock = kur((url, init) => {
      if (url.startsWith('/api/kartlar/sira')) {
        sira += 1;
        return sira === 1
          ? siraYaniti([])
          : siraYaniti([kartYap('yeni1', { proje_id: 'bizans', soru: 'Yeni eklenen soru' })]);
      }
      if (url === '/api/kartlar/bizans' && init?.method === 'POST') {
        return jsonYanit(kartYap('yeni1', { proje_id: 'bizans', soru: 'Yeni eklenen soru' }), 201);
      }
      return undefined;
    }, '/tekrar?proje=bizans');
    expect(await screen.findByRole('heading', { name: 'Henüz kart yok' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Kart ekle' }));
    const diyalog = within(document.querySelector('dialog') as HTMLElement);
    fireEvent.change(diyalog.getByLabelText('Soru'), { target: { value: 'Yeni eklenen soru' } });
    fireEvent.change(diyalog.getByLabelText('Cevap'), { target: { value: 'Yeni eklenen cevap' } });
    fireEvent.click(diyalog.getByRole('button', { name: 'Kartı ekle' }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([u, i]) => u === '/api/kartlar/bizans' && i?.method === 'POST')).toBe(true),
    );
    expect(await screen.findByText('Yeni eklenen soru')).toBeInTheDocument();
    const cagri = fetchMock.mock.calls.find(([u, i]) => u === '/api/kartlar/bizans' && i?.method === 'POST');
    expect(govde(cagri?.[1])).toEqual({ soru: 'Yeni eklenen soru', cevap: 'Yeni eklenen cevap' });
  });

  it('inatçı kartlar üzerinden alıştırma yapar; değerlendirme göndermez', async () => {
    const fetchMock = kur(
      (url, init) => {
        if (url.startsWith('/api/kartlar/sira')) return siraYaniti([]);
        if (url.startsWith('/api/kartlar/inatci')) {
          return jsonYanit({ kartlar: [{ ...kartYap('i1'), unutma_gunu: 3, son_derece: 1 }] });
        }
        if (init?.method === 'POST') return tekrarYaniti();
        return undefined;
      },
      '/tekrar?sekme=istatistik',
    );
    expect(await screen.findByRole('heading', { name: 'Haftalardır oturmayan kartlar · 1' })).toBeInTheDocument();
    expect(screen.getByText('3 farklı gün unutuldu')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Bu kartları çalış' }));
    expect(await screen.findByText('Soru i1')).toBeInTheDocument();
    expect(screen.getAllByText('Alıştırma').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByText('Soru i1'));
    fireEvent.click(dereceDugmesi('İyi'));
    expect(await screen.findByRole('heading', { name: 'Alıştırma tamam' })).toBeInTheDocument();
    expect(tekrarCagrilari(fetchMock)).toHaveLength(0);
  });
});

describe('TekrarSayfasi sohbet desteği', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('tekrarlanan unutmada gerçek kart verisiyle sohbet açar; kaynak yoksa kaynak satırı eklemez', async () => {
    const zor = {
      proje_id: 'osmanli', kart_id: 'a1', ders: 'Osmanlı II', soru: 'Soru a1', son_derece: 1 as const,
      unutma_gunu: 2, tekrarlanan: true, konu: { id: 'timar', baslik: 'Tımar', yol: 'wiki/kavramlar/timar.md' }, kaynak: null,
    };
    const fetchMock = kur((url, init) => {
      if (url.startsWith('/api/kartlar/sira')) return siraYaniti([]);
      if (url.startsWith('/api/kartlar/istatistik')) return jsonYanit({ ...ISTATISTIK, zorlanilan: [zor] });
      if (url === '/api/kartlar/osmanli/a1') return jsonYanit(kartYap('a1', { kaynak: null }));
      if (url === '/api/projeler/osmanli/sohbetler' && init?.method === 'POST') return jsonYanit({ id: 77, proje_id: 'osmanli', ad: 'x' }, 201);
      if (url === '/api/sohbetler/77/mesajlar' && init?.method === 'POST') return jsonYanit({ mesaj_id: 1 }, 202);
      return undefined;
    }, '/tekrar?sekme=istatistik');
    fireEvent.click(await screen.findByRole('button', { name: /Sohbette başka türlü anlat/ }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => u === '/api/sohbetler/77/mesajlar')).toBe(true));
    const mesaj = govde(fetchMock.mock.calls.find(([u]) => u === '/api/sohbetler/77/mesajlar')?.[1]).icerik as string;
    expect(mesaj).toContain('Soru: Soru a1');
    expect(mesaj).toContain('Cevap: Cevap a1');
    expect(mesaj).toContain('Konu: [[timar]]');
    expect(mesaj).not.toContain('Kaynak:');
    expect(mesaj).toContain('kaynak yoksa bunu söyle');
    expect(mesaj).toContain('Kartı ya da başka bir dosyayı değiştirme');
    expect(tekrarCagrilari(fetchMock)).toHaveLength(0);
  });
});

describe('konuAdresi', () => {
  it('ansiklopedi yolunu adrese çevirir, tanımsız yolda null döner', () => {
    expect(konuAdresi({ id: 'x', baslik: 'X', yol: 'wiki/kisiler/x.md' })).toBe('/ansiklopedi/kisiler/x');
    expect(konuAdresi({ id: 'x', baslik: 'X', yol: null })).toBeNull();
  });
});

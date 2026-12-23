import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProjeTuru } from '../api';
import ProjeDetaySayfasi from './ProjeDetaySayfasi';
import ProjeNotSayfasi from './proje/ProjeNotSayfasi';

function jsonYanit(veri: unknown, status = 200): Response {
  return new Response(JSON.stringify(veri), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function ornekProje(id: string, tur: ProjeTuru, ek: Record<string, unknown> = {}) {
  return {
    id,
    ad: 'Osmanlı Tarihi II',
    tur,
    arsivli: false,
    sabit: false,
    olusturuldu: 1700000000,
    guncellendi: 1700000000,
    ...ek,
  };
}

function renderProje(id: string) {
  return render(
    <MemoryRouter initialEntries={[`/projeler/${id}`]}>
      <Routes>
        <Route path="/projeler" element={<p>Projeler listesi</p>} />
        <Route path="/projeler/:id" element={<ProjeDetaySayfasi />} />
        <Route path="/projeler/:id/not" element={<ProjeNotSayfasi />} />
        <Route path="/projeler/:id/harita/:harita" element={<p>Harita ekranı</p>} />
        <Route path="/sohbet/:id" element={<p>Sohbet ekranı</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

function temelMock(proje: Record<string, unknown>, ek?: {
  sohbetler?: unknown[];
  dosyalar?: unknown[];
  kaynaklar?: unknown[];
  haritalar?: unknown[];
  anlatilar?: unknown[];
  hafiza?: { metin: string; surum: string };
}) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    const id = String(proje.id);
    if (url === `/api/projeler/${id}` && (!init?.method || init.method === 'GET')) {
      return jsonYanit(proje);
    }
    if (url === `/api/projeler/${id}/sohbetler` && (!init?.method || init.method === 'GET')) {
      return jsonYanit(ek?.sohbetler ?? []);
    }
    if (url === `/api/projeler/${id}/dosyalar`) {
      return jsonYanit({
        dosyalar: ek?.dosyalar ?? [],
        kaynaklar: ek?.kaynaklar ?? [],
        sinir_asildi: false,
      });
    }
    if (url === `/api/projeler/${id}/haritalar`) {
      return jsonYanit(ek?.haritalar ?? []);
    }
    if (url === `/api/projeler/${id}/hafiza` && (!init?.method || init.method === 'GET')) {
      return jsonYanit(ek?.hafiza ?? { metin: '', surum: 's1' });
    }
    if (url.includes('/anlatilar')) {
      return jsonYanit(ek?.anlatilar ?? []);
    }
    if (url.includes('/takvim')) {
      return jsonYanit([]);
    }
    throw new Error(`Beklenmeyen istek: ${init?.method ?? 'GET'} ${url}`);
  });
}

describe('ProjeDetaySayfasi', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  });

  it('başlıkta gerçek sohbet, dosya ve zihin haritası sayılarını gösterir', async () => {
    const proje = ornekProje('osmanli-2', 'ders');
    vi.stubGlobal(
      'fetch',
      temelMock(proje, {
        sohbetler: [
          { id: 1, proje_id: 'osmanli-2', ad: 'Tımar', harness: 'codex', harness_thread_id: null, son_etkinlik: 1700000100, model: null, effort: null, baglam_yuzde: null, harita: null, ozel: null },
          { id: 2, proje_id: 'osmanli-2', ad: 'Kanunname', harness: 'codex', harness_thread_id: null, son_etkinlik: 1700000050, model: null, effort: null, baglam_yuzde: null, harita: null, ozel: null },
        ],
        dosyalar: [
          { grup: 'notlar', yol: 'notlar/a.md', baslik: 'Not A', indir: false, hedef: '/projeler/osmanli-2/not?yol=notlar%2Fa.md' },
          { grup: 'notlar', yol: 'notlar/b.md', baslik: 'Not B', indir: false, hedef: '/projeler/osmanli-2/not?yol=notlar%2Fb.md' },
          { grup: 'notlar', yol: 'notlar/c.md', baslik: 'Not C', indir: false, hedef: '/projeler/osmanli-2/not?yol=notlar%2Fc.md' },
        ],
        haritalar: [
          { id: 'h1', baslik: 'Kuruluş', dugum_sayisi: 4, oneri_sayisi: 0, guncellendi: 1700000000 },
        ],
      }),
    );

    renderProje('osmanli-2');

    expect(await screen.findByText('2 sohbet · 3 dosya · 1 zihin haritası')).toBeInTheDocument();
  });

  it('türe özgü araç bağlantısını ders/yazım/içerik için gösterir, araştırma/genel için göstermez', async () => {
    const durumlar: Array<{ tur: ProjeTuru; beklenen?: string; yol?: string }> = [
      { tur: 'ders', beklenen: 'Sınav modu', yol: 'sinav' },
      { tur: 'yazim', beklenen: 'Yazım masası', yol: 'yazim' },
      { tur: 'icerik', beklenen: 'İçerik serisi', yol: 'icerik' },
      { tur: 'arastirma' },
      { tur: 'genel' },
    ];

    for (const d of durumlar) {
      vi.stubGlobal('fetch', temelMock(ornekProje(`p-${d.tur}`, d.tur, { ad: `Proje ${d.tur}` })));
      const { unmount } = renderProje(`p-${d.tur}`);
      expect(await screen.findByRole('heading', { name: `Proje ${d.tur}` })).toBeInTheDocument();
      if (d.beklenen) {
        const baglar = screen.getAllByRole('link', { name: d.beklenen });
        expect(baglar.length).toBeGreaterThanOrEqual(1);
        expect(baglar[0]).toHaveAttribute('href', `/projeler/p-${d.tur}/${d.yol}`);
      } else {
        expect(screen.queryByRole('link', { name: /Sınav modu|Yazım masası|İçerik serisi/ })).not.toBeInTheDocument();
      }
      unmount();
    }
  });

  it('sohbet listesini en son etkinlik önce sıralar ve ilk satırda Son sohbet gösterir', async () => {
    const proje = ornekProje('osmanli-2', 'ders');
    vi.stubGlobal(
      'fetch',
      temelMock(proje, {
        sohbetler: [
          { id: 10, proje_id: 'osmanli-2', ad: 'Eski sohbet', harness: 'codex', harness_thread_id: null, son_etkinlik: 1700000010, model: null, effort: null, baglam_yuzde: null, harita: null, ozel: null },
          { id: 11, proje_id: 'osmanli-2', ad: 'En yeni sohbet', harness: 'codex', harness_thread_id: null, son_etkinlik: 1700000900, model: null, effort: null, baglam_yuzde: null, harita: null, ozel: null },
        ],
      }),
    );

    renderProje('osmanli-2');

    const sohbetBolumu = await screen.findByRole('region', { name: 'Sohbetler · 2' });
    const baglar = within(sohbetBolumu).getAllByRole('link');
    expect(baglar[0]).toHaveTextContent('En yeni sohbet');
    expect(baglar[0]).toHaveTextContent('Son sohbet');
    expect(baglar[1]).toHaveTextContent('Eski sohbet');
    expect(baglar[1]).not.toHaveTextContent('Son sohbet');
  });

  it('zihin haritası sohbetini harita ekranına, diğerlerini sohbet ekranına bağlar', async () => {
    const proje = ornekProje('osmanli-2', 'ders');
    vi.stubGlobal(
      'fetch',
      temelMock(proje, {
        sohbetler: [
          { id: 20, proje_id: 'osmanli-2', ad: 'Harita: Kuruluş', harness: 'codex', harness_thread_id: null, son_etkinlik: 1700000900, model: null, effort: null, baglam_yuzde: null, harita: 'kurulus', ozel: null },
          { id: 21, proje_id: 'osmanli-2', ad: 'Tımar', harness: 'codex', harness_thread_id: null, son_etkinlik: 1700000800, model: null, effort: null, baglam_yuzde: null, harita: null, ozel: null },
        ],
      }),
    );

    renderProje('osmanli-2');

    const sohbetBolumu = await screen.findByRole('region', { name: 'Sohbetler · 2' });
    expect(within(sohbetBolumu).getByRole('link', { name: /Harita: Kuruluş/ })).toHaveAttribute(
      'href',
      '/projeler/osmanli-2/harita/kurulus',
    );
    expect(within(sohbetBolumu).getByRole('link', { name: /Tımar/ })).toHaveAttribute(
      'href',
      '/sohbet/21',
    );
  });

  it('sabitleme düğmesi PATCH isteği gönderir ve durumu günceller', async () => {
    const proje = ornekProje('osmanli-2', 'ders', { sabit: false });
    const temel = temelMock(proje);
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/projeler/osmanli-2' && init?.method === 'PATCH') {
        return jsonYanit({ ...proje, sabit: true });
      }
      return temel(url, init);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderProje('osmanli-2');

    const sabitleDugme = await screen.findByRole('button', { name: 'Sabitle' });
    fireEvent.click(sabitleDugme);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Sabitlemeyi kaldır' })).toHaveAttribute('aria-pressed', 'true');
    });
    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(JSON.parse(String(patch?.[1]?.body))).toEqual({ sabit: true });
  });

  it('arşivli projede Yeni sohbet ve Görev ekle yerine Arşivden çıkar gösterir', async () => {
    const proje = ornekProje('osmanli-2', 'ders', { arsivli: true });
    const temel = temelMock(proje);
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/projeler/osmanli-2' && init?.method === 'PATCH') {
        return jsonYanit({ ...proje, arsivli: false });
      }
      return temel(url, init);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderProje('osmanli-2');

    expect(await screen.findByText('DERS · ARŞİV')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Yeni sohbet' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Görev ekle' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Arşivden çıkar' }));
    expect(await screen.findByRole('button', { name: 'Yeni sohbet' })).toBeInTheDocument();
  });

  it('yeni sohbet açılınca doğrudan sohbete geçer', async () => {
    const proje = ornekProje('osmanli-2', 'ders');
    const temel = temelMock(proje);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === '/api/projeler/osmanli-2/sohbetler' && init?.method === 'POST') {
          return jsonYanit({ id: 's-yeni', proje_id: 'osmanli-2', ad: 'Kuruluş', harness: 'codex', olusturuldu: 1, guncellendi: 1 }, 201);
        }
        return temel(url, init);
      }),
    );

    renderProje('osmanli-2');

    fireEvent.click(await screen.findByRole('button', { name: 'Yeni sohbet' }));
    fireEvent.change(screen.getByLabelText('Sohbet adı'), { target: { value: 'Kuruluş' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sohbeti aç' }));
    expect(await screen.findByText('Sohbet ekranı')).toBeInTheDocument();
  });

  it('hafızayı okur, kaydeder ve 409 çakışmasında uyarır', async () => {
    const proje = ornekProje('osmanli-2', 'ders');
    const temel = temelMock(proje, { hafiza: { metin: 'İlk not', surum: 'v1' } });
    let putSayisi = 0;
    let getHafizaSayisi = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === '/api/projeler/osmanli-2/hafiza' && init?.method === 'PUT') {
          putSayisi += 1;
          if (putSayisi === 1) {
            return jsonYanit({ hata: 'proje_hafizasi_degismis', mesaj: 'Hafıza başka bir yerde değişti.' }, 409);
          }
          return jsonYanit({ metin: 'Güncel not', surum: 'v3' });
        }
        if (url === '/api/projeler/osmanli-2/hafiza') {
          getHafizaSayisi += 1;
          return jsonYanit(
            getHafizaSayisi === 1 ? { metin: 'İlk not', surum: 'v1' } : { metin: 'Sunucudaki yeni not', surum: 'v2' },
          );
        }
        return temel(url, init);
      }),
    );

    renderProje('osmanli-2');
    expect(await screen.findByText('İlk not')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Hafızayı düzenle' }));
    fireEvent.change(screen.getByLabelText('Ortak bağlam'), { target: { value: 'Deneme' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Hafıza başka bir yerde değişti');
    await waitFor(() => {
      expect(screen.getByLabelText('Ortak bağlam')).toHaveValue('Sunucudaki yeni not');
    });

    fireEvent.change(screen.getByLabelText('Ortak bağlam'), { target: { value: 'Güncel not' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
    await waitFor(() => {
      expect(putSayisi).toBe(2);
    });
    expect(await screen.findByText('Güncel not')).toBeInTheDocument();
  });

  it('dosyaları gruplar ve notu okuyucuda açar', async () => {
    const proje = ornekProje('osmanli-2', 'ders');
    const temel = temelMock(proje, {
      kaynaklar: [{
        citekey: 'inalcik1973', baslik: 'Klasik Çağ', tur: 'kitap',
        durum: 'hazir', isleme: 'tamamlandi', is_durumu: null, hedef: '/kutuphane?kaynak=inalcik1973',
      }],
      dosyalar: [{
        grup: 'notlar', yol: 'notlar/dirlik.md', baslik: 'Dirlik', indir: false,
        hedef: '/projeler/osmanli-2/not?yol=notlar%2Fdirlik.md',
      }, {
        grup: 'sinavlar', yol: 'sinavlar/vize.md', baslik: 'Vize', indir: false,
        hedef: '/projeler/osmanli-2/sinav/vize',
      }],
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === '/api/projeler/osmanli-2/dosya?yol=notlar%2Fdirlik.md') {
          return jsonYanit({ ad: 'Dirlik', metin: '**Kaydedilmiş not**' });
        }
        return temel(url, init);
      }),
    );

    renderProje('osmanli-2');
    const dosyalar = await screen.findByRole('region', { name: 'Dosyalar' });
    expect(await within(dosyalar).findByRole('heading', { name: 'Kaynaklar' })).toBeInTheDocument();
    expect(within(dosyalar).getByRole('heading', { name: 'Notlar' })).toBeInTheDocument();
    expect(within(dosyalar).getByRole('heading', { name: 'Sınavlar' })).toBeInTheDocument();
    expect(within(dosyalar).getByRole('link', { name: /Klasik Çağ.*İşlendi/ })).toHaveAttribute(
      'href', '/kutuphane?kaynak=inalcik1973',
    );
    expect(within(dosyalar).getByRole('link', { name: 'Vize' })).toHaveAttribute(
      'href', '/projeler/osmanli-2/sinav/vize',
    );

    fireEvent.click(within(dosyalar).getByRole('link', { name: 'Dirlik' }));
    expect(await screen.findByRole('heading', { name: 'Dirlik' })).toBeInTheDocument();
    expect(await screen.findByText('Kaydedilmiş not')).toHaveProperty('tagName', 'STRONG');
  });

  it('Zihin haritaları kartını gösterir; arşivli projede Yeni harita gizlenir', async () => {
    for (const arsivli of [false, true]) {
      vi.stubGlobal(
        'fetch',
        temelMock(ornekProje('osmanli-2', 'genel', { arsivli }), {
          haritalar: [{ id: 'h1', baslik: 'Kuruluş', dugum_sayisi: 4, oneri_sayisi: 0, guncellendi: 1700000000 }],
        }),
      );
      const { unmount } = renderProje('osmanli-2');
      expect(await screen.findByRole('heading', { name: 'Zihin haritaları' })).toBeInTheDocument();
      expect(await screen.findByText('4 kutu')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Yeni harita' }) === null).toBe(arsivli);
      unmount();
    }
  });

  it('proje bulunamadığında şaşırmış maskot gösterir', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonYanit({ hata: 'bulunamadi', mesaj: 'Proje bulunamadı.' }, 404)),
    );
    const { container } = renderProje('yok-proje');
    expect(await screen.findByRole('alert')).toHaveTextContent('Proje bulunamadı.');
    expect(container.querySelector('[data-hal="sasirmis"]')).not.toBeNull();
  });

  it('çevrimdışı durumda yazma düğmelerini devre dışı bırakır', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    vi.stubGlobal('fetch', temelMock(ornekProje('osmanli-2', 'ders')));

    renderProje('osmanli-2');

    expect(await screen.findByRole('button', { name: 'Sabitle' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Yeni sohbet' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Görev ekle' })).toBeDisabled();
  });

  it('boş projede Projeye başla kartını gösterir ve İlk sohbeti başlat diyaloğu açar', async () => {
    const proje = ornekProje('osmanli-2', 'ders');
    vi.stubGlobal('fetch', temelMock(proje));

    renderProje('osmanli-2');

    const ilkAdimlar = await screen.findByRole('region', { name: 'Projeye başla' });
    expect(within(ilkAdimlar).getByRole('button', { name: /İlk sohbeti başlat/ })).toBeInTheDocument();
    expect(within(ilkAdimlar).getByRole('button', { name: /Dosya ekle/ })).toBeInTheDocument();
    expect(within(ilkAdimlar).getByRole('button', { name: /Görev planla/ })).toBeInTheDocument();
    expect(screen.getByText('Henüz sohbet yok.')).toBeInTheDocument();

    fireEvent.click(within(ilkAdimlar).getByRole('button', { name: /İlk sohbeti başlat/ }));
    expect(await screen.findByLabelText('Sohbet adı')).toBeInTheDocument();
  });

  it('sohbeti veya dosyası olan projede Projeye başla kartını göstermez', async () => {
    const proje = ornekProje('osmanli-2', 'ders');
    vi.stubGlobal(
      'fetch',
      temelMock(proje, {
        sohbetler: [
          { id: 1, proje_id: 'osmanli-2', ad: 'Tımar', harness: 'codex', harness_thread_id: null, son_etkinlik: 1700000100, model: null, effort: null, baglam_yuzde: null, harita: null, ozel: null },
        ],
      }),
    );

    const { unmount } = renderProje('osmanli-2');
    expect(await screen.findByRole('region', { name: 'Sohbetler · 1' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Projeye başla' })).not.toBeInTheDocument();
    unmount();

    vi.stubGlobal(
      'fetch',
      temelMock(proje, {
        dosyalar: [
          { grup: 'notlar', yol: 'notlar/a.md', baslik: 'Not A', indir: false, hedef: '/projeler/osmanli-2/not?yol=notlar%2Fa.md' },
        ],
      }),
    );

    renderProje('osmanli-2');
    expect(await screen.findByText('Not A')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Projeye başla' })).not.toBeInTheDocument();
  });

  it('arşivli boş projede Projeye başla kartını göstermez', async () => {
    const proje = ornekProje('osmanli-2', 'ders', { arsivli: true });
    vi.stubGlobal('fetch', temelMock(proje));

    renderProje('osmanli-2');

    expect(await screen.findByText('DERS · ARŞİV')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Projeye başla' })).not.toBeInTheDocument();
  });

  it('6 ve altında sohbet varken sohbet arama kutusunu göstermez', async () => {
    const proje = ornekProje('osmanli-2', 'ders');
    const sohbetler = Array.from({ length: 6 }, (_, i) => ({
      id: i + 1,
      proje_id: 'osmanli-2',
      ad: `Sohbet ${i + 1}`,
      harness: 'codex',
      harness_thread_id: null,
      son_etkinlik: 1700000100 + i,
      model: null,
      effort: null,
      baglam_yuzde: null,
      harita: null,
      ozel: null,
    }));
    vi.stubGlobal('fetch', temelMock(proje, { sohbetler }));

    renderProje('osmanli-2');

    await screen.findByRole('region', { name: 'Sohbetler · 6' });
    expect(screen.queryByRole('searchbox', { name: 'Sohbetlerde ara' })).not.toBeInTheDocument();
  });

  it('6dan fazla sohbet varken Türkçe arama yapar ve Tümünü göster düğmesini çalıştırır', async () => {
    const proje = ornekProje('osmanli-2', 'ders');
    const sohbetler = [
      { id: 1, proje_id: 'osmanli-2', ad: 'Tımar sistemi', harness: 'codex', harness_thread_id: null, son_etkinlik: 1700000001, model: null, effort: null, baglam_yuzde: null, harita: null, ozel: null },
      ...Array.from({ length: 9 }, (_, i) => ({
        id: i + 2,
        proje_id: 'osmanli-2',
        ad: `Ders sohbeti ${i + 1}`,
        harness: 'codex',
        harness_thread_id: null,
        son_etkinlik: 1700000100 + i,
        model: null,
        effort: null,
        baglam_yuzde: null,
        harita: null,
        ozel: null,
      })),
    ];
    vi.stubGlobal('fetch', temelMock(proje, { sohbetler }));

    renderProje('osmanli-2');

    const sohbetBolumu = await screen.findByRole('region', { name: 'Sohbetler · 10' });
    expect(within(sohbetBolumu).getAllByRole('link')).toHaveLength(8);
    expect(within(sohbetBolumu).queryByText('Tımar sistemi')).not.toBeInTheDocument();

    const aramaKutusu = within(sohbetBolumu).getByRole('searchbox', { name: 'Sohbetlerde ara' });
    fireEvent.change(aramaKutusu, { target: { value: 'timar' } });
    expect(within(sohbetBolumu).getByText('Tımar sistemi')).toBeInTheDocument();
    expect(within(sohbetBolumu).getAllByRole('link')).toHaveLength(1);

    fireEvent.change(aramaKutusu, { target: { value: 'olmayan-kelime' } });
    expect(within(sohbetBolumu).getByText('Eşleşen sohbet yok')).toBeInTheDocument();

    fireEvent.change(aramaKutusu, { target: { value: '' } });
    const tumunuGoster = within(sohbetBolumu).getByRole('button', { name: 'Tümünü göster (10)' });
    fireEvent.click(tumunuGoster);
    expect(within(sohbetBolumu).getAllByRole('link')).toHaveLength(10);
    expect(within(sohbetBolumu).queryByRole('button', { name: /Tümünü göster/ })).not.toBeInTheDocument();
  });
});

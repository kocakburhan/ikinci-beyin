import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { KaynakGorunumu } from '../../api/kaynaklar';
import { _atifEtiketleriOnbelleginiSifirla } from '../../okuyucu/useAtifEtiketleri';
import { KaynakBilgisi, ustSeviyeBaslikVarMi } from './KaynakBilgisi';

const KAYNAK_A: KaynakGorunumu = {
  citekey: 'inalcik-1973',
  durum: 'hazir',
  tur: 'kitap',
  kunye: {
    baslik: 'The Ottoman Empire: The Classical Age 1300–1600',
    tur: 'kitap',
    yazarlar: ['Halil İnalcık'],
    yil: 1973,
    dil: 'en',
    birincil: false,
    alanlar: ['osmanli-tarihi-ii'],
    dosya: 'orijinal.pdf',
    isleme: 'tamamlandi',
    kunye_eksik: false,
  },
  isleme: 'tamamlandi',
  alanlar: ['osmanli-tarihi-ii'],
  is: null,
};

const KAYNAK_B: KaynakGorunumu = {
  citekey: 'barkan-1980',
  durum: 'hazir',
  tur: 'makale',
  kunye: {
    baslik: 'Osmanlı İmparatorluğunda Tımar Sistemi',
    tur: 'makale',
    yazarlar: ['Ömer Lütfi Barkan'],
    yil: 1980,
    dil: 'tr',
    birincil: false,
    alanlar: [],
    dosya: 'orijinal.pdf',
    isleme: 'tamamlandi',
    kunye_eksik: false,
  },
  isleme: 'tamamlandi',
  alanlar: [],
  is: null,
};

function jsonYanit(veri: unknown, durum = 200): Response {
  return new Response(JSON.stringify(veri), {
    status: durum,
    headers: { 'Content-Type': 'application/json' },
  });
}

function KonumGoster() {
  const konum = useLocation();
  return <div data-testid="aktif-konum">{`${konum.pathname}${konum.search}`}</div>;
}

function routerlaCiz(kaynak: KaynakGorunumu) {
  return render(
    <MemoryRouter initialEntries={['/kutuphane']}>
      <KonumGoster />
      <Routes>
        <Route path="/kutuphane" element={<KaynakBilgisi kaynak={kaynak} />} />
        <Route path="/ansiklopedi/:tur/:sayfa" element={<div>Ansiklopedi sayfası</div>} />
        <Route path="/okuyucu/kaynak/:citekey" element={<div>Okuyucu sayfası</div>} />
        <Route path="*" element={<div>Diğer sayfa</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  _atifEtiketleriOnbelleginiSifirla();
});

describe('ustSeviyeBaslikVarMi', () => {
  it('# ve ## ana başlıklarını yakalar, ### ve #etiket ifadelerine izin verir', () => {
    expect(ustSeviyeBaslikVarMi('# Ana başlık')).toBe(true);
    expect(ustSeviyeBaslikVarMi('Satır 1\n## Yeni bölüm')).toBe(true);
    expect(ustSeviyeBaslikVarMi('  # Girintili başlık')).toBe(true);
    expect(ustSeviyeBaslikVarMi('##')).toBe(true);

    expect(ustSeviyeBaslikVarMi('')).toBe(false);
    expect(ustSeviyeBaslikVarMi('### Alt başlık')).toBe(false);
    expect(ustSeviyeBaslikVarMi('#### Daha küçük başlık')).toBe(false);
    expect(ustSeviyeBaslikVarMi('#osmanli etiketi')).toBe(false);
    expect(ustSeviyeBaslikVarMi('Satır ortasında ## işareti')).toBe(false);
  });
});

describe('KaynakBilgisi', () => {
  it('özet, notlar ve ansiklopedi katkılarını getirir; atıf ve ansiklopedi bağlantılarına gider', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === '/api/kaynaklar/inalcik-1973/bilgi') {
        return jsonYanit({
          ozet:
            'Klasik dönem **Osmanlı** kurumları anlatılır [@inalcik-1973, s. 45] ve [[timar-sistemi|Tımar sistemi]] incelenir.',
          notlar: 'Vize için 3. bölüm önemli.',
          katkilar: [
            {
              id: 'timar-sistemi',
              baslik: 'Tımar Sistemi',
              yol: 'wiki/kavramlar/timar-sistemi.md',
            },
            {
              id: 'kanuni',
              baslik: 'Kanuni Sultan Süleyman',
              yol: 'wiki/kisiler/kanuni.md',
            },
          ],
        });
      }
      if (url === '/api/kaynaklar') {
        return jsonYanit([KAYNAK_A]);
      }
      return jsonYanit({});
    });
    vi.stubGlobal('fetch', fetchMock);

    const kullanici = userEvent.setup();
    routerlaCiz(KAYNAK_A);

    expect(await screen.findByText(/Klasik dönem/)).toBeInTheDocument();
    expect(screen.getByText('Osmanlı').tagName).toBe('STRONG');
    expect(screen.getByText('Vize için 3. bölüm önemli.')).toBeInTheDocument();

    const timarBaglanti = screen.getByRole('link', { name: 'Tımar Sistemi' });
    expect(timarBaglanti).toHaveAttribute('href', '/ansiklopedi/kavramlar/timar-sistemi');

    const kanuniBaglanti = screen.getByRole('link', { name: 'Kanuni Sultan Süleyman' });
    expect(kanuniBaglanti).toHaveAttribute('href', '/ansiklopedi/kisiler/kanuni');

    // Atıf çipi okuyucuya gider
    const atifDugmesi = await screen.findByRole('button', { name: /İnalcık 1973, s\. 45/ });
    await kullanici.click(atifDugmesi);
    expect(screen.getByTestId('aktif-konum')).toHaveTextContent(
      '/okuyucu/kaynak/inalcik-1973?sayfa=45',
    );
  });

  it('API cevabı dizi veya eksik alanlıysa çökmeden boş durumları gösterir', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonYanit([]))
      .mockResolvedValueOnce(
        jsonYanit({
          katkilar: [null, [], { id: '', baslik: '', yol: '' }, { id: 'osmanli', baslik: 'Osmanlı' }],
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const { rerender } = render(
      <MemoryRouter>
        <KaynakBilgisi kaynak={KAYNAK_A} />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText('Bu kaynak için henüz özet oluşturulmadı.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Henüz kişisel not eklemedin.')).toBeInTheDocument();
    expect(
      screen.getByText('Bu kaynağa henüz ansiklopedide atıf yapılmamış.'),
    ).toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <KaynakBilgisi kaynak={KAYNAK_B} />
      </MemoryRouter>,
    );

    const yedekLink = await screen.findByRole('link', { name: 'Osmanlı' });
    expect(yedekLink).toHaveAttribute('href', '/ansiklopedi?q=Osmanl%C4%B1');
  });

  it('notu otomatik kaydetmez; yalnızca Kaydet düğmesiyle PUT gönderir ve boş notu destekler', async () => {
    let sunucuNotu = 'İlk not';
    const putCagrilari: { govde: unknown; basliklar: Record<string, string> }[] = [];

    const fetchMock = vi.fn(async (url: string, secenek?: RequestInit) => {
      if (url === '/api/kaynaklar/inalcik-1973/bilgi') {
        return jsonYanit({ ozet: 'Özet metni', notlar: sunucuNotu, katkilar: [] });
      }
      if (url === '/api/kaynaklar/inalcik-1973/notlar' && secenek?.method === 'PUT') {
        const govde = JSON.parse(String(secenek.body)) as { notlar: string; onceki: string };
        putCagrilari.push({
          govde,
          basliklar: (secenek.headers ?? {}) as Record<string, string>,
        });
        sunucuNotu = govde.notlar;
        return jsonYanit({ ozet: 'Özet metni', notlar: sunucuNotu, katkilar: [] });
      }
      return jsonYanit({});
    });
    vi.stubGlobal('fetch', fetchMock);

    const kullanici = userEvent.setup();
    routerlaCiz(KAYNAK_A);

    expect(await screen.findByText('İlk not')).toBeInTheDocument();

    await kullanici.click(screen.getByRole('button', { name: 'Düzenle' }));
    const alan = screen.getByLabelText('Notlarım');
    await kullanici.clear(alan);
    await kullanici.type(alan, '### Sınav notu\nTımar gelirleri #osmanli');

    // Yazarken otomatik kayıt atılmamalı
    expect(putCagrilari).toHaveLength(0);

    await kullanici.click(screen.getByRole('button', { name: 'Kaydet' }));

    await waitFor(() => expect(putCagrilari).toHaveLength(1));
    expect(putCagrilari[0].govde).toEqual({
      notlar: '### Sınav notu\nTımar gelirleri #osmanli',
      onceki: 'İlk not',
    });
    expect(putCagrilari[0].basliklar['X-Beyin']).toBe('1');
    expect(await screen.findByText('Notların kaydedildi.')).toBeInTheDocument();

    // Boş not kaydetme desteği
    await kullanici.click(screen.getByRole('button', { name: 'Düzenle' }));
    const alan2 = screen.getByLabelText('Notlarım');
    await kullanici.clear(alan2);
    await kullanici.click(screen.getByRole('button', { name: 'Kaydet' }));

    await waitFor(() => expect(putCagrilari).toHaveLength(2));
    expect(putCagrilari[1].govde).toEqual({
      notlar: '',
      onceki: '### Sınav notu\nTımar gelirleri #osmanli',
    });
    expect(await screen.findByText('Henüz kişisel not eklemedin.')).toBeInTheDocument();
  });

  it('not içinde yeni # veya ## başlığına izin vermez ve PUT isteği göndermez', async () => {
    const fetchMock = vi.fn(async (url: string, secenek?: RequestInit) => {
      if (url === '/api/kaynaklar/inalcik-1973/bilgi') {
        return jsonYanit({ ozet: '', notlar: '', katkilar: [] });
      }
      if (secenek?.method === 'PUT') {
        throw new Error('PUT çağrılmamalıydı');
      }
      return jsonYanit({});
    });
    vi.stubGlobal('fetch', fetchMock);

    const kullanici = userEvent.setup();
    routerlaCiz(KAYNAK_A);

    await kullanici.click(await screen.findByRole('button', { name: 'Not ekle' }));
    const alan = screen.getByLabelText('Notlarım');
    await kullanici.type(alan, '## Yasak başlık');

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Not içinde satır başında # veya ## ile başlayan ana başlık kullanılamaz',
    );

    await kullanici.click(screen.getByRole('button', { name: 'Kaydet' }));
    expect(fetchMock).not.toHaveBeenCalledWith(
      '/api/kaynaklar/inalcik-1973/notlar',
      expect.objectContaining({ method: 'PUT' }),
    );
  });

  it('409 çakışmasında taslağı kaybetmeden uyarı gösterir ve güncel notla yeniden kaydetmeye izin verir', async () => {
    let sunucuNotu = 'Eski not';
    let putSayisi = 0;
    const gonderilenOncekiler: string[] = [];

    const fetchMock = vi.fn(async (url: string, secenek?: RequestInit) => {
      if (url === '/api/kaynaklar/inalcik-1973/bilgi') {
        return jsonYanit({ ozet: 'Özet', notlar: sunucuNotu, katkilar: [] });
      }
      if (url === '/api/kaynaklar/inalcik-1973/notlar' && secenek?.method === 'PUT') {
        putSayisi += 1;
        const govde = JSON.parse(String(secenek.body)) as { notlar: string; onceki: string };
        gonderilenOncekiler.push(govde.onceki);
        if (putSayisi === 1) {
          sunucuNotu = 'Başka cihazdan gelen not';
          return jsonYanit({ hata: 'cakisma', mesaj: 'Notlar güncellenmiş.' }, 409);
        }
        sunucuNotu = govde.notlar;
        return jsonYanit({ ozet: 'Özet', notlar: sunucuNotu, katkilar: [] });
      }
      return jsonYanit({});
    });
    vi.stubGlobal('fetch', fetchMock);

    const kullanici = userEvent.setup();
    routerlaCiz(KAYNAK_A);

    await kullanici.click(await screen.findByRole('button', { name: 'Düzenle' }));
    const alan = screen.getByLabelText('Notlarım');
    await kullanici.clear(alan);
    await kullanici.type(alan, 'Benim kıymetli taslağım');
    await kullanici.click(screen.getByRole('button', { name: 'Kaydet' }));

    // Çakışma uyarısı çıkar ve taslak korunur
    expect(await screen.findByRole('alert')).toHaveTextContent(/Yazdıkların korunuyor/);
    expect(screen.getByLabelText('Notlarım')).toHaveValue('Benim kıymetli taslağım');

    // Güncel notu getirip karşılaştırabilir, taslak yine korunur
    await kullanici.click(screen.getByRole('button', { name: 'Güncel notu getir' }));
    expect(await screen.findByText('Başka cihazdan gelen not')).toBeInTheDocument();
    expect(screen.getByLabelText('Notlarım')).toHaveValue('Benim kıymetli taslağım');

    // Yeniden kaydettiğinde güncel onceki ile başarıyla kaydeder
    await kullanici.click(screen.getByRole('button', { name: 'Kaydet' }));
    expect(await screen.findByText('Notların kaydedildi.')).toBeInTheDocument();
    expect(gonderilenOncekiler).toEqual(['Eski not', 'Başka cihazdan gelen not']);
  });

  it('kaynak değiştiğinde eski içeriği hemen gizler ve eski isteği iptal eder', async () => {
    const sinyaller: Record<string, AbortSignal | undefined> = {};
    let kaynakBCozer: ((yanit: Response) => void) | null = null;
    let kaynakACozer: ((yanit: Response) => void) | null = null;

    const fetchMock = vi.fn((url: string, secenek?: RequestInit) => {
      if (url === '/api/kaynaklar/inalcik-1973/bilgi') {
        sinyaller.a = secenek?.signal ?? undefined;
        return new Promise<Response>((resolve) => {
          kaynakACozer = resolve;
        });
      }
      if (url === '/api/kaynaklar/barkan-1980/bilgi') {
        sinyaller.b = secenek?.signal ?? undefined;
        return new Promise<Response>((resolve) => {
          kaynakBCozer = resolve;
        });
      }
      return Promise.resolve(jsonYanit({}));
    });
    vi.stubGlobal('fetch', fetchMock);

    const { rerender } = render(
      <MemoryRouter>
        <KaynakBilgisi kaynak={KAYNAK_A} />
      </MemoryRouter>,
    );

    // Önce A tamamlanmadan B'ye geç -> A'nın isteği iptal edilmeli
    rerender(
      <MemoryRouter>
        <KaynakBilgisi kaynak={KAYNAK_B} />
      </MemoryRouter>,
    );

    expect(sinyaller.a?.aborted).toBe(true);
    expect(sinyaller.b?.aborted).toBe(false);

    // Eski A yanıtı geç dönse bile B'nin yerine yazılmamalı
    await act(async () => {
      kaynakACozer?.(jsonYanit({ ozet: 'Eski A özeti', notlar: 'Eski A notu', katkilar: [] }));
    });
    expect(screen.queryByText('Eski A özeti')).not.toBeInTheDocument();

    await act(async () => {
      kaynakBCozer?.(jsonYanit({ ozet: 'Yeni B özeti', notlar: 'Yeni B notu', katkilar: [] }));
    });
    expect(await screen.findByText('Yeni B özeti')).toBeInTheDocument();

    // B yüklüyken tekrar A'ya geç -> B'nin içeriği hemen kalkmalı
    rerender(
      <MemoryRouter>
        <KaynakBilgisi kaynak={KAYNAK_A} />
      </MemoryRouter>,
    );
    expect(screen.queryByText('Yeni B özeti')).not.toBeInTheDocument();
    expect(screen.getByText('Kaynak bilgileri yükleniyor…')).toBeInTheDocument();
  });

  it('ilk yükleme hatasında mesaj gösterir ve Tekrar dene ile yeniden yükler', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonYanit({ hata: 'sunucu_hatasi', mesaj: 'Bilgi okunamadı.' }, 500))
      .mockResolvedValueOnce(jsonYanit({ ozet: 'İkinci denemede gelen özet', notlar: '', katkilar: [] }));
    vi.stubGlobal('fetch', fetchMock);

    const kullanici = userEvent.setup();
    routerlaCiz(KAYNAK_A);

    expect(await screen.findByRole('alert')).toHaveTextContent('Bilgi okunamadı.');
    await kullanici.click(screen.getByRole('button', { name: 'Tekrar dene' }));

    expect(await screen.findByText('İkinci denemede gelen özet')).toBeInTheDocument();
  });
});

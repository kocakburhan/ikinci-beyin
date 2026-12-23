import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import OkuyucuSayfasi from '../OkuyucuSayfasi';

const mockGetDocument = vi.fn();
const mockGetPage = vi.fn();
const mockRender = vi.fn();
const mockDestroy = vi.fn();

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerSrc: '' },
  getDocument: (...args: unknown[]) => mockGetDocument(...args),
}));

vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({
  default: '/assets/pdf.worker.min.mjs',
}));

function jsonYanit(veri: unknown, durum = 200): Response {
  return new Response(JSON.stringify(veri), {
    status: durum,
    headers: { 'Content-Type': 'application/json' },
  });
}

function okuyucuyuCiz(adres: string) {
  return render(
    <MemoryRouter initialEntries={[adres]}>
      <Routes>
        <Route path="/okuyucu/*" element={<OkuyucuSayfasi />} />
        <Route path="/kutuphane" element={<div>Kütüphane sayfası</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('OkuyucuSayfasi ve KaynakOkuyucu', () => {
  beforeEach(() => {
    localStorage.clear();
    mockGetDocument.mockReset();
    mockGetPage.mockReset();
    mockRender.mockReset();
    mockDestroy.mockReset();

    mockDestroy.mockResolvedValue(undefined);
    mockRender.mockReturnValue({
      promise: Promise.resolve(),
      cancel: vi.fn(),
    });
    mockGetPage.mockResolvedValue({
      getViewport: ({ scale }: { scale: number }) => ({
        width: 400 * scale,
        height: 600 * scale,
      }),
      render: (...args: unknown[]) => mockRender(...args),
    });
    mockGetDocument.mockReturnValue({
      promise: Promise.resolve({
        numPages: 12,
        getPage: (...args: unknown[]) => mockGetPage(...args),
      }),
      destroy: () => mockDestroy(),
    });

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      setTransform: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('/okuyucu ve /okuyucu/ornek rotaları Kütüphane sayfasına yönlendirir', () => {
    okuyucuyuCiz('/okuyucu');
    expect(screen.getByText('Kütüphane sayfası')).toBeInTheDocument();
    expect(screen.queryByText('ÖRNEK KONU ANLATIMI · OLAY')).not.toBeInTheDocument();

    cleanup();
    okuyucuyuCiz('/okuyucu/ornek');
    expect(screen.getByText('Kütüphane sayfası')).toBeInTheDocument();
  });

  it('s., pdf, slayt ve zaman işaretlerini doğru biçimle çizer ve uzun kaynakta tüm sayfaları birden çizmez', async () => {
    const sayfaDizini = [
      { sira: 1, tur: 'pdf', deger: '1', pdf_sayfa: 1 },
      { sira: 2, tur: 's', deger: '45', pdf_sayfa: 2 },
      { sira: 3, tur: 'slayt', deger: '12', pdf_sayfa: null },
      { sira: 4, tur: 'zaman', deger: '00:12:30', pdf_sayfa: null },
      { sira: 5, tur: 's', deger: '46', pdf_sayfa: 3 },
    ];
    const metinParcalari = [
      '<!-- pdf 1 -->\n\nKapak sayfası içeriği.',
      '<!-- s. 45 -->\n\nKırk beşinci sayfa metni.',
      '<!-- slayt 12 -->\n\nOn ikinci slayt özeti.',
      '<!-- 00:12:30 -->\n\nKayıt dökümü bölümü.',
      '<!-- s. 46 -->\n\nKırk altıncı sayfa metni.',
    ];

    const fetchMock = vi.fn((url: RequestInfo | URL) => {
      const u = String(url);
      if (u === '/api/kaynaklar/inalcik1973') {
        return Promise.resolve(
          jsonYanit({
            citekey: 'inalcik1973',
            durum: 'hazir',
            tur: 'kitap',
            kunye: {
              baslik: 'Osmanlı İmparatorluğu',
              yazarlar: ['İnalcık, Halil'],
              yil: 1973,
              dosya: 'orijinal.pdf',
            },
            isleme: 'tamamlandi',
            alanlar: [],
          }),
        );
      }
      if (u === '/api/kaynaklar/inalcik1973/sayfalar') {
        return Promise.resolve(jsonYanit(sayfaDizini));
      }
      if (u.startsWith('/api/kaynaklar/inalcik1973/metin?')) {
        const params = new URLSearchParams(u.split('?')[1]);
        const bas = Number(params.get('bas'));
        const son = Number(params.get('son'));
        return Promise.resolve(
          jsonYanit({
            citekey: 'inalcik1973',
            uretim: 'ocr',
            metin: metinParcalari.slice(bas - 1, son).join('\n\n'),
          }),
        );
      }
      return Promise.resolve(jsonYanit({ hata: 'bulunamadi', mesaj: 'Bulunamadı' }, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    const kullanici = userEvent.setup();
    okuyucuyuCiz('/okuyucu/kaynak/inalcik1973');

    await screen.findByRole('heading', { name: 'Osmanlı İmparatorluğu' });
    expect(screen.getByText('İnalcık, Halil · 1973')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Kütüphaneye dön/i })).toHaveAttribute(
      'href',
      '/kutuphane?kaynak=inalcik1973',
    );

    // İlk pencere (indeks 0 ve 1): pdf 1 ve s. 45 görünür, uzak sayfalar (s. 46) henüz çizilmez
    await screen.findByText('Kapak sayfası içeriği.');
    expect(screen.getByText('PDF sayfası 1 · basılı numara bilinmiyor')).toBeInTheDocument();
    expect(screen.getByText('s. 45')).toBeInTheDocument();
    expect(screen.queryByText('Kırk altıncı sayfa metni.')).not.toBeInTheDocument();

    // Parametresiz /metin isteği hiç yapılmamalı
    expect(fetchMock).not.toHaveBeenCalledWith(
      '/api/kaynaklar/inalcik1973/metin',
      expect.anything(),
    );

    // Slayt ve zaman işaretlerine ilerle (aynı önbellekten gelir, ek istek yapılmaz)
    await kullanici.click(screen.getByRole('button', { name: /Sonraki sayfa/i }));
    await kullanici.click(screen.getByRole('button', { name: /Sonraki sayfa/i }));

    expect(screen.getByText('Slayt 12')).toBeInTheDocument();
    expect(screen.getByText('00:12:30')).toBeInTheDocument();
    const metinIstekleri = fetchMock.mock.calls.filter(([u]) =>
      String(u).includes('/metin'),
    );
    expect(metinIstekleri).toHaveLength(1);
  });

  it('uzun kaynakta sayfaları parça parça yükler ve önbellekten tekrar istemez', async () => {
    const sayfaDizini = Array.from({ length: 25 }, (_, i) => ({
      sira: i + 1,
      tur: 's',
      deger: String(i + 1),
      pdf_sayfa: i + 1,
    }));
    const metinParcalari = sayfaDizini.map(
      (s) => `<!-- s. ${s.deger} -->\n\nSayfa ${s.deger} içeriği.`,
    );

    const fetchMock = vi.fn((url: RequestInfo | URL) => {
      const u = String(url);
      if (u === '/api/kaynaklar/uzun2026') {
        return Promise.resolve(
          jsonYanit({
            citekey: 'uzun2026',
            durum: 'hazir',
            tur: 'kitap',
            kunye: { baslik: 'Uzun Kitap', dosya: 'kitap.pdf' },
            isleme: 'tamamlandi',
            alanlar: [],
          }),
        );
      }
      if (u === '/api/kaynaklar/uzun2026/sayfalar') {
        return Promise.resolve(jsonYanit(sayfaDizini));
      }
      if (u.startsWith('/api/kaynaklar/uzun2026/metin?')) {
        const params = new URLSearchParams(u.split('?')[1]);
        const bas = Number(params.get('bas'));
        const son = Number(params.get('son'));
        return Promise.resolve(
          jsonYanit({
            citekey: 'uzun2026',
            uretim: 'ocr',
            metin: metinParcalari.slice(bas - 1, son).join('\n\n'),
          }),
        );
      }
      return Promise.resolve(jsonYanit({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    const kullanici = userEvent.setup();
    okuyucuyuCiz('/okuyucu/kaynak/uzun2026');

    await screen.findByText('Sayfa 1 içeriği.');
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/kaynaklar/uzun2026/metin?bas=1&son=10',
      expect.any(Object),
    );
    expect(fetchMock).not.toHaveBeenCalledWith('/api/kaynaklar/uzun2026/metin', expect.anything());

    // İlk 10 sayfa içindeki gezinmede yeni istek atılmaz
    await kullanici.click(screen.getByRole('button', { name: /Sonraki sayfa/i }));
    await kullanici.click(screen.getByRole('button', { name: /Sonraki sayfa/i }));
    expect(
      fetchMock.mock.calls.filter(([u]) => String(u).includes('/metin')),
    ).toHaveLength(1);

    // 10. sayfaya (indeks 9 -> pencere 11. sayfayı ister) atlayınca sonraki aralık yüklenir
    await kullanici.type(screen.getByLabelText('Sayfaya git'), '10');
    await kullanici.click(screen.getByRole('button', { name: 'Sayfaya git' }));

    await screen.findByText('Sayfa 11 içeriği.');
    expect(
      fetchMock.mock.calls.some(([u]) => String(u).includes('/metin?bas=11&')),
    ).toBe(true);
  });

  it('?sayfa=45 ile doğrudan ilgili sayfaya açılır, pdf_sayfa ile eşler ve özgün görünüm göstergesini çizer', async () => {
    mockGetDocument.mockReturnValue({
      promise: Promise.resolve({
        numPages: 310,
        getPage: (...args: unknown[]) => mockGetPage(...args),
      }),
      destroy: () => mockDestroy(),
    });

    const sayfaDizini = [
      { sira: 1, tur: 'pdf', deger: '1', pdf_sayfa: 1 },
      { sira: 2, tur: 'pdf', deger: '2', pdf_sayfa: 2 },
      { sira: 3, tur: 's', deger: '45', pdf_sayfa: 3 },
      { sira: 4, tur: 's', deger: '46', pdf_sayfa: 4 },
    ];
    const metinParcalari = [
      '<!-- pdf 1 -->\n\nÖnsöz başlangıcı.',
      '<!-- pdf 2 -->\n\nİçindekiler.',
      '<!-- s. 45 -->\n\nTımar sistemi açıklaması.',
      '<!-- s. 46 -->\n\nDevam eden sayfa.',
    ];

    const fetchMock = vi.fn((url: RequestInfo | URL) => {
      const u = String(url);
      if (u === '/api/kaynaklar/inalcik1973') {
        return Promise.resolve(
          jsonYanit({
            citekey: 'inalcik1973',
            durum: 'hazir',
            tur: 'kitap',
            kunye: {
              baslik: 'Klasik Çağ',
              yazarlar: ['İnalcık, Halil'],
              yil: 1973,
              dosya: 'orijinal.pdf',
            },
            isleme: 'tamamlandi',
            alanlar: [],
          }),
        );
      }
      if (u === '/api/kaynaklar/inalcik1973/sayfalar') {
        return Promise.resolve(jsonYanit(sayfaDizini));
      }
      if (u.startsWith('/api/kaynaklar/inalcik1973/metin?')) {
        const params = new URLSearchParams(u.split('?')[1]);
        const bas = Number(params.get('bas'));
        const son = Number(params.get('son'));
        return Promise.resolve(
          jsonYanit({
            citekey: 'inalcik1973',
            uretim: 'ocr',
            metin: metinParcalari.slice(bas - 1, son).join('\n\n'),
          }),
        );
      }
      return Promise.resolve(jsonYanit({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    const kullanici = userEvent.setup();
    okuyucuyuCiz('/okuyucu/kaynak/inalcik1973?sayfa=45');

    await screen.findByText('Tımar sistemi açıklaması.');
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/kaynaklar/inalcik1973/sayfalar',
      expect.any(Object),
    );
    expect(fetchMock).not.toHaveBeenCalledWith(
      '/api/kaynaklar/inalcik1973/metin',
      expect.anything(),
    );
    // Özgün görünüm açılmadan pdf.js yüklenmez
    expect(mockGetDocument).not.toHaveBeenCalled();

    // Özgün (PDF) görünümüne geç: s. 45 -> pdf_sayfa: 3 olduğu için PDF 3. sayfa açılır
    await kullanici.click(screen.getByRole('button', { name: 'Özgün' }));

    await waitFor(() => {
      expect(mockGetDocument).toHaveBeenCalledWith(
        expect.objectContaining({
          url: '/api/kaynaklar/inalcik1973/dosya',
          disableAutoFetch: true,
          disableStream: true,
        }),
      );
    });
    await waitFor(() => {
      expect(mockGetPage).toHaveBeenCalledWith(3);
    });
    expect(screen.getByText('s. 45 · PDF 3/310')).toBeInTheDocument();

    // PDF görünümünde sonraki sayfaya (4) geç -> "s. 46 · PDF 4/310"
    await kullanici.click(screen.getByRole('button', { name: /Sonraki/i }));
    await waitFor(() => {
      expect(mockGetPage).toHaveBeenCalledWith(4);
    });
    expect(screen.getByText('s. 46 · PDF 4/310')).toBeInTheDocument();

    // Basılı numara bilinmeyen PDF sayfasına (1) git -> yalnız "PDF 1/310"
    await kullanici.type(screen.getByLabelText('Sayfaya git'), '1');
    await kullanici.click(screen.getByRole('button', { name: 'Sayfaya git' }));
    await waitFor(() => {
      expect(mockGetPage).toHaveBeenCalledWith(1);
    });
    expect(screen.getByText('PDF 1/310')).toBeInTheDocument();

    // PDF 4. sayfaya dönüp Metin'e geç -> s. 46 aktif olmalı
    await kullanici.type(screen.getByLabelText('Sayfaya git'), '4');
    await kullanici.click(screen.getByRole('button', { name: 'Sayfaya git' }));
    await kullanici.click(screen.getByRole('button', { name: 'Metin' }));
    const aktifBolum = document.querySelector('[data-aktif-sayfa="evet"]');
    expect(aktifBolum?.getAttribute('aria-label')).toBe('s. 46');
  });

  it('kaynak hazırlanıyorken "Kaynak hâlâ hazırlanıyor" mesajını gösterir', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: RequestInfo | URL) => {
        const u = String(url);
        if (u === '/api/kaynaklar/bekleyen2026') {
          return Promise.resolve(
            jsonYanit({
              citekey: 'bekleyen2026',
              durum: 'kaydet',
              tur: 'ders-notu',
              kunye: { baslik: 'Bekleyen Kaynak', dosya: 'orijinal.pdf' },
              isleme: 'bekliyor',
              alanlar: [],
            }),
          );
        }
        return Promise.resolve(jsonYanit({}, 404));
      }),
    );

    okuyucuyuCiz('/okuyucu/kaynak/bekleyen2026');

    expect(
      await screen.findByRole('heading', { name: 'Kaynak hâlâ hazırlanıyor' }),
    ).toBeInTheDocument();
  });

  it('sayfa işareti olmayan web kaynağında metnin tamamını gösterir', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: RequestInfo | URL) => {
        const u = String(url);
        if (u === '/api/kaynaklar/web2026') {
          return Promise.resolve(
            jsonYanit({
              citekey: 'web2026',
              durum: 'hazir',
              tur: 'web',
              kunye: { baslik: 'Web Yazısı' },
              isleme: 'tamamlandi',
              alanlar: [],
            }),
          );
        }
        if (u === '/api/kaynaklar/web2026/sayfalar') return Promise.resolve(jsonYanit([]));
        if (u === '/api/kaynaklar/web2026/metin') {
          return Promise.resolve(
            jsonYanit({ citekey: 'web2026', uretim: 'donusturme', metin: 'Web sayfasının ana metni.' }),
          );
        }
        return Promise.resolve(jsonYanit({}, 404));
      }),
    );

    okuyucuyuCiz('/okuyucu/kaynak/web2026');

    expect(await screen.findByText('Web sayfasının ana metni.')).toBeInTheDocument();
  });

  it('kaynak bulunamadığında bulunamadı durumunu gösterir', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          jsonYanit({ hata: 'kaynak_bulunamadi', mesaj: 'Kaynak bulunamadı.' }, 404),
        ),
      ),
    );

    okuyucuyuCiz('/okuyucu/kaynak/olmayan2026');

    expect(await screen.findByRole('heading', { name: 'Kaynak bulunamadı' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Kütüphaneye dön' })).toHaveAttribute(
      'href',
      '/kutuphane',
    );
  });

  it('fotoğraf (gorsel) kaynakta metin yoksa özgün görüntüyü gösterir', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: RequestInfo | URL) => {
        const u = String(url);
        if (u === '/api/kaynaklar/belge1920') {
          return Promise.resolve(
            jsonYanit({
              citekey: 'belge1920',
              durum: 'hazir',
              tur: 'gorsel',
              kunye: {
                baslik: 'Arşiv Fotoğrafı',
                tur: 'gorsel',
                dosya: 'orijinal.jpg',
              },
              isleme: 'tamamlandi',
              alanlar: [],
            }),
          );
        }
        return Promise.resolve(
          jsonYanit({ hata: 'metin_bulunamadi', mesaj: 'Kaynak metni bulunamadı.' }, 404),
        );
      }),
    );

    okuyucuyuCiz('/okuyucu/kaynak/belge1920');

    const gorsel = await screen.findByRole('img', { name: 'Arşiv Fotoğrafı' });
    expect(gorsel).toHaveAttribute('src', '/api/kaynaklar/belge1920/dosya');
  });

  it('sayfa işareti olmayan görsel kaynakta özgün görüntüden Metin görünümüne geçince OCR metnini gösterir', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: RequestInfo | URL) => {
        const u = String(url);
        if (u === '/api/kaynaklar/masraf1920') {
          return Promise.resolve(
            jsonYanit({
              citekey: 'masraf1920',
              durum: 'hazir',
              tur: 'gorsel',
              kunye: {
                baslik: 'masraf-defteri',
                tur: 'gorsel',
                dosya: 'orijinal.png',
              },
              isleme: 'tamamlandi',
              alanlar: [],
              icindekiler: [],
            }),
          );
        }
        if (u === '/api/kaynaklar/masraf1920/sayfalar') {
          return Promise.resolve(jsonYanit([]));
        }
        if (u === '/api/kaynaklar/masraf1920/metin') {
          return Promise.resolve(
            jsonYanit({
              citekey: 'masraf1920',
              uretim: 'ocr',
              metin: 'Saray masraf defteri kaydı.',
            }),
          );
        }
        return Promise.resolve(jsonYanit({}, 404));
      }),
    );

    const kullanici = userEvent.setup();
    okuyucuyuCiz('/okuyucu/kaynak/masraf1920');

    const gorsel = await screen.findByRole('img', { name: 'masraf-defteri' });
    expect(gorsel).toHaveAttribute('src', '/api/kaynaklar/masraf1920/dosya');

    await kullanici.click(screen.getByRole('button', { name: 'Metin' }));
    expect(await screen.findByText('Saray masraf defteri kaydı.')).toBeInTheDocument();
  });

  it('içindekiler bağlantısına tıklayınca ilgili sayfaya atlar', async () => {
    const sayfaDizini = [
      { sira: 1, tur: 'pdf', deger: '1', pdf_sayfa: 1 },
      { sira: 2, tur: 'pdf', deger: '2', pdf_sayfa: 2 },
    ];
    const metinParcalari = [
      '<!-- pdf 1 -->\n\nBirinci sayfa metni.',
      '<!-- pdf 2 -->\n\nDirlik gelirleri ikinci sayfada.',
    ];

    vi.stubGlobal(
      'fetch',
      vi.fn((url: RequestInfo | URL) => {
        const u = String(url);
        if (u === '/api/kaynaklar/defter1998') {
          return Promise.resolve(
            jsonYanit({
              citekey: 'defter1998',
              durum: 'hazir',
              tur: 'kitap',
              kunye: {
                baslik: 'Tahrir defterlerinde dirlik kayıtları',
                yazarlar: ['Ayşe Demir'],
                yil: 1998,
                dosya: 'orijinal.pdf',
              },
              isleme: 'tamamlandi',
              alanlar: [],
              icindekiler: [
                { baslik: 'Giriş', sayfa: 's. 1', duzey: 0 },
                { baslik: 'Dirlik kayıtları', sayfa: 's. 2', duzey: 0 },
              ],
            }),
          );
        }
        if (u === '/api/kaynaklar/defter1998/sayfalar') {
          return Promise.resolve(jsonYanit(sayfaDizini));
        }
        if (u.startsWith('/api/kaynaklar/defter1998/metin?')) {
          const params = new URLSearchParams(u.split('?')[1]);
          const bas = Number(params.get('bas'));
          const son = Number(params.get('son'));
          return Promise.resolve(
            jsonYanit({
              citekey: 'defter1998',
              uretim: 'donusturme',
              metin: metinParcalari.slice(bas - 1, son).join('\n\n'),
            }),
          );
        }
        return Promise.resolve(jsonYanit({}, 404));
      }),
    );

    const kullanici = userEvent.setup();
    okuyucuyuCiz('/okuyucu/kaynak/defter1998');

    await screen.findByText('Birinci sayfa metni.');
    const gezinti = screen.getByRole('navigation', { name: 'Metin sayfa gezinmesi' });
    expect(gezinti).toHaveTextContent('1 / 2');

    await kullanici.click(screen.getByRole('link', { name: /Dirlik kayıtları/ }));
    expect(gezinti).toHaveTextContent('2 / 2');
    const aktifBolum = document.querySelector('[data-aktif-sayfa="evet"]');
    expect(aktifBolum).toHaveTextContent('Dirlik gelirleri ikinci sayfada.');
  });

  it('adreste sayfa yoksa sunucudaki son sayfadan açar ve "Başa dön" bildirimi gösterir', async () => {
    const sayfaDizini = [
      { sira: 1, tur: 's', deger: '45', pdf_sayfa: 1 },
      { sira: 2, tur: 's', deger: '46', pdf_sayfa: 2 },
    ];
    const metinParcalari = [
      '<!-- s. 45 -->\n\nKırk beşinci sayfa metni.',
      '<!-- s. 46 -->\n\nKırk altıncı sayfa metni.',
    ];

    const fetchMock = vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
      const u = String(url);
      if (u === '/api/kaynaklar/inalcik1973') {
        return Promise.resolve(
          jsonYanit({
            citekey: 'inalcik1973',
            durum: 'hazir',
            tur: 'kitap',
            kunye: { baslik: 'Klasik Çağ', dosya: 'orijinal.pdf' },
            isleme: 'tamamlandi',
            alanlar: [],
          }),
        );
      }
      if (u === '/api/kaynaklar/inalcik1973/sayfalar') {
        return Promise.resolve(jsonYanit(sayfaDizini));
      }
      if (u.startsWith('/api/kaynaklar/inalcik1973/metin?')) {
        const params = new URLSearchParams(u.split('?')[1]);
        const bas = Number(params.get('bas'));
        const son = Number(params.get('son'));
        return Promise.resolve(
          jsonYanit({
            citekey: 'inalcik1973',
            uretim: 'ocr',
            metin: metinParcalari.slice(bas - 1, son).join('\n\n'),
          }),
        );
      }
      if (u === '/api/kaynaklar/inalcik1973/okuma-konumu' && init?.method === 'PUT') {
        const body = JSON.parse(String(init.body ?? '{}'));
        return Promise.resolve(jsonYanit(body));
      }
      if (u === '/api/kaynaklar/inalcik1973/okuma-konumu') {
        return Promise.resolve(jsonYanit({ sayfa: 's. 46' }));
      }
      if (u === '/api/kaynaklar/inalcik1973/vurgular') {
        return Promise.resolve(jsonYanit([]));
      }
      return Promise.resolve(jsonYanit({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    const kullanici = userEvent.setup();
    okuyucuyuCiz('/okuyucu/kaynak/inalcik1973');

    await screen.findByText('Kırk altıncı sayfa metni.');
    const aktifBolum = document.querySelector('[data-aktif-sayfa="evet"]');
    expect(aktifBolum?.getAttribute('aria-label')).toBe('s. 46');
    expect(await screen.findByText(/Kaldığın yerden açıldı/)).toBeInTheDocument();

    await kullanici.click(screen.getByRole('button', { name: 'Başa dön' }));

    const ilkBolum = document.querySelector('[data-aktif-sayfa="evet"]');
    expect(ilkBolum?.getAttribute('aria-label')).toBe('s. 45');
    expect(screen.queryByText(/Kaldığın yerden açıldı/)).not.toBeInTheDocument();
  });

  it('sayfa değişimini en çok 5 saniyede bir yazar ve çıkarken bekleyeni bir kez yazar', async () => {
    const sayfaDizini = [
      { sira: 1, tur: 's', deger: '45', pdf_sayfa: 1 },
      { sira: 2, tur: 's', deger: '46', pdf_sayfa: 2 },
      { sira: 3, tur: 's', deger: '47', pdf_sayfa: 3 },
    ];
    const metinParcalari = [
      '<!-- s. 45 -->\n\nBirinci sayfa metni.',
      '<!-- s. 46 -->\n\nİkinci sayfa metni.',
      '<!-- s. 47 -->\n\nÜçüncü sayfa metni.',
    ];
    const yazilanlar: Array<string | null> = [];

    const fetchMock = vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
      const u = String(url);
      if (u === '/api/kaynaklar/inalcik1973') {
        return Promise.resolve(
          jsonYanit({
            citekey: 'inalcik1973',
            durum: 'hazir',
            tur: 'kitap',
            kunye: { baslik: 'Klasik Çağ', dosya: 'orijinal.pdf' },
            isleme: 'tamamlandi',
            alanlar: [],
          }),
        );
      }
      if (u === '/api/kaynaklar/inalcik1973/sayfalar') {
        return Promise.resolve(jsonYanit(sayfaDizini));
      }
      if (u.startsWith('/api/kaynaklar/inalcik1973/metin?')) {
        const params = new URLSearchParams(u.split('?')[1]);
        const bas = Number(params.get('bas'));
        const son = Number(params.get('son'));
        return Promise.resolve(
          jsonYanit({
            citekey: 'inalcik1973',
            uretim: 'ocr',
            metin: metinParcalari.slice(bas - 1, son).join('\n\n'),
          }),
        );
      }
      if (u === '/api/kaynaklar/inalcik1973/okuma-konumu' && init?.method === 'PUT') {
        const body = JSON.parse(String(init.body ?? '{}'));
        yazilanlar.push(body.sayfa ?? null);
        return Promise.resolve(jsonYanit(body));
      }
      if (u === '/api/kaynaklar/inalcik1973/okuma-konumu') {
        return Promise.resolve(jsonYanit({ sayfa: null }));
      }
      if (u === '/api/kaynaklar/inalcik1973/vurgular') {
        return Promise.resolve(jsonYanit([]));
      }
      return Promise.resolve(jsonYanit({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    const kullanici = userEvent.setup();
    const { unmount } = okuyucuyuCiz('/okuyucu/kaynak/inalcik1973');

    await screen.findByText('Birinci sayfa metni.');

    await kullanici.click(screen.getByRole('button', { name: /Sonraki sayfa/i }));
    await waitFor(() => {
      expect(yazilanlar).toContain('s. 46');
    });

    // Hemen yapılan ikinci değişiklik 5 sn dolmadan yazılmaz.
    await kullanici.click(screen.getByRole('button', { name: /Sonraki sayfa/i }));
    expect(document.querySelector('[data-aktif-sayfa="evet"]')?.getAttribute('aria-label')).toBe(
      's. 47',
    );
    expect(yazilanlar.filter((s) => s === 's. 47')).toHaveLength(0);

    unmount();

    await waitFor(() => {
      expect(yazilanlar.filter((s) => s === 's. 47')).toHaveLength(1);
    });
  });
});

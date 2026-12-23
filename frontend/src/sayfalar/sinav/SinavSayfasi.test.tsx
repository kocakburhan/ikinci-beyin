import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SinavSayfasi from '../SinavSayfasi';
import { BAGLANTI_GEREKLI } from '../../cevrimdisi/useCevrimdisi';
import type { SinavDetayi } from './tipler';
import type { TarayiciKonusmaTanima } from './useKonusmaTanima';

function jsonYanit(veri: unknown, status = 200): Response {
  return new Response(JSON.stringify(veri), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const DERS_PROJESI = {
  id: 'osmanli-tarihi-2',
  ad: 'Osmanlı Tarihi II',
  tur: 'ders',
  arsivli: false,
  olusturuldu: 1700000000,
  guncellendi: 1700000000,
};

function sinavDetayYap(ek: Partial<SinavDetayi> = {}): SinavDetayi {
  return {
    proje_id: 'osmanli-tarihi-2',
    dosya: 'vize-deneme-1',
    sinav_turu: 'deneme',
    sinav: 'vize',
    tarih: '2026-12-06',
    bicim: 'karma',
    sure_dakika: 45,
    toplam_puan: 100,
    alinan_puan: null,
    soru_sayisi: 2,
    durum: 'cevaplaniyor',
    is_id: null,
    oturum: { baslangic: '2026-12-06T10:00:00Z', kalan_saniye: 1200 },
    konu_sonuclari: [],
    sorular: [
      {
        no: 1,
        puan: 50,
        metin: 'Tımar sisteminin klasik dönemdeki işleyişini açıklayınız.',
        siklar: null,
        konular: [{ id: 'timar', baslik: 'Tımar', yol: 'wiki/kavramlar/timar.md' }],
        cevap: '',
        degerlendirme: null,
        ornek_cevap: null,
      },
      {
        no: 2,
        puan: 50,
        metin: 'Mohaç Meydan Muharebesi hangi yılda gerçekleşti?',
        siklar: [
          { harf: 'A', metin: '1521' },
          { harf: 'B', metin: '1526' },
          { harf: 'C', metin: '1529' },
        ],
        konular: [{ id: 'mohac', baslik: 'Mohaç', yol: 'wiki/olaylar/mohac.md' }],
        cevap: null,
        degerlendirme: null,
        ornek_cevap: null,
      },
    ],
    ...ek,
  };
}

function renderSinav(adres = '/projeler/osmanli-tarihi-2/sinav/vize-deneme-1') {
  return render(
    <MemoryRouter initialEntries={[adres]}>
      <Routes>
        <Route path="/projeler/:projeId/sinav/:dosya" element={<SinavSayfasi />} />
        <Route path="/okuyucu/*" element={<div>Okuyucu ekranı</div>} />
        <Route path="/tekrar" element={<div>Tekrar ekranı</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

function cevrimdisiOlayi(onLine: { mockReturnValue: (d: boolean) => unknown }, cevrimdisi: boolean) {
  onLine.mockReturnValue(!cevrimdisi);
  act(() => {
    window.dispatchEvent(new Event(cevrimdisi ? 'offline' : 'online'));
  });
}

function cevrimdisiKontrol(dugme: HTMLElement) {
  expect(dugme).toBeDisabled();
  expect(dugme).toHaveAttribute('aria-describedby', 'cevrimdisi-aciklama');
  expect(dugme).toHaveAttribute('title', BAGLANTI_GEREKLI);
}

describe('SinavSayfasi', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    delete (window as unknown as Record<string, unknown>).SpeechRecognition;
    delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
  });

  it('hazır sınavda "Sınavı başlat" POST /baslat çağırır ve soruları açar', async () => {
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/projeler/osmanli-tarihi-2') return Promise.resolve(jsonYanit(DERS_PROJESI));
      if (url === '/api/sinavlar/osmanli-tarihi-2/vize-deneme-1') {
        return Promise.resolve(jsonYanit(sinavDetayYap({ durum: 'hazir', oturum: null })));
      }
      if (url === '/api/sinavlar/osmanli-tarihi-2/vize-deneme-1/baslat' && init?.method === 'POST') {
        return Promise.resolve(
          jsonYanit({ oturum: { baslangic: '2026-12-06T10:00:00Z', kalan_saniye: 2700 } }),
        );
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderSinav();

    const baslatDugmesi = await screen.findByRole('button', { name: 'Sınavı başlat' });
    fireEvent.click(baslatDugmesi);

    expect(await screen.findByText('SORU 1 / 2')).toBeInTheDocument();
    expect(screen.getByText('Kalan 45:00')).toBeInTheDocument();
  });

  it('otomatik taslak kaydı (~1 sn sonra PUT) ve ağ hatasında yeniden deneme çalışır', async () => {
    let putSayisi = 0;
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/projeler/osmanli-tarihi-2') return Promise.resolve(jsonYanit(DERS_PROJESI));
      if (url === '/api/sinavlar/osmanli-tarihi-2/vize-deneme-1') {
        return Promise.resolve(jsonYanit(sinavDetayYap()));
      }
      if (url === '/api/sinavlar/osmanli-tarihi-2/vize-deneme-1/cevaplar/1' && init?.method === 'PUT') {
        putSayisi += 1;
        if (putSayisi === 1) {
          return Promise.reject(new TypeError('network error'));
        }
        return Promise.resolve(jsonYanit({ kaydedildi: '2026-12-06T10:05:00Z' }));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderSinav();
    const alan = await screen.findByPlaceholderText('Cevabını buraya yaz…');

    vi.useFakeTimers();
    fireEvent.change(alan, { target: { value: 'Tımar askerî hizmet karşılığıdır.' } });

    // 500 ms geçince henüz gönderilmemiş olmalı
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(putSayisi).toBe(0);

    // 1000 ms tamamlanınca ilk PUT gider (ağ hatası verir)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(putSayisi).toBe(1);
    expect(screen.getByRole('button', { name: 'Tekrar dene' })).toBeInTheDocument();

    // Tekrar dene tıklandığında ikinci PUT başarılı olur
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Tekrar dene' }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(putSayisi).toBe(2);
    expect(screen.getByText('Kaydedildi')).toBeInTheDocument();
  });

  it('409 sinav_kilitli hatasında kullanıcıya sade mesaj gösterir', async () => {
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/projeler/osmanli-tarihi-2') return Promise.resolve(jsonYanit(DERS_PROJESI));
      if (url === '/api/sinavlar/osmanli-tarihi-2/vize-deneme-1') {
        return Promise.resolve(jsonYanit(sinavDetayYap()));
      }
      if (url === '/api/sinavlar/osmanli-tarihi-2/vize-deneme-1/cevaplar/1' && init?.method === 'PUT') {
        return Promise.resolve(jsonYanit({ hata: 'sinav_kilitli', mesaj: 'Locked' }, 409));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderSinav();
    const alan = await screen.findByPlaceholderText('Cevabını buraya yaz…');

    vi.useFakeTimers();
    fireEvent.change(alan, { target: { value: 'Yeni cevap' } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1100);
    });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Sınav değerlendirmeye alındığı için cevaplar artık değiştirilemez.',
    );
  });

  it('test sorusunda şık seçilince harf ("B") gönderilir ve gönder onayında boş soru sayısı gösterilir', async () => {
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/projeler/osmanli-tarihi-2') return Promise.resolve(jsonYanit(DERS_PROJESI));
      if (url === '/api/sinavlar/osmanli-tarihi-2/vize-deneme-1') {
        return Promise.resolve(jsonYanit(sinavDetayYap()));
      }
      if (url === '/api/sinavlar/osmanli-tarihi-2/vize-deneme-1/cevaplar/2' && init?.method === 'PUT') {
        return Promise.resolve(jsonYanit({ kaydedildi: '2026-12-06T10:06:00Z' }));
      }
      if (url === '/api/sinavlar/osmanli-tarihi-2/vize-deneme-1/gonder' && init?.method === 'POST') {
        return Promise.resolve(jsonYanit({ is_id: 55 }, 202));
      }
      if (url === '/api/isler/55') {
        return Promise.resolve(
          jsonYanit({
            id: 55,
            tur: 'ajan_sinav_degerlendir',
            yuk: '{}',
            durum: 'calisiyor',
            deneme: 1,
            en_fazla_deneme: 3,
            sonraki_deneme: null,
            hata_mesaji: null,
            olusturuldu: 1,
            guncellendi: 1,
            basladi: 1,
            bitti: null,
            kira_bitis: null,
            ilerleme: 20,
            ilerleme_metni: 'Sorular okunuyor',
          }),
        );
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderSinav();

    // 2. soruya (test sorusu) geç
    fireEvent.click(await screen.findByRole('button', { name: 'Sonraki' }));
    expect(screen.getByText('SORU 2 / 2')).toBeInTheDocument();

    // B şıkkını seç
    fireEvent.click(screen.getByRole('radio', { name: /B\s*1526/ }));

    await waitFor(() => {
      const putCagrisi = fetchMock.mock.calls.find(
        ([u, i]) =>
          u === '/api/sinavlar/osmanli-tarihi-2/vize-deneme-1/cevaplar/2' && i?.method === 'PUT',
      );
      expect(putCagrisi).toBeDefined();
      expect(JSON.parse(String(putCagrisi?.[1]?.body))).toEqual({ metin: 'B' });
    });

    // Gönder onay diyaloğunu aç: 1. soru boş olduğu için "1 soru boş bırakıldı" yazmalı
    fireEvent.click(screen.getByRole('button', { name: 'Cevaplarımı gönder' }));
    expect(screen.getByText('1 soru boş bırakıldı')).toBeInTheDocument();

    // Onayla → değerlendiriliyor ekranına geçer
    fireEvent.click(screen.getByRole('button', { name: 'Evet, gönder' }));
    expect(await screen.findByText('Sınavın değerlendiriliyor…')).toBeInTheDocument();
  });

  it('konuşma tanıma yokken "Sesle cevapla" gizlenir; desteklenirken metni ekler', async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/projeler/osmanli-tarihi-2') return Promise.resolve(jsonYanit(DERS_PROJESI));
      if (url === '/api/sinavlar/osmanli-tarihi-2/vize-deneme-1') {
        return Promise.resolve(jsonYanit(sinavDetayYap()));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    // 1. Destek yokken düğme gizli
    const ilk = renderSinav();
    await screen.findByPlaceholderText('Cevabını buraya yaz…');
    expect(screen.queryByRole('button', { name: /Sesle cevapla/ })).not.toBeInTheDocument();
    ilk.unmount();

    // 2. Taklit SpeechRecognition ile metin ekleme
    let sonOrnek: TarayiciKonusmaTanima | null = null;
    class SahteKonusmaTanima implements TarayiciKonusmaTanima {
      lang = '';
      continuous = false;
      interimResults = true;
      onresult: TarayiciKonusmaTanima['onresult'] = null;
      onerror: TarayiciKonusmaTanima['onerror'] = null;
      onend: TarayiciKonusmaTanima['onend'] = null;
      start = vi.fn();
      stop = vi.fn();
      constructor() {
        sonOrnek = this;
      }
    }
    (window as unknown as Record<string, unknown>).SpeechRecognition = SahteKonusmaTanima;

    renderSinav();
    const alan = await screen.findByPlaceholderText('Cevabını buraya yaz…');
    const sesDugmesi = screen.getByRole('button', { name: /Sesle cevapla/ });
    fireEvent.click(sesDugmesi);

    expect(sonOrnek).not.toBeNull();
    expect(sonOrnek!.lang).toBe('tr-TR');
    expect(sonOrnek!.continuous).toBe(true);
    expect(sonOrnek!.start).toHaveBeenCalled();

    act(() => {
      sonOrnek!.onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: { isFinal: true, length: 1, 0: { transcript: 'Sipahi cebelü beslerdi.' } },
        },
      });
    });

    expect(alan).toHaveValue('Sipahi cebelü beslerdi.');
  });

  it('değerlendirme görünümünde ölçütler, null alanlar, örnek cevap açma ve kartlara çevir akışı çalışır', async () => {
    const degerlendirilmis = sinavDetayYap({
      durum: 'degerlendirildi',
      alinan_puan: 72,
      toplam_puan: 100,
      oturum: null,
      konu_sonuclari: [
        { konu: 'timar', baslik: 'Tımar', yol: 'wiki/kavramlar/timar.md', oran: 0.7 },
      ],
      sorular: [
        {
          no: 1,
          puan: 50,
          metin: 'Tımar nedir? <script>window.__xss=1</script>',
          siklar: null,
          konular: [{ id: 'timar', baslik: 'Tımar', yol: 'wiki/kavramlar/timar.md' }],
          cevap: 'Vergi gelirinin hizmet karşılığı bırakılmasıdır.',
          degerlendirme: {
            puan: 36,
            tam_puan: 50,
            olcutler: [
              { ad: 'Doğruluk', puan: 9, tam: 10 },
              { ad: 'Kapsam', puan: 6, tam: 10 },
            ],
            dogru_sik: null,
            guclu: 'Tanım açık ve doğru.',
            eksik: '16. yüzyıl dönüşümü eksik.',
            yanlis: null,
          },
          ornek_cevap: 'Tımar klasik düzenin temelidir [@inalcik1973, s. 109]. <script>alert(1)</script>',
        },
        {
          no: 2,
          puan: 50,
          metin: 'Mohaç hangi yıl?',
          siklar: [
            { harf: 'A', metin: '1521' },
            { harf: 'B', metin: '1526' },
          ],
          konular: [],
          cevap: 'A',
          degerlendirme: {
            puan: 0,
            tam_puan: 50,
            olcutler: null,
            dogru_sik: 'B',
            guclu: null,
            eksik: null,
            yanlis: '1521 Belgrad seferidir.',
          },
          ornek_cevap: null,
        },
      ],
    });

    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/projeler/osmanli-tarihi-2') return Promise.resolve(jsonYanit(DERS_PROJESI));
      if (url === '/api/sinavlar/osmanli-tarihi-2/vize-deneme-1') {
        return Promise.resolve(jsonYanit(degerlendirilmis));
      }
      if (
        url === '/api/sinavlar/osmanli-tarihi-2/vize-deneme-1/kartlara-cevir' &&
        init?.method === 'POST'
      ) {
        return Promise.resolve(jsonYanit({ is_id: 88 }, 202));
      }
      if (url === '/api/isler/88') {
        return Promise.resolve(
          jsonYanit({
            id: 88,
            tur: 'ajan_sinav_kartlar',
            yuk: '{}',
            durum: 'bitti',
            deneme: 1,
            en_fazla_deneme: 3,
            sonraki_deneme: null,
            hata_mesaji: null,
            olusturuldu: 1,
            guncellendi: 2,
            basladi: 1,
            bitti: 2,
            kira_bitis: null,
            ilerleme: 100,
            ilerleme_metni: null,
          }),
        );
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderSinav();

    expect(await screen.findByText('Değerlendirme özeti')).toBeInTheDocument();
    expect(screen.getByText('72')).toBeInTheDocument();
    expect(screen.getByText('Doğruluk')).toBeInTheDocument();
    expect(screen.getByText('9/10')).toBeInTheDocument();
    expect(screen.getByText('Tanım açık ve doğru.')).toBeInTheDocument();
    expect(screen.getByText('16. yüzyıl dönüşümü eksik.')).toBeInTheDocument();
    // Soru 1'de yanlis null, Soru 2'de yanlis var (toplam 1 tane "Yanlış:" görünür)
    expect(screen.getAllByText('Yanlış:')).toHaveLength(1);
    expect(screen.getByText('1521 Belgrad seferidir.')).toBeInTheDocument();

    // <script> güvenliği: DOM'da script etiketi olmamalı
    expect(document.querySelector('script')).toBeNull();

    // Örnek cevabı gör düğmesi açılır, atıf çipi görünür
    fireEvent.click(screen.getByRole('button', { name: 'Örnek cevabı gör' }));
    expect(await screen.findByText(/Tımar klasik düzenin temelidir/)).toBeInTheDocument();
    expect(document.querySelector('[data-citekey="inalcik1973"]')).toBeInTheDocument();
    expect(document.querySelector('script')).toBeNull();

    // Kartlara çevir akışı → iş biter → "Kartlar eklendi" ve "Tekrara git" (/tekrar?proje=osmanli-tarihi-2)
    fireEvent.click(screen.getByRole('button', { name: 'Eksikleri karta çevir' }));
    expect(await screen.findByText('Kartlar eklendi')).toBeInTheDocument();
    const tekrarLinki = screen.getByRole('link', { name: 'Tekrara git' });
    expect(tekrarLinki).toHaveAttribute('href', '/tekrar?proje=osmanli-tarihi-2');
  });

  it('çıkmış sınav yalnızca okunur soru listesi gösterir', async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/projeler/osmanli-tarihi-2') return Promise.resolve(jsonYanit(DERS_PROJESI));
      if (url === '/api/sinavlar/osmanli-tarihi-2/vize-deneme-1') {
        return Promise.resolve(
          jsonYanit(sinavDetayYap({ sinav_turu: 'cikmis', durum: 'cikmis', oturum: null })),
        );
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderSinav();

    expect(await screen.findByText('Çıkmış sınav soruları yalnızca okunur.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sınavı başlat' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cevaplarımı gönder' })).not.toBeInTheDocument();
  });

  it('çevrimdışıyken "Sınavı başlat" devre dışı kalır, çevrimiçi olunca açılır', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/projeler/osmanli-tarihi-2') return Promise.resolve(jsonYanit(DERS_PROJESI));
        if (url === '/api/sinavlar/osmanli-tarihi-2/vize-deneme-1') {
          return Promise.resolve(jsonYanit(sinavDetayYap({ durum: 'hazir', oturum: null })));
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);

    renderSinav();
    const baslat = await screen.findByRole('button', { name: 'Sınavı başlat' });
    expect(baslat).toBeEnabled();

    cevrimdisiOlayi(onLine, true);
    cevrimdisiKontrol(baslat);

    cevrimdisiOlayi(onLine, false);
    expect(baslat).toBeEnabled();
  });

  it('çevrimdışıyken "Cevaplarımı gönder" ve onay düğmesi devre dışı kalır, gezinme etkin kalır', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/projeler/osmanli-tarihi-2') return Promise.resolve(jsonYanit(DERS_PROJESI));
        if (url === '/api/sinavlar/osmanli-tarihi-2/vize-deneme-1') {
          return Promise.resolve(jsonYanit(sinavDetayYap()));
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);

    renderSinav();
    const gonder = await screen.findByRole('button', { name: 'Cevaplarımı gönder' });
    expect(gonder).toBeEnabled();
    fireEvent.click(gonder);
    const onayla = screen.getByRole('button', { name: 'Evet, gönder' });
    expect(onayla).toBeEnabled();

    cevrimdisiOlayi(onLine, true);
    cevrimdisiKontrol(gonder);
    cevrimdisiKontrol(onayla);
    expect(screen.getByRole('button', { name: 'Sonraki' })).toBeEnabled();

    cevrimdisiOlayi(onLine, false);
    expect(gonder).toBeEnabled();
    expect(onayla).toBeEnabled();
  });

  it('çevrimdışıyken "Eksikleri karta çevir" devre dışı kalır, çevrimiçi olunca açılır', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/projeler/osmanli-tarihi-2') return Promise.resolve(jsonYanit(DERS_PROJESI));
        if (url === '/api/sinavlar/osmanli-tarihi-2/vize-deneme-1') {
          return Promise.resolve(
            jsonYanit(
              sinavDetayYap({
                durum: 'degerlendirildi',
                alinan_puan: 72,
                oturum: null,
                sorular: [
                  {
                    no: 1,
                    puan: 100,
                    metin: 'Tımar nedir?',
                    siklar: null,
                    konular: [{ id: 'timar', baslik: 'Tımar', yol: 'wiki/kavramlar/timar.md' }],
                    cevap: 'Bir gelir bırakma düzeni.',
                    degerlendirme: {
                      puan: 72,
                      tam_puan: 100,
                      olcutler: [],
                      dogru_sik: null,
                      guclu: null,
                      eksik: 'Dönüşüm eksik.',
                      yanlis: null,
                    },
                    ornek_cevap: null,
                  },
                ],
              }),
            ),
          );
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);

    renderSinav();
    const karta = await screen.findByRole('button', { name: 'Eksikleri karta çevir' });
    expect(karta).toBeEnabled();

    cevrimdisiOlayi(onLine, true);
    cevrimdisiKontrol(karta);

    cevrimdisiOlayi(onLine, false);
    expect(karta).toBeEnabled();
  });
});

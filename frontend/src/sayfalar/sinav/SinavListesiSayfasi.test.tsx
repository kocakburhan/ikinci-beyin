import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SinavListesiSayfasi from '../SinavListesiSayfasi';
import { BAGLANTI_GEREKLI } from '../../cevrimdisi/useCevrimdisi';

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

const ORNEK_SINAVLAR = [
  {
    proje_id: 'osmanli-tarihi-2',
    dosya: 'vize-deneme-1',
    sinav_turu: 'deneme',
    sinav: 'vize',
    tarih: '2026-12-06',
    bicim: 'klasik',
    sure_dakika: 45,
    toplam_puan: 100,
    alinan_puan: null,
    soru_sayisi: 5,
    durum: 'hazir',
    is_id: null,
  },
  {
    proje_id: 'osmanli-tarihi-2',
    dosya: 'quiz-1',
    sinav_turu: 'deneme',
    sinav: 'quiz',
    tarih: '2026-12-05',
    bicim: 'test',
    sure_dakika: 20,
    toplam_puan: 100,
    alinan_puan: null,
    soru_sayisi: 10,
    durum: 'cevaplaniyor',
    is_id: null,
  },
  {
    proje_id: 'osmanli-tarihi-2',
    dosya: 'final-provasi',
    sinav_turu: 'deneme',
    sinav: 'final',
    tarih: '2026-12-04',
    bicim: 'karma',
    sure_dakika: 60,
    toplam_puan: 100,
    alinan_puan: null,
    soru_sayisi: 6,
    durum: 'degerlendiriliyor',
    is_id: 9,
  },
  {
    proje_id: 'osmanli-tarihi-2',
    dosya: 'vize-provasi-0',
    sinav_turu: 'deneme',
    sinav: 'vize',
    tarih: '2026-12-01',
    bicim: 'klasik',
    sure_dakika: 45,
    toplam_puan: 100,
    alinan_puan: 72,
    soru_sayisi: 5,
    durum: 'degerlendirildi',
    is_id: null,
  },
  {
    proje_id: 'osmanli-tarihi-2',
    dosya: 'cikmis-2025-vize',
    sinav_turu: 'cikmis',
    sinav: 'vize',
    tarih: '2025-11-15',
    bicim: 'klasik',
    sure_dakika: null,
    toplam_puan: 100,
    alinan_puan: null,
    soru_sayisi: 4,
    durum: 'cikmis',
    is_id: null,
  },
];

const ZAYIF_KONULAR = {
  konular: [
    {
      konu: 'timar',
      baslik: 'Tımar',
      yol: 'wiki/kavramlar/timar.md',
      oran: 0.4,
      son_tarih: '2026-12-06',
      sinav_sayisi: 2,
    },
    {
      konu: 'iltizam',
      baslik: null,
      yol: null,
      oran: 0.55,
      son_tarih: '2026-12-01',
      sinav_sayisi: 1,
    },
  ],
};

function renderSayfa(adres = '/projeler/osmanli-tarihi-2/sinav') {
  return render(
    <MemoryRouter initialEntries={[adres]}>
      <Routes>
        <Route path="/projeler/:projeId/sinav" element={<SinavListesiSayfasi />} />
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

describe('SinavListesiSayfasi', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('sınav listesini, tüm durum etiketlerini ve zayıf konular kutusunu gösterir', async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/projeler/osmanli-tarihi-2') return Promise.resolve(jsonYanit(DERS_PROJESI));
      if (url === '/api/sinavlar?proje_id=osmanli-tarihi-2') {
        return Promise.resolve(jsonYanit({ sinavlar: ORNEK_SINAVLAR }));
      }
      if (url === '/api/zayif-konular?proje_id=osmanli-tarihi-2') {
        return Promise.resolve(jsonYanit(ZAYIF_KONULAR));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderSayfa();

    expect(await screen.findByText('Hazır')).toBeInTheDocument();
    expect(screen.getByText('Devam ediyor')).toBeInTheDocument();
    expect(screen.getByText('Değerlendiriliyor')).toBeInTheDocument();
    expect(screen.getByText('Değerlendirildi · 72/100')).toBeInTheDocument();
    expect(screen.getByText('Çıkmış sınav')).toBeInTheDocument();

    // Zayıf konular: oran çubuğu ve wiki bağlantısı
    const timarBag = screen.getByRole('link', { name: 'Tımar' });
    expect(timarBag).toHaveAttribute('href', '/ansiklopedi/kavramlar/timar');
    expect(screen.getByText('%40')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Tımar başarı oranı' })).toHaveAttribute(
      'aria-valuenow',
      '40',
    );
    expect(screen.getByText('iltizam')).toBeInTheDocument();
  });

  it('yeni deneme diyaloğu doğru POST gövdesi gönderir ve iş bitince listeyi yeniler', async () => {
    let listeCagriSayisi = 0;
    let isYoklamaSayisi = 0;

    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/projeler/osmanli-tarihi-2') return Promise.resolve(jsonYanit(DERS_PROJESI));
      if (url === '/api/sinavlar?proje_id=osmanli-tarihi-2') {
        listeCagriSayisi += 1;
        if (listeCagriSayisi === 1) {
          return Promise.resolve(jsonYanit({ sinavlar: [] }));
        }
        return Promise.resolve(jsonYanit({ sinavlar: [ORNEK_SINAVLAR[0]] }));
      }
      if (url === '/api/zayif-konular?proje_id=osmanli-tarihi-2') {
        return Promise.resolve(jsonYanit({ konular: [] }));
      }
      if (url === '/api/sinavlar/deneme' && init?.method === 'POST') {
        return Promise.resolve(jsonYanit({ is_id: 42 }, 202));
      }
      if (url === '/api/isler/42') {
        isYoklamaSayisi += 1;
        return Promise.resolve(
          jsonYanit({
            id: 42,
            tur: 'ajan_sinav_hazirla',
            yuk: '{}',
            durum: isYoklamaSayisi === 1 ? 'calisiyor' : 'bitti',
            deneme: 1,
            en_fazla_deneme: 3,
            sonraki_deneme: null,
            hata_mesaji: null,
            olusturuldu: 1,
            guncellendi: 2,
            basladi: 1,
            bitti: isYoklamaSayisi === 1 ? null : 3,
            kira_bitis: null,
            ilerleme: isYoklamaSayisi === 1 ? 50 : 100,
            ilerleme_metni: 'Sorular seçiliyor',
          }),
        );
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderSayfa();

    const yeniDugmeleri = await screen.findAllByRole('button', { name: 'Yeni deneme sınavı' });
    fireEvent.click(yeniDugmeleri[0]);

    fireEvent.change(screen.getByLabelText('Hangi sınav?'), { target: { value: 'final' } });
    fireEvent.change(screen.getByLabelText('Soru sayısı'), { target: { value: '8' } });
    fireEvent.change(screen.getByLabelText('Süre (dakika)'), { target: { value: '60' } });
    fireEvent.change(screen.getByLabelText('İsteğe bağlı not'), {
      target: { value: 'Tımar ve iltizam ağırlıklı' },
    });

    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: 'Sınavı hazırla' }));

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const postCagrisi = fetchMock.mock.calls.find(
      ([u, i]) => u === '/api/sinavlar/deneme' && i?.method === 'POST',
    );
    expect(postCagrisi).toBeDefined();
    expect(JSON.parse(String(postCagrisi?.[1]?.body))).toEqual({
      proje_id: 'osmanli-tarihi-2',
      sinav: 'final',
      soru_sayisi: 8,
      sure_dakika: 60,
      not: 'Tımar ve iltizam ağırlıklı',
    });

    expect(screen.getByText('Sınav hazırlanıyor…')).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1600);
    });

    vi.useRealTimers();
    expect(await screen.findByText('Deneme sınavı · Vize')).toBeInTheDocument();
  });

  it('409 sinav_hazirlaniyor hatasında sade Türkçe mesaj gösterir', async () => {
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/projeler/osmanli-tarihi-2') return Promise.resolve(jsonYanit(DERS_PROJESI));
      if (url === '/api/sinavlar?proje_id=osmanli-tarihi-2') {
        return Promise.resolve(jsonYanit({ sinavlar: [] }));
      }
      if (url === '/api/zayif-konular?proje_id=osmanli-tarihi-2') {
        return Promise.resolve(jsonYanit({ konular: [] }));
      }
      if (url === '/api/sinavlar/deneme' && init?.method === 'POST') {
        return Promise.resolve(
          jsonYanit({ hata: 'sinav_hazirlaniyor', mesaj: 'Conflict' }, 409),
        );
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderSayfa();

    const yeniDugmeleri = await screen.findAllByRole('button', { name: 'Yeni deneme sınavı' });
    fireEvent.click(yeniDugmeleri[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Sınavı hazırla' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Bu ders için zaten bir deneme sınavı hazırlanıyor',
      );
    });
  });

  it('hazırlama işi hata verirse sade hata mesajı gösterir', async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/projeler/osmanli-tarihi-2') return Promise.resolve(jsonYanit(DERS_PROJESI));
      if (url === '/api/sinavlar?proje_id=osmanli-tarihi-2') {
        return Promise.resolve(jsonYanit({ sinavlar: [], hazirlaniyor: [{ is_id: 77 }] }));
      }
      if (url === '/api/zayif-konular?proje_id=osmanli-tarihi-2') {
        return Promise.resolve(jsonYanit({ konular: [] }));
      }
      if (url === '/api/isler/77') {
        return Promise.resolve(
          jsonYanit({
            id: 77,
            tur: 'ajan_sinav_hazirla',
            yuk: '{}',
            durum: 'hata',
            deneme: 1,
            en_fazla_deneme: 3,
            sonraki_deneme: null,
            hata_mesaji: 'JSON parse error in markdown',
            olusturuldu: 1,
            guncellendi: 2,
            basladi: 1,
            bitti: 2,
            kira_bitis: null,
            ilerleme: 0,
            ilerleme_metni: null,
          }),
        );
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderSayfa();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'İşlem tamamlanamadı. Lütfen tekrar dene.',
    );
  });

  it('çevrimdışıyken "Sınavı hazırla" düğmesi devre dışı kalır, çevrimiçi olunca açılır', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/projeler/osmanli-tarihi-2') return Promise.resolve(jsonYanit(DERS_PROJESI));
        if (url === '/api/sinavlar?proje_id=osmanli-tarihi-2') {
          return Promise.resolve(jsonYanit({ sinavlar: [] }));
        }
        if (url === '/api/zayif-konular?proje_id=osmanli-tarihi-2') {
          return Promise.resolve(jsonYanit({ konular: [] }));
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);

    renderSayfa();
    const yeniDugmeleri = await screen.findAllByRole('button', { name: 'Yeni deneme sınavı' });
    fireEvent.click(yeniDugmeleri[0]);
    const hazirla = screen.getByRole('button', { name: 'Sınavı hazırla' });
    expect(hazirla).toBeEnabled();

    cevrimdisiOlayi(onLine, true);
    cevrimdisiKontrol(hazirla);
    // Yalnızca okuyan eylem (diyaloğu açan düğme) etkin kalır.
    expect(screen.getAllByRole('button', { name: 'Yeni deneme sınavı' })[0]).toBeEnabled();

    cevrimdisiOlayi(onLine, false);
    expect(hazirla).toBeEnabled();
  });
});

import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DegisikliklerSayfasi from '../DegisikliklerSayfasi';
import { BAGLANTI_GEREKLI } from '../../cevrimdisi/useCevrimdisi';
import type { DegisiklikListeOgesi } from './tipler';

const KAYNAK_KARTI: DegisiklikListeOgesi = {
  commit: 'a'.repeat(40),
  durum: 'bekliyor',
  mesaj_id: null,
  olusturuldu: 1730000000,
  islem_commit: null,
  is_id: 14,
  kaynak: {
    citekey: 'inalcik-1973',
    baslik: 'İnalcık 1973',
  },
  dosyalar: [
    {
      yol: 'wiki/kavramlar/timar.md',
      ekleme: 42,
      silme: 3,
      yeni: true,
      yeni_sayfa: true,
    },
    {
      yol: 'kaynaklar/inalcik-1973/kaynak.md',
      ekleme: 10,
      silme: 0,
      yeni: false,
      yeni_sayfa: false,
    },
  ],
  diff: '+++ b/wiki/kavramlar/timar.md\n+Tımar sistemi özeti',
};

const SOHBET_KARTI_BAGLANTILI: DegisiklikListeOgesi = {
  commit: 'b'.repeat(40),
  durum: 'bekliyor',
  mesaj_id: 91,
  olusturuldu: 1729990000,
  islem_commit: null,
  kaynak: null,
  sohbet_id: 7,
  sohbet_adi: 'Tımar soruları',
  dosyalar: [
    {
      yol: 'wiki/olaylar/mohac.md',
      ekleme: 8,
      silme: 2,
      yeni: false,
      yeni_sayfa: false,
    },
  ],
  diff: '+++ b/wiki/olaylar/mohac.md\n+Mohaç notu',
};

const SOHBET_KARTI_SADE: DegisiklikListeOgesi = {
  commit: 'c'.repeat(40),
  durum: 'onaylandi',
  mesaj_id: 44,
  olusturuldu: 1729900000,
  islem_commit: 'd'.repeat(40),
  kaynak: null,
};

function jsonYanit(veri: unknown, status = 200): Response {
  return new Response(JSON.stringify(veri), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function sayfayiCiz() {
  return render(
    <MemoryRouter initialEntries={['/degisiklikler']}>
      <Routes>
        <Route path="/degisiklikler" element={<DegisikliklerSayfasi />} />
        <Route path="/ansiklopedi/:tur/:sayfa" element={<div>Ansiklopedi sayfası</div>} />
        <Route path="/kutuphane" element={<div>Kütüphane sayfası</div>} />
        <Route path="/sohbet/:id" element={<div>Sohbet sayfası</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('DegisikliklerSayfasi', () => {
  afterEach(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('bekleyen kartları listeler, kaynak/sohbet satırlarını, wiki bağlantılarını ve sekmeleri çalıştırır', async () => {
    const kullanici = userEvent.setup();
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/gorusler?durum=bekliyor') {
        return Promise.resolve(jsonYanit({ gorusler: [] }));
      }
      if (url === '/api/degisiklikler?durum=bekliyor') {
        return Promise.resolve(
          jsonYanit({
            adet: 2,
            degisiklikler: [KAYNAK_KARTI, SOHBET_KARTI_BAGLANTILI],
          }),
        );
      }
      if (url === '/api/degisiklikler?durum=onaylandi') {
        return Promise.resolve(
          jsonYanit({
            adet: 1,
            degisiklikler: [SOHBET_KARTI_SADE],
          }),
        );
      }
      if (url === '/api/degisiklikler?durum=geri_alindi') {
        return Promise.resolve(jsonYanit({ adet: 0, degisiklikler: [] }));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container } = sayfayiCiz();

    // Kaynak kartı köken satırı
    const kaynakBaglantisi = await screen.findByRole('link', { name: 'İnalcık 1973' });
    expect(kaynakBaglantisi).toHaveAttribute('href', '/kutuphane?kaynak=inalcik-1973');
    expect(screen.getByText(/kaynağı işlenirken/)).toBeInTheDocument();

    // Sohbet kartı köken satırı
    const sohbetBaglantisi = screen.getByRole('link', { name: 'Tımar soruları' });
    expect(sohbetBaglantisi).toHaveAttribute('href', '/sohbet/7');
    expect(screen.getByText(/sohbetinde/)).toBeInTheDocument();

    // Wiki sayfası bağlantısı, yeni sayfa işareti ve +/- satırlar
    const wikiBaglantisi = screen.getByRole('link', { name: 'Timar' });
    expect(wikiBaglantisi).toHaveAttribute('href', '/ansiklopedi/kavramlar/timar');
    expect(screen.getByText('Yeni sayfa')).toBeInTheDocument();
    expect(screen.getByText('+42')).toBeInTheDocument();
    expect(screen.getByText('−3')).toBeInTheDocument();

    // Farkı göster
    const kartlar = screen.getAllByRole('article', { name: 'Değişiklik kartı' });
    await kullanici.click(within(kartlar[0]).getByRole('button', { name: 'Farkı göster' }));
    expect(screen.getByText(/Tımar sistemi özeti/)).toBeInTheDocument();

    // Teknik terim görünmemeli
    const gorunenMetin = container.textContent ?? '';
    for (const yasak of ['commit', 'citekey', 'EDTF', 'frontmatter', 'JSON', 'vault']) {
      expect(gorunenMetin.toLowerCase()).not.toContain(yasak.toLowerCase());
    }

    // Onaylananlar sekmesi (sohbet adı ve dosyalar olmadan gelen sade sohbet kartı)
    await kullanici.click(screen.getByRole('tab', { name: 'Onaylananlar' }));
    expect(await screen.findByText('Sohbet sırasında')).toBeInTheDocument();
    expect(screen.getByText('Onaylandı')).toBeInTheDocument();

    // Geri alınanlar sekmesi (boş durum)
    await kullanici.click(screen.getByRole('tab', { name: 'Geri alınanlar' }));
    expect(await screen.findByText('Henüz geri alınan değişiklik yok.')).toBeInTheDocument();
  });

  it('onayla ve geri al (onay sorusuyla) işlemlerini yürütür', async () => {
    const kullanici = userEvent.setup();
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/gorusler?durum=bekliyor') {
        return Promise.resolve(jsonYanit({ gorusler: [] }));
      }
      if (url === '/api/degisiklikler?durum=bekliyor') {
        return Promise.resolve(
          jsonYanit({
            adet: 2,
            degisiklikler: [KAYNAK_KARTI, SOHBET_KARTI_BAGLANTILI],
          }),
        );
      }
      if (url === `/api/degisiklikler/${KAYNAK_KARTI.commit}/onayla` && init?.method === 'POST') {
        return Promise.resolve(
          jsonYanit({
            commit: KAYNAK_KARTI.commit,
            durum: 'onaylandi',
            islem_commit: 'e'.repeat(40),
          }),
        );
      }
      if (
        url === `/api/degisiklikler/${SOHBET_KARTI_BAGLANTILI.commit}/geri-al` &&
        init?.method === 'POST'
      ) {
        return Promise.resolve(
          jsonYanit({
            commit: SOHBET_KARTI_BAGLANTILI.commit,
            durum: 'geri_alindi',
            islem_commit: 'f'.repeat(40),
          }),
        );
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container } = sayfayiCiz();

    const kartlar = await screen.findAllByRole('article', { name: 'Değişiklik kartı' });
    expect(kartlar).toHaveLength(2);

    // İlk kartı onayla -> başlık maskotu alkışlar
    await kullanici.click(within(kartlar[0]).getByRole('button', { name: 'Onayla' }));
    await waitFor(() => {
      expect(screen.getAllByRole('article', { name: 'Değişiklik kartı' })).toHaveLength(1);
    });
    expect(container.querySelector('header [data-hal="alkis"]')).not.toBeNull();
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/degisiklikler/${KAYNAK_KARTI.commit}/onayla`,
      expect.objectContaining({ method: 'POST' }),
    );

    // Kalan kartı geri al -> önce onay sorusu açılır, sonra başlık maskotu standart olur
    const kalanKart = screen.getByRole('article', { name: 'Değişiklik kartı' });
    await kullanici.click(within(kalanKart).getByRole('button', { name: 'Geri al' }));
    expect(within(kalanKart).getByText('Bu değişiklikler geri alınsın mı?')).toBeInTheDocument();

    await kullanici.click(within(kalanKart).getByRole('button', { name: 'Evet, geri al' }));
    expect(await screen.findByText('Onay bekleyen değişiklik yok.')).toBeInTheDocument();
    expect(container.querySelector('header [data-hal="standart"]')).not.toBeNull();
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/degisiklikler/${SOHBET_KARTI_BAGLANTILI.commit}/geri-al`,
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('çevrimdışıyken onayla ve geri al düğmelerini devre dışı bırakır, çevrimiçi olunca açar', async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/gorusler?durum=bekliyor') {
        return Promise.resolve(jsonYanit({ gorusler: [] }));
      }
      if (url === '/api/degisiklikler?durum=bekliyor') {
        return Promise.resolve(
          jsonYanit({
            adet: 1,
            degisiklikler: [KAYNAK_KARTI],
          }),
        );
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    sayfayiCiz();

    const kart = await screen.findByRole('article', { name: 'Değişiklik kartı' });
    const onaylaDugmesi = within(kart).getByRole('button', { name: 'Onayla' });
    const geriAlDugmesi = within(kart).getByRole('button', { name: 'Geri al' });
    const farkDugmesi = within(kart).getByRole('button', { name: 'Farkı göster' });

    expect(onaylaDugmesi).toBeEnabled();
    expect(geriAlDugmesi).toBeEnabled();

    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });

    for (const dugme of [onaylaDugmesi, geriAlDugmesi]) {
      expect(dugme).toBeDisabled();
      expect(dugme).toHaveAttribute('aria-describedby', 'cevrimdisi-aciklama');
      expect(dugme).toHaveAttribute('title', BAGLANTI_GEREKLI);
    }
    expect(farkDugmesi).toBeEnabled();
    expect(screen.getByRole('tab', { name: 'Onaylananlar' })).toBeEnabled();

    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    act(() => {
      window.dispatchEvent(new Event('online'));
    });

    for (const dugme of [onaylaDugmesi, geriAlDugmesi]) {
      expect(dugme).toBeEnabled();
      expect(dugme).not.toHaveAttribute('aria-describedby');
      expect(dugme).not.toHaveAttribute('title', BAGLANTI_GEREKLI);
    }
  });

  it('bekleyen değişiklik yokken mutlu, yükleme hatasında şaşırmış maskot gösterir', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => Promise.resolve(
        url === '/api/gorusler?durum=bekliyor'
          ? jsonYanit({ gorusler: [] })
          : jsonYanit({ adet: 0, degisiklikler: [] }),
      )),
    );
    const bos = sayfayiCiz();
    expect(await screen.findByText('Onay bekleyen değişiklik yok.')).toBeInTheDocument();
    expect(bos.container.querySelector('[data-hal="mutlu"]')).not.toBeNull();
    bos.unmount();

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(() => Promise.resolve(jsonYanit({ hata: 'hata', mesaj: 'Yüklenemedi' }, 500))),
    );
    const hatali = sayfayiCiz();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(hatali.container.querySelector('[data-hal="sasirmis"]')).not.toBeNull();
  });

  it('üstte kaynakların tartışmasını gösterir; ekle ve geç işlemleri görüşü kaldırır', async () => {
    const kullanici = userEvent.setup();
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/gorusler?durum=bekliyor') {
        return Promise.resolve(jsonYanit({
          gorusler: [
            {
              id: 'g1',
              citekey: 'inalcik1973',
              kaynak_basligi: 'Osmanlı İmparatorluğu',
              tartisma: {
                id: 'osmanli-kurulusu',
                baslik: 'Osmanlı kuruluşu tartışması',
                yol: 'wiki/tartismalar/osmanli-kurulusu.md',
              },
              yon: 'karsi',
              baslik: "İnalcık'ın gaza yorumuna karşı çıkıyor",
              metin: 'Gaza yorumu yeni belgelerle sınırlı kalır.',
              durum: 'bekliyor',
            },
            {
              id: 'g2',
              citekey: 'baska2001',
              kaynak_basligi: 'Başka Kaynak',
              tartisma: null,
              yon: 'destek',
              baslik: 'Kuruluş tezini destekliyor',
              metin: 'Aynı belgeler bu görüşü destekler.',
              durum: 'bekliyor',
            },
            {
              id: 'g3',
              citekey: 'ucuncu2002',
              kaynak_basligi: 'Üçüncü Kaynak',
              tartisma: null,
              yon: 'yeni',
              baslik: 'Yeni bir bakış açısı',
              metin: 'Daha önce konuşulmamış bir yön var.',
              durum: 'bekliyor',
            },
          ],
        }));
      }
      if (url === '/api/degisiklikler?durum=bekliyor') {
        return Promise.resolve(jsonYanit({ adet: 0, degisiklikler: [] }));
      }
      if (url === '/api/kaynaklar/inalcik1973/karsilastirma/g1/reddet' && init?.method === 'POST') {
        return Promise.resolve(jsonYanit({}));
      }
      if (url === '/api/kaynaklar/baska2001/karsilastirma/g2/onayla' && init?.method === 'POST') {
        return Promise.resolve(jsonYanit({}));
      }
      if (url === '/api/kaynaklar/ucuncu2002/karsilastirma/g3/onayla' && init?.method === 'POST') {
        return Promise.resolve(jsonYanit({}));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    sayfayiCiz();

    expect(await screen.findByRole('heading', { name: 'Kaynakların tartışması' })).toBeVisible();
    expect(screen.getByText("İnalcık'ın gaza yorumuna karşı çıkıyor")).toBeVisible();
    expect(screen.getByText('Gaza yorumu yeni belgelerle sınırlı kalır.')).toBeVisible();
    expect(screen.getByText('Karşı çıkıyor')).toBeVisible();
    expect(screen.getByText('Destekliyor')).toBeVisible();
    expect(screen.getByText('Yeni bir görüş')).toBeVisible();
    expect(screen.getByText('Osmanlı İmparatorluğu')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Osmanlı kuruluşu tartışması' }))
      .toHaveAttribute('href', '/ansiklopedi/tartismalar/osmanli-kurulusu');

    let kartlar = screen.getAllByRole('article', { name: 'Kaynak görüşü' });
    await kullanici.click(within(kartlar[0]).getByRole('button', { name: 'Geç' }));
    await waitFor(() => {
      expect(screen.queryByText("İnalcık'ın gaza yorumuna karşı çıkıyor")).not.toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/kaynaklar/inalcik1973/karsilastirma/g1/reddet',
      expect.objectContaining({ method: 'POST' }),
    );

    kartlar = screen.getAllByRole('article', { name: 'Kaynak görüşü' });
    await kullanici.click(within(kartlar[0]).getByRole('button', { name: 'Tartışmaya ekle' }));
    await waitFor(() => {
      expect(screen.queryByText('Kuruluş tezini destekliyor')).not.toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/kaynaklar/baska2001/karsilastirma/g2/onayla',
      expect.objectContaining({ method: 'POST' }),
    );

    kartlar = screen.getAllByRole('article', { name: 'Kaynak görüşü' });
    await kullanici.click(within(kartlar[0]).getByRole('button', { name: 'Tartışmaya ekle' }));
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Kaynakların tartışması' })).not.toBeInTheDocument();
    });
  });

  it('görüş yoksa kaynakların tartışması bölümünü göstermez', async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/gorusler?durum=bekliyor') {
        return Promise.resolve(jsonYanit({ gorusler: [] }));
      }
      if (url === '/api/degisiklikler?durum=bekliyor') {
        return Promise.resolve(jsonYanit({ adet: 0, degisiklikler: [] }));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    sayfayiCiz();

    expect(await screen.findByText('Onay bekleyen değişiklik yok.')).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Kaynakların tartışması' })).not.toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Kaynak görüşü' })).not.toBeInTheDocument();
  });
});

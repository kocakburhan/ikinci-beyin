import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Proje } from '../../api';
import ProjelerSayfasi from '../ProjelerSayfasi';
import { projeKimligiOner } from './projeYardimcilari';

function jsonYanit(veri: unknown, status = 200) {
  return new Response(JSON.stringify(veri), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function ornekProjeler(): Proje[] {
  const simdi = Math.floor(Date.now() / 1000);
  return [
    {
      id: 'osmanli',
      ad: 'Osmanlı Tarihi II',
      tur: 'ders',
      arsivli: false,
      sabit: true,
      olusturuldu: 100,
      guncellendi: simdi - 3600,
      sohbet_sayisi: 3,
      dosya_sayisi: 4,
      son_sohbet: simdi - 600,
      sohbetler: [
        { id: 11, ad: 'Final hazırlığı', son_etkinlik: simdi - 600 },
        { id: 12, ad: 'Tımar sisteminin dönüşümü', son_etkinlik: simdi - 7200 },
        { id: 13, ad: 'Divan teşkilatı', son_etkinlik: simdi - 90000 },
      ],
    },
    {
      id: 'ipek-yolu',
      ad: 'İpek Yolu Araştırması',
      tur: 'arastirma',
      arsivli: false,
      sabit: false,
      olusturuldu: 300,
      guncellendi: simdi - 1800,
      sohbet_sayisi: 1,
      dosya_sayisi: 2,
      son_sohbet: simdi - 1800,
      sohbetler: [{ id: 21, ad: 'Kervan yolları', son_etkinlik: simdi - 1800 }],
    },
    {
      id: 'cagdas',
      ad: 'Çağdaş Dünya Tarihi',
      tur: 'yazim',
      arsivli: false,
      sabit: false,
      olusturuldu: 200,
      guncellendi: simdi - 200,
      sohbet_sayisi: 0,
      dosya_sayisi: 0,
      son_sohbet: null,
      sohbetler: [],
    },
    {
      id: 'eski-ders',
      ad: 'Orta Çağ Tarihi',
      tur: 'ders',
      arsivli: true,
      sabit: false,
      olusturuldu: 50,
      guncellendi: simdi - 86400 * 5,
      sohbet_sayisi: 1,
      dosya_sayisi: 1,
      son_sohbet: simdi - 86400 * 5,
      sohbetler: [{ id: 31, ad: 'Feodalite', son_etkinlik: simdi - 86400 * 5 }],
    },
  ];
}

function sayfayiCiz(baslangicYolu = '/projeler') {
  return render(
    <MemoryRouter initialEntries={[baslangicYolu]}>
      <Routes>
        <Route path="/projeler" element={<ProjelerSayfasi />} />
        <Route path="/projeler/:id" element={<div>Proje detay ekranı</div>} />
        <Route path="/sohbet/:id" element={<div>Sohbet ekranı</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('projeKimligiOner', () => {
  it('SEMA §1 kuralına göre Türkçe harfleri sadeleştirir', () => {
    expect(projeKimligiOner('Çağdaş İstanbul Öğretisi')).toBe('cagdas-istanbul-ogretisi');
    expect(projeKimligiOner('Şûrâ-yı Devlet & Âyan')).toBe('sura-yi-devlet-ayan');
    expect(projeKimligiOner('Iğdır Üzerine İnceleme')).toBe('igdir-uzerine-inceleme');
  });
});

describe('ProjelerSayfasi', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('boş listede ilk proje durumunu gösterir ve yeni proje oluşturunca detaya gider', async () => {
    const kullanici = userEvent.setup();
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/projeler' && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(jsonYanit([]));
      }
      if (url === '/api/projeler' && init?.method === 'POST') {
        const govde = JSON.parse(String(init.body));
        return Promise.resolve(
          jsonYanit(
            {
              ...govde,
              arsivli: false,
              sabit: false,
              olusturuldu: 100,
              guncellendi: 100,
            },
            201,
          ),
        );
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container } = sayfayiCiz();

    expect(await screen.findByText('İlk projeni oluştur')).toBeInTheDocument();
    expect(container.querySelector('[data-hal="uyuyor"]')).not.toBeNull();
    // Hiç sohbet yoksa "Kaldığın yerden" sahnesi gösterilmez.
    expect(screen.queryByRole('region', { name: 'Kaldığın yerden' })).toBeNull();

    await kullanici.click(screen.getAllByRole('button', { name: 'Yeni proje' })[0]);
    await kullanici.type(screen.getByLabelText('Proje adı'), 'Çağdaş Türkiye Tarihi');
    expect(screen.getByText('/projeler/cagdas-turkiye-tarihi')).toBeInTheDocument();

    await kullanici.click(screen.getByRole('button', { name: 'Projeyi oluştur' }));
    expect(await screen.findByText('Proje detay ekranı')).toBeInTheDocument();
  });

  it('kartta projenin açık takvim işlerini ve en yakın tarihi gösterir', async () => {
    const bugun = new Date();
    const gun = (ekle: number) => {
      const d = new Date(bugun.getFullYear(), bugun.getMonth(), bugun.getDate() + ekle);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    const gorev = (id: string, proje: string, g: string | null, durum = 'acik') => ({
      id, baslik: id, aciklama: '', adimlar: [], durum, gun: g, saat: null, sure: null,
      son_gun: null, tamamlandi: null, proje, hedef: null, yazan: 'kullanici', oneri: false,
      oneri_gun: null, oneri_saat: null, calisilan_dk: 0,
    });
    vi.stubGlobal('fetch', vi.fn((adres: string) => {
      if (String(adres).startsWith('/api/takvim?')) {
        return Promise.resolve(jsonYanit({
          baslangic: gun(0), bitis: gun(6), bugun: gun(0), etkinlikler: [], hedefler: [],
          kendiliginden: [], gunler: [], oneri_sayisi: 0, uyarilar: [],
          gorevler: [
            gorev('g1', 'osmanli', gun(3)),
            gorev('g2', 'osmanli', gun(0)),
            gorev('g3', 'osmanli', gun(0), 'tamam'),
            gorev('g4', 'eski-ders', gun(0)),
          ],
        }));
      }
      return Promise.resolve(jsonYanit(ornekProjeler()));
    }));

    sayfayiCiz();

    const kart = (await screen.findAllByText('Osmanlı Tarihi II'))
      .map((el) => el.closest('[data-proje-kart]'))
      .find(Boolean) as HTMLElement;
    expect(await within(kart).findByText('2 iş · Bugün')).toBeInTheDocument();
    const ipek = screen.getByText('İpek Yolu Araştırması').closest('[data-proje-kart]') as HTMLElement;
    expect(within(ipek).queryByText(/ iş · /)).not.toBeInTheDocument();
  });

  it('Kaldığın yerden sahnesini en son sohbetli arşivsiz proje ile gösterir', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(jsonYanit(ornekProjeler()))),
    );

    sayfayiCiz();

    const sahne = await screen.findByRole('region', { name: 'Kaldığın yerden' });
    expect(within(sahne).getByText('Osmanlı Tarihi II')).toBeInTheDocument();
    expect(within(sahne).getByText('Final hazırlığı')).toBeInTheDocument();
    expect(within(sahne).getByRole('link', { name: /Sohbete devam et/ })).toHaveAttribute(
      'href',
      '/sohbet/11',
    );
    expect(within(sahne).getByRole('link', { name: 'Projeyi aç' })).toHaveAttribute(
      'href',
      '/projeler/osmanli',
    );
  });

  it('kartta son 3 sohbeti gösterir, Daha fazla ile hepsini açar ve kapatır', async () => {
    const kullanici = userEvent.setup();
    const simdi = Math.floor(Date.now() / 1000);
    const projeler = ornekProjeler();
    projeler[0] = {
      ...projeler[0],
      sohbet_sayisi: 5,
      sohbetler: [1, 2, 3, 4, 5].map((n) => ({ id: 100 + n, ad: `Sohbet ${n}`, son_etkinlik: simdi - n * 60 })),
    };
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonYanit(projeler))));

    sayfayiCiz();
    const kart = (await screen.findByRole('link', { name: 'Osmanlı Tarihi II' })).closest('article')!;
    const liste = within(kart).getByRole('list', { name: 'Osmanlı Tarihi II sohbetleri' });
    expect(within(liste).getAllByRole('link').map((a) => a.textContent)).toEqual(['Sohbet 1', 'Sohbet 2', 'Sohbet 3']);

    const ac = within(kart).getByRole('button', { name: 'Daha fazla (2 sohbet)' });
    expect(ac).toHaveAttribute('aria-expanded', 'false');
    await kullanici.click(ac);
    expect(within(liste).getAllByRole('link')).toHaveLength(5);
    expect(within(liste).getByRole('link', { name: 'Sohbet 5' })).toHaveAttribute('href', '/sohbet/105');
    // Düğmeye basmak kartın detayını açmaz.
    expect(screen.getByRole('link', { name: 'Osmanlı Tarihi II' })).toBeInTheDocument();

    await kullanici.click(within(kart).getByRole('button', { name: 'Daha az göster' }));
    expect(within(liste).getAllByRole('link')).toHaveLength(3);

    // Üç ya da daha az sohbeti olan kartta düğme yoktur.
    const ipek = screen.getByRole('link', { name: 'İpek Yolu Araştırması' }).closest('article')!;
    expect(within(ipek).queryByRole('button', { name: /Daha fazla/ })).toBeNull();
  });

  it('Türkçe/aksansız arama yapar, eşleşen sohbete bağlantı verir ve kart/liste geçişinde aramayı korur', async () => {
    const kullanici = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(jsonYanit(ornekProjeler()))),
    );

    sayfayiCiz();
    await screen.findByRole('region', { name: 'Kaldığın yerden' });

    const arama = screen.getByRole('searchbox', { name: 'Proje veya sohbet ara' });
    await kullanici.type(arama, 'timar');

    // Arama varken sahne gizlenir ve sonuç satırı çıkar.
    expect(screen.queryByRole('region', { name: 'Kaldığın yerden' })).toBeNull();
    expect(screen.getByText('1 proje · Aktif')).toBeInTheDocument();

    const kart = screen.getByRole('link', { name: 'Osmanlı Tarihi II' }).closest('article')!;
    const sohbetBaglantisi = within(kart).getByRole('link', {
      name: /Tımar sisteminin dönüşümü/,
    });
    expect(sohbetBaglantisi).toHaveAttribute('href', '/sohbet/12');
    expect(screen.queryByRole('link', { name: 'İpek Yolu Araştırması' })).toBeNull();

    // Liste görünümüne geçince arama korunur ve tercih saklanır.
    await kullanici.click(screen.getByRole('button', { name: 'Liste' }));
    expect(arama).toHaveValue('timar');
    expect(screen.getByText('1 proje · Aktif')).toBeInTheDocument();
    expect(window.localStorage.getItem('ib-projeler-gorunum')).toBe('liste');

    // Temizle düğmesi aramayı sıfırlar.
    await kullanici.click(screen.getByRole('button', { name: 'Temizle' }));
    expect(arama).toHaveValue('');
    expect(screen.getByRole('link', { name: 'İpek Yolu Araştırması' })).toBeInTheDocument();
  });

  it('tür filtresi, sekmeler, canlı sayılar ve sıralamalar doğru çalışır', async () => {
    const kullanici = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(jsonYanit(ornekProjeler()))),
    );

    sayfayiCiz();
    await screen.findByRole('link', { name: 'Osmanlı Tarihi II' });

    // Sekme sayıları: 3 aktif, 1 sabit, 1 arşiv
    expect(screen.getByRole('button', { name: /Aktif\s*3/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sabitlenenler\s*1/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Arşiv\s*1/ })).toBeInTheDocument();

    // Varsayılan sıralama: Son etkinlik (cagdas guncellendi=-200, osmanli son_sohbet=-600, ipek-yolu=-1800)
    const kartAdlari = () =>
      Array.from(document.querySelectorAll('[data-proje-kart] .pj-proje__ad')).map(
        (el) => el.textContent,
      );
    expect(kartAdlari()).toEqual([
      'Çağdaş Dünya Tarihi',
      'Osmanlı Tarihi II',
      'İpek Yolu Araştırması',
    ]);

    // Ad · A–Z (Türkçe sıralama: Çağdaş < İpek < Osmanlı)
    await kullanici.selectOptions(screen.getByLabelText('Sıralama'), 'ad');
    expect(kartAdlari()).toEqual([
      'Çağdaş Dünya Tarihi',
      'İpek Yolu Araştırması',
      'Osmanlı Tarihi II',
    ]);

    // Sohbet sayısı
    await kullanici.selectOptions(screen.getByLabelText('Sıralama'), 'sohbet');
    expect(kartAdlari()).toEqual([
      'Osmanlı Tarihi II',
      'İpek Yolu Araştırması',
      'Çağdaş Dünya Tarihi',
    ]);

    // Yeni eklenen (olusturuldu: ipek-yolu=300, cagdas=200, osmanli=100)
    await kullanici.selectOptions(screen.getByLabelText('Sıralama'), 'yeni');
    expect(kartAdlari()).toEqual([
      'İpek Yolu Araştırması',
      'Çağdaş Dünya Tarihi',
      'Osmanlı Tarihi II',
    ]);

    // Tür filtresi
    await kullanici.selectOptions(screen.getByLabelText('Proje türü'), 'arastirma');
    expect(kartAdlari()).toEqual(['İpek Yolu Araştırması']);

    // Eşleşmeyen tür → sonuç yok durumu
    await kullanici.selectOptions(screen.getByLabelText('Proje türü'), 'genel');
    expect(screen.getByText('Eşleşen proje yok')).toBeInTheDocument();
    await kullanici.click(screen.getByRole('button', { name: 'Tüm projelere dön' }));
    expect(kartAdlari()).toHaveLength(3);
  });

  it('sabitleme PATCH gönderir ve projeyi Sabitlenenler sekmesinde gösterir', async () => {
    const kullanici = userEvent.setup();
    const liste = ornekProjeler();
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/projeler' && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(jsonYanit(liste));
      }
      if (url === '/api/projeler/ipek-yolu' && init?.method === 'PATCH') {
        const govde = JSON.parse(String(init.body));
        const hedef = liste.find((p) => p.id === 'ipek-yolu')!;
        return Promise.resolve(jsonYanit({ ...hedef, ...govde }));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    sayfayiCiz();
    await screen.findByRole('link', { name: 'İpek Yolu Araştırması' });

    const ipekKarti = screen
      .getByRole('link', { name: 'İpek Yolu Araştırması' })
      .closest('article')!;
    await kullanici.click(within(ipekKarti).getByRole('button', { name: 'Sabitle' }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/projeler/ipek-yolu',
        expect.objectContaining({
          method: 'PATCH',
          body: '{"sabit":true}',
        }),
      ),
    );
    expect(await screen.findByText('Sabitlenenlere eklendi')).toBeInTheDocument();

    await kullanici.click(screen.getByRole('button', { name: /Sabitlenenler\s*2/ }));
    expect(screen.getByRole('link', { name: 'İpek Yolu Araştırması' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Osmanlı Tarihi II' })).toBeInTheDocument();
  });

  it('menüden arşivden çıkarır ve yanlış adla silmeyi engeller', async () => {
    const kullanici = userEvent.setup();
    const liste = ornekProjeler();
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/projeler' && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(jsonYanit(liste));
      }
      if (url === '/api/projeler/eski-ders' && init?.method === 'PATCH') {
        const govde = JSON.parse(String(init.body));
        const hedef = liste.find((p) => p.id === 'eski-ders')!;
        return Promise.resolve(jsonYanit({ ...hedef, ...govde }));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    sayfayiCiz();
    await screen.findByRole('link', { name: 'Osmanlı Tarihi II' });

    // Arşiv sekmesine geç ve menüden arşivden çıkar
    await kullanici.click(screen.getByRole('button', { name: /Arşiv\s*1/ }));
    const arsivKarti = screen
      .getByRole('link', { name: 'Orta Çağ Tarihi' })
      .closest('article')!;
    await kullanici.click(
      within(arsivKarti).getByRole('button', { name: 'Proje işlemleri' }),
    );
    await kullanici.click(screen.getByRole('button', { name: 'Arşivden çıkar' }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/projeler/eski-ders',
        expect.objectContaining({
          method: 'PATCH',
          body: '{"arsivli":false}',
        }),
      ),
    );
    expect(await screen.findByText('Arşiv boş')).toBeInTheDocument();

    // Aktif sekmede yanlış adla silme engellenir
    await kullanici.click(screen.getByRole('button', { name: /Aktif\s*4/ }));
    const osmanliKarti = screen
      .getByRole('link', { name: 'Osmanlı Tarihi II' })
      .closest('article')!;
    await kullanici.click(
      within(osmanliKarti).getByRole('button', { name: 'Proje işlemleri' }),
    );
    await kullanici.click(screen.getByRole('button', { name: 'Projeyi sil' }));

    const silDiyalogu = within(screen.getByRole('dialog', { name: 'Projeyi sil' }));
    const silDugmesi = silDiyalogu.getByRole('button', { name: 'Projeyi sil' });
    await kullanici.type(
      silDiyalogu.getByRole('textbox', { name: 'Silmek için proje adı' }),
      'Yanlış Ad',
    );
    expect(silDugmesi).toBeDisabled();
  });

  it('hata durumunu gösterir ve Tekrar dene ile yeniden yükler', async () => {
    const kullanici = userEvent.setup();
    let deneme = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(() => {
        deneme += 1;
        if (deneme === 1) {
          return Promise.resolve(jsonYanit({ detail: 'Sunucu hatası' }, 500));
        }
        return Promise.resolve(jsonYanit(ornekProjeler()));
      }),
    );

    const { container } = sayfayiCiz();
    expect(await screen.findByText('Projeler yüklenemedi')).toBeInTheDocument();
    expect(container.querySelector('[data-hal="sasirmis"]')).not.toBeNull();

    await kullanici.click(screen.getByRole('button', { name: 'Tekrar dene' }));
    expect(await screen.findByRole('link', { name: 'Osmanlı Tarihi II' })).toBeInTheDocument();
  });

  it('URL arama parametrelerinden sekme, tür, sıralama ve aramayı geri yükler', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(jsonYanit(ornekProjeler()))),
    );

    sayfayiCiz('/projeler?q=timar&sekme=sabit&tur=ders&sira=ad');

    expect(await screen.findByRole('link', { name: 'Osmanlı Tarihi II' })).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Proje veya sohbet ara' })).toHaveValue('timar');
    expect(screen.getByRole('button', { name: /Sabitlenenler/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByLabelText('Proje türü')).toHaveValue('ders');
    expect(screen.getByLabelText('Sıralama')).toHaveValue('ad');
    expect(screen.getByText('1 proje · Sabitlenenler')).toBeInTheDocument();
  });
});

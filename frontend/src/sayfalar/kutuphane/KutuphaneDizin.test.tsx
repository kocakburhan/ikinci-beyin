import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Proje } from '../../api';
import type { KaynakGorunumu } from '../../api/kaynaklar';
import KutuphaneSayfasi from '../KutuphaneSayfasi';

const PROJELER: Proje[] = [
  {
    id: 'osmanli',
    ad: 'Osmanlı Tarihi',
    tur: 'ders',
    arsivli: false,
    olusturuldu: 100,
    guncellendi: 100,
  },
];

const KAYNAKLAR: KaynakGorunumu[] = [
  {
    citekey: 'uzuncarsili-1988',
    durum: 'hazir',
    tur: 'kitap',
    kunye: {
      baslik: 'Osmanlı Devletinin Merkez ve Bahriye Teşkilâtı',
      tur: 'kitap',
      yazarlar: ['İsmail Hakkı Uzunçarşılı'],
      yil: 1988,
      dil: 'tr',
      alanlar: ['osmanli'],
      dosya: 'merkez.pdf',
      isleme: 'tamamlandi',
      kunye_eksik: false,
    },
    isleme: 'tamamlandi',
    alanlar: ['osmanli'],
    is: null,
  },
  {
    citekey: 'ataturk-notlari',
    durum: 'hazir',
    tur: 'ders-notu',
    kunye: {
      baslik: 'Atatürk Biyografisi Vize Notları',
      tur: 'ders-notu',
      yazarlar: ['Deniz'],
      yil: null,
      dil: 'tr',
      alanlar: [],
      dosya: 'vize.pdf',
      isleme: 'tamamlandi',
      kunye_eksik: true,
    },
    isleme: 'tamamlandi',
    alanlar: [],
    is: null,
  },
  {
    citekey: 'inalcik-2003',
    durum: 'hazir',
    tur: 'kitap',
    kunye: {
      baslik: 'Osmanlı İmparatorluğu Klasik Çağ',
      tur: 'kitap',
      yazarlar: ['Halil İnalcık'],
      yil: 2003,
      dil: 'tr',
      alanlar: ['osmanli'],
      dosya: 'inalcik.pdf',
      isleme: 'kismi',
      kunye_eksik: false,
    },
    isleme: 'kismi',
    alanlar: ['osmanli'],
    is: null,
  },
];

function jsonYanit(veri: unknown, durum = 200): Response {
  return new Response(JSON.stringify(veri), {
    status: durum,
    headers: { 'Content-Type': 'application/json' },
  });
}

function ekranGenisligiAyarla(dar: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((sorgu: string) => ({
      matches: dar && sorgu.includes('900px'),
      media: sorgu,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

function standartFetchKur(liste: KaynakGorunumu[] = KAYNAKLAR, harici?: KaynakGorunumu) {
  return vi.fn(async (url: string) => {
    if (url === '/api/projeler') return jsonYanit(PROJELER);
    if (url.startsWith('/api/kaynaklar?')) {
      const params = new URLSearchParams(url.split('?')[1]);
      const tur = params.get('tur');
      const projeId = params.get('proje_id');
      const q = params.get('q')?.toLocaleLowerCase('tr');
      const suzulen = liste.filter((k) => {
        if (tur && k.tur !== tur) return false;
        if (projeId && !k.alanlar.includes(projeId)) return false;
        if (q && !k.kunye.baslik.toLocaleLowerCase('tr').includes(q)) return false;
        return true;
      });
      return jsonYanit(suzulen);
    }
    if (url === '/api/kaynaklar') return jsonYanit(liste);
    if (harici && url === `/api/kaynaklar/${harici.citekey}`) return jsonYanit(harici);
    const bulunan = liste.find((k) => url === `/api/kaynaklar/${k.citekey}`);
    if (bulunan) return jsonYanit(bulunan);
    throw new Error(`Beklenmeyen istek: ${url}`);
  });
}

describe('KutuphaneDizin', () => {
  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('geniş ekranda ilk geçerli kaynağı otomatik açar', async () => {
    ekranGenisligiAyarla(false);
    vi.stubGlobal('fetch', standartFetchKur());

    render(
      <MemoryRouter initialEntries={['/kutuphane']}>
        <KutuphaneSayfasi />
      </MemoryRouter>,
    );

    const ayrinti = await screen.findByRole('complementary');
    expect(
      within(ayrinti).getByRole('heading', {
        name: 'Osmanlı Devletinin Merkez ve Bahriye Teşkilâtı',
      }),
    ).toBeInTheDocument();
  });

  it('Tümü, Favoriler ve Künye eksik sayaçlarını günceller ve sekmelerle süzer', async () => {
    ekranGenisligiAyarla(false);
    vi.stubGlobal('fetch', standartFetchKur());
    const kullanici = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/kutuphane']}>
        <KutuphaneSayfasi />
      </MemoryRouter>,
    );

    const liste = await screen.findByLabelText('Kaynak listesi');
    const sekmeler = within(screen.getByRole('group', { name: 'Kaynak süzgeçleri' }));
    expect(sekmeler.getByRole('button', { name: /Tümü/ })).toHaveTextContent('3');
    expect(sekmeler.getByRole('button', { name: /Favoriler/ })).toHaveTextContent('0');
    expect(sekmeler.getByRole('button', { name: /Künye eksik/ })).toHaveTextContent('1');

    // Üçüncü kaynağı favorilere ekle
    const favoriDugmeleri = within(liste).getAllByRole('button', { name: 'Favorilere ekle' });
    await kullanici.click(favoriDugmeleri[2]);

    expect(sekmeler.getByRole('button', { name: /Favoriler/ })).toHaveTextContent('1');

    // Favoriler sekmesine geç — etkin seçim otomatik olarak tek favoriye güncellenir
    await kullanici.click(sekmeler.getByRole('button', { name: /Favoriler/ }));
    const favoriListe = screen.getByLabelText('Kaynak listesi');
    expect(within(favoriListe).getByText('Osmanlı İmparatorluğu Klasik Çağ')).toBeInTheDocument();
    expect(
      within(favoriListe).queryByText('Atatürk Biyografisi Vize Notları'),
    ).not.toBeInTheDocument();

    const ayrinti = screen.getByRole('complementary');
    expect(
      within(ayrinti).getByRole('heading', { name: 'Osmanlı İmparatorluğu Klasik Çağ' }),
    ).toBeInTheDocument();

    // Künye eksik sekmesine geç — etkin seçim otomatik olarak eksik künyeli kaynağa geçer
    await kullanici.click(sekmeler.getByRole('button', { name: /Künye eksik/ }));
    expect(
      within(screen.getByRole('complementary')).getByRole('heading', {
        name: 'Atatürk Biyografisi Vize Notları',
      }),
    ).toBeInTheDocument();
  });

  it('işlenme durumu filtresini uygular, etkin çipten kaldırır ve seçimi uyumlu tutar', async () => {
    ekranGenisligiAyarla(false);
    vi.stubGlobal('fetch', standartFetchKur());
    const kullanici = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/kutuphane']}>
        <KutuphaneSayfasi />
      </MemoryRouter>,
    );

    await screen.findByLabelText('Kaynak listesi');

    await kullanici.click(screen.getByRole('button', { name: 'Filtreler' }));
    const diyalog = screen.getByRole('dialog', { name: 'Filtreler' });
    await kullanici.click(within(diyalog).getByRole('button', { name: 'Kısmen işlendi' }));
    await kullanici.click(within(diyalog).getByRole('button', { name: 'Uygula' }));

    const liste = screen.getByLabelText('Kaynak listesi');
    expect(within(liste).getByText('Osmanlı İmparatorluğu Klasik Çağ')).toBeInTheDocument();
    expect(
      within(liste).queryByText('Osmanlı Devletinin Merkez ve Bahriye Teşkilâtı'),
    ).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('complementary')).getByRole('heading', {
        name: 'Osmanlı İmparatorluğu Klasik Çağ',
      }),
    ).toBeInTheDocument();

    // Çipten filtreyi kaldır
    await kullanici.click(screen.getByRole('button', { name: 'Kısmen işlendi filtresini kaldır' }));
    expect(screen.getByRole('button', { name: /Tümü/ })).toHaveTextContent('3');
  });

  it('sıralama seçeneğiyle listeyi Başlık A–Z ve Yıl ↓ olarak sıralar', async () => {
    ekranGenisligiAyarla(false);
    vi.stubGlobal('fetch', standartFetchKur());
    const kullanici = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/kutuphane']}>
        <KutuphaneSayfasi />
      </MemoryRouter>,
    );

    await screen.findByLabelText('Kaynak listesi');
    const siralama = screen.getByLabelText('Sıralama');

    await kullanici.selectOptions(siralama, 'baslik');
    const baslikSirali = within(screen.getByLabelText('Kaynak listesi'))
      .getAllByRole('button', { pressed: undefined })
      .filter((b) => b.classList.contains('ktp-satir-dugme'))
      .map((b) => b.textContent ?? '');
    expect(baslikSirali[0]).toContain('Atatürk Biyografisi Vize Notları');

    await kullanici.selectOptions(siralama, 'yil');
    const yilSirali = within(screen.getByLabelText('Kaynak listesi'))
      .getAllByRole('button')
      .filter((b) => b.classList.contains('ktp-satir-dugme'))
      .map((b) => b.textContent ?? '');
    expect(yilSirali[0]).toContain('Osmanlı İmparatorluğu Klasik Çağ');
    expect(yilSirali[1]).toContain('Osmanlı Devletinin Merkez ve Bahriye Teşkilâtı');
    expect(yilSirali[2]).toContain('Atatürk Biyografisi Vize Notları');
  });

  it('dar ekranda ayrıntıyı listeyi örtmeden ayrı gösterir ve Escape ile yerine döner', async () => {
    ekranGenisligiAyarla(true);
    const scrollToMock = vi.fn();
    vi.stubGlobal('scrollTo', scrollToMock);
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
    vi.stubGlobal('fetch', standartFetchKur());
    const kullanici = userEvent.setup();

    const { container } = render(
      <MemoryRouter initialEntries={['/kutuphane']}>
        <KutuphaneSayfasi />
      </MemoryRouter>,
    );

    const liste = await screen.findByLabelText('Kaynak listesi');
    const listeSutun = container.querySelector('.ktp-liste-sutun');
    const ayrintiSutun = container.querySelector('.ktp-ayrinti-sutun');

    // Başlangıçta dar ekranda liste görünür, ayrıntı gizli
    expect(listeSutun).not.toHaveClass('ktp-dar-gizli');
    expect(ayrintiSutun).toHaveClass('ktp-dar-gizli');

    const ilkKaynakDugmesi = within(liste).getByRole('button', {
      name: /^Osmanlı Devletinin Merkez ve Bahriye Teşkilâtı/,
    });
    await kullanici.click(ilkKaynakDugmesi);

    expect(listeSutun).toHaveClass('ktp-dar-gizli');
    expect(ayrintiSutun).not.toHaveClass('ktp-dar-gizli');
    expect(
      within(screen.getByRole('complementary')).getByRole('heading', {
        name: 'Osmanlı Devletinin Merkez ve Bahriye Teşkilâtı',
      }),
    ).toBeInTheDocument();

    // Escape ile listeye dön
    fireEvent.keyDown(window, { key: 'Escape' });

    await waitFor(() => {
      expect(listeSutun).not.toHaveClass('ktp-dar-gizli');
      expect(ayrintiSutun).toHaveClass('ktp-dar-gizli');
    });
    expect(scrollToMock).toHaveBeenCalled();
  });

  it('harici /kutuphane?kaynak=... bağlantısıyla listede olmayan kaynağı doğrudan yükler', async () => {
    ekranGenisligiAyarla(false);
    const hariciKaynak: KaynakGorunumu = {
      citekey: 'harici-1923',
      durum: 'hazir',
      tur: 'gorsel',
      kunye: {
        baslik: 'Lozan Görüşmeleri Arşiv Fotoğrafı',
        tur: 'gorsel',
        yazarlar: [],
        yil: 1923,
        dil: 'tr',
        alanlar: [],
        dosya: 'lozan.jpg',
        isleme: 'tamamlandi',
        kunye_eksik: true,
      },
      isleme: 'tamamlandi',
      alanlar: [],
      is: null,
    };
    vi.stubGlobal('fetch', standartFetchKur(KAYNAKLAR, hariciKaynak));

    render(
      <MemoryRouter initialEntries={['/kutuphane?kaynak=harici-1923']}>
        <KutuphaneSayfasi />
      </MemoryRouter>,
    );

    const ayrinti = await screen.findByRole('complementary');
    expect(
      within(ayrinti).getByRole('heading', { name: 'Lozan Görüşmeleri Arşiv Fotoğrafı' }),
    ).toBeInTheDocument();
  });
});

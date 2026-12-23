import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Proje } from '../../api/tipler';
import AnsiklopediDetaySayfasi from '../AnsiklopediDetaySayfasi';
import AnsiklopediSayfasi from '../AnsiklopediSayfasi';
import type {
  WikiHaritaSayfasi,
  WikiHaritaYaniti,
  WikiListeSayfasi,
  WikiSayfaDetayi,
} from './tipler';
import {
  atifAdresiniOlustur,
  govdedenWikiIdleriniCikar,
  wikiYolundanAdrese,
} from './yardimcilar';

const TEKNIK_SOZCUKLER = /\b(EDTF|frontmatter|commit|citekey|JSON|harness|token)\b/i;

const ORNEK_PROJELER: Proje[] = [
  {
    id: 'alan-osmanli-tarihi-2',
    ad: 'Osmanlı Tarihi II',
    tur: 'ders',
    arsivli: false,
    olusturuldu: 100,
    guncellendi: 100,
  },
];

const ORNEK_SAYFALAR: WikiListeSayfasi['sayfalar'] = [
  {
    id: 'timar',
    tip: 'kavram',
    yol: 'wiki/kavramlar/timar.md',
    baslik: 'Tımar',
    ozet: 'Hizmet karşılığı verilen, vergi gelirine dayalı dirlik.',
    esanlamlar: ['Dirlik'],
    durum: 'onayli',
    guncellendi: '2026-12-06',
    kaynak_sayisi: 2,
  },
  {
    id: 'iltizam',
    tip: 'kavram',
    yol: 'wiki/kavramlar/iltizam.md',
    baslik: 'İltizam',
    ozet: 'Vergi toplama hakkının açık artırmayla verilmesi.',
    esanlamlar: ['Mültezimlik'],
    durum: 'taslak',
    guncellendi: '2026-12-05',
    kaynak_sayisi: 1,
  },
  {
    id: 'irak',
    tip: 'yer',
    yol: 'wiki/yerler/irak.md',
    baslik: 'Irak',
    ozet: 'Mezopotamya bölgesindeki tarihî coğrafya.',
    esanlamlar: [],
    durum: 'onayli',
    guncellendi: '2026-12-04',
    kaynak_sayisi: 1,
  },
];

const ORNEK_HARITA_SAYFALARI: WikiHaritaSayfasi[] = [
  { ...ORNEK_SAYFALAR[0], baglantilar: ['iltizam'], harf: 't' },
  { ...ORNEK_SAYFALAR[1], baglantilar: [], harf: 'i' },
  { ...ORNEK_SAYFALAR[2], baglantilar: [], harf: 'ı' },
];

const TIMAR_DETAY: WikiSayfaDetayi = {
  id: 'timar',
  tip: 'kavram',
  yol: 'wiki/kavramlar/timar.md',
  baslik: 'Tımar',
  ozet: 'Hizmet karşılığı verilen dirlik.',
  esanlamlar: ['Dirlik', 'Tımar düzeni'],
  durum: 'taslak',
  guncellendi: '2026-12-06',
  kaynak_sayisi: 2,
  frontmatter: {
    id: 'timar',
    tip: 'kavram',
    baslik: 'Tımar',
  },
  govde: [
    '## Tanım',
    '',
    'Tımar, sipahiye bırakılan dirliktir. Bkz. [[sipahi]] ve [[henuz-yok|Eksik Kavram]]. [@inalcik1973, s. 108]',
    '',
    'Genel değerlendirme için bakınız [@barkan1980]. [@genel]',
  ].join('\n'),
  geri_baglantilar: [
    {
      id: 'kanuni-sultan-suleyman',
      baslik: 'Kanunî Sultan Süleyman',
      tip: 'kisi',
      yol: 'wiki/kisiler/kanuni-sultan-suleyman.md',
    },
  ],
  baglantilar: [
    {
      id: 'sipahi',
      baslik: 'Sipahi',
      tip: 'kavram',
      yol: 'wiki/kavramlar/sipahi.md',
    },
  ],
  kaynaklar: [
    {
      citekey: 'inalcik1973',
      baslik: 'Osmanlı İmparatorluğu: Klasik Çağ',
      yazarlar: ['İnalcık, Halil'],
      yil: 1973,
    },
    {
      citekey: 'barkan1980',
      baslik: 'Türkiye’de Toprak Meselesi',
      yazarlar: ['Barkan, Ömer Lütfi'],
      yil: 1980,
    },
  ],
  zaman_olaylari: [
    {
      id: 'mohac',
      tip: 'olay',
      yol: 'wiki/olaylar/mohac.md',
      baslik: 'Mohaç',
      ozet: 'Mohaç Muharebesi.',
      tarih: '1526-08-29',
      tarih_baslangic: '1526-08-29',
      tarih_bitis: null,
      yaklasik: false,
      belirsiz: false,
      tarih_ozgun: 'h. 932',
      gosterim: 'h. 932 (M. 29 Ağustos 1526)',
      baslangic_sayi: 1526.65,
      bitis_sayi: 1526.65,
      serit: 'olay',
    },
  ],
};

function jsonYaniti(veri: unknown, status = 200): Response {
  return new Response(JSON.stringify(veri), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function AdresIzleyici() {
  const konum = useLocation();
  return <div data-testid="aktif-adres">{`${konum.pathname}${konum.search}`}</div>;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ansiklopedi yardımcıları', () => {
  it('wiki yolunu adrese çevirir ve gövdeden wiki kimliklerini çıkarır', () => {
    expect(wikiYolundanAdrese('wiki/kavramlar/timar.md')).toBe('/ansiklopedi/kavramlar/timar');
    expect(wikiYolundanAdrese('wiki/gecersiz/timar.md')).toBeNull();
    expect(
      govdedenWikiIdleriniCikar('Metin [[sipahi]] ve [[timar|Tımar]] `[[kod-ici]]`'),
    ).toEqual(['sipahi', 'timar']);
  });

  it('atıf adresini sayfa numarasıyla veya sayfasız üretir', () => {
    expect(atifAdresiniOlustur({ citekey: 'inalcik1973', konum: 's. 45-47' })).toBe(
      '/okuyucu/kaynak/inalcik1973?sayfa=45',
    );
    expect(atifAdresiniOlustur({ citekey: 'barkan1980' })).toBe('/okuyucu/kaynak/barkan1980');
  });
});

describe('AnsiklopediSayfasi', () => {
  it('tip süzmesi, I ve İ harflerini ayrı süzme, taslak çipi ve sayfalama (once) çalışır', async () => {
    const istekler: string[] = [];

    const fetchTaklidi = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      istekler.push(url);

      if (url === '/api/projeler') {
        return jsonYaniti(ORNEK_PROJELER);
      }

      if (url.startsWith('/api/bakim')) {
        return jsonYaniti({ rapor: null, is: null });
      }

      if (url.startsWith('/api/wiki/harita')) {
        const parsed = new URL(url, 'http://localhost');
        const tip = parsed.searchParams.get('tip');
        const harf = parsed.searchParams.get('harf');
        const beklenenHarf = harf ? harf.toLocaleLowerCase('tr-TR') : null;
        const suzulmus = ORNEK_HARITA_SAYFALARI.filter(
          (s) => (!tip || s.tip === tip) && (!beklenenHarf || s.harf === beklenenHarf),
        );
        return jsonYaniti({ sayfalar: suzulmus } satisfies WikiHaritaYaniti);
      }

      if (url.startsWith('/api/wiki')) {
        const parsed = new URL(url, 'http://localhost');
        const tip = parsed.searchParams.get('tip');
        const harf = parsed.searchParams.get('harf');
        const once = parsed.searchParams.get('once');

        if (once === 'timar') {
          return jsonYaniti({
            sayfalar: [ORNEK_SAYFALAR[1]],
            sonraki_once: null,
          } satisfies WikiListeSayfasi);
        }
        if (harf === 'İ') {
          return jsonYaniti({
            sayfalar: [ORNEK_SAYFALAR[1]],
            sonraki_once: null,
          } satisfies WikiListeSayfasi);
        }
        if (harf === 'I') {
          return jsonYaniti({
            sayfalar: [ORNEK_SAYFALAR[2]],
            sonraki_once: null,
          } satisfies WikiListeSayfasi);
        }
        if (tip === 'kavram') {
          return jsonYaniti({
            sayfalar: [ORNEK_SAYFALAR[0]],
            sonraki_once: 'timar',
          } satisfies WikiListeSayfasi);
        }

        return jsonYaniti({
          sayfalar: [ORNEK_SAYFALAR[0]],
          sonraki_once: 'timar',
        } satisfies WikiListeSayfasi);
      }

      return jsonYaniti({ hata: 'bulunamadi', mesaj: 'Bulunamadı' }, 404);
    });
    vi.stubGlobal('fetch', fetchTaklidi);

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/ansiklopedi?gorunum=kart']}>
        <Routes>
          <Route path="/ansiklopedi" element={<AnsiklopediSayfasi />} />
        </Routes>
      </MemoryRouter>,
    );

    // İlk yükleme: Tımar kartı ve Daha fazla göster düğmesi
    expect(await screen.findByText('Tımar')).toBeInTheDocument();
    expect(screen.getByText('2 kaynak')).toBeInTheDocument();

    // Sayfalama (once=timar)
    await user.click(screen.getByRole('button', { name: 'Daha fazla göster' }));
    expect(await screen.findByText('İltizam')).toBeInTheDocument();
    // Taslak çipi görünür
    const iltizamKart = screen.getByText('İltizam').closest('article')!;
    expect(within(iltizamKart).getByText('Taslak')).toBeInTheDocument();
    expect(istekler.some((u) => u.includes('once=timar'))).toBe(true);

    // Tip süzmesi: Kavramlar
    const turNav = screen.getByRole('navigation', { name: 'Sayfa türleri' });
    await user.click(within(turNav).getByRole('button', { name: /^Kavramlar/ }));
    await waitFor(() => {
      expect(istekler.some((u) => u.includes('tip=kavram'))).toBe(true);
    });

    // Türkçe harf şeridi: sunucu küçük harf ('ı', 'i') dönse de İ ve I sayıları ayrı ayrı doğru hesaplanır
    const harfNav = screen.getByRole('navigation', { name: 'Türkçe alfabe harf şeridi' });
    const buyukNoktasizI = within(harfNav).getByRole('button', { name: 'I' });
    const buyukNoktaliI = within(harfNav).getByRole('button', { name: 'İ' });
    expect(buyukNoktasizI).not.toBe(buyukNoktaliI);
    expect(buyukNoktasizI).toHaveAttribute('data-sayac', '1');
    expect(buyukNoktaliI).toHaveAttribute('data-sayac', '1');
    expect(buyukNoktasizI).toHaveAttribute('title', 'I: 1 madde');
    expect(buyukNoktaliI).toHaveAttribute('title', 'İ: 1 madde');

    await user.click(buyukNoktaliI);
    expect(await screen.findByText('İltizam')).toBeInTheDocument();
    expect(
      istekler.some((u) => new URL(u, 'http://localhost').searchParams.get('harf') === 'İ'),
    ).toBe(true);

    await user.click(buyukNoktasizI);
    expect(await screen.findByText('Irak')).toBeInTheDocument();
    expect(
      istekler.some((u) => new URL(u, 'http://localhost').searchParams.get('harf') === 'I'),
    ).toBe(true);

    // Teknik sözcükler arayüzde görünmez
    expect(document.body.textContent ?? '').not.toMatch(TEKNIK_SOZCUKLER);
  });

  it('boş listede uyuyan, arama sonucu yoksa düşünceli, yükleme hatasında şaşırmış maskot gösterir', async () => {
    const fetchTaklidi = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/projeler') return jsonYaniti([]);
      if (url.startsWith('/api/bakim')) return jsonYaniti({ rapor: null, is: null });
      if (url.startsWith('/api/wiki/harita')) {
        const parsed = new URL(url, 'http://localhost');
        if (parsed.searchParams.get('q') === 'hata') {
          return jsonYaniti({ hata: 'sunucu_hatasi', mesaj: 'Sunucu hatası' }, 500);
        }
        return jsonYaniti({ sayfalar: [] } satisfies WikiHaritaYaniti);
      }
      if (url.startsWith('/api/wiki')) {
        const parsed = new URL(url, 'http://localhost');
        if (parsed.searchParams.get('q') === 'hata') {
          return jsonYaniti({ hata: 'sunucu_hatasi', mesaj: 'Sunucu hatası' }, 500);
        }
        return jsonYaniti({ sayfalar: [], sonraki_once: null } satisfies WikiListeSayfasi);
      }
      return jsonYaniti({}, 404);
    });
    vi.stubGlobal('fetch', fetchTaklidi);

    const { container, unmount } = render(
      <MemoryRouter initialEntries={['/ansiklopedi']}>
        <Routes>
          <Route path="/ansiklopedi" element={<AnsiklopediSayfasi />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Ansiklopedide henüz sayfa yok.')).toBeInTheDocument();
    expect(container.querySelector('[data-hal="uyuyor"]')).not.toBeNull();
    unmount();

    const arama = render(
      <MemoryRouter initialEntries={['/ansiklopedi?q=olmayan']}>
        <Routes>
          <Route path="/ansiklopedi" element={<AnsiklopediSayfasi />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(
      await screen.findByText('Seçili süzmelerle eşleşen sayfa bulunamadı.'),
    ).toBeInTheDocument();
    expect(arama.container.querySelector('[data-hal="dusunceli"]')).not.toBeNull();
    arama.unmount();

    const hatali = render(
      <MemoryRouter initialEntries={['/ansiklopedi?q=hata']}>
        <Routes>
          <Route path="/ansiklopedi" element={<AnsiklopediSayfasi />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(hatali.container.querySelector('[data-hal="sasirmis"]')).not.toBeNull();
  });

  it('ilk açılışta harita görünümü açılır, odak=id ve üç görünüm geçişi URL’de korunur', async () => {
    const fetchTaklidi = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/projeler') return jsonYaniti(ORNEK_PROJELER);
      if (url.startsWith('/api/bakim')) return jsonYaniti({ rapor: null, is: null });
      if (url.startsWith('/api/wiki/harita')) {
        return jsonYaniti({ sayfalar: ORNEK_HARITA_SAYFALARI } satisfies WikiHaritaYaniti);
      }
      if (url.startsWith('/api/wiki')) {
        return jsonYaniti({
          sayfalar: ORNEK_SAYFALAR,
          sonraki_once: null,
        } satisfies WikiListeSayfasi);
      }
      return jsonYaniti({}, 404);
    });
    vi.stubGlobal('fetch', fetchTaklidi);

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/ansiklopedi?odak=timar']}>
        <Routes>
          <Route
            path="/ansiklopedi"
            element={
              <>
                <AnsiklopediSayfasi />
                <AdresIzleyici />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    const haritaDugmesi = await screen.findByRole('button', { name: 'Bağlantı haritası' });
    expect(haritaDugmesi).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByRole('region', { name: 'Bağlantı haritası' })).toBeInTheDocument();

    // Kartlar görünümüne geçiş URL'yi günceller ve filtreleri korur
    await user.click(screen.getByRole('button', { name: 'Kartlar' }));
    expect(await screen.findByText('Tımar')).toBeInTheDocument();
    expect(screen.getByTestId('aktif-adres').textContent).toContain('gorunum=kart');

    // Liste görünümüne geçiş
    await user.click(screen.getByRole('button', { name: 'Liste' }));
    expect(screen.getByTestId('aktif-adres').textContent).toContain('gorunum=liste');
    const turRayi = screen.getByRole('navigation', { name: 'Sayfa türleri' });
    expect(within(turRayi).getByRole('link', { name: 'Değişiklikler' })).toHaveAttribute(
      'href',
      '/degisiklikler',
    );

    // Sıralama değiştirme (Kaynak sayısı)
    await user.selectOptions(screen.getByLabelText('Sıralama'), 'kaynak');
    expect(screen.getByTestId('aktif-adres').textContent).toContain('sira=kaynak');

    // Bağlantılar penceresinden haritada odaklama
    const timarKart = screen.getByText('Tımar').closest('article')!;
    await user.click(within(timarKart).getByRole('button', { name: '1 bağlantı' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Haritada göster' }));
    expect(screen.getByTestId('aktif-adres').textContent).toContain('gorunum=harita');
    expect(screen.getByTestId('aktif-adres').textContent).toContain('odak=timar');
  });

  it('Süz panelinden proje, durum ve küçük harfli sunucu yanıtına göre I/İ seçimi yapılıp tek tıkla temizlenir', async () => {
    const fetchTaklidi = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/projeler') return jsonYaniti(ORNEK_PROJELER);
      if (url.startsWith('/api/bakim')) return jsonYaniti({ rapor: null, is: null });
      if (url.startsWith('/api/wiki/harita')) {
        const parsed = new URL(url, 'http://localhost');
        const harf = parsed.searchParams.get('harf');
        const durum = parsed.searchParams.get('durum');
        const beklenenHarf = harf ? harf.toLocaleLowerCase('tr-TR') : null;
        const suzulmus = ORNEK_HARITA_SAYFALARI.filter(
          (s) =>
            (!beklenenHarf || s.harf === beklenenHarf) && (!durum || s.durum === durum),
        );
        return jsonYaniti({ sayfalar: suzulmus } satisfies WikiHaritaYaniti);
      }
      if (url.startsWith('/api/wiki')) {
        return jsonYaniti({
          sayfalar: ORNEK_SAYFALAR,
          sonraki_once: null,
        } satisfies WikiListeSayfasi);
      }
      return jsonYaniti({}, 404);
    });
    vi.stubGlobal('fetch', fetchTaklidi);

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/ansiklopedi?gorunum=kart']}>
        <Routes>
          <Route
            path="/ansiklopedi"
            element={
              <>
                <AnsiklopediSayfasi />
                <AdresIzleyici />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Tımar')).toBeInTheDocument();

    const suzDugmesi = screen.getByRole('button', { name: /Süz/ });
    await user.click(suzDugmesi);

    const panel = screen.getByRole('dialog', { name: 'Süzmeler' });
    const harfGrubu = within(panel).getByRole('group', { name: 'Baş harf süzmesi' });
    expect(within(harfGrubu).getByTitle('I: 1 madde')).toHaveAttribute('data-sayac', '1');
    expect(within(harfGrubu).getByTitle('İ: 1 madde')).toHaveAttribute('data-sayac', '1');

    await user.selectOptions(
      within(panel).getByLabelText('Projeye göre süz'),
      'alan-osmanli-tarihi-2',
    );
    await user.click(within(panel).getByRole('button', { name: /^Taslak/ }));
    await user.click(within(harfGrubu).getByTitle('İ: 1 madde'));
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog', { name: 'Süzmeler' })).not.toBeInTheDocument();
    expect(within(suzDugmesi).getByLabelText('3 etkin süzme')).toHaveTextContent('3');
    expect(screen.getByTestId('aktif-adres').textContent).toContain(
      'proje_id=alan-osmanli-tarihi-2',
    );
    expect(screen.getByTestId('aktif-adres').textContent).toContain('durum=taslak');

    await user.click(screen.getByRole('button', { name: 'Süzmeleri temizle' }));
    expect(within(suzDugmesi).queryByLabelText(/etkin süzme/)).not.toBeInTheDocument();
    expect(screen.getByTestId('aktif-adres').textContent).toBe('/ansiklopedi?gorunum=kart');
  });
});

describe('AnsiklopediDetaySayfasi', () => {
  it('sayfa ayrıntısı, geri bağlantılar, wiki/var ile kırık bağlantı, wiki ve atıf tıklamaları çalışır', async () => {
    const varIstekleri: Array<{ govde: unknown; xBeyin: string | null }> = [];

    const fetchTaklidi = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url === '/api/wiki/sayfa?yol=wiki%2Fkavramlar%2Ftimar.md') {
        return jsonYaniti(TIMAR_DETAY);
      }

      if (url === '/api/wiki/var' && init?.method === 'POST') {
        const basliklar = new Headers(init.headers);
        varIstekleri.push({
          govde: init.body ? JSON.parse(String(init.body)) : null,
          xBeyin: basliklar.get('X-Beyin'),
        });
        return jsonYaniti({
          sayfalar: {
            sipahi: 'wiki/kavramlar/sipahi.md',
            'henuz-yok': null,
          },
        });
      }

      if (url === '/api/wiki/sayfa?yol=wiki%2Fkavramlar%2Fsipahi.md') {
        return jsonYaniti({
          ...TIMAR_DETAY,
          id: 'sipahi',
          yol: 'wiki/kavramlar/sipahi.md',
          baslik: 'Sipahi',
          durum: 'onayli',
          govde: 'Atlı asker.',
          baglantilar: [],
          geri_baglantilar: [],
          kaynaklar: [],
          zaman_olaylari: [],
        } satisfies WikiSayfaDetayi);
      }

      return jsonYaniti({ hata: 'wiki_sayfa_bulunamadi', mesaj: 'Bulunamadı' }, 404);
    });
    vi.stubGlobal('fetch', fetchTaklidi);

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/ansiklopedi/kavramlar/timar']}>
        <Routes>
          <Route
            path="/ansiklopedi/:tur/:sayfa"
            element={
              <>
                <AnsiklopediDetaySayfasi />
                <AdresIzleyici />
              </>
            }
          />
          <Route path="/okuyucu/*" element={<AdresIzleyici />} />
          <Route path="/kutuphane" element={<AdresIzleyici />} />
          <Route path="/atlas" element={<AdresIzleyici />} />
        </Routes>
      </MemoryRouter>,
    );

    // Başlık, taslak uyarısı, eşanlamlar
    expect(await screen.findByRole('heading', { name: 'Tımar' })).toBeInTheDocument();
    expect(screen.getByText('Bu sayfa henüz onaylanmadı.')).toBeInTheDocument();
    expect(screen.getByText(/Dirlik, Tımar düzeni/)).toBeInTheDocument();

    // Yan panel: geri bağlantılar, kaynaklar (Kütüphane linki) ve zaman olayı
    expect(screen.getByText('Kanunî Sultan Süleyman')).toBeInTheDocument();
    const kaynakLink = screen.getByRole('link', { name: /Osmanlı İmparatorluğu: Klasik Çağ/ });
    expect(kaynakLink).toHaveAttribute('href', '/kutuphane?kaynak=inalcik1973');

    expect(screen.getByText('h. 932 (M. 29 Ağustos 1526)')).toBeInTheDocument();
    const zamanLink = screen.getByRole('link', { name: 'Atlasta aç' });
    expect(zamanLink).toHaveAttribute('href', '/atlas?odak=mohac');

    // POST /api/wiki/var çağrısı ve kırık bağlantının data-eksik="true" olması
    await waitFor(() => {
      expect(varIstekleri.length).toBeGreaterThan(0);
    });
    expect(varIstekleri[0].xBeyin).toBe('1');
    expect(varIstekleri[0].govde).toEqual({ idler: ['sipahi', 'henuz-yok'] });

    const kirikDugme = screen.getByRole('button', { name: 'Eksik Kavram' });
    await waitFor(() => {
      expect(kirikDugme).toHaveAttribute('data-eksik', 'true');
    });

    const mevcutDugme = screen.getByRole('button', { name: 'sipahi' });
    expect(mevcutDugme).not.toHaveAttribute('data-eksik');

    // Teknik sözcükler arayüzde görünmez
    expect(document.body.textContent ?? '').not.toMatch(TEKNIK_SOZCUKLER);

    // Kırık bağlantıya tıklayınca yönlendirmez, sade bilgi gösterir
    await user.click(kirikDugme);
    expect(
      screen.getByText('Bu bağlantı için henüz ansiklopedi sayfası oluşturulmadı.'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('aktif-adres')).toHaveTextContent('/ansiklopedi/kavramlar/timar');

    // Mevcut wiki bağlantısına tıklayınca o sayfaya gider
    await user.click(mevcutDugme);
    await waitFor(() => {
      expect(screen.getByTestId('aktif-adres')).toHaveTextContent(
        '/ansiklopedi/kavramlar/sipahi',
      );
    });
  });

  it('atıf çipine tıklayınca sayfa numaralı ve sayfa numarasız okuyucu adresine gider', async () => {
    const fetchTaklidi = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith('/api/wiki/sayfa')) return jsonYaniti(TIMAR_DETAY);
      if (url === '/api/wiki/var') {
        return jsonYaniti({ sayfalar: { sipahi: 'wiki/kavramlar/sipahi.md', 'henuz-yok': null } });
      }
      return jsonYaniti({}, 404);
    });
    vi.stubGlobal('fetch', fetchTaklidi);

    const user = userEvent.setup();

    // 1) Sayfa numaralı atıf
    const { unmount } = render(
      <MemoryRouter initialEntries={['/ansiklopedi/kavramlar/timar']}>
        <Routes>
          <Route path="/ansiklopedi/:tur/:sayfa" element={<AnsiklopediDetaySayfasi />} />
          <Route path="/okuyucu/*" element={<AdresIzleyici />} />
        </Routes>
      </MemoryRouter>,
    );

    const sayfaAtif = await screen.findByRole('button', { name: 'İnalcık 1973, s. 108' });
    await user.click(sayfaAtif);
    expect(await screen.findByTestId('aktif-adres')).toHaveTextContent(
      '/okuyucu/kaynak/inalcik1973?sayfa=108',
    );
    unmount();

    // 2) Sayfa numarasız atıf
    render(
      <MemoryRouter initialEntries={['/ansiklopedi/kavramlar/timar']}>
        <Routes>
          <Route path="/ansiklopedi/:tur/:sayfa" element={<AnsiklopediDetaySayfasi />} />
          <Route path="/okuyucu/*" element={<AdresIzleyici />} />
        </Routes>
      </MemoryRouter>,
    );

    const yalinAtif = await screen.findByRole('button', { name: 'Barkan 1980' });
    await user.click(yalinAtif);
    expect(await screen.findByTestId('aktif-adres')).toHaveTextContent(
      '/okuyucu/kaynak/barkan1980',
    );
  });

  it('bulunamayan sayfa için bulunamadı durumunu gösterir', async () => {
    const fetchTaklidi = vi.fn(async () =>
      jsonYaniti(
        { hata: 'wiki_sayfa_bulunamadi', mesaj: 'Ansiklopedi sayfası bulunamadı.' },
        404,
      ),
    );
    vi.stubGlobal('fetch', fetchTaklidi);

    const { container } = render(
      <MemoryRouter initialEntries={['/ansiklopedi/kavramlar/olmayan-sayfa']}>
        <Routes>
          <Route path="/ansiklopedi/:tur/:sayfa" element={<AnsiklopediDetaySayfasi />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: 'Sayfa bulunamadı' })).toBeInTheDocument();
    expect(container.querySelector('[data-hal="sasirmis"]')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Ansiklopediye dön' })).toHaveAttribute(
      'href',
      '/ansiklopedi',
    );
    expect(document.body.textContent ?? '').not.toMatch(TEKNIK_SOZCUKLER);
  });
});

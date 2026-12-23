import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Proje } from '../../api';
import type { AlimGorunumu, AramaSonucu, KaynakGorunumu } from '../../api/kaynaklar';
import { BAGLANTI_GEREKLI } from '../../cevrimdisi/useCevrimdisi';
import KutuphaneSayfasi from '../KutuphaneSayfasi';
import { KaynakAyrintiPaneli } from './KaynakAyrintiPaneli';
import {
  guvenliAlintiParcala,
  kaynakDurumOzeti,
  teknikTerimleriSadelestir,
} from './kutuphaneYardimcilari';

const ORNEK_PROJELER: Proje[] = [
  {
    id: 'osmanli-tarihi-ii',
    ad: 'Osmanlı Tarihi II',
    tur: 'ders',
    arsivli: false,
    olusturuldu: 100,
    guncellendi: 100,
  },
  {
    id: 'timar-arastirma',
    ad: 'Tımarın dönüşümü',
    tur: 'arastirma',
    arsivli: false,
    olusturuldu: 110,
    guncellendi: 110,
  },
];

const ORNEK_KAYNAKLAR: KaynakGorunumu[] = [
  {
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
      csl: {
        publisher: 'Weidenfeld & Nicolson',
        'publisher-place': 'London',
      },
    },
    isleme: 'tamamlandi',
    alanlar: ['osmanli-tarihi-ii'],
    is: null,
  },
  {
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
      isleme: 'bekliyor',
      kunye_eksik: true,
      csl: {},
    },
    isleme: 'bekliyor',
    alanlar: [],
    is: {
      id: 9,
      tur: 'ajan_kaynak_isle',
      yuk: '{}',
      durum: 'calisiyor',
      deneme: 1,
      en_fazla_deneme: 3,
      sonraki_deneme: null,
      hata_mesaji: null,
      olusturuldu: 100,
      guncellendi: 100,
      basladi: 100,
      bitti: null,
      kira_bitis: null,
      ilerleme: 40,
      ilerleme_metni: 'OCR ile taranmış sayfalar işleniyor',
    },
  },
];

function jsonYanit(veri: unknown, durum = 200): Response {
  return new Response(JSON.stringify(veri), {
    status: durum,
    headers: { 'Content-Type': 'application/json' },
  });
}

it('kaynağı silmeden önce atıf uyarısı ve belge sayısını gösterir', async () => {
  const kaynak = ORNEK_KAYNAKLAR[0];
  let silindi = false;
  const fetchMock = vi.fn(async (url: string, secenek?: RequestInit) => {
    if (url === '/api/projeler') return jsonYanit([]);
    if (url.endsWith('/atif-sayisi')) return jsonYanit({ belge_sayisi: 2 });
    if (secenek?.method === 'DELETE') {
      silindi = true;
      return new Response(null, { status: 204 });
    }
    if (url === `/api/kaynaklar/${kaynak.citekey}`) return jsonYanit(kaynak);
    return jsonYanit(silindi ? [] : [kaynak]);
  });
  vi.stubGlobal('fetch', fetchMock);
  try {
    const kullanici = userEvent.setup();
    render(
      <MemoryRouter initialEntries={[`/kutuphane?kaynak=${kaynak.citekey}`]}><KutuphaneSayfasi /></MemoryRouter>,
    );
    await kullanici.click(await screen.findByRole('button', { name: 'Kaynağı sil' }));
    const diyalog = within(screen.getByRole('dialog', { name: 'Kaynağı sil' }));
    expect(diyalog.getByText('Notlarındaki atıflar kalır ama artık açılmaz.')).toBeInTheDocument();
    expect(await diyalog.findByText('Bu kaynağa 2 belgede atıf var.')).toBeInTheDocument();
    expect(silindi).toBe(false);
    await kullanici.click(diyalog.getByRole('button', { name: 'Kaynağı sil' }));
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/kaynaklar/${kaynak.citekey}`, expect.objectContaining({ method: 'DELETE' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Kaynağı sil' })).not.toBeInTheDocument());
  } finally {
    vi.unstubAllGlobals();
  }
});

describe('kutuphaneYardimcilari', () => {
  it('alıntıdaki mark etiketlerini güvenli parçalara ayırır ve HTML enjekte etmez', () => {
    const parcalar = guvenliAlintiParcala(
      '&lt;script&gt;alert(1)&lt;/script&gt; <mark>tımar</mark> sistemi',
    );
    expect(parcalar).toEqual([
      { metin: '<script>alert(1)</script> ', vurgulu: false },
      { metin: 'tımar', vurgulu: true },
      { metin: ' sistemi', vurgulu: false },
    ]);
  });

  it('teknik terimleri sade Türkçeye dönüştürür', () => {
    expect(teknikTerimleriSadelestir('OCR sürüyor')).toBe(
      'taranmış sayfalar okunuyor sürüyor',
    );
    expect(teknikTerimleriSadelestir('FTS ve JSON hazır')).toBe(
      'arama dizini ve veri hazır',
    );
  });
});

describe('KutuphaneSayfasi', () => {
  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('boş kütüphanede uyur, eşleşmeyen aramada düşünür', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonYanit([])));
    const { container } = render(
      <MemoryRouter initialEntries={['/kutuphane']}>
        <KutuphaneSayfasi />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/Kütüphanende henüz kaynak yok/)).toBeInTheDocument();
    expect(container.querySelector('[data-hal="uyuyor"]')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Kaynaklarda ara' }), { target: { value: 'Tımar' } });
    expect(await screen.findByText('Seçilen ölçütlere uyan kaynak bulunamadı.')).toBeInTheDocument();
    expect(container.querySelector('[data-hal="dusunceli"]')).toBeInTheDocument();
  });

  it('kaynak listesini gösterir ve tür çipiyle süzer', async () => {
    const kullanici = userEvent.setup();
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/projeler') {
        return Promise.resolve(jsonYanit(ORNEK_PROJELER));
      }
      if (url === '/api/kaynaklar') {
        return Promise.resolve(jsonYanit(ORNEK_KAYNAKLAR));
      }
      if (url === '/api/kaynaklar?tur=makale') {
        return Promise.resolve(jsonYanit([ORNEK_KAYNAKLAR[1]]));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/kutuphane']}>
        <KutuphaneSayfasi />
      </MemoryRouter>,
    );

    const liste = await screen.findByLabelText('Kaynak listesi');
    expect(
      within(liste).getByText('The Ottoman Empire: The Classical Age 1300–1600'),
    ).toBeInTheDocument();
    expect(
      within(liste).getByText('Osmanlı İmparatorluğunda Tımar Sistemi'),
    ).toBeInTheDocument();
    expect(within(liste).getByText('Ansiklopediye işlendi')).toBeInTheDocument();
    expect(within(liste).getByText('Hazırlanıyor · %40')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Künye eksik/ })).toHaveTextContent('1');

    await kullanici.click(screen.getByRole('button', { name: 'Filtreler' }));
    const filtreDiyalogu = screen.getByRole('dialog', { name: 'Filtreler' });
    await kullanici.click(within(filtreDiyalogu).getByRole('button', { name: 'Makale' }));
    await kullanici.click(within(filtreDiyalogu).getByRole('button', { name: 'Uygula' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/kaynaklar?tur=makale',
        expect.anything(),
      );
    });
    const suzulmusListe = screen.getByLabelText('Kaynak listesi');
    expect(
      within(suzulmusListe).queryByText('The Ottoman Empire: The Classical Age 1300–1600'),
    ).not.toBeInTheDocument();
    expect(
      within(suzulmusListe).getByText('Osmanlı İmparatorluğunda Tımar Sistemi'),
    ).toBeInTheDocument();
  });

  it('içerikte arama sonuçlarını güvenli çizer ve script etiketini çalıştırmaz', async () => {
    const kullanici = userEvent.setup();
    const aramaSonuclari: AramaSonucu[] = [
      {
        tur: 'kaynak',
        yol: 'kaynaklar/inalcik-1973/metin.md',
        citekey: 'inalcik-1973',
        baslik: 'Osmanlı Klasik Çağı (Arama Başlığı)',
        sayfa: 's. 42',
        alinti:
          '…&lt;script&gt;alert(1)&lt;/script&gt; <mark>tımar</mark> ve <script>window.x=1</script> düzeni…',
      },
    ];

    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/projeler') {
        return Promise.resolve(jsonYanit(ORNEK_PROJELER));
      }
      if (url.startsWith('/api/kaynaklar')) {
        return Promise.resolve(jsonYanit(ORNEK_KAYNAKLAR));
      }
      if (url.startsWith('/api/ara?')) {
        return Promise.resolve(jsonYanit(aramaSonuclari));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container } = render(
      <MemoryRouter initialEntries={['/kutuphane']}>
        <KutuphaneSayfasi />
      </MemoryRouter>,
    );

    await screen.findByLabelText('Kaynak listesi');
    await kullanici.selectOptions(screen.getByLabelText('Arama kapsamı'), 'icerik');
    await kullanici.type(screen.getByRole('searchbox', { name: 'Kaynaklarda ara' }), 'tımar');

    expect(await screen.findByText('s. 42')).toBeInTheDocument();
    expect(screen.getByText('Osmanlı Klasik Çağı (Arama Başlığı)')).toBeInTheDocument();
    const marklar = container.querySelectorAll('mark');
    expect(marklar).toHaveLength(1);
    expect(marklar[0].textContent).toBe('tımar');
    expect(container.querySelectorAll('script')).toHaveLength(0);
    expect(screen.getByText(/<script>alert\(1\)<\/script>/)).toBeInTheDocument();
  });

  it('dosya yükleme ve alım ilerlemesini XHR ve yoklama ile takip eder', async () => {
    const kullanici = userEvent.setup();
    let alimCagrisi = 0;

    const alimBaslangic: AlimGorunumu = {
      alim_id: 55,
      citekey: null,
      durum: 'donustur',
      mukerrer: false,
      is_id: 12,
      is: {
        id: 12,
        tur: 'donustur',
        yuk: '{}',
        durum: 'calisiyor',
        deneme: 1,
        en_fazla_deneme: 3,
        sonraki_deneme: null,
        hata_mesaji: null,
        olusturuldu: 100,
        guncellendi: 100,
        basladi: 100,
        bitti: null,
        kira_bitis: null,
        ilerleme: 35,
        ilerleme_metni: 'Sayfalar okunuyor · 3 / 10',
      },
      hata: null,
    };

    const alimHazir: AlimGorunumu = {
      alim_id: 55,
      citekey: 'yeni-kaynak-2025',
      durum: 'hazir',
      mukerrer: false,
      is_id: 13,
      is: null,
      hata: null,
    };

    const gonderilenBasliklar: Record<string, string> = {};
    let withCredentialsDegeri = false;

    class SahteXHR {
      status = 202;
      responseText = JSON.stringify([alimBaslangic]);
      withCredentials = false;
      upload: { onprogress: ((e: ProgressEvent<EventTarget>) => void) | null } = {
        onprogress: null,
      };
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;

      open() {
        // test taklidi
      }
      setRequestHeader(ad: string, deger: string) {
        gonderilenBasliklar[ad] = deger;
      }
      send() {
        withCredentialsDegeri = this.withCredentials;
        this.upload.onprogress?.({
          lengthComputable: true,
          loaded: 60,
          total: 100,
        } as ProgressEvent<EventTarget>);
        queueMicrotask(() => {
          this.onload?.();
        });
      }
      abort() {
        this.onabort?.();
      }
    }

    vi.stubGlobal('XMLHttpRequest', SahteXHR);

    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/projeler') {
        return Promise.resolve(jsonYanit(ORNEK_PROJELER));
      }
      if (url === '/api/kaynaklar') {
        return Promise.resolve(jsonYanit(ORNEK_KAYNAKLAR));
      }
      if (url === '/api/kaynaklar/alim/55') {
        alimCagrisi += 1;
        return Promise.resolve(jsonYanit(alimCagrisi >= 1 ? alimHazir : alimBaslangic));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container } = render(
      <MemoryRouter initialEntries={['/kutuphane']}>
        <KutuphaneSayfasi />
      </MemoryRouter>,
    );

    await screen.findByLabelText('Kaynak listesi');
    await kullanici.click(screen.getByRole('button', { name: 'Kaynak ekle' }));

    const diyalog = screen.getByRole('dialog', { name: 'Kaynak ekle' });
    const dosya = new File(['%PDF-1.4'], 'makale.pdf', { type: 'application/pdf' });
    const dosyaGirdisi = within(diyalog).getByLabelText('Dosya seç') as HTMLInputElement;
    fireEvent.change(dosyaGirdisi, { target: { files: [dosya] } });

    await kullanici.click(within(diyalog).getByRole('button', { name: 'Yükle' }));

    expect(gonderilenBasliklar['X-Beyin']).toBe('1');
    expect(withCredentialsDegeri).toBe(true);
    expect(
      await within(diyalog).findByText('Sayfalar okunuyor · 3 / 10'),
    ).toBeInTheDocument();

    expect(diyalog.querySelector('[data-hal="okuyor"]')).toBeInTheDocument();

    expect(
      await within(diyalog).findByText('Kütüphaneye eklendi', {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    await waitFor(() => expect(diyalog.querySelector('[data-hal="mutlu"]')).toBeInTheDocument());
    await waitFor(() => expect(container.querySelector('[data-hal="alkis"]')).toBeInTheDocument());
  });

  it('aynı dosya zaten kütüphanedeyse bilgi gösterir ve o kaynağa götürür', async () => {
    const kullanici = userEvent.setup();
    const mevcutAlim: AlimGorunumu = {
      alim_id: 77,
      citekey: 'inalcik-1973',
      durum: 'hazir',
      mukerrer: true,
      is_id: null,
      is: null,
      hata: null,
    };

    class SahteXHR {
      status = 202;
      responseText = JSON.stringify([mevcutAlim]);
      withCredentials = false;
      upload = { onprogress: null };
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      open() {}
      setRequestHeader() {}
      send() {
        queueMicrotask(() => this.onload?.());
      }
      abort() {}
    }

    vi.stubGlobal('XMLHttpRequest', SahteXHR);
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/projeler') return Promise.resolve(jsonYanit(ORNEK_PROJELER));
        if (url === '/api/kaynaklar') return Promise.resolve(jsonYanit(ORNEK_KAYNAKLAR));
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    render(
      <MemoryRouter initialEntries={['/kutuphane']}>
        <KutuphaneSayfasi />
      </MemoryRouter>,
    );

    await screen.findByLabelText('Kaynak listesi');
    await kullanici.click(screen.getByRole('button', { name: 'Kaynak ekle' }));

    const diyalog = screen.getByRole('dialog', { name: 'Kaynak ekle' });
    const dosya = new File(['%PDF-1.4'], 'inalcik.pdf', { type: 'application/pdf' });
    fireEvent.change(within(diyalog).getByLabelText('Dosya seç'), {
      target: { files: [dosya] },
    });

    await kullanici.click(within(diyalog).getByRole('button', { name: 'Yükle' }));

    expect(
      await within(diyalog).findByText('Bu kaynak zaten kütüphanede.'),
    ).toBeInTheDocument();

    await kullanici.click(within(diyalog).getByRole('button', { name: 'Kaynağa git' }));

    expect(
      await screen.findByRole('heading', {
        name: 'The Ottoman Empire: The Classical Age 1300–1600',
      }),
    ).toBeInTheDocument();
  });

  it('desteklenmeyen dosya türünde sade Türkçe hata gösterir', async () => {
    const kullanici = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/projeler') return Promise.resolve(jsonYanit(ORNEK_PROJELER));
        if (url === '/api/kaynaklar') return Promise.resolve(jsonYanit(ORNEK_KAYNAKLAR));
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    render(
      <MemoryRouter initialEntries={['/kutuphane']}>
        <KutuphaneSayfasi />
      </MemoryRouter>,
    );

    await screen.findByLabelText('Kaynak listesi');
    await kullanici.click(screen.getByRole('button', { name: 'Kaynak ekle' }));

    const diyalog = screen.getByRole('dialog', { name: 'Kaynak ekle' });
    const dosya = new File(['MZ'], 'program.exe', { type: 'application/octet-stream' });
    fireEvent.change(within(diyalog).getByLabelText('Dosya seç'), {
      target: { files: [dosya] },
    });

    expect(within(diyalog).getByRole('alert')).toHaveTextContent(
      /desteklenmeyen bir dosya türü/i,
    );
  });

  it('sessiz liste yenilemesinde açık künye taslağını korur, vazgeçince güncel başlığa döner', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonYanit({ ozet: '', notlar: '', katkilar: [] })));
    const panel = (kaynak: KaynakGorunumu) => (
      <MemoryRouter>
        <KaynakAyrintiPaneli kaynak={kaynak} projeler={[]} onGuncellendi={vi.fn()} onSilindi={vi.fn()} />
      </MemoryRouter>
    );
    const kaynak = ORNEK_KAYNAKLAR[1];
    const { rerender } = render(panel(kaynak));
    await screen.findByText('Not ekle');
    fireEvent.click(screen.getAllByText('Künyeyi düzelt')[0]);
    fireEvent.change(screen.getByLabelText('Başlık'), { target: { value: 'Taslak başlık' } });
    rerender(panel(structuredClone(kaynak)));
    expect(screen.getByLabelText('Başlık')).toHaveValue('Taslak başlık');
    fireEvent.click(screen.getByText('Vazgeç'));
    fireEvent.click(screen.getAllByText('Künyeyi düzelt')[0]);
    expect(screen.getByLabelText('Başlık')).toHaveValue(kaynak.kunye.baslik);
  });

  it('künye düzeltme PATCH ve proje bağlama işlemlerini uygular', async () => {
    const kullanici = userEvent.setup();
    let guncelKaynak: KaynakGorunumu = structuredClone(ORNEK_KAYNAKLAR[1]);
    const patchGovdeleri: unknown[] = [];

    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/projeler') {
        return Promise.resolve(jsonYanit(ORNEK_PROJELER));
      }
      if (url === '/api/kaynaklar') {
        return Promise.resolve(jsonYanit([ORNEK_KAYNAKLAR[0], guncelKaynak]));
      }
      if (url === '/api/kaynaklar/barkan-1980' && init?.method === 'PATCH') {
        const govde = JSON.parse(String(init.body)) as Record<string, unknown>;
        patchGovdeleri.push(govde);
        guncelKaynak = {
          ...guncelKaynak,
          tur: (govde.tur as KaynakGorunumu['tur']) ?? guncelKaynak.tur,
          alanlar: (govde.alanlar as string[]) ?? guncelKaynak.alanlar,
          kunye: {
            ...guncelKaynak.kunye,
            baslik: (govde.baslik as string) ?? guncelKaynak.kunye.baslik,
            yazarlar: (govde.yazarlar as string[]) ?? guncelKaynak.kunye.yazarlar,
            yil:
              govde.yil !== undefined
                ? (govde.yil as number | null)
                : guncelKaynak.kunye.yil,
            kunye_eksik:
              govde.kunye_eksik !== undefined
                ? (govde.kunye_eksik as boolean)
                : guncelKaynak.kunye.kunye_eksik,
            csl: (govde.csl as Record<string, unknown>) ?? guncelKaynak.kunye.csl,
          },
        };
        return Promise.resolve(jsonYanit(guncelKaynak));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/kutuphane?kaynak=barkan-1980']}>
        <KutuphaneSayfasi />
      </MemoryRouter>,
    );

    const ayrinti = await screen.findByRole('complementary');
    expect(within(ayrinti).getByText(/Künye eksik/i)).toBeInTheDocument();

    const duzeltDugmeleri = within(ayrinti).getAllByRole('button', {
      name: 'Künyeyi düzelt',
    });
    await kullanici.click(duzeltDugmeleri[0]);

    const baslikGirdisi = within(ayrinti).getByLabelText('Başlık');
    await kullanici.clear(baslikGirdisi);
    await kullanici.type(baslikGirdisi, 'Türkiye’de Toprak Meselesi');
    await kullanici.type(within(ayrinti).getByLabelText('Yayınevi'), 'Gözlem Yayınları');
    await kullanici.click(within(ayrinti).getByRole('button', { name: 'Kaydet' }));

    expect(
      await within(ayrinti).findByRole('heading', { name: 'Türkiye’de Toprak Meselesi' }),
    ).toBeInTheDocument();
    expect(patchGovdeleri[0]).toMatchObject({
      baslik: 'Türkiye’de Toprak Meselesi',
      kunye_eksik: false,
      csl: { publisher: 'Gözlem Yayınları' },
    });

    await kullanici.selectOptions(
      within(ayrinti).getByLabelText('Projeye bağla'),
      'timar-arastirma',
    );
    await kullanici.click(within(ayrinti).getByRole('button', { name: 'Bağla' }));

    await waitFor(() => {
      expect(patchGovdeleri[1]).toEqual({ alanlar: ['timar-arastirma'] });
    });
    expect(within(ayrinti).getByText('Tımarın dönüşümü')).toBeInTheDocument();
  });

  it('ayrıntı panelini adresten doğrudan açar ve arayüzde teknik terim göstermez', async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/projeler') {
        return Promise.resolve(jsonYanit(ORNEK_PROJELER));
      }
      if (url === '/api/kaynaklar') {
        return Promise.resolve(jsonYanit(ORNEK_KAYNAKLAR));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container } = render(
      <MemoryRouter initialEntries={['/kutuphane?kaynak=inalcik-1973']}>
        <KutuphaneSayfasi />
      </MemoryRouter>,
    );

    const ayrinti = await screen.findByRole('complementary');
    expect(
      within(ayrinti).getByRole('heading', {
        name: 'The Ottoman Empire: The Classical Age 1300–1600',
      }),
    ).toBeInTheDocument();

    const okuBaglantisi = within(ayrinti).getByRole('link', { name: 'Oku' });
    expect(okuBaglantisi).toHaveAttribute('href', '/okuyucu/kaynak/inalcik-1973');

    const dosyaBaglantisi = within(ayrinti).getByRole('link', {
      name: 'Özgün dosyayı aç',
    });
    expect(dosyaBaglantisi).toHaveAttribute('href', '/api/kaynaklar/inalcik-1973/dosya');

    const gorunurMetin = container.textContent ?? '';
    for (const yasakTerim of [
      /\bcitekey\b/i,
      /\bsha256\b/i,
      /\bOCR\b/i,
      /\bFTS\b/i,
      /\bJSON\b/i,
      /\bharness\b/i,
      /\bcommit\b/i,
      /\btoken\b/i,
    ]) {
      expect(gorunurMetin).not.toMatch(yasakTerim);
    }
  });

  it('hazırlanan kaynak bitince liste kendiliğinden güncellenir', async () => {
    vi.useFakeTimers();
    const kaynak = ORNEK_KAYNAKLAR[1];
    let cagri = 0;
    const tamamlanan = {
      ...kaynak,
      isleme: 'tamamlandi',
      kunye: { ...kaynak.kunye, kunye_eksik: false },
      is: { ...kaynak.is!, durum: 'bitti' as const },
    };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === '/api/projeler') return jsonYanit([]);
      if (url === '/api/kaynaklar') {
        cagri += 1;
        return jsonYanit([cagri === 1 ? kaynak : tamamlanan]);
      }
      if (url === '/api/kaynaklar/barkan-1980') {
        return jsonYanit(cagri === 1 ? kaynak : tamamlanan);
      }
      throw new Error(`Beklenmeyen istek: ${url}`);
    }));
    render(
      <MemoryRouter initialEntries={['/kutuphane']}>
        <KutuphaneSayfasi />
      </MemoryRouter>,
    );
    await act(async () => {});
    const liste = screen.getByLabelText('Kaynak listesi');
    expect(within(liste).getByText('Hazırlanıyor · %40')).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(within(liste).queryByText('Hazırlanıyor · %40')).not.toBeInTheDocument();
    expect(within(liste).getByText('Ansiklopediye işlendi')).toBeInTheDocument();
    vi.useRealTimers();
  });

  it.each([
    { durum: 'bitti', hal: 'alkis', sonra: 'standart' },
    { durum: 'hata', hal: 'sasirmis', sonra: 'sasirmis' },
  ] as const)('ayrıntı panelinde işleme $durum durumuna geçince $hal gösterir', async ({ durum, hal, sonra }) => {
    vi.useFakeTimers();
    const kaynak = ORNEK_KAYNAKLAR[1];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === '/api/projeler') return jsonYanit([]);
      if (url === '/api/kaynaklar') return jsonYanit([kaynak]);
      if (url === '/api/kaynaklar/barkan-1980') return jsonYanit({
        ...kaynak,
        isleme: durum === 'bitti' ? 'tamamlandi' : kaynak.isleme,
        is: { ...kaynak.is, durum },
      });
      throw new Error(`Beklenmeyen istek: ${url}`);
    }));
    render(
      <MemoryRouter initialEntries={['/kutuphane']}>
        <KutuphaneSayfasi />
      </MemoryRouter>,
    );
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: /Osmanlı İmparatorluğunda Tımar Sistemi/ }));
    const ayrinti = screen.getByRole('complementary');
    expect(ayrinti.querySelector('[data-hal="okuyor"]')).toBeInTheDocument();

    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
    expect(ayrinti.querySelector(`[data-hal="${hal}"]`)).toBeInTheDocument();

    await act(async () => { await vi.advanceTimersByTimeAsync(2600); });
    expect(ayrinti.querySelector(`[data-hal="${sonra}"]`)).toBeInTheDocument();
  });

  it('şemadaki işleme durumlarını sade etikete çevirir', () => {
    const temel = ORNEK_KAYNAKLAR[0];
    expect(kaynakDurumOzeti({ ...temel, isleme: 'tamamlandi' }).etiket).toBe("Ansiklopediye işlendi");
    expect(kaynakDurumOzeti({ ...temel, isleme: 'kismi' }).etiket).toBe('Kısmen işlendi');
    expect(kaynakDurumOzeti({ ...temel, isleme: 'ozet' }).etiket).toBe('Hazırlanıyor');
    expect(kaynakDurumOzeti({ ...temel, isleme: 'bekliyor' }).etiket).toBe('Okundu');
  });

  it('yalnızca künyesiyle eklenen ve işlenmemiş kaynakta "Atıf için eklendi" döndürür', () => {
    const temel = ORNEK_KAYNAKLAR[0];
    expect(
      kaynakDurumOzeti({
        ...temel,
        isleme: null,
        kunye: { ...temel.kunye, dosya: null, url: null },
      }),
    ).toEqual({ etiket: 'Atıf için eklendi', ton: 'sade' });

    expect(
      kaynakDurumOzeti({
        ...temel,
        isleme: null,
        kunye: { ...temel.kunye, dosya: '', url: undefined },
      }),
    ).toEqual({ etiket: 'Atıf için eklendi', ton: 'sade' });

    expect(
      kaynakDurumOzeti({
        ...temel,
        isleme: null,
        kunye: { ...temel.kunye, dosya: 'orijinal.pdf', url: null },
      }),
    ).toEqual({ etiket: 'Okundu', ton: 'yesil' });

    expect(
      kaynakDurumOzeti({
        ...temel,
        isleme: null,
        kunye: { ...temel.kunye, dosya: null, url: 'https://ornek.edu' },
      }),
    ).toEqual({ etiket: 'Okundu', ton: 'yesil' });
  });

  it('işlemesi başarısız kaynağı yeniden işletir', async () => {
    const kaynak = ORNEK_KAYNAKLAR[1];
    const hatali = { ...kaynak, is: { ...kaynak.is!, durum: 'hata' as const, hata_mesaji: 'Beyin bağlantısı hazır değil.' } };
    const yeniIs = { ...kaynak, is: { ...kaynak.is!, id: 10, durum: 'bekliyor' as const, ilerleme: 0 } };
    let islendi = false;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/projeler') return jsonYanit([]);
      if (url === '/api/kaynaklar') return jsonYanit([hatali]);
      if (url === '/api/kaynaklar/barkan-1980/isle' && init?.method === 'POST') {
        islendi = true;
        return jsonYanit({ is_id: 10 }, 202);
      }
      if (url === '/api/kaynaklar/barkan-1980') return jsonYanit(islendi ? yeniIs : hatali);
      throw new Error(`Beklenmeyen istek: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    render(
      <MemoryRouter initialEntries={['/kutuphane']}>
        <KutuphaneSayfasi />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Osmanlı İmparatorluğunda Tımar Sistemi/ }));
    const ayrinti = screen.getByRole('complementary');
    fireEvent.click(within(ayrinti).getByRole('button', { name: 'Yeniden işle' }));
    expect(await within(ayrinti).findByRole('progressbar')).toBeInTheDocument();
    expect(islendi).toBe(true);
    expect(within(ayrinti).queryByRole('button', { name: 'Yeniden işle' })).not.toBeInTheDocument();
  });

  it('?ekle=1 ile kaynak ekleme diyaloğunu otomatik açar ve kapatınca kapatır', async () => {
    const kullanici = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/projeler') return Promise.resolve(jsonYanit(ORNEK_PROJELER));
        if (url === '/api/kaynaklar') return Promise.resolve(jsonYanit(ORNEK_KAYNAKLAR));
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    render(
      <MemoryRouter initialEntries={['/kutuphane?ekle=1']}>
        <KutuphaneSayfasi />
      </MemoryRouter>,
    );

    const diyalog = await screen.findByRole('dialog', { name: 'Kaynak ekle' });
    expect(diyalog).toBeInTheDocument();

    await kullanici.click(within(diyalog).getAllByRole('button', { name: 'Kapat' })[0]);
    expect(screen.queryByRole('dialog', { name: 'Kaynak ekle' })).not.toBeInTheDocument();
  });

  it('?ekle=foto ile fotoğraf çekme girişini açar', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/projeler') return Promise.resolve(jsonYanit(ORNEK_PROJELER));
        if (url === '/api/kaynaklar') return Promise.resolve(jsonYanit(ORNEK_KAYNAKLAR));
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    render(
      <MemoryRouter initialEntries={['/kutuphane?ekle=foto']}>
        <KutuphaneSayfasi />
      </MemoryRouter>,
    );

    const diyalog = await screen.findByRole('dialog', { name: 'Kaynak ekle' });
    const fotoGirdisi = within(diyalog).getByLabelText('Sayfa fotoğrafla') as HTMLInputElement;
    expect(fotoGirdisi).toHaveAttribute('accept', 'image/*');
    expect(fotoGirdisi).toHaveAttribute('capture', 'environment');
  });

  it('çevrimdışıyken kaynak ekleme düğmesi devre dışı kalır, çevrimiçi olunca açılır', async () => {
    const kullanici = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/projeler') return Promise.resolve(jsonYanit(ORNEK_PROJELER));
        if (url === '/api/kaynaklar') return Promise.resolve(jsonYanit(ORNEK_KAYNAKLAR));
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);

    render(
      <MemoryRouter initialEntries={['/kutuphane?ekle=1']}>
        <KutuphaneSayfasi />
      </MemoryRouter>,
    );

    const diyalog = await screen.findByRole('dialog', { name: 'Kaynak ekle' });
    await kullanici.click(within(diyalog).getByRole('tab', { name: 'Bağlantı yapıştır' }));
    await kullanici.type(within(diyalog).getByLabelText(/Web veya YouTube/), 'https://ornek.org/a');
    const ekle = within(diyalog).getByRole('button', { name: 'Bağlantıyı ekle' });
    expect(ekle).toBeEnabled();

    onLine.mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(ekle).toBeDisabled();
    expect(ekle).toHaveAttribute('aria-describedby', 'cevrimdisi-aciklama');
    expect(ekle).toHaveAttribute('title', BAGLANTI_GEREKLI);

    onLine.mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(ekle).toBeEnabled();
  });

  it('çevrimdışıyken künye kaydetme ve projeye bağlama düğmeleri devre dışı kalır', async () => {
    const kullanici = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/projeler') return Promise.resolve(jsonYanit(ORNEK_PROJELER));
        if (url === '/api/kaynaklar') return Promise.resolve(jsonYanit(ORNEK_KAYNAKLAR));
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);

    render(
      <MemoryRouter initialEntries={['/kutuphane?kaynak=barkan-1980']}>
        <KutuphaneSayfasi />
      </MemoryRouter>,
    );

    const ayrinti = await screen.findByRole('complementary');
    await kullanici.click(within(ayrinti).getAllByRole('button', { name: 'Künyeyi düzelt' })[0]);
    const kaydet = within(ayrinti).getByRole('button', { name: 'Kaydet' });
    expect(kaydet).toBeEnabled();

    onLine.mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(kaydet).toBeDisabled();
    expect(kaydet).toHaveAttribute('aria-describedby', 'cevrimdisi-aciklama');
    expect(kaydet).toHaveAttribute('title', BAGLANTI_GEREKLI);
    expect(within(ayrinti).getByRole('button', { name: 'Bağla' })).toBeDisabled();

    onLine.mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(kaydet).toBeEnabled();
  });

  it('Notlarımda ara sekmesinde tur=not ve proje_id ile arar, bağlantıları doğru kurar', async () => {
    const kullanici = userEvent.setup();
    const aramaSonuclari: AramaSonucu[] = [
      {
        tur: 'not',
        yol: 'projeler/osmanli-tarihi-ii/notlar/timar notu.md',
        citekey: null,
        baslik: 'Tımar Notu',
        sayfa: null,
        alinti: '…&lt;b&gt;not&lt;/b&gt; <mark>tımar</mark> sistemi…',
        proje_id: 'osmanli-tarihi-ii',
      },
      {
        tur: 'not',
        yol: 'notlar/genel.md',
        citekey: null,
        baslik: 'Genel Not',
        sayfa: null,
        alinti: '…<mark>tımar</mark> özeti…',
        proje_id: null,
      },
    ];

    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/projeler') {
        return Promise.resolve(jsonYanit(ORNEK_PROJELER));
      }
      if (url.startsWith('/api/kaynaklar')) {
        return Promise.resolve(jsonYanit(ORNEK_KAYNAKLAR));
      }
      if (url.startsWith('/api/ara?')) {
        return Promise.resolve(jsonYanit(aramaSonuclari));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container } = render(
      <MemoryRouter initialEntries={['/kutuphane']}>
        <KutuphaneSayfasi />
      </MemoryRouter>,
    );

    await screen.findByLabelText('Kaynak listesi');
    await kullanici.selectOptions(screen.getByLabelText('Arama kapsamı'), 'notlar');
    expect(screen.queryByLabelText('Künye bilgileri')).not.toBeInTheDocument();

    expect(
      screen.getByText('Notlarında aramak için yukarıdaki arama kutusuna bir kelime ya da konu yaz.'),
    ).toBeInTheDocument();
    const aramaKutusu = screen.getByRole('searchbox', { name: 'Kaynaklarda ara' });
    expect(aramaKutusu).toHaveAttribute('placeholder', 'Notlarında ara…');

    await kullanici.selectOptions(
      screen.getByLabelText('Projeye göre süz'),
      'osmanli-tarihi-ii',
    );
    await kullanici.type(aramaKutusu, 'tımar');

    const notBaglantisi = await screen.findByRole('link', { name: /Tımar Notu/ });
    expect(notBaglantisi).toHaveAttribute(
      'href',
      '/projeler/osmanli-tarihi-ii/not?yol=projeler%2Fosmanli-tarihi-ii%2Fnotlar%2Ftimar%20notu.md',
    );

    expect(screen.getByText('Genel Not')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Genel Not/ })).not.toBeInTheDocument();

    const araCagrilari = fetchMock.mock.calls
      .map(([url]) => String(url))
      .filter((url) => url.startsWith('/api/ara?'));
    expect(araCagrilari.length).toBeGreaterThan(0);
    const sonParametreler = new URLSearchParams(araCagrilari[araCagrilari.length - 1].split('?')[1]);
    expect(sonParametreler.get('tur')).toBe('not');
    expect(sonParametreler.get('q')).toBe('tımar');
    expect(sonParametreler.get('proje_id')).toBe('osmanli-tarihi-ii');

    const marklar = container.querySelectorAll('mark');
    expect(marklar).toHaveLength(2);
    expect(screen.getByText(/<b>not<\/b>/)).toBeInTheDocument();
  });

  it('Notlarımda ara sekmesinde sonuç yoksa uygun mesaj gösterir', async () => {
    const kullanici = userEvent.setup();
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/projeler') {
        return Promise.resolve(jsonYanit(ORNEK_PROJELER));
      }
      if (url.startsWith('/api/kaynaklar')) {
        return Promise.resolve(jsonYanit(ORNEK_KAYNAKLAR));
      }
      if (url.startsWith('/api/ara?')) {
        return Promise.resolve(jsonYanit([]));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/kutuphane']}>
        <KutuphaneSayfasi />
      </MemoryRouter>,
    );

    await screen.findByLabelText('Kaynak listesi');
    await kullanici.selectOptions(screen.getByLabelText('Arama kapsamı'), 'notlar');
    await kullanici.type(screen.getByRole('searchbox', { name: 'Kaynaklarda ara' }), 'yok');

    expect(
      await screen.findByText('Notlarında bununla ilgili bir şey bulunamadı.'),
    ).toBeInTheDocument();
  });

  it('"Altını çizdiklerim" kapsamında vurguları listeler, renge göre süzer ve okuyucuda sayfasına bağlar', async () => {
    const kullanici = userEvent.setup();
    const tumVurgular = [
      {
        citekey: 'inalcik-1973',
        kaynak_basligi: 'Osmanlı İmparatorluğu',
        id: 'v-1',
        sayfa: 's. 45',
        renk: 'pembe',
        tarih: '2026-12-10',
        alinti: 'Tımar düzeni vergi gelirine dayanır.',
        not_metni: 'Vize notu',
      },
      {
        citekey: 'barkan-1980',
        kaynak_basligi: 'Tımar Sistemi',
        id: 'v-2',
        sayfa: 's. 12',
        renk: 'fistik',
        tarih: '2026-12-11',
        alinti: 'İltizam peşin nakit karşılığıdır.',
        not_metni: null,
      },
    ];

    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/projeler') {
        return Promise.resolve(jsonYanit(ORNEK_PROJELER));
      }
      if (url.startsWith('/api/vurgular')) {
        const params = new URLSearchParams(url.split('?')[1] ?? '');
        const renk = params.get('renk');
        const liste = renk ? tumVurgular.filter((v) => v.renk === renk) : tumVurgular;
        return Promise.resolve(jsonYanit({ vurgular: liste }));
      }
      if (url.startsWith('/api/kaynaklar')) {
        return Promise.resolve(jsonYanit(ORNEK_KAYNAKLAR));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/kutuphane']}>
        <KutuphaneSayfasi />
      </MemoryRouter>,
    );

    await screen.findByLabelText('Kaynak listesi');
    await kullanici.selectOptions(screen.getByLabelText('Arama kapsamı'), 'vurgular');
    expect(screen.queryByLabelText('Künye bilgileri')).not.toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Kaynaklarda ara' })).toHaveAttribute(
      'placeholder',
      'Altını çizdiklerinde ara…',
    );

    const ilkBaglanti = await screen.findByRole('link', { name: /Osmanlı İmparatorluğu/ });
    expect(ilkBaglanti).toHaveAttribute(
      'href',
      '/okuyucu/kaynak/inalcik-1973?sayfa=s.%2045',
    );
    expect(screen.getByText(/Tımar düzeni vergi gelirine dayanır/)).toBeInTheDocument();
    expect(screen.getByText(/Vize notu/)).toBeInTheDocument();

    await kullanici.click(screen.getByRole('button', { name: 'Fıstık vurgular' }));

    expect(await screen.findByRole('link', { name: /Tımar Sistemi/ })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: /Osmanlı İmparatorluğu/ })).not.toBeInTheDocument();
    });

    const vurguCagrilari = fetchMock.mock.calls
      .map(([url]) => String(url))
      .filter((url) => url.startsWith('/api/vurgular'));
    const sonParametreler = new URLSearchParams(
      vurguCagrilari[vurguCagrilari.length - 1].split('?')[1],
    );
    expect(sonParametreler.get('renk')).toBe('fistik');
    expect(sonParametreler.get('limit')).toBe('100');
  });
});

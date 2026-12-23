import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DizinBaglantilari } from './DizinBaglantilari';
import {
  AktifSuzmeCipleri,
  DizinKontrolCubugu,
  GorunumSecici,
  HarfSeridi,
  SolTurRayi,
  type DurumSayaclari,
  type TipSayaclari,
} from './DizinFiltreleri';
import { SayfaKarti } from './SayfaKarti';
import { wikiHaritasiGetir } from './api';
import { WikiSagligiOzeti } from './saglik/WikiSagligiOzeti';
import type { WikiHaritaSayfasi, WikiSayfaOzeti } from './tipler';

const TEKNIK_SOZCUKLER = /\b(EDTF|frontmatter|commit|citekey|JSON|harness|token)\b/i;

const ORNEK_TIMAR: WikiSayfaOzeti = {
  id: 'timar',
  tip: 'kavram',
  yol: 'wiki/kavramlar/timar.md',
  baslik: 'Tımar',
  ozet: 'Hizmet karşılığı verilen, vergi gelirine dayalı dirlik.',
  esanlamlar: ['Dirlik', 'Tımar düzeni'],
  durum: 'taslak',
  guncellendi: '2026-12-06',
  kaynak_sayisi: 2,
};

const ORNEK_SIPAHI: WikiSayfaOzeti = {
  id: 'sipahi',
  tip: 'kisi',
  yol: 'wiki/kisiler/sipahi.md',
  baslik: 'Sipahi',
  ozet: 'Tımarlı atlı asker.',
  esanlamlar: [],
  durum: 'onayli',
  guncellendi: '2026-12-05',
  kaynak_sayisi: 1,
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('wikiHaritasiGetir', () => {
  it('süzme parametrelerini /api/wiki/harita adresine doğru ekler', async () => {
    const yanitVerisi: { sayfalar: WikiHaritaSayfasi[] } = {
      sayfalar: [{ ...ORNEK_TIMAR, baglantilar: ['sipahi'], harf: 'T' }],
    };
    const fetchTaklidi = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(yanitVerisi), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchTaklidi);

    const sonuc = await wikiHaritasiGetir({
      tip: 'kavram',
      q: '  dirlik ',
      harf: 'İ',
      proje_id: 'alan-osmanli',
      durum: 'taslak',
    });

    expect(sonuc.sayfalar).toHaveLength(1);
    const [istekUrl] = fetchTaklidi.mock.calls[0] as [string];
    const parsed = new URL(istekUrl, 'http://localhost');
    expect(parsed.pathname).toBe('/api/wiki/harita');
    expect(parsed.searchParams.get('tip')).toBe('kavram');
    expect(parsed.searchParams.get('q')).toBe('dirlik');
    expect(parsed.searchParams.get('harf')).toBe('İ');
    expect(parsed.searchParams.get('proje_id')).toBe('alan-osmanli');
    expect(parsed.searchParams.get('durum')).toBe('taslak');
  });
});

describe('SayfaKarti', () => {
  it('kart ve liste görünümlerinde başlık bağlantısı, durum, diğer adlar, kaydetme ve bağlantı düğmesini gösterir', async () => {
    const onKayit = vi.fn();
    const onBaglanti = vi.fn();
    const user = userEvent.setup();

    const { rerender } = render(
      <MemoryRouter>
        <SayfaKarti
          sayfa={ORNEK_TIMAR}
          gorunum="kart"
          kayitli={false}
          onKayitDegistir={onKayit}
          baglantiSayisi={3}
          onBaglantilariAc={onBaglanti}
        />
      </MemoryRouter>,
    );

    const baslikLink = screen.getByRole('link', { name: 'Tımar' });
    expect(baslikLink).toHaveAttribute('href', '/ansiklopedi/kavramlar/timar');
    expect(screen.getByText('Kavram')).toBeInTheDocument();
    expect(screen.getByText('Taslak')).toBeInTheDocument();
    expect(screen.getByText(/Dirlik, Tımar düzeni/)).toBeInTheDocument();
    expect(screen.getByText('2 kaynak')).toBeInTheDocument();

    const kaydetDugme = screen.getByRole('button', { name: 'Kaydet' });
    expect(kaydetDugme).toHaveAttribute('aria-pressed', 'false');
    await user.click(kaydetDugme);
    expect(onKayit).toHaveBeenCalledWith('timar');

    const baglantiDugme = screen.getByRole('button', { name: '3 bağlantı' });
    await user.click(baglantiDugme);
    expect(onBaglanti).toHaveBeenCalledWith(ORNEK_TIMAR);

    rerender(
      <MemoryRouter>
        <SayfaKarti
          sayfa={ORNEK_TIMAR}
          gorunum="liste"
          kayitli
          onKayitDegistir={onKayit}
          baglantiSayisi={3}
          onBaglantilariAc={onBaglanti}
        />
      </MemoryRouter>,
    );

    expect(screen.getByRole('article')).toHaveClass('wiki-kart--liste');
    expect(
      screen.getByRole('button', { name: 'Kaydedilenlerden çıkar' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(document.body.textContent ?? '').not.toMatch(TEKNIK_SOZCUKLER);
  });
});

describe('DizinBaglantilari', () => {
  it('giden ve gelen bağlantıları listeler, Haritada göster ve Kapat aksiyonlarını çalıştırır', async () => {
    const onKapat = vi.fn();
    const onHaritadaAc = vi.fn();
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <DizinBaglantilari
          sayfa={ORNEK_TIMAR}
          gidenler={[ORNEK_SIPAHI]}
          gelenler={[]}
          onKapat={onKapat}
          onHaritadaAc={onHaritadaAc}
        />
      </MemoryRouter>,
    );

    const diyalog = screen.getByRole('dialog');
    expect(within(diyalog).getByText('Tımar')).toBeInTheDocument();
    expect(within(diyalog).getByRole('link', { name: /Sipahi/ })).toHaveAttribute(
      'href',
      '/ansiklopedi/kisiler/sipahi',
    );
    expect(within(diyalog).getByText('Gelen bağlantı yok.')).toBeInTheDocument();

    await user.click(within(diyalog).getByRole('button', { name: 'Haritada göster' }));
    expect(onHaritadaAc).toHaveBeenCalledWith('timar');

    await user.keyboard('{Escape}');
    expect(onKapat).toHaveBeenCalled();
  });
});

describe('DizinFiltreleri', () => {
  it('üç görünüm seçici, Türkçe I/İ ayrımı, tür rayı sayaçları ve aktif süzme çipleri çalışır', async () => {
    const user = userEvent.setup();
    const onGorunum = vi.fn();
    const onHarf = vi.fn();
    const onTip = vi.fn();
    const onKayit = vi.fn();
    const onTemizle = vi.fn();

    const tipSayaclari: TipSayaclari = {
      tumu: 5,
      tipler: {
        kisi: 1,
        olay: 0,
        yer: 1,
        kurum: 1,
        kavram: 2,
        donem: 0,
        tartisma: 0,
      },
    };

    render(
      <MemoryRouter>
        <GorunumSecici gorunum="harita" onDegistir={onGorunum} />
        <HarfSeridi
          harf="İ"
          mevcutHarfler={new Set(['I', 'İ', 'T'])}
          onSec={onHarf}
        />
        <SolTurRayi
          tip="kavram"
          tipSayaclari={tipSayaclari}
          onTipSec={onTip}
          kayitAktif={false}
          kayitSayisi={2}
          onKayitToggle={onKayit}
        />
        <AktifSuzmeCipleri
          tip="kavram"
          harf="İ"
          durum="taslak"
          projeAdi="Osmanlı Tarihi"
          kayitAktif
          aramaAktif={false}
          onTipKaldir={vi.fn()}
          onHarfKaldir={vi.fn()}
          onDurumKaldir={vi.fn()}
          onProjeKaldir={vi.fn()}
          onKayitKaldir={vi.fn()}
          onTemizle={onTemizle}
        />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: 'Kartlar' }));
    expect(onGorunum).toHaveBeenCalledWith('kart');

    await user.click(screen.getByRole('button', { name: 'Liste' }));
    expect(onGorunum).toHaveBeenCalledWith('liste');

    const harfNav = screen.getByRole('navigation', { name: 'Türkçe alfabe harf şeridi' });
    const noktasizI = within(harfNav).getByRole('button', { name: 'I' });
    const noktaliI = within(harfNav).getByRole('button', { name: 'İ' });
    expect(noktaliI).toHaveAttribute('aria-pressed', 'true');
    expect(noktasizI).toHaveAttribute('aria-pressed', 'false');
    await user.click(noktasizI);
    expect(onHarf).toHaveBeenCalledWith('I');

    const turNav = screen.getByRole('navigation', { name: 'Sayfa türleri' });
    expect(within(turNav).getByRole('link', { name: 'Değişiklikler' })).toHaveAttribute(
      'href',
      '/degisiklikler',
    );
    await user.click(within(turNav).getByRole('button', { name: /Kaydedilenler/ }));
    expect(onKayit).toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Süzmeleri temizle' }));
    expect(onTemizle).toHaveBeenCalled();
    expect(document.body.textContent ?? '').not.toMatch(TEKNIK_SOZCUKLER);
  });

  it('DizinKontrolCubugu kompakt Süz panelini açar, proje/tür/durum/harf/kaydedilenler seçtirir ve Escape ile odak geri döner', async () => {
    const user = userEvent.setup();
    const onAramaDegistir = vi.fn();
    const onProjeDegistir = vi.fn();
    const onTipSec = vi.fn();
    const onDurumDegistir = vi.fn();
    const onHarfSec = vi.fn();
    const onKayitToggle = vi.fn();
    const onTemizle = vi.fn();
    const onGorunumDegistir = vi.fn();

    const tipSayaclari: TipSayaclari = {
      tumu: 4,
      tipler: {
        kisi: 1,
        olay: 0,
        yer: 1,
        kurum: 0,
        kavram: 2,
        donem: 0,
        tartisma: 0,
      },
    };
    const durumSayaclari: DurumSayaclari = {
      tumu: 4,
      onayli: 2,
      taslak: 1,
      eskimis: 1,
    };
    const harfSayaclari = new Map<string, number>([
      ['I', 1],
      ['İ', 2],
      ['T', 1],
    ]);

    render(
      <MemoryRouter>
        <DizinKontrolCubugu
          aramaGirdisi="timar"
          onAramaDegistir={onAramaDegistir}
          projeId="alan-osmanli"
          projeler={[
            {
              id: 'alan-osmanli',
              ad: 'Osmanlı Tarihi',
              tur: 'ders',
              arsivli: false,
              olusturuldu: 100,
              guncellendi: 100,
            },
          ]}
          onProjeDegistir={onProjeDegistir}
          tip="kavram"
          tipSayaclari={tipSayaclari}
          onTipSec={onTipSec}
          durum="taslak"
          durumSayaclari={durumSayaclari}
          onDurumDegistir={onDurumDegistir}
          harf="İ"
          harfSayaclari={harfSayaclari}
          onHarfSec={onHarfSec}
          kayitAktif={false}
          kayitSayisi={2}
          onKayitToggle={onKayitToggle}
          onTemizle={onTemizle}
          gorunum="harita"
          onGorunumDegistir={onGorunumDegistir}
        />
      </MemoryRouter>,
    );

    // Arama temizleme düğmesi ve görünüm seçici her zaman görünür
    await user.click(screen.getByRole('button', { name: 'Aramayı temizle' }));
    expect(onAramaDegistir).toHaveBeenCalledWith('');

    await user.click(screen.getByRole('button', { name: 'Kartlar' }));
    expect(onGorunumDegistir).toHaveBeenCalledWith('kart');

    // Süz düğmesi etkin süzme sayısını (proje + tip + durum + harf = 4) gösterir
    const suzDugmesi = screen.getByRole('button', { name: /Süz/ });
    expect(suzDugmesi).toHaveAttribute('aria-expanded', 'false');
    expect(within(suzDugmesi).getByLabelText('4 etkin süzme')).toHaveTextContent('4');

    await user.click(suzDugmesi);
    expect(suzDugmesi).toHaveAttribute('aria-expanded', 'true');

    const panel = screen.getByRole('dialog', { name: 'Süzmeler' });

    // Proje, Kaydedilenler, Tür, Durum ve I/İ harf sayıları
    await user.selectOptions(within(panel).getByLabelText('Projeye göre süz'), '');
    expect(onProjeDegistir).toHaveBeenCalledWith(null);

    await user.click(within(panel).getByRole('button', { name: /Kaydedilenler/ }));
    expect(onKayitToggle).toHaveBeenCalled();

    await user.click(within(panel).getByRole('button', { name: /^Yerler/ }));
    expect(onTipSec).toHaveBeenCalledWith('yer');

    await user.click(within(panel).getByRole('button', { name: /^Onaylı/ }));
    expect(onDurumDegistir).toHaveBeenCalledWith('onayli');

    const harfGrubu = within(panel).getByRole('group', { name: 'Baş harf süzmesi' });
    const noktasizI = within(harfGrubu).getByTitle('I: 1 madde');
    const noktaliI = within(harfGrubu).getByTitle('İ: 2 madde');
    expect(noktasizI).toHaveAttribute('data-sayac', '1');
    expect(noktaliI).toHaveAttribute('data-sayac', '2');
    expect(noktaliI).toHaveAttribute('aria-pressed', 'true');
    await user.click(noktasizI);
    expect(onHarfSec).toHaveBeenCalledWith('I');

    expect(within(panel).getByRole('link', { name: 'Değişiklikler' })).toHaveAttribute(
      'href',
      '/degisiklikler',
    );

    await user.click(within(panel).getByRole('button', { name: 'Temizle' }));
    expect(onTemizle).toHaveBeenCalled();

    // Escape paneli kapatır ve odağı Süz düğmesine geri verir
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Süzmeler' })).not.toBeInTheDocument();
    expect(suzDugmesi).toHaveFocus();
    expect(document.body.textContent ?? '').not.toMatch(TEKNIK_SOZCUKLER);
  });
});

describe('WikiSagligiOzeti', () => {
  it('bulgu sayısı ve bulgu yok durumlarında mobil sayı etiketlerini doğru üretir', async () => {
    const raporluFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          rapor: {
            tarandi: 1797210000,
            sayfa_sayisi: 21,
            bulgu_sayilari: { kirik_baglanti: 1, yetim_sayfa: 1 },
            degisiklik_commit: null,
          },
          is: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', raporluFetch);

    const { container, unmount } = render(
      <MemoryRouter>
        <WikiSagligiOzeti />
      </MemoryRouter>,
    );

    const link = await screen.findByRole('link', { name: /Ansiklopedi sağlığı/ });
    expect(link).toHaveAttribute('href', '/ansiklopedi/saglik');
    expect(await screen.findByText('2')).toBeInTheDocument();
    expect(container.querySelector('.wiki-saglik-ozeti__sayi')?.textContent).toBe('2');
    expect(container.querySelector('.wiki-saglik-ozeti__etiket')?.textContent).toContain('bulgu');
    unmount();

    const temizFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          rapor: {
            tarandi: 1797210000,
            sayfa_sayisi: 21,
            bulgu_sayilari: {},
            degisiklik_commit: null,
          },
          is: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', temizFetch);

    const temiz = render(
      <MemoryRouter>
        <WikiSagligiOzeti />
      </MemoryRouter>,
    );

    expect(await temiz.findByText('Bulgu yok')).toBeInTheDocument();
    expect(temiz.container.querySelector('.wiki-saglik-ozeti__sayi--sifir')?.textContent).toBe(
      '0',
    );
  });
});

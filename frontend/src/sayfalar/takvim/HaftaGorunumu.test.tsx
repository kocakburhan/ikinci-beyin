import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { Proje, TakvimAyarlari, TakvimGorunumu } from '../../api';
import { HaftaGorunumu } from './HaftaGorunumu';
import type { TakvimEylemleri } from './tipler';

const ORNEK_AYARLAR: TakvimAyarlari = {
  gunluk_sinir_dk: 360,
  sabah_ozeti: true,
  sabah_saati: '08:30',
  aksam_notu: true,
  aksam_saati: '21:00',
  etkinlik_hatirlat_dk: 30,
  sessiz_baslangic: '23:00',
  sessiz_bitis: '08:00',
  haftalik_davet: true,
  haftalik_davet_saati: '19:00',
  aylik_davet: true,
  sinav_daveti: true,
  calisma_baslangic: '09:00',
  calisma_bitis: '21:00',
};

const ORNEK_PROJELER: Proje[] = [
  {
    id: 'osmanli-tarihi-2',
    ad: 'Osmanlı Tarihi II',
    tur: 'ders',
    arsivli: false,
    olusturuldu: 1,
    guncellendi: 1,
  },
  {
    id: 'tez',
    ad: 'Tez',
    tur: 'yazim',
    arsivli: false,
    olusturuldu: 2,
    guncellendi: 2,
  },
];

function sahteEylemler(): TakvimEylemleri {
  return {
    ogeAc: vi.fn(),
    yeniOge: vi.fn(),
    gorevGuncelle: vi.fn().mockResolvedValue(undefined),
    gorevTamamla: vi.fn().mockResolvedValue(undefined),
    hedefGuncelle: vi.fn().mockResolvedValue(undefined),
    calismaBaslat: vi.fn().mockResolvedValue(undefined),
    oneriOnayla: vi.fn().mockResolvedValue(undefined),
    oneriReddet: vi.fn().mockResolvedValue(undefined),
    tarihSec: vi.fn(),
    gorevTasi: vi.fn(async () => true),
    planOnerisiAl: vi.fn(async () => null),
    planUygula: vi.fn(async () => true),
    yerlestirmeBaslat: vi.fn(),
  };
}

function sahteVeri(ek: Partial<TakvimGorunumu> = {}): TakvimGorunumu {
  return {
    baslangic: '2026-12-14',
    bitis: '2026-12-20',
    bugun: '2026-12-15',
    etkinlikler: [],
    gorevler: [],
    hedefler: [],
    kendiliginden: [],
    gunler: [
      { gun: '2026-12-14', tekrar_karti: 10, planlanan_dk: 420, calisilan_dk: 180 },
      { gun: '2026-12-15', tekrar_karti: 12, planlanan_dk: 180, calisilan_dk: 240 },
    ],
    oneri_sayisi: 0,
    uyarilar: [],
    ...ek,
  };
}

function sutunRectMock(el: Element, left = 0, width = 120, height = 1440) {
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
    top: 0,
    left,
    right: left + width,
    bottom: height,
    width,
    height,
    x: left,
    y: 0,
    toJSON: () => ({}),
  });
}

describe('HaftaGorunumu', () => {
  it('7 günü, başlıkları, yük aşımını ve özet satırını gösterir', () => {
    const eylemler = sahteEylemler();
    const veri = sahteVeri({
      gorevler: [
        {
          id: 'g1',
          baslik: 'Biten görev',
          aciklama: '',
          adimlar: [],
          durum: 'tamam',
          gun: '2026-12-14',
          saat: '09:00',
          sure: 60,
          son_gun: null,
          tamamlandi: '2026-12-14',
          proje: 'osmanli-tarihi-2',
          hedef: null,
          yazan: 'kullanici',
          oneri: false,
          oneri_gun: null,
          oneri_saat: null,
          calisilan_dk: 60,
        },
        {
          id: 'g2',
          baslik: 'Açık görev',
          aciklama: '',
          adimlar: [],
          durum: 'acik',
          gun: '2026-12-15',
          saat: null,
          sure: 30,
          son_gun: null,
          tamamlandi: null,
          proje: null,
          hedef: null,
          yazan: 'kullanici',
          oneri: false,
          oneri_gun: null,
          oneri_saat: null,
          calisilan_dk: 0,
        },
      ],
    });

    const { container } = render(
      <MemoryRouter>
        <HaftaGorunumu
          veri={veri}
          eylemler={eylemler}
          projeler={ORNEK_PROJELER}
          ayarlar={ORNEK_AYARLAR}
          tarih="2026-12-15"
        />
      </MemoryRouter>,
    );

    const basliklar = container.querySelectorAll('[data-gun-baslik]');
    expect(basliklar).toHaveLength(7);
    expect(screen.getByText('Pzt')).toBeInTheDocument();
    expect(screen.getByText('Paz')).toBeInTheDocument();

    // 2026-12-14: planlanan 420 > sınır 360 -> aşım
    const pazartesiBaslik = container.querySelector('[data-gun-baslik="2026-12-14"]');
    expect(pazartesiBaslik?.querySelector('[data-yuk-asimi="true"]')).toBeInTheDocument();

    const saliBaslik = container.querySelector('[data-gun-baslik="2026-12-15"]');
    expect(saliBaslik).toHaveAttribute('data-bugun', 'true');
    expect(saliBaslik?.querySelector('[data-yuk-asimi="false"]')).toBeInTheDocument();

    // Gün başlığına tıklama -> gün görünümüne geçiş
    fireEvent.click(pazartesiBaslik as HTMLElement);
    expect(eylemler.tarihSec).toHaveBeenCalledWith('2026-12-14', 'bugun');

    // Özet satırı: Planlı 10 sa, Görev 1 / 2, Tamamlanan 7 sa, Boş gün 5
    const ozet = container.querySelector('[data-hafta-ozet="true"]');
    expect(ozet).toHaveTextContent('Planlı 10 sa');
    expect(ozet).toHaveTextContent('Görev 1 / 2');
    expect(ozet).toHaveTextContent('Tamamlanan 7 sa');
    expect(ozet).toHaveTextContent('Boş gün 5');
  });

  it('proje süzgeci ile projeleri gizler ve "Tümünü göster" ile geri getirir', () => {
    const eylemler = sahteEylemler();
    const veri = sahteVeri({
      gorevler: [
        {
          id: 'g-osm',
          baslik: 'Tımar sistemini oku',
          aciklama: '',
          adimlar: [],
          durum: 'acik',
          gun: '2026-12-14',
          saat: '09:00',
          sure: 60,
          son_gun: null,
          tamamlandi: null,
          proje: 'osmanli-tarihi-2',
          hedef: null,
          yazan: 'kullanici',
          oneri: false,
          oneri_gun: null,
          oneri_saat: null,
          calisilan_dk: 0,
        },
        {
          id: 'g-tez',
          baslik: 'Kaynakça düzenle',
          aciklama: '',
          adimlar: [],
          durum: 'acik',
          gun: '2026-12-14',
          saat: '11:00',
          sure: 60,
          son_gun: null,
          tamamlandi: null,
          proje: 'tez',
          hedef: null,
          yazan: 'kullanici',
          oneri: false,
          oneri_gun: null,
          oneri_saat: null,
          calisilan_dk: 0,
        },
      ],
    });

    render(
      <MemoryRouter>
        <HaftaGorunumu
          veri={veri}
          eylemler={eylemler}
          projeler={ORNEK_PROJELER}
          ayarlar={ORNEK_AYARLAR}
          tarih="2026-12-15"
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('Tımar sistemini oku')).toBeInTheDocument();
    expect(screen.getByText('Kaynakça düzenle')).toBeInTheDocument();

    const osmanliDugme = screen.getByRole('button', { name: 'Osmanlı Tarihi II' });
    fireEvent.click(osmanliDugme);

    expect(osmanliDugme).toHaveClass('tk-off');
    expect(screen.queryByText('Tımar sistemini oku')).not.toBeInTheDocument();
    expect(screen.getByText('Kaynakça düzenle')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Tümünü göster' }));
    expect(screen.getByText('Tımar sistemini oku')).toBeInTheDocument();
  });

  it('tüm gün şeridini, kendiliğinden bağlantısını, blok tıklamayı ve boş alana dokunmayı işler', () => {
    const eylemler = sahteEylemler();
    const veri = sahteVeri({
      kendiliginden: [
        {
          tur: 'sinav',
          tarih: '2026-12-16',
          baslik: 'Osmanlı Tarihi II · Vize',
          proje: 'osmanli-tarihi-2',
          adres: '/projeler/osmanli-tarihi-2',
        },
      ],
      etkinlikler: [
        {
          id: 'e-tum',
          tekrar_gunu: '2026-12-14',
          baslik: 'Kütüphane günü',
          aciklama: '',
          tarih: '2026-12-14',
          baslangic: null,
          bitis: null,
          tekrar: null,
          son: null,
          istisna: [],
          proje: null,
          yazan: 'kullanici',
          oneri: false,
        },
        {
          id: 'e-ders',
          tekrar_gunu: '2026-12-15',
          baslik: 'Osmanlı Tarihi II dersi',
          aciklama: '',
          tarih: '2026-12-08',
          baslangic: '10:00',
          bitis: '12:00',
          tekrar: 'haftalik',
          son: null,
          istisna: [],
          proje: 'osmanli-tarihi-2',
          yazan: 'kullanici',
          oneri: false,
        },
      ],
    });

    const { container } = render(
      <MemoryRouter>
        <HaftaGorunumu
          veri={veri}
          eylemler={eylemler}
          projeler={ORNEK_PROJELER}
          ayarlar={ORNEK_AYARLAR}
          tarih="2026-12-15"
        />
      </MemoryRouter>,
    );

    const sinavLink = screen.getByRole('link', { name: 'Osmanlı Tarihi II · Vize' });
    expect(sinavLink).toHaveAttribute('href', '/projeler/osmanli-tarihi-2');

    // Tüm gün etkinliği tıklama
    fireEvent.click(screen.getByText('Kütüphane günü'));
    expect(eylemler.ogeAc).toHaveBeenCalledWith({
      tur: 'etkinlik',
      id: 'e-tum',
      tekrarGunu: '2026-12-14',
    });

    // Tüm gün şeridinde boş alana dokunma -> yeniOge({ gun })
    const tumGunHucre = container.querySelector('[data-tum-gun="2026-12-17"]') as HTMLElement;
    fireEvent.click(tumGunHucre);
    expect(eylemler.yeniOge).toHaveBeenCalledWith({ gun: '2026-12-17' });

    // Saatli tekrarlı etkinlik tıklama -> tekrarGunu ile
    fireEvent.click(screen.getByText('Osmanlı Tarihi II dersi'));
    expect(eylemler.ogeAc).toHaveBeenCalledWith({
      tur: 'etkinlik',
      id: 'e-ders',
      tekrarGunu: '2026-12-15',
    });

    // Boş alana dokunma -> 15 dk yuvarlanmış saat ile yeniOge({ tur: 'gorev', gun, saat })
    const sutun = container.querySelector('[data-gun="2026-12-17"]') as HTMLDivElement;
    sutunRectMock(sutun, 0, 120, 1440);
    // 10:15 = 615 px
    fireEvent.click(sutun, { clientY: 615 });
    expect(eylemler.yeniOge).toHaveBeenCalledWith({
      tur: 'gorev',
      gun: '2026-12-17',
      saat: '10:15',
    });
  });

  it('saatsiz görev işaretlemeyi, öneri ve taşıma önerisi düğmelerini çalıştırır', () => {
    const eylemler = sahteEylemler();
    const veri = sahteVeri({
      etkinlikler: [
        {
          id: 'e-oneri',
          tekrar_gunu: '2026-12-14',
          baslik: 'Önerilen seminer',
          aciklama: '',
          tarih: '2026-12-14',
          baslangic: '11:00',
          bitis: '12:00',
          tekrar: null,
          son: null,
          istisna: [],
          proje: null,
          yazan: 'ai',
          oneri: true,
        },
      ],
      gorevler: [
        {
          id: 'g-saatsiz',
          baslik: 'Kaynak listesini güncelle',
          aciklama: '',
          adimlar: [],
          durum: 'acik',
          gun: '2026-12-14',
          saat: null,
          sure: null,
          son_gun: null,
          tamamlandi: null,
          proje: null,
          hedef: null,
          yazan: 'kullanici',
          oneri: false,
          oneri_gun: null,
          oneri_saat: null,
          calisilan_dk: 0,
        },
        {
          id: 'g-tasi',
          baslik: 'Mohaç notları',
          aciklama: '',
          adimlar: [],
          durum: 'acik',
          gun: '2026-12-14',
          saat: '09:00',
          sure: 60,
          son_gun: null,
          tamamlandi: null,
          proje: null,
          hedef: null,
          yazan: 'kullanici',
          oneri: false,
          oneri_gun: '2026-12-15',
          oneri_saat: '14:00',
          calisilan_dk: 0,
        },
      ],
    });

    const { container } = render(
      <MemoryRouter>
        <HaftaGorunumu
          veri={veri}
          eylemler={eylemler}
          projeler={ORNEK_PROJELER}
          ayarlar={ORNEK_AYARLAR}
          tarih="2026-12-15"
        />
      </MemoryRouter>,
    );

    // Saatsiz görev işaretleme
    const kutu = screen.getByRole('checkbox', { name: 'Kaynak listesini güncelle tamamlandı' });
    fireEvent.click(kutu);
    expect(eylemler.gorevTamamla).toHaveBeenCalledWith('g-saatsiz', true);

    // Öneri etkinlik ✓ ve ✕
    const oneriBlok = container.querySelector('[data-etkinlik-id="e-oneri"]') as HTMLElement;
    const oneriOnayla = oneriBlok.querySelector('[aria-label="Öneriyi onayla"]') as HTMLElement;
    const oneriReddet = oneriBlok.querySelector('[aria-label="Öneriyi reddet"]') as HTMLElement;
    fireEvent.click(oneriOnayla);
    expect(eylemler.oneriOnayla).toHaveBeenCalledWith([{ tur: 'etkinlik', id: 'e-oneri' }]);
    fireEvent.click(oneriReddet);
    expect(eylemler.oneriReddet).toHaveBeenCalledWith([{ tur: 'etkinlik', id: 'e-oneri' }]);

    // Taşıma önerisi hayaleti: metin ve ✓/✕
    expect(screen.getByText("Salı 14:00'e taşı?")).toBeInTheDocument();
    const tasimaBlok = container.querySelector('[data-tasima-onerisi="g-tasi"]') as HTMLElement;
    const tasimaOnayla = tasimaBlok.querySelector('[aria-label="Öneriyi onayla"]') as HTMLElement;
    fireEvent.click(tasimaOnayla);
    expect(eylemler.oneriOnayla).toHaveBeenCalledWith([{ tur: 'gorev', id: 'g-tasi' }]);
  });

  it('saat seçme modunda boş alana dokununca görevi yerleştirir ve modu kapatır', async () => {
    const eylemler = sahteEylemler();
    const onYerlestirmeBitti = vi.fn();
    const veri = sahteVeri({
      gorevler: [
        {
          id: 'g-sec',
          baslik: 'Fetih notlarını çıkar',
          aciklama: '',
          adimlar: [],
          durum: 'acik',
          gun: null,
          saat: null,
          sure: 45,
          son_gun: null,
          tamamlandi: null,
          proje: null,
          hedef: null,
          yazan: 'kullanici',
          oneri: false,
          oneri_gun: null,
          oneri_saat: null,
          calisilan_dk: 0,
        },
      ],
    });

    const { container } = render(
      <MemoryRouter>
        <HaftaGorunumu
          veri={veri}
          eylemler={eylemler}
          projeler={ORNEK_PROJELER}
          ayarlar={ORNEK_AYARLAR}
          tarih="2026-12-15"
          yerlestirilecekGorevId="g-sec"
          onYerlestirmeBitti={onYerlestirmeBitti}
        />
      </MemoryRouter>,
    );

    expect(container.querySelector('.tk-placing')).toBeInTheDocument();
    expect(container.querySelector('[data-saat-secme="true"]')).toHaveTextContent(
      'Fetih notlarını çıkar için boş bir saate dokun.',
    );

    const sutun = container.querySelector('[data-gun="2026-12-16"]') as HTMLElement;
    sutunRectMock(sutun, 0, 120, 1440);
    // 11:00 = 660 px
    fireEvent.click(sutun, { clientY: 660 });

    await waitFor(() => {
      expect(eylemler.gorevTasi).toHaveBeenCalledWith(
        'g-sec',
        { gun: '2026-12-16', saat: '11:00', sure: 45 },
        'Yarın · 11:00 – 11:45',
      );
      expect(onYerlestirmeBitti).toHaveBeenCalled();
    });
  });

  it('dar ekranda (<580 px) tarih ve sonraki iki günü (3 günlük pencere) gösterir', () => {
    const eylemler = sahteEylemler();
    const eskiRO = globalThis.ResizeObserver;
    let gozlemciCb: ResizeObserverCallback | null = null;

    globalThis.ResizeObserver = class {
      constructor(cb: ResizeObserverCallback) {
        gozlemciCb = cb;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    };

    try {
      const { container } = render(
        <MemoryRouter>
          <HaftaGorunumu
            veri={sahteVeri()}
            eylemler={eylemler}
            projeler={ORNEK_PROJELER}
            ayarlar={ORNEK_AYARLAR}
            tarih="2026-12-16"
          />
        </MemoryRouter>,
      );

      const kok = container.querySelector('[data-gorunum="hafta"]') as HTMLElement;
      vi.spyOn(kok, 'getBoundingClientRect').mockReturnValue({
        top: 0,
        left: 0,
        right: 400,
        bottom: 700,
        width: 400,
        height: 700,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });

      act(() => {
        gozlemciCb?.([], {} as ResizeObserver);
      });

      const basliklar = Array.from(container.querySelectorAll('[data-gun-baslik]')).map((el) =>
        el.getAttribute('data-gun-baslik'),
      );
      expect(basliklar).toEqual(['2026-12-16', '2026-12-17', '2026-12-18']);
    } finally {
      globalThis.ResizeObserver = eskiRO;
    }
  });

  it('açılışta ayarlar.calisma_baslangic saatine kaydırır ve kısa blokta proje adını gizler', () => {
    const eylemler = sahteEylemler();
    const veri = sahteVeri({
      gorevler: [
        {
          id: 'g-kisa',
          baslik: 'Kısa okuma',
          aciklama: '',
          adimlar: [],
          durum: 'acik',
          gun: '2026-12-14',
          saat: '09:00',
          sure: 90,
          son_gun: null,
          tamamlandi: null,
          proje: 'osmanli-tarihi-2',
          hedef: null,
          yazan: 'kullanici',
          oneri: false,
          oneri_gun: null,
          oneri_saat: null,
          calisilan_dk: 0,
        },
        {
          id: 'g-uzun',
          baslik: 'Uzun yazım',
          aciklama: '',
          adimlar: [],
          durum: 'acik',
          gun: '2026-12-15',
          saat: '10:00',
          sure: 120,
          son_gun: null,
          tamamlandi: null,
          proje: 'tez',
          hedef: null,
          yazan: 'kullanici',
          oneri: false,
          oneri_gun: null,
          oneri_saat: null,
          calisilan_dk: 0,
        },
      ],
    });

    const { container } = render(
      <MemoryRouter>
        <HaftaGorunumu
          veri={veri}
          eylemler={eylemler}
          projeler={ORNEK_PROJELER}
          ayarlar={{ ...ORNEK_AYARLAR, calisma_baslangic: '09:00' }}
          tarih="2026-12-15"
        />
      </MemoryRouter>,
    );

    const timeline = container.querySelector('.tk-timeline') as HTMLDivElement;
    // Varsayılan saatPx = 56, 09:00 - 0.23 = 8.77 -> 491 px
    expect(timeline.scrollTop).toBe(Math.round((9 - 0.23) * 56));

    const kisaBlok = container.querySelector('[data-gorev-id="g-kisa"]') as HTMLElement;
    expect(kisaBlok.querySelector('.tk-block__proje')).toBeNull();

    const uzunBlok = container.querySelector('[data-gorev-id="g-uzun"]') as HTMLElement;
    expect(uzunBlok.querySelector('.tk-block__proje')).toHaveTextContent('Tez');
  });
});

import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type {
  Proje,
  TakvimAyarlari,
  TakvimBugun,
  TakvimDaveti,
  TakvimEtkinligi,
  TakvimGorevi,
  TakvimGorunumu,
} from '../../api';
import { BugunGorunumu } from './BugunGorunumu';
import type { TakvimEylemleri } from './tipler';

const BUGUN = '2026-12-10'; // Perşembe

const AYARLAR: TakvimAyarlari = {
  gunluk_sinir_dk: 360,
  sabah_ozeti: true,
  sabah_saati: '08:30',
  aksam_notu: true,
  aksam_saati: '21:00',
  etkinlik_hatirlat_dk: 15,
  sessiz_baslangic: '23:00',
  sessiz_bitis: '08:00',
  haftalik_davet: true,
  haftalik_davet_saati: '19:00',
  aylik_davet: true,
  sinav_daveti: true,
  calisma_baslangic: '09:00',
  calisma_bitis: '21:00',
};

const PROJELER: Proje[] = [
  {
    id: 'osmanli',
    ad: 'Osmanlı Tarihi II',
    tur: 'ders',
    arsivli: false,
    olusturuldu: 1000,
    guncellendi: 1000,
  },
];

function eylemlerUret(): TakvimEylemleri {
  return {
    ogeAc: vi.fn(),
    yeniOge: vi.fn(),
    gorevGuncelle: vi.fn(async () => {}),
    gorevTamamla: vi.fn(async () => {}),
    hedefGuncelle: vi.fn(async () => {}),
    calismaBaslat: vi.fn(async () => {}),
    oneriOnayla: vi.fn(async () => {}),
    oneriReddet: vi.fn(async () => {}),
    tarihSec: vi.fn(),
    gorevTasi: vi.fn(async () => true),
    planOnerisiAl: vi.fn(async () => null),
    planUygula: vi.fn(async () => true),
    yerlestirmeBaslat: vi.fn(),
  };
}

function gorevUret(id: string, baslik: string, ek: Partial<TakvimGorevi> = {}): TakvimGorevi {
  return {
    id,
    baslik,
    aciklama: '',
    adimlar: [],
    durum: 'acik',
    gun: BUGUN,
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
    ...ek,
  };
}

function etkinlikUret(
  id: string,
  baslik: string,
  ek: Partial<TakvimEtkinligi> = {},
): TakvimEtkinligi {
  return {
    id,
    tekrar_gunu: BUGUN,
    baslik,
    aciklama: '',
    tarih: BUGUN,
    baslangic: null,
    bitis: null,
    tekrar: null,
    son: null,
    istisna: [],
    proje: null,
    yazan: 'kullanici',
    oneri: false,
    ...ek,
  };
}

function veriUret(ek: Partial<TakvimBugun> = {}): TakvimBugun {
  return {
    bugun: BUGUN,
    etkinlikler: [],
    gorevler: [],
    hedefler: [],
    kendiliginden: [],
    gun: {
      gun: BUGUN,
      tekrar_karti: 35,
      planlanan_dk: 270,
      calisilan_dk: 60,
    },
    aktif_oturum: null,
    davetler: [],
    ...ek,
  };
}

function aralikVeriUret(ek: Partial<TakvimGorunumu> = {}): TakvimGorunumu {
  return {
    baslangic: '2026-12-07',
    bitis: '2026-12-13',
    bugun: BUGUN,
    etkinlikler: [],
    gorevler: [],
    hedefler: [],
    kendiliginden: [],
    gunler: [],
    oneri_sayisi: 0,
    uyarilar: [],
    ...ek,
  };
}

function ciz(
  veri: TakvimBugun,
  eylemler: TakvimEylemleri,
  ek: Partial<Parameters<typeof BugunGorunumu>[0]> = {},
) {
  return render(
    <MemoryRouter>
      <BugunGorunumu
        veri={veri}
        eylemler={eylemler}
        projeler={PROJELER}
        ayarlar={AYARLAR}
        onDavetPlanla={vi.fn()}
        onDavetKapat={vi.fn()}
        {...ek}
      />
    </MemoryRouter>,
  );
}

describe('BugunGorunumu', () => {
  it('gün şeridi, sıradaki kart, günün akışı ve mevcut bölümleri gösterir', () => {
    const davet: TakvimDaveti = {
      id: 1,
      tur: 'haftalik',
      baslik: 'Haftalık planlama',
      metin: 'Bu haftayı birlikte planlayalım mı?',
      hedef_mesaj: 'Bu haftayı planlayalım.',
      olusturuldu: 1000,
    };
    const onDavetPlanla = vi.fn();
    const onDavetKapat = vi.fn();
    const eylemler = eylemlerUret();

    const veri = veriUret({
      davetler: [davet],
      // Eski odak bölümü kaldırıldı; sayaç artık sayfanın verdiği siradakiKart'ta.
      aktif_oturum: {
        id: 7,
        baslangic: Math.floor(Date.now() / 1000) - 25 * 60,
        bitis: null,
        gorev_id: 'g-saatli',
        proje_id: 'osmanli',
        gorev_basligi: 'Saatli görev',
      },
      etkinlikler: [
        etkinlikUret('e2', 'Öğleden sonra seminer', {
          baslangic: '14:00',
          bitis: '15:30',
          proje: 'osmanli',
          hatirlat: 15,
        }),
        etkinlikUret('e1', 'Kütüphane günü', {
          yazan: 'ai',
        }),
      ],
      gorevler: [
        gorevUret('g-saatsiz', 'Saatsiz görev', { sure: 30 }),
        gorevUret('g-saatli', 'Saatli görev', {
          saat: '09:00',
          sure: 45,
          hatirlat: 30,
        }),
        gorevUret('g-geciken', 'Dünden kalan', { gun: '2026-12-09' }),
      ],
      kendiliginden: [
        {
          tur: 'sinav',
          tarih: '2026-12-15',
          baslik: 'Osmanlı Tarihi II · Vize',
          proje: 'osmanli',
          adres: '/projeler/osmanli',
        },
      ],
      hedefler: [
        {
          id: 'h1',
          baslik: 'Haftalık okuma',
          aciklama: '',
          donem: 'hafta',
          baslangic: '2026-12-07',
          bitis: '2026-12-13',
          olcu: 'gorev',
          hedef_deger: 4,
          ilerleme: 2,
          oran: 0.5,
          proje: null,
          durum: 'acik',
          yazan: 'kullanici',
          oneri: false,
        },
      ],
    });

    const { container } = ciz(veri, eylemler, {
      onDavetPlanla,
      onDavetKapat,
      siradakiKart: <div data-testid="siradaki-kart">Sıradaki görev</div>,
    });

    // Gün şeridi: haftanın günleri, seçili gün dolu bordo, dokununca tarihSec.
    const serit = screen.getByRole('group', { name: 'Haftanın günleri' });
    expect(within(serit).getAllByRole('button')).toHaveLength(7);
    const seciliGun = within(serit).getByRole('button', { name: 'Per 10' });
    expect(seciliGun).toHaveAttribute('aria-pressed', 'true');
    expect(seciliGun).toHaveClass('active');
    fireEvent.click(within(serit).getByRole('button', { name: 'Cum 11' }));
    expect(eylemler.tarihSec).toHaveBeenCalledWith('2026-12-11', 'bugun');

    // siradakiKart şeridin hemen altında, akış bölümünden önce.
    const siradaki = screen.getByTestId('siradaki-kart');
    const akis = screen.getByRole('region', { name: 'Günün akışı' });
    expect(
      serit.compareDocumentPosition(siradaki) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      siradaki.compareDocumentPosition(akis) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // Günün akışı: yük düğmesi, çubuk, tek sıralı liste ve Görev ekle.
    expect(within(akis).getByText('Günün akışı')).toBeInTheDocument();
    expect(within(akis).getByRole('button', { name: '4 sa 30 dk / 6 sa' })).toBeInTheDocument();
    expect(within(akis).getByRole('progressbar', { name: 'Günün yükü' })).toBeInTheDocument();
    expect(within(akis).getByText('Çalışılan 1 sa')).toBeInTheDocument();

    const akisBasliklari = Array.from(akis.querySelectorAll('.tk-line__baslik')).map(
      (el) => el.textContent,
    );
    expect(akisBasliklari).toEqual([
      'Saatli görev',
      'Öğleden sonra seminer',
      'Kütüphane günü',
      'Saatsiz görev',
    ]);
    expect(within(akis).getByText('Tüm gün')).toBeInTheDocument();
    expect(within(akis).getAllByRole('checkbox')).toHaveLength(2);

    fireEvent.click(within(akis).getByRole('button', { name: 'Öğleden sonra seminer' }));
    expect(eylemler.ogeAc).toHaveBeenCalledWith({
      tur: 'etkinlik',
      id: 'e2',
      tekrarGunu: BUGUN,
    });

    fireEvent.click(within(akis).getByRole('checkbox', { name: 'Saatli görev tamamla' }));
    expect(eylemler.gorevTamamla).toHaveBeenCalledWith('g-saatli', true);

    const saatliSatir = within(akis)
      .getByText('Saatli görev')
      .closest('.tk-gorev') as HTMLElement;
    fireEvent.click(within(saatliSatir).getByRole('button', { name: 'Odaklan' }));
    expect(eylemler.calismaBaslat).toHaveBeenCalledWith('g-saatli');

    fireEvent.click(within(akis).getByRole('button', { name: /Görev ekle/ }));
    expect(eylemler.yeniOge).toHaveBeenCalledWith({ gun: BUGUN });

    // Bölüm sırası ve mevcut bölümler.
    const bolumEtiketleri = Array.from(container.querySelectorAll('section')).map((s) =>
      s.getAttribute('aria-label'),
    );
    expect(bolumEtiketleri).toEqual([
      'Günün akışı',
      'Planlama davetleri',
      'Gecikenler',
      'Yaklaşanlar',
      'Tekrar kartları',
      'Bugünü kapsayan hedefler',
    ]);
    expect(screen.queryByText(/Şu an:/)).toBeNull();

    const davetBolumu = screen.getByRole('region', { name: 'Planlama davetleri' });
    fireEvent.click(within(davetBolumu).getByRole('button', { name: 'Planla' }));
    expect(onDavetPlanla).toHaveBeenCalledWith(davet);
    fireEvent.click(within(davetBolumu).getByRole('button', { name: 'Şimdi değil' }));
    expect(onDavetKapat).toHaveBeenCalledWith(davet);

    const gecikenBolumu = screen.getByRole('region', { name: 'Gecikenler' });
    expect(gecikenBolumu).toHaveTextContent('Dünden kalan');
    fireEvent.click(within(gecikenBolumu).getByRole('button', { name: 'Bugüne al' }));
    expect(eylemler.gorevTasi).toHaveBeenCalledWith('g-geciken', {
      gun: BUGUN,
      saat: null,
    });
    fireEvent.click(within(gecikenBolumu).getByRole('button', { name: 'Yarına taşı' }));
    expect(eylemler.gorevTasi).toHaveBeenCalledWith('g-geciken', {
      gun: '2026-12-11',
      saat: null,
    });

    const yaklasanBag = screen.getByRole('link', { name: /Osmanlı Tarihi II · Vize/ });
    expect(yaklasanBag).toHaveAttribute('href', '/projeler/osmanli');
    expect(yaklasanBag).toHaveTextContent('5 gün kaldı');
    expect((yaklasanBag as HTMLElement).style.getPropertyValue('--c')).toBe(
      'var(--tk-ton-gul)',
    );

    const tekrarBag = screen.getByRole('link', { name: /Tekrar kartları/ });
    expect(tekrarBag).toHaveAttribute('href', '/tekrar');
    expect(tekrarBag).toHaveTextContent('35 kart');

    expect(screen.getByText('Haftalık okuma')).toBeInTheDocument();
    expect(
      screen.getByRole('progressbar', { name: 'Haftalık okuma ilerleme' }),
    ).toHaveAttribute('aria-valuenow', '50');
  });

  it('siradakiKart yalnızca bugün gösterilirken yerleşir; başka gün aralikVeri kullanılır', () => {
    const eylemler = eylemlerUret();
    const aralikVeri = aralikVeriUret({
      etkinlikler: [
        etkinlikUret('e-cuma', 'Cuma dersi', {
          tekrar_gunu: '2026-12-11',
          tarih: '2026-12-11',
          baslangic: '10:00',
          bitis: '11:00',
          proje: 'osmanli',
        }),
        etkinlikUret('e-persembe', 'Perşembe dersi', {
          baslangic: '13:00',
          bitis: '14:00',
        }),
      ],
      gorevler: [
        gorevUret('g-cuma', 'Cuma görevi', {
          gun: '2026-12-11',
          saat: '11:00',
          sure: 60,
        }),
        gorevUret('g-persembe', 'Perşembe görevi', {
          gun: BUGUN,
          saat: '12:00',
          sure: 30,
        }),
        gorevUret('g-tarihsiz', 'Tarihsiz görev', {
          gun: null,
          saat: null,
          sure: 20,
        }),
      ],
      gunler: [
        {
          gun: '2026-12-11',
          tekrar_karti: null,
          planlanan_dk: 120,
          calisilan_dk: 45,
        },
      ],
    });

    ciz(
      veriUret({
        gun: { gun: BUGUN, tekrar_karti: null, planlanan_dk: 0, calisilan_dk: 0 },
      }),
      eylemler,
      {
        tarih: '2026-12-11',
        aralikVeri,
        siradakiKart: <div data-testid="siradaki-kart">Sıradaki görev</div>,
      },
    );

    expect(screen.queryByTestId('siradaki-kart')).toBeNull();
    const seciliGun = screen.getByRole('button', { name: 'Cum 11' });
    expect(seciliGun).toHaveAttribute('aria-pressed', 'true');
    expect(seciliGun).toHaveClass('active');

    const akis = screen.getByRole('region', { name: 'Günün akışı' });
    const basliklar = Array.from(akis.querySelectorAll('.tk-line__baslik')).map(
      (el) => el.textContent,
    );
    expect(basliklar).toEqual(['Cuma dersi', 'Cuma görevi']);
    expect(within(akis).queryByText('Perşembe dersi')).toBeNull();
    expect(within(akis).queryByText('Perşembe görevi')).toBeNull();
    expect(within(akis).queryByText('Tarihsiz görev')).toBeNull();
    expect(within(akis).getByRole('button', { name: '2 sa / 6 sa' })).toBeInTheDocument();
    expect(within(akis).getByText('Çalışılan 45 dk')).toBeInTheDocument();

    fireEvent.click(within(akis).getByRole('button', { name: /Görev ekle/ }));
    expect(eylemler.yeniOge).toHaveBeenCalledWith({ gun: '2026-12-11' });
  });

  it('başka günde aralikVeri yoksa boş durum gösterir', () => {
    const eylemler = eylemlerUret();
    ciz(
      veriUret({
        gun: { gun: BUGUN, tekrar_karti: null, planlanan_dk: 0, calisilan_dk: 0 },
      }),
      eylemler,
      { tarih: '2026-12-11', aralikVeri: null },
    );

    const akis = screen.getByRole('region', { name: 'Günün akışı' });
    expect(within(akis).getByText('Burada henüz bir plan yok.')).toBeInTheDocument();
    expect(within(akis).getByRole('button', { name: '0 dk / 6 sa' })).toBeInTheDocument();
  });

  it('günlük sınır aşılınca uyarı ve uyarı rengi sınıfı gösterir', () => {
    const veri = veriUret({
      gun: { gun: BUGUN, tekrar_karti: null, planlanan_dk: 420, calisilan_dk: 0 },
    });

    const { container } = ciz(veri, eylemlerUret());

    expect(container.querySelector('.takvim-yuk')).toHaveAttribute('data-asildi', 'true');
    const yukDugmesi = screen.getByRole('button', { name: '7 sa / 6 sa' });
    expect(yukDugmesi).toHaveClass('warn');
    expect(container.querySelector('.load')).toHaveClass('load--asildi');
    expect(screen.getByText(/Günlük çalışma sınırı aşıldı/)).toBeInTheDocument();
  });

  it('boş günde sıcak boş durum ve Görev ekle düğmesi gösterir', () => {
    const eylemler = eylemlerUret();
    const veri = veriUret({
      gun: { gun: BUGUN, tekrar_karti: null, planlanan_dk: 0, calisilan_dk: 0 },
    });

    ciz(veri, eylemler);

    const akis = screen.getByRole('region', { name: 'Günün akışı' });
    expect(within(akis).getByText('Burada henüz bir plan yok.')).toBeInTheDocument();

    fireEvent.click(within(akis).getByRole('button', { name: /Görev ekle/ }));
    expect(eylemler.yeniOge).toHaveBeenCalledWith({ gun: BUGUN });
  });

  it('hatırlatması olan işte zil simgesi gösterir, kapalıda göstermez', () => {
    const veri = veriUret({
      gun: { gun: BUGUN, tekrar_karti: null, planlanan_dk: 60, calisilan_dk: 0 },
      gorevler: [
        gorevUret('g-hatirlat', 'Hatırlatmalı görev', {
          saat: '09:00',
          sure: 30,
          hatirlat: 30,
        }),
        gorevUret('g-kapali', 'Sessiz görev', {
          saat: '10:00',
          sure: 30,
          hatirlat: 'kapali',
        }),
      ],
    });

    const { container } = ciz(veri, eylemlerUret());
    const akis = screen.getByRole('region', { name: 'Günün akışı' });

    const hatirlatliSatir = within(akis)
      .getByText('Hatırlatmalı görev')
      .closest('.tk-gorev') as HTMLElement;
    expect(
      within(hatirlatliSatir).getByRole('img', { name: 'Hatırlatma açık' }),
    ).toBeInTheDocument();

    const sessizSatir = within(akis)
      .getByText('Sessiz görev')
      .closest('.tk-gorev') as HTMLElement;
    expect(
      within(sessizSatir).queryByRole('img', { name: 'Hatırlatma açık' }),
    ).toBeNull();
    expect(container.querySelectorAll('.tk-hatirlatma')).toHaveLength(1);
  });

  it('tarihsiz görevde Planla yerlestirmeBaslat çağırır', () => {
    const eylemler = eylemlerUret();
    const veri = veriUret({
      gun: { gun: BUGUN, tekrar_karti: null, planlanan_dk: 30, calisilan_dk: 0 },
      gorevler: [gorevUret('g-tarihsiz', 'Tarihsiz görev', { gun: null, saat: null })],
    });

    ciz(veri, eylemler);
    const akis = screen.getByRole('region', { name: 'Günün akışı' });
    expect(within(akis).getByText('Tarihsiz')).toBeInTheDocument();
    fireEvent.click(within(akis).getByRole('button', { name: 'Planla' }));
    expect(eylemler.yerlestirmeBaslat).toHaveBeenCalledWith('g-tarihsiz');
  });
});

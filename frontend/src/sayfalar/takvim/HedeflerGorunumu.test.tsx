import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { Proje, TakvimAyarlari, TakvimGorunumu, TakvimHedefi } from '../../api';
import { HedeflerGorunumu } from './HedeflerGorunumu';
import type { TakvimEylemleri } from './tipler';

const BUGUN = '2026-12-10';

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
    id: 'tez-timar',
    ad: 'Tımar Tezi',
    tur: 'yazim',
    arsivli: false,
    olusturuldu: 1000,
    guncellendi: 1000,
  },
];

function hedef(id: string, baslik: string, ek: Partial<TakvimHedefi> = {}): TakvimHedefi {
  return {
    id,
    baslik,
    aciklama: '',
    donem: 'hafta',
    baslangic: '2026-12-07',
    bitis: '2026-12-13',
    olcu: 'gorev',
    hedef_deger: 6,
    ilerleme: 3,
    oran: 0.5,
    proje: null,
    durum: 'acik',
    yazan: 'kullanici',
    oneri: false,
    ...ek,
  };
}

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

const VERI: TakvimGorunumu = {
  baslangic: '2026-12-01',
  bitis: '2026-12-31',
  bugun: BUGUN,
  etkinlikler: [],
  gorevler: [
    {
      id: 'g-bagli',
      baslik: 'Kaynak taraması',
      aciklama: '',
      adimlar: [],
      durum: 'acik',
      gun: BUGUN,
      saat: null,
      sure: 45,
      son_gun: null,
      tamamlandi: null,
      proje: 'tez-timar',
      hedef: 'h-hafta',
      yazan: 'kullanici',
      oneri: false,
      oneri_gun: null,
      oneri_saat: null,
      calisilan_dk: 0,
    },
  ],
  hedefler: [
    hedef('h-hafta', 'Vize konuları', {
      donem: 'hafta',
      olcu: 'gorev',
      hedef_deger: 6,
      ilerleme: 3,
      oran: 0.5,
    }),
    hedef('h-ay-kelime', 'Tez 2. bölüm', {
      donem: 'ay',
      baslangic: '2026-12-01',
      bitis: '2026-12-31',
      olcu: 'kelime',
      hedef_deger: 6000,
      ilerleme: 2450,
      oran: 2450 / 6000,
      proje: 'tez-timar',
    }),
    hedef('h-ay-kart', 'Tekrar maratonu', {
      donem: 'ay',
      baslangic: '2026-12-01',
      bitis: '2026-12-31',
      olcu: 'kart',
      hedef_deger: 300,
      ilerleme: 120,
      oran: 0.4,
    }),
    hedef('h-uzun-sure', 'Dönem çalışma saati', {
      donem: 'serbest',
      baslangic: '2026-12-01',
      bitis: '2027-01-15',
      olcu: 'sure',
      hedef_deger: 600,
      ilerleme: 420,
      oran: 0.7,
    }),
    hedef('h-uzun-elle', '12 makale özeti', {
      donem: 'serbest',
      baslangic: '2026-12-10',
      bitis: '2027-01-14',
      olcu: 'elle',
      hedef_deger: 12,
      ilerleme: 3,
      oran: 0.25,
    }),
    hedef('h-biten', 'Eski hedef', {
      donem: 'hafta',
      durum: 'birakildi',
      hedef_deger: 4,
      ilerleme: 4,
      oran: 1,
    }),
  ],
  kendiliginden: [],
  gunler: [],
  oneri_sayisi: 0,
  uyarilar: [],
};

function ciz(eylemler: TakvimEylemleri = eylemlerUret()) {
  return render(
    <MemoryRouter>
      <HedeflerGorunumu
        veri={VERI}
        eylemler={eylemler}
        projeler={PROJELER}
        ayarlar={AYARLAR}
        tarih={BUGUN}
      />
    </MemoryRouter>,
  );
}

describe('HedeflerGorunumu', () => {
  it('bölümleme, dönem, kalan gün ve bütün ölçü metinlerini gösterir', () => {
    const { container } = ciz();

    const bolumBasliklari = Array.from(
      container.querySelectorAll('.takvim-bolum__baslik'),
    ).map((el) => el.textContent);
    expect(bolumBasliklari).toEqual([
      'Bu hafta',
      'Bu ay',
      'Uzun dönem',
      'Biten / bırakılan',
    ]);

    expect(screen.getByText('3/6 görev')).toBeInTheDocument();
    expect(screen.getByText('2.450 / 6.000 kelime')).toBeInTheDocument();
    expect(screen.getByText('120 / 300 kart')).toBeInTheDocument();
    expect(screen.getByText('7 sa / 10 sa')).toBeInTheDocument();
    expect(screen.getByText('3 / 12')).toBeInTheDocument();

    const kart = screen.getByText('Vize konuları').closest('.goal') as HTMLElement;
    expect(within(kart).getByText('Hafta')).toBeInTheDocument();
    expect(within(kart).getByText('3 gün kaldı')).toBeInTheDocument();
    expect(
      within(kart).getByRole('progressbar', { name: 'Vize konuları ilerleme' }),
    ).toHaveAttribute('aria-valuenow', '50');
  });

  it('elle +/−, bırak, bağlı görevler, düzenleme ve yeni hedef eylemlerini çalıştırır', () => {
    const eylemler = eylemlerUret();
    ciz(eylemler);

    fireEvent.click(screen.getByRole('button', { name: 'İlerlemeyi artır' }));
    expect(eylemler.hedefGuncelle).toHaveBeenCalledWith('h-uzun-elle', { ilerleme: 4 });

    fireEvent.click(screen.getByRole('button', { name: 'İlerlemeyi azalt' }));
    expect(eylemler.hedefGuncelle).toHaveBeenCalledWith('h-uzun-elle', { ilerleme: 2 });

    const birakDugmeleri = screen.getAllByRole('button', { name: 'Bırak' });
    fireEvent.click(birakDugmeleri[0]);
    expect(eylemler.hedefGuncelle).toHaveBeenCalledWith('h-hafta', { durum: 'birakildi' });

    const vizeKarti = screen.getByText('Vize konuları').closest('.goal') as HTMLElement;
    fireEvent.click(within(vizeKarti).getByRole('button', { name: 'Düzenle' }));
    expect(eylemler.ogeAc).toHaveBeenCalledWith({ tur: 'hedef', id: 'h-hafta' });

    fireEvent.click(screen.getByRole('button', { name: /Bağlı görevler \(1\)/ }));
    expect(screen.getByText('Kaynak taraması')).toBeInTheDocument();

    expect(screen.queryByRole('button', { name: '+ Hedef ekle' })).toBeNull();
  });

  it('bağlı görevler Escape ile kapanır', () => {
    ciz();
    const dugme = screen.getByRole('button', { name: /Bağlı görevler \(1\)/ });
    expect(dugme).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(dugme);
    expect(dugme).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Kaynak taraması')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(dugme).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Kaynak taraması')).toBeNull();
  });

  it('bırakılan hedefi yeniden açar, proje tonunu ve adını gösterir', () => {
    const eylemler = eylemlerUret();
    ciz(eylemler);

    const bitenKart = screen.getByText('Eski hedef').closest('.goal') as HTMLElement;
    expect(within(bitenKart).queryByRole('button', { name: 'Bırak' })).toBeNull();
    fireEvent.click(within(bitenKart).getByRole('button', { name: 'Yeniden aç' }));
    expect(eylemler.hedefGuncelle).toHaveBeenCalledWith('h-biten', { durum: 'acik' });

    const tezKarti = screen
      .getByText('Tez 2. bölüm')
      .closest('.goal') as HTMLElement;
    expect((tezKarti as HTMLElement).style.getPropertyValue('--c')).toBe('var(--tk-ton-mor)');
    expect(within(tezKarti).getByText('Tımar Tezi')).toBeInTheDocument();
    expect(within(tezKarti).getByText('Ay')).toBeInTheDocument();
    expect(within(tezKarti).getByText('21 gün kaldı')).toBeInTheDocument();
  });

  it('Proje görevleri bağlantısı Görevler görünümüne proje süzgeciyle gider', () => {
    ciz();

    const tezKarti = screen
      .getByText('Tez 2. bölüm')
      .closest('.goal') as HTMLElement;
    const baglanti = within(tezKarti).getByRole('link', { name: /Proje görevleri/ });
    expect(baglanti).toHaveAttribute(
      'href',
      '/takvim?gorunum=gorevler&tarih=2026-12-10&proje=tez-timar',
    );

    const projesizKart = screen
      .getByText('Vize konuları')
      .closest('.goal') as HTMLElement;
    expect(within(projesizKart).queryByRole('link', { name: /Proje görevleri/ })).toBeNull();
  });
});

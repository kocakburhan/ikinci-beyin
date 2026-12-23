import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  Proje,
  TakvimAyarlari,
  TakvimGorevi,
  TakvimGorunumu,
  TakvimHedefi,
} from '../../api';
import { GorevlerGorunumu } from './GorevlerGorunumu';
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
  {
    id: 'tez',
    ad: 'Tez Yazımı',
    tur: 'yazim',
    arsivli: false,
    olusturuldu: 1000,
    guncellendi: 1000,
  },
];

function gorev(id: string, baslik: string, ek: Partial<TakvimGorevi> = {}): TakvimGorevi {
  return {
    id,
    baslik,
    aciklama: '',
    adimlar: [],
    durum: 'acik',
    gun: BUGUN,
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
    ...ek,
  };
}

function hedefUret(): TakvimHedefi {
  return {
    id: 'h1',
    baslik: 'Vize hazırlığı',
    aciklama: '',
    donem: 'hafta',
    baslangic: '2026-12-07',
    bitis: '2026-12-13',
    olcu: 'gorev',
    hedef_deger: 2,
    ilerleme: 1,
    oran: 0.5,
    proje: 'osmanli',
    durum: 'acik',
    yazan: 'kullanici',
    oneri: false,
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
  baslangic: '2026-12-07',
  bitis: '2026-12-13',
  bugun: BUGUN,
  etkinlikler: [],
  gorevler: [
    gorev('g1', 'Gecikmiş görev', { gun: '2026-12-08', proje: 'osmanli' }),
    gorev('g2', 'Bugünkü görev', {
      gun: BUGUN,
      saat: '10:00',
      sure: 90,
      proje: 'osmanli',
      hedef: 'h1',
      hatirlat: 30,
      adimlar: [
        { metin: 'İlk', tamam: true },
        { metin: 'İkinci', tamam: true },
        { metin: 'Üçüncü', tamam: false },
        { metin: 'Dördüncü', tamam: false },
        { metin: 'Beşinci', tamam: false },
      ],
    }),
    gorev('g3', 'Yarınki görev', { gun: '2026-12-11', proje: 'tez' }),
    gorev('g4', 'Hafta sonu görevi', { gun: '2026-12-13' }),
    gorev('g5', 'Gelecek hafta görevi', { gun: '2026-12-20' }),
    gorev('g6', 'Tarihsiz görev', { gun: null, proje: 'tez' }),
    gorev('g7', 'Biten görev', {
      gun: '2026-12-09',
      durum: 'tamam',
      tamamlandi: '2026-12-09',
    }),
  ],
  hedefler: [hedefUret()],
  kendiliginden: [],
  gunler: [],
  oneri_sayisi: 0,
  uyarilar: [],
};

function ciz(eylemler: TakvimEylemleri = eylemlerUret()) {
  return render(
    <GorevlerGorunumu
      veri={VERI}
      eylemler={eylemler}
      projeler={PROJELER}
      ayarlar={AYARLAR}
      tarih={BUGUN}
    />,
  );
}

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('GorevlerGorunumu', () => {
  it('her süzgeci doğru uygular ve Görev ekle çağırır', () => {
    const eylemler = eylemlerUret();
    ciz(eylemler);

    // Tümü: 7 görev
    expect(screen.getByText('Gecikmiş görev')).toBeInTheDocument();
    expect(screen.getByText('Biten görev')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Bugün' }));
    expect(screen.getByText('Bugünkü görev')).toBeInTheDocument();
    expect(screen.queryByText('Yarınki görev')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Hafta' }));
    expect(screen.getByText('Bugünkü görev')).toBeInTheDocument();
    expect(screen.getByText('Yarınki görev')).toBeInTheDocument();
    expect(screen.getByText('Hafta sonu görevi')).toBeInTheDocument();
    expect(screen.queryByText('Gelecek hafta görevi')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Geciken' }));
    expect(screen.getByText('Gecikmiş görev')).toBeInTheDocument();
    expect(screen.queryByText('Bugünkü görev')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Tarihsiz' }));
    expect(screen.getByText('Tarihsiz görev')).toBeInTheDocument();
    expect(screen.queryByText('Bugünkü görev')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Biten' }));
    expect(screen.getByText('Biten görev')).toBeInTheDocument();
    expect(screen.queryByText('Bugünkü görev')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Görev ekle/ }));
    expect(eylemler.yeniOge).toHaveBeenCalledWith({ tur: 'gorev' });
  });

  it('tarihe ve projeye göre gruplar, proje süzgecini uygular', () => {
    const { container } = ciz();

    const tarihGrupBasliklari = Array.from(
      container.querySelectorAll('.takvim-bolum__baslik'),
    ).map((el) => el.textContent);
    expect(tarihGrupBasliklari).toEqual([
      'Gecikenler',
      'Bugün',
      'Yarın',
      'Bu hafta',
      'Daha sonra',
      'Tarihsiz',
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Projeye göre' }));
    const projeGrupBasliklari = Array.from(
      container.querySelectorAll('.takvim-bolum__baslik'),
    ).map((el) => el.textContent);
    expect(projeGrupBasliklari).toEqual(['Osmanlı Tarihi II', 'Tez Yazımı', 'Projesiz']);

    fireEvent.change(screen.getByLabelText('Proje süzgeci'), {
      target: { value: 'tez' },
    });
    expect(screen.getByText('Yarınki görev')).toBeInTheDocument();
    expect(screen.getByText('Tarihsiz görev')).toBeInTheDocument();
    expect(screen.queryByText('Bugünkü görev')).toBeNull();
    expect(screen.getByLabelText('Proje süzgeci')).toHaveValue('tez');
  });

  it('adresteki proje süzgeciyle açılır', () => {
    window.history.replaceState(null, '', '/takvim?gorunum=gorevler&proje=tez');
    ciz();

    expect(screen.getByLabelText('Proje süzgeci')).toHaveValue('tez');
    expect(screen.getByText('Yarınki görev')).toBeInTheDocument();
    expect(screen.getByText('Tarihsiz görev')).toBeInTheDocument();
    expect(screen.queryByText('Bugünkü görev')).toBeNull();
  });

  it('yönlendirici içindeki adresten de proje süzgecini okur', () => {
    render(
      <MemoryRouter initialEntries={['/takvim?gorunum=gorevler&proje=tez']}>
        <GorevlerGorunumu
          veri={VERI}
          eylemler={eylemlerUret()}
          projeler={PROJELER}
          ayarlar={AYARLAR}
          tarih={BUGUN}
        />
      </MemoryRouter>,
    );

    expect(screen.getByLabelText('Proje süzgeci')).toHaveValue('tez');
    expect(screen.getByText('Yarınki görev')).toBeInTheDocument();
    expect(screen.queryByText('Bugünkü görev')).toBeNull();
  });

  it('satırları line() dilinde gösterir ve işlemleri çağırır', () => {
    const eylemler = eylemlerUret();
    ciz(eylemler);

    const satir = screen.getByText('Bugünkü görev').closest('.tk-gorev') as HTMLElement;
    expect(satir).not.toBeNull();
    expect((satir as HTMLElement).style.getPropertyValue('--c')).toBe('var(--tk-ton-mor)');
    expect(within(satir).getByText('Osmanlı Tarihi II')).toBeInTheDocument();
    expect(within(satir).getByText('Bugün')).toBeInTheDocument();
    expect(within(satir).getByText('10:00')).toBeInTheDocument();
    expect(within(satir).getByText('1 sa 30 dk')).toBeInTheDocument();
    expect(within(satir).getByText('2/5')).toBeInTheDocument();
    expect(
      within(satir).getByRole('button', { name: 'Hedefi aç: Vize hazırlığı' }),
    ).toBeInTheDocument();
    expect(within(satir).getByRole('img', { name: 'Hatırlatma açık' })).toBeInTheDocument();
    expect(within(satir).getByRole('button', { name: 'Odaklan' })).toBeInTheDocument();
    expect(within(satir).getByRole('button', { name: 'Ayrıntılar' })).toBeInTheDocument();

    fireEvent.click(within(satir).getByRole('checkbox'));
    expect(eylemler.gorevTamamla).toHaveBeenCalledWith('g2', true);

    fireEvent.click(within(satir).getByRole('button', { name: 'Hedefi aç: Vize hazırlığı' }));
    expect(eylemler.ogeAc).toHaveBeenCalledWith({ tur: 'hedef', id: 'h1' });

    fireEvent.click(within(satir).getByRole('button', { name: 'Odaklan' }));
    expect(eylemler.calismaBaslat).toHaveBeenCalledWith('g2');

    fireEvent.click(within(satir).getByRole('button', { name: 'Ayrıntılar' }));
    expect(eylemler.ogeAc).toHaveBeenCalledWith({ tur: 'gorev', id: 'g2' });

    const gecikmisSatir = screen
      .getByText('Gecikmiş görev')
      .closest('.tk-gorev') as HTMLElement;
    fireEvent.click(within(gecikmisSatir).getByRole('button', { name: 'Bugüne al' }));
    expect(eylemler.gorevTasi).toHaveBeenCalledWith('g1', { gun: BUGUN, saat: null });

    const tarihsizSatir = screen
      .getByText('Tarihsiz görev')
      .closest('.tk-gorev') as HTMLElement;
    expect(within(tarihsizSatir).getByText('Tarihsiz')).toBeInTheDocument();
    fireEvent.click(within(tarihsizSatir).getByRole('button', { name: 'Planla' }));
    expect(eylemler.yerlestirmeBaslat).toHaveBeenCalledWith('g6');
  });

  it('süzgeçte görev yoksa boş durum ve Görev ekle gösterir', () => {
    const eylemler = eylemlerUret();
    ciz(eylemler);

    fireEvent.click(screen.getByRole('tab', { name: 'Tarihsiz' }));
    fireEvent.change(screen.getByLabelText('Proje süzgeci'), {
      target: { value: 'osmanli' },
    });
    expect(screen.getByText('Burada henüz bir plan yok.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Görev ekle/ }));
    expect(eylemler.yeniOge).toHaveBeenCalledWith({ tur: 'gorev' });
  });
});

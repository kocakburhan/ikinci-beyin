import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { Proje, TakvimAyarlari, TakvimGorunumu } from '../../api';
import { AyGorunumu } from './AyGorunumu';
import type { TakvimEylemleri } from './tipler';

const ORNEK_AYARLAR: TakvimAyarlari = {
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

const ORNEK_PROJELER: Proje[] = [
  {
    id: 'osmanli-tarihi-2',
    ad: 'Osmanlı Tarihi II',
    tur: 'ders',
    arsivli: false,
    olusturuldu: 1,
    guncellendi: 1,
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
    baslangic: '2026-11-30',
    bitis: '2027-01-10',
    bugun: '2026-12-10',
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

describe('AyGorunumu', () => {
  it('42 gün hücresi, ay dışı ve bugün vurgusunu ve +N taşmasını gösterir', () => {
    const eylemler = sahteEylemler();
    const veri = sahteVeri({
      kendiliginden: [
        {
          tur: 'sinav',
          tarih: '2026-12-15',
          baslik: 'Osmanlı Tarihi II · Vize',
          proje: 'osmanli-tarihi-2',
          adres: '/projeler/osmanli-tarihi-2',
        },
      ],
      etkinlikler: [
        {
          id: 'e1',
          tekrar_gunu: '2026-12-15',
          baslik: 'Seminer',
          aciklama: '',
          tarih: '2026-12-15',
          baslangic: '10:00',
          bitis: '11:00',
          tekrar: null,
          son: null,
          istisna: [],
          proje: null,
          yazan: 'kullanici',
          oneri: false,
        },
      ],
      gorevler: [
        {
          id: 'g1',
          baslik: 'Görev 1',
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
        {
          id: 'g2',
          baslik: 'Görev 2',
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
        {
          id: 'g3',
          baslik: 'Görev 3',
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
          yazan: 'ai',
          oneri: true,
          oneri_gun: null,
          oneri_saat: null,
          calisilan_dk: 0,
        },
      ],
    });

    const { container } = render(
      <MemoryRouter>
        <AyGorunumu
          veri={veri}
          eylemler={eylemler}
          projeler={ORNEK_PROJELER}
          ayarlar={ORNEK_AYARLAR}
          tarih="2026-12-10"
        />
      </MemoryRouter>,
    );

    const hucreler = container.querySelectorAll('[data-takvim-gun]');
    expect(hucreler).toHaveLength(42);

    // 2026-11-30 ay dışı, 2026-12-10 bugün
    expect(container.querySelector('[data-takvim-gun="2026-11-30"]')).toHaveAttribute(
      'data-ay-disi',
      'true',
    );
    expect(container.querySelector('[data-takvim-gun="2026-12-10"]')).toHaveAttribute(
      'data-bugun',
      'true',
    );

    // 2026-12-15'te 5 öğe var -> en çok 3 satır + "+2"
    const onBes = container.querySelector('[data-takvim-gun="2026-12-15"]') as HTMLElement;
    expect(onBes.querySelector('[data-ay-fazla="true"]')).toHaveTextContent('+2');

    // Gün numarasına dokununca Gün görünümüne (bugun) geçer
    fireEvent.click(within(onBes).getByRole('button', { name: /15 Aralık.*gün görünümünü aç/i }));
    expect(eylemler.tarihSec).toHaveBeenCalledWith('2026-12-15', 'bugun');
  });

  it('güne dokununca liste panelini açar, öğe açmayı, öneri işaretini ve yeni eklemeyi destekler', () => {
    const eylemler = sahteEylemler();
    const veri = sahteVeri({
      etkinlikler: [
        {
          id: 'e-oneri',
          tekrar_gunu: '2026-12-12',
          baslik: 'Önerilen atölye',
          aciklama: '',
          tarih: '2026-12-12',
          baslangic: '15:00',
          bitis: '16:00',
          tekrar: null,
          son: null,
          istisna: [],
          proje: null,
          yazan: 'ai',
          oneri: true,
        },
      ],
    });

    const { container } = render(
      <MemoryRouter>
        <AyGorunumu
          veri={veri}
          eylemler={eylemler}
          projeler={ORNEK_PROJELER}
          ayarlar={ORNEK_AYARLAR}
          tarih="2026-12-10"
        />
      </MemoryRouter>,
    );

    const hucre = container.querySelector('[data-ay-gun="2026-12-12"]') as HTMLElement;
    // Hücrede öneri işareti
    expect(hucre.querySelector('[data-oneri="true"]')).toBeInTheDocument();

    // Güne dokun -> detay paneli açılır
    fireEvent.click(hucre);
    const panel = container.querySelector('[data-ay-panel="2026-12-12"]') as HTMLElement;
    expect(panel).toBeInTheDocument();

    // Panelde öğeye dokun -> ogeAc
    fireEvent.click(within(panel).getByRole('button', { name: /Önerilen atölye/ }));
    expect(eylemler.ogeAc).toHaveBeenCalledWith({
      tur: 'etkinlik',
      id: 'e-oneri',
      tekrarGunu: '2026-12-12',
    });

    // "Bu güne ekle" -> yeniOge({gun})
    fireEvent.click(screen.getByRole('button', { name: 'Bu güne ekle' }));
    expect(eylemler.yeniOge).toHaveBeenCalledWith({ gun: '2026-12-12' });
  });

  it('görevi başka güne sürükleyince gorevTasi çağırır', () => {
    const eylemler = sahteEylemler();
    const veri = sahteVeri({
      gorevler: [
        {
          id: 'g-tasi-ay',
          baslik: 'Özet yaz',
          aciklama: '',
          adimlar: [],
          durum: 'acik',
          gun: '2026-12-14',
          saat: '11:00',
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
        <AyGorunumu
          veri={veri}
          eylemler={eylemler}
          projeler={ORNEK_PROJELER}
          ayarlar={ORNEK_AYARLAR}
          tarih="2026-12-10"
        />
      </MemoryRouter>,
    );

    const kaynakHucre = container.querySelector('[data-takvim-gun="2026-12-14"]') as HTMLDivElement;
    const hedefHucre = container.querySelector('[data-takvim-gun="2026-12-16"]') as HTMLDivElement;
    vi.spyOn(kaynakHucre, 'getBoundingClientRect').mockReturnValue({
      top: 0, left: 0, right: 100, bottom: 100, width: 100, height: 100, x: 0, y: 0, toJSON: () => ({}),
    });
    vi.spyOn(hedefHucre, 'getBoundingClientRect').mockReturnValue({
      top: 0, left: 200, right: 300, bottom: 100, width: 100, height: 100, x: 200, y: 0, toJSON: () => ({}),
    });

    const gorevCip = container.querySelector('[data-takvim-surukle="gorev"][data-gorev-id="g-tasi-ay"]') as HTMLElement;
    expect(gorevCip).toBeInTheDocument();
    fireEvent(
      gorevCip,
      new MouseEvent('pointerdown', { bubbles: true, clientX: 50, clientY: 50, button: 0 }),
    );
    fireEvent(
      window,
      new MouseEvent('pointermove', { bubbles: true, clientX: 250, clientY: 50 }),
    );
    fireEvent(
      window,
      new MouseEvent('pointerup', { bubbles: true, clientX: 250, clientY: 50 }),
    );

    expect(eylemler.gorevTasi).toHaveBeenCalledWith('g-tasi-ay', {
      gun: '2026-12-16',
      saat: '11:00',
    });
  });

  it('saatli görev ve etkinliklerde hücre içinde saati başlığın önünde gösterir', () => {
    const eylemler = sahteEylemler();
    const veri = sahteVeri({
      etkinlikler: [
        {
          id: 'e-saatli',
          tekrar_gunu: '2026-12-10',
          baslik: 'Danışman görüşmesi',
          aciklama: '',
          tarih: '2026-12-10',
          baslangic: '15:00',
          bitis: '15:30',
          tekrar: null,
          son: null,
          istisna: [],
          proje: null,
          yazan: 'kullanici',
          oneri: false,
        },
      ],
      gorevler: [
        {
          id: 'g-saatli',
          baslik: 'Mohaç oku',
          aciklama: '',
          adimlar: [],
          durum: 'acik',
          gun: '2026-12-10',
          saat: '13:00',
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
      ],
    });

    const { container } = render(
      <MemoryRouter>
        <AyGorunumu
          veri={veri}
          eylemler={eylemler}
          projeler={ORNEK_PROJELER}
          ayarlar={ORNEK_AYARLAR}
          tarih="2026-12-10"
        />
      </MemoryRouter>,
    );

    const hucre = container.querySelector('[data-ay-gun="2026-12-10"]') as HTMLElement;
    expect(within(hucre).getByRole('button', { name: /15:00\s+Danışman görüşmesi/ })).toBeInTheDocument();
    expect(within(hucre).getByRole('button', { name: /13:00\s+Mohaç oku/ })).toBeInTheDocument();
  });
});

import { createElement } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { Proje, TakvimAyarlari, TakvimGorevi, TakvimGorunumu } from '../../api';
import { HaftaGorunumu } from './HaftaGorunumu';
import {
  cakismaBul,
  dakikaHesapla,
  sureHesapla,
  suruklemeEtiketi,
  tasimaMesaji,
  yuvarla15,
} from './surukleme';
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
    id: 'tez',
    ad: 'Tez',
    tur: 'yazim',
    arsivli: false,
    olusturuldu: 1,
    guncellendi: 1,
  },
];

function ornekGorev(ek: Partial<TakvimGorevi> = {}): TakvimGorevi {
  return {
    id: 'g1',
    baslik: 'Makale oku',
    aciklama: '',
    adimlar: [],
    durum: 'acik',
    gun: '2026-12-14',
    saat: '10:00',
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
    ...ek,
  };
}

function sahteVeri(ek: Partial<TakvimGorunumu> = {}): TakvimGorunumu {
  return {
    baslangic: '2026-12-14',
    bitis: '2026-12-20',
    bugun: '2026-12-14',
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

function sutunRectMock(el: Element, left: number, width = 100, height = 1440) {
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

describe('surukleme saf yardımcıları', () => {
  it('yuvarla15 15 dk adımlarına yuvarlar ve gün sınırlarını korur', () => {
    expect(yuvarla15(-30)).toBe(0);
    expect(yuvarla15(7)).toBe(0);
    expect(yuvarla15(8)).toBe(15);
    expect(yuvarla15(622)).toBe(615);
    expect(yuvarla15(1500)).toBe(1425);
  });

  it('dakikaHesapla 15 dk adımla dakika döndürür ve gün sonunu taşırmaz', () => {
    const rect = { top: 100, height: 1440 };
    // +645 px => 645 dk (10:45)
    expect(dakikaHesapla(rect, 745, 60)).toBe(645);
    // +650 px => 10:45'e yuvarlanır
    expect(dakikaHesapla(rect, 750, 60)).toBe(645);
    // Sütunun üstü => 0
    expect(dakikaHesapla(rect, 50, 60)).toBe(0);
    // Sütunun en altı => 1440 - 90 = 1350 (22:30)
    expect(dakikaHesapla(rect, 1600, 90)).toBe(1350);
    // Yükseklik 0 => 0
    expect(dakikaHesapla({ top: 0, height: 0 }, 500, 60)).toBe(0);
  });

  it('sureHesapla 15 dk adımla süre üretir, en az 15 dk ve gün sonunu taşırmaz', () => {
    // 1440 px yükseklikte 1 px = 1 dk
    expect(sureHesapla(60, 600, 30, 1440)).toBe(90);
    expect(sureHesapla(60, 600, -100, 1440)).toBe(15);
    // 23:00 (1380 dk) başlayan görev en fazla 60 dk olabilir
    expect(sureHesapla(30, 1380, 120, 1440)).toBe(60);
  });

  it('cakismaBul aynı gündeki saatli etkinlik ve iptal olmayan görevlerle kesişimi bulur', () => {
    const veri = sahteVeri({
      etkinlikler: [
        {
          id: 'e1',
          tekrar_gunu: '2026-12-14',
          baslik: 'Osmanlı Tarihi II',
          aciklama: '',
          tarih: '2026-12-14',
          baslangic: '10:00',
          bitis: '11:30',
          tekrar: null,
          son: null,
          istisna: [],
          proje: null,
          yazan: 'kullanici',
          oneri: false,
        },
        {
          id: 'e-tum',
          tekrar_gunu: '2026-12-14',
          baslik: 'Tüm gün etkinlik',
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
      ],
      gorevler: [
        ornekGorev({ id: 'g1', baslik: 'Kendi görevim', gun: '2026-12-14', saat: '14:00', sure: 60 }),
        ornekGorev({ id: 'g2', baslik: 'Diğer görev', gun: '2026-12-14', saat: '16:00', sure: 60 }),
        ornekGorev({
          id: 'g-iptal',
          baslik: 'İptal görev',
          durum: 'iptal',
          gun: '2026-12-14',
          saat: '18:00',
          sure: 60,
        }),
      ],
    });

    // Etkinlikle çakışma (10:30–11:30)
    const etkCakisma = cakismaBul(veri, 'g1', '2026-12-14', 630, 60);
    expect(etkCakisma?.baslik).toBe('Osmanlı Tarihi II');

    // Ucuca (11:30–12:30) çakışma yok
    expect(cakismaBul(veri, 'g1', '2026-12-14', 690, 60)).toBeNull();

    // Kendisiyle çakışmaz (14:00–15:00)
    expect(cakismaBul(veri, 'g1', '2026-12-14', 840, 60)).toBeNull();

    // Diğer görevle çakışır (15:30–16:30)
    const gorCakisma = cakismaBul(veri, 'g1', '2026-12-14', 930, 60);
    expect(gorCakisma?.baslik).toBe('Diğer görev');

    // İptal görevle çakışmaz (18:00–19:00)
    expect(cakismaBul(veri, 'g1', '2026-12-14', 1080, 60)).toBeNull();

    // Farklı günde çakışmaz
    expect(cakismaBul(veri, 'g1', '2026-12-15', 630, 60)).toBeNull();
  });

  it('tasimaMesaji ve suruklemeEtiketi doğru biçim üretir', () => {
    expect(tasimaMesaji('2026-12-14', '2026-12-14', 645, 90)).toBe('Bugün · 10:45 – 12:15');
    expect(suruklemeEtiketi(null, '2026-12-14')).toBe('Takvime sürükle');
    expect(
      suruklemeEtiketi(
        { tur: 'saat', gun: '2026-12-14', saatDk: 645, sureDk: 90, cakisma: null },
        '2026-12-14',
      ),
    ).toBe('Pzt 10:45 – 12:15');
    expect(
      suruklemeEtiketi(
        {
          tur: 'saat',
          gun: '2026-12-14',
          saatDk: 645,
          sureDk: 90,
          cakisma: { tur: 'etkinlik', id: 'e1', baslik: 'Ders', baslangicDk: 600, sureDk: 90 },
        },
        '2026-12-14',
      ),
    ).toBe('Çakışıyor · Pzt 10:45 – 12:15');
  });
});

function haftaRender(
  veri: TakvimGorunumu,
  eylemler: TakvimEylemleri,
  hariciTutamacId?: string,
) {
  const haftaEl = createElement(HaftaGorunumu, {
    veri,
    eylemler,
    projeler: ORNEK_PROJELER,
    ayarlar: ORNEK_AYARLAR,
    tarih: '2026-12-14',
  });
  const icerik = hariciTutamacId
    ? createElement(
        'div',
        null,
        createElement(
          'button',
          {
            type: 'button',
            'data-takvim-surukle': 'gorev',
            'data-gorev-id': hariciTutamacId,
          },
          'Tut',
        ),
        haftaEl,
      )
    : haftaEl;
  return render(createElement(MemoryRouter, null, icerik));
}

describe('sürükle-bırak etkileşimleri', () => {
  it('6 px eşik altı hareket sürükleme başlatmaz, tıklama görevi açar', () => {
    const eylemler = sahteEylemler();
    const veri = sahteVeri({ gorevler: [ornekGorev({ id: 'g1', baslik: 'Makale oku' })] });

    const { container } = haftaRender(veri, eylemler);

    const blok = container.querySelector('[data-gorev-id="g1"]') as HTMLElement;
    fireEvent(blok, new MouseEvent('pointerdown', { bubbles: true, clientX: 50, clientY: 600, button: 0 }));
    fireEvent(window, new MouseEvent('pointermove', { bubbles: true, clientX: 52, clientY: 603 }));
    expect(container.querySelector('[data-surukle-hayalet="true"]')).not.toBeInTheDocument();
    fireEvent(window, new MouseEvent('pointerup', { bubbles: true, clientX: 52, clientY: 603 }));
    fireEvent.click(blok);

    expect(eylemler.gorevTasi).not.toHaveBeenCalled();
    expect(eylemler.ogeAc).toHaveBeenCalledWith({ tur: 'gorev', id: 'g1' });
  });

  it('harici tutamaçtan (Planlanacaklar) çizelgeye sürükleyince gorevTasi çağırır', () => {
    const eylemler = sahteEylemler();
    const veri = sahteVeri({
      gorevler: [ornekGorev({ id: 'g-havuz', baslik: 'Tez girişini yaz', gun: null, saat: null, sure: 90 })],
    });

    const { container } = haftaRender(veri, eylemler, 'g-havuz');

    const salSutun = container.querySelector('[data-gun="2026-12-15"]') as HTMLElement;
    sutunRectMock(salSutun, 200, 100, 1440);

    const tutamac = screen.getByRole('button', { name: 'Tut' });
    fireEvent(tutamac, new MouseEvent('pointerdown', { bubbles: true, clientX: 20, clientY: 100, button: 0 }));
    // 10:45 = 645 px
    fireEvent(window, new MouseEvent('pointermove', { bubbles: true, clientX: 250, clientY: 645 }));

    expect(container.querySelector('[data-surukle-hayalet="true"]')).toHaveTextContent('Tez girişini yaz');
    expect(document.querySelector('[data-surukle-etiket="true"]')).toHaveTextContent('Sal 10:45 – 12:15');

    fireEvent(window, new MouseEvent('pointerup', { bubbles: true, clientX: 250, clientY: 645 }));

    expect(eylemler.gorevTasi).toHaveBeenCalledWith(
      'g-havuz',
      { gun: '2026-12-15', saat: '10:45', sure: 90 },
      'Yarın · 10:45 – 12:15',
    );
  });

  it('hedef olmadan bırakınca "Görev eski yerinde kaldı" bildirir ve veri değişmez', () => {
    const eylemler = sahteEylemler();
    const veri = sahteVeri({ gorevler: [ornekGorev({ id: 'g1' })] });

    const { container } = haftaRender(veri, eylemler);

    const blok = container.querySelector('[data-gorev-id="g1"]') as HTMLElement;
    fireEvent(blok, new MouseEvent('pointerdown', { bubbles: true, clientX: 50, clientY: 600, button: 0 }));
    fireEvent(window, new MouseEvent('pointermove', { bubbles: true, clientX: 900, clientY: 20 }));
    fireEvent(window, new MouseEvent('pointerup', { bubbles: true, clientX: 900, clientY: 20 }));

    expect(eylemler.gorevTasi).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('Görev eski yerinde kaldı');
  });

  it('pointercancel ve Escape sürüklemeyi iptal eder, hiçbir şey değişmez', () => {
    const eylemler = sahteEylemler();
    const veri = sahteVeri({ gorevler: [ornekGorev({ id: 'g1' })] });

    const { container } = haftaRender(veri, eylemler);

    const salSutun = container.querySelector('[data-gun="2026-12-15"]') as HTMLElement;
    sutunRectMock(salSutun, 200, 100, 1440);
    const blok = container.querySelector('[data-gorev-id="g1"]') as HTMLElement;

    // pointercancel
    fireEvent(blok, new MouseEvent('pointerdown', { bubbles: true, clientX: 50, clientY: 600, button: 0 }));
    fireEvent(window, new MouseEvent('pointermove', { bubbles: true, clientX: 250, clientY: 700 }));
    expect(container.querySelector('[data-surukle-hayalet="true"]')).toBeInTheDocument();
    fireEvent(window, new Event('pointercancel'));
    expect(container.querySelector('[data-surukle-hayalet="true"]')).not.toBeInTheDocument();
    expect(eylemler.gorevTasi).not.toHaveBeenCalled();

    // Escape
    fireEvent(blok, new MouseEvent('pointerdown', { bubbles: true, clientX: 50, clientY: 600, button: 0 }));
    fireEvent(window, new MouseEvent('pointermove', { bubbles: true, clientX: 250, clientY: 700 }));
    expect(container.querySelector('[data-surukle-hayalet="true"]')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(container.querySelector('[data-surukle-hayalet="true"]')).not.toBeInTheDocument();
    expect(eylemler.gorevTasi).not.toHaveBeenCalled();
  });

  it('çakışan saate bırakınca CakismaPenceresi açar ve gorevTasi hemen çağrılmaz', () => {
    const eylemler = sahteEylemler();
    const veri = sahteVeri({
      etkinlikler: [
        {
          id: 'e1',
          tekrar_gunu: '2026-12-15',
          baslik: 'Dünya Tarihi',
          aciklama: '',
          tarih: '2026-12-15',
          baslangic: '10:00',
          bitis: '11:30',
          tekrar: null,
          son: null,
          istisna: [],
          proje: null,
          yazan: 'kullanici',
          oneri: false,
        },
      ],
      gorevler: [ornekGorev({ id: 'g1', baslik: 'Makale oku', gun: '2026-12-14', saat: '14:00', sure: 60 })],
    });

    const { container } = haftaRender(veri, eylemler);

    const salSutun = container.querySelector('[data-gun="2026-12-15"]') as HTMLElement;
    sutunRectMock(salSutun, 200, 100, 1440);
    const blok = container.querySelector('[data-gorev-id="g1"]') as HTMLElement;
    sutunRectMock(blok, 50, 100, 60);

    fireEvent(blok, new MouseEvent('pointerdown', { bubbles: true, clientX: 60, clientY: 0, button: 0 }));
    // 10:30 = 630 px -> Dünya Tarihi (10:00–11:30) ile çakışır
    fireEvent(window, new MouseEvent('pointermove', { bubbles: true, clientX: 250, clientY: 630 }));

    expect(container.querySelector('[data-surukle-hayalet="true"]')).toHaveAttribute('data-cakisma', 'true');
    expect(document.querySelector('[data-surukle-etiket="true"]')).toHaveTextContent('Çakışıyor · Sal 10:30 – 11:30');

    fireEvent(window, new MouseEvent('pointerup', { bubbles: true, clientX: 250, clientY: 630 }));

    expect(eylemler.gorevTasi).not.toHaveBeenCalled();
    expect(screen.getByText('Saatler çakışıyor')).toBeInTheDocument();
    expect(screen.getByText('Makale oku ile Dünya Tarihi aynı saate denk geliyor.')).toBeInTheDocument();
  });

  it('alt kenar tutamacından sürükleyince gorevTasi yeni süreyle çağrılır', () => {
    const eylemler = sahteEylemler();
    const veri = sahteVeri({
      gorevler: [ornekGorev({ id: 'g-sure', baslik: 'Not çıkar', gun: '2026-12-14', saat: '10:00', sure: 60 })],
    });

    const { container } = haftaRender(veri, eylemler);

    const pztSutun = container.querySelector('[data-gun="2026-12-14"]') as HTMLElement;
    sutunRectMock(pztSutun, 0, 100, 1440);

    const tutamac = container.querySelector('[data-tutamac="sure"]') as HTMLElement;
    fireEvent(tutamac, new MouseEvent('pointerdown', { bubbles: true, clientX: 50, clientY: 660, button: 0 }));
    // +30 px = +30 dk => 90 dk
    fireEvent(window, new MouseEvent('pointermove', { bubbles: true, clientX: 50, clientY: 690 }));
    fireEvent(window, new MouseEvent('pointerup', { bubbles: true, clientX: 50, clientY: 690 }));

    expect(eylemler.gorevTasi).toHaveBeenCalledWith(
      'g-sure',
      { gun: '2026-12-14', saat: '10:00', sure: 90 },
      'Bugün · 10:00 – 11:30',
    );
  });
});

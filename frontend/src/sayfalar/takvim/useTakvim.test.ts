import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiHatasi,
  CALISMA_OLAYI,
  type Proje,
  type TakvimAyarlari,
  type TakvimBugun,
  type TakvimGorevi,
  type TakvimGorunumu,
} from '../../api';
import { gunFarki } from './tarih';
import {
  araligiBol,
  takvimAraligi,
  takvimGorunumleriniBirlestir,
  useTakvim,
} from './useTakvim';

const apiMock = vi.hoisted(() => ({
  takvimiGetir: vi.fn(),
  takvimBugunuGetir: vi.fn(),
  takvimAyarlariniGetir: vi.fn(),
  projeleriGetir: vi.fn(),
  gorevGuncelle: vi.fn(),
  hedefGuncelle: vi.fn(),
  calismaBaslat: vi.fn(),
  onerileriOnayla: vi.fn(),
  onerileriReddet: vi.fn(),
  calismaDegistiBildir: vi.fn(),
}));

vi.mock('../../api', async (orijinal) => {
  const gercek = await orijinal<typeof import('../../api')>();
  return {
    ...gercek,
    takvimiGetir: apiMock.takvimiGetir,
    takvimBugunuGetir: apiMock.takvimBugunuGetir,
    takvimAyarlariniGetir: apiMock.takvimAyarlariniGetir,
    projeleriGetir: apiMock.projeleriGetir,
    gorevGuncelle: apiMock.gorevGuncelle,
    hedefGuncelle: apiMock.hedefGuncelle,
    calismaBaslat: apiMock.calismaBaslat,
    onerileriOnayla: apiMock.onerileriOnayla,
    onerileriReddet: apiMock.onerileriReddet,
    calismaDegistiBildir: apiMock.calismaDegistiBildir,
  };
});

const ORNEK_GOREV: TakvimGorevi = {
  id: '0f1e2d',
  baslik: 'Mohaç bölümünü oku',
  aciklama: '',
  adimlar: [],
  durum: 'acik',
  gun: '2026-12-16',
  saat: '14:00',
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
};

function ornekGorunum(baslangic = '2026-12-14', bitis = '2026-12-20'): TakvimGorunumu {
  return {
    baslangic,
    bitis,
    bugun: '2026-12-16',
    etkinlikler: [],
    gorevler: [ORNEK_GOREV],
    hedefler: [],
    kendiliginden: [],
    gunler: [{ gun: '2026-12-16', tekrar_karti: 12, planlanan_dk: 90, calisilan_dk: 0 }],
    oneri_sayisi: 1,
    uyarilar: [],
  };
}

const ORNEK_BUGUN: TakvimBugun = {
  bugun: '2026-12-16',
  etkinlikler: [],
  gorevler: [ORNEK_GOREV],
  hedefler: [],
  kendiliginden: [],
  gun: { gun: '2026-12-16', tekrar_karti: 12, planlanan_dk: 90, calisilan_dk: 0 },
  aktif_oturum: null,
  davetler: [],
};

const ORNEK_AYARLAR: TakvimAyarlari = {
  gunluk_sinir_dk: 300,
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
    olusturuldu: 1700000000,
    guncellendi: 1700000000,
  },
];

describe('takvimAraligi ve araligiBol', () => {
  it('görünümlere göre doğru tarih aralığını hesaplar', () => {
    expect(takvimAraligi('hafta', '2026-12-16', '2026-12-16')).toEqual({
      baslangic: '2026-12-14',
      bitis: '2026-12-20',
    });

    const ay = takvimAraligi('ay', '2026-12-16', '2026-12-16');
    expect(gunFarki(ay.baslangic, ay.bitis)).toBe(41);

    expect(takvimAraligi('gorevler', '2026-12-16', '2026-12-16')).toEqual({
      baslangic: '2026-11-16',
      bitis: '2027-02-14',
    });

    expect(takvimAraligi('hedefler', '2026-12-16', '2026-12-16')).toEqual({
      baslangic: '2026-10-17',
      bitis: '2027-03-16',
    });
  });

  it('62 gün sınırını aşan aralıkları en çok 60 günlük ardışık parçalara böler', () => {
    const gorevParcalari = araligiBol('2026-11-16', '2027-02-14');
    expect(gorevParcalari.length).toBe(2);
    for (const p of gorevParcalari) {
      expect(gunFarki(p.baslangic, p.bitis) + 1).toBeLessThanOrEqual(62);
    }
    expect(gorevParcalari[0].baslangic).toBe('2026-11-16');
    expect(gorevParcalari[gorevParcalari.length - 1].bitis).toBe('2027-02-14');

    const hedefParcalari = araligiBol('2026-10-17', '2027-03-16');
    expect(hedefParcalari.length).toBe(3);
    for (const p of hedefParcalari) {
      expect(gunFarki(p.baslangic, p.bitis) + 1).toBeLessThanOrEqual(62);
    }
  });

  it('bölünmüş yanıtları tekilleştirerek birleştirir', () => {
    const a = ornekGorunum('2026-11-16', '2027-01-14');
    const b = ornekGorunum('2027-01-15', '2027-02-14');
    b.gunler = [{ gun: '2027-01-20', tekrar_karti: 5, planlanan_dk: 30, calisilan_dk: 0 }];
    b.oneri_sayisi = 3;

    const birlesik = takvimGorunumleriniBirlestir([a, b]);
    expect(birlesik.baslangic).toBe('2026-11-16');
    expect(birlesik.bitis).toBe('2027-02-14');
    expect(birlesik.gorevler).toHaveLength(1);
    expect(birlesik.gunler.map((g) => g.gun)).toEqual(['2026-12-16', '2027-01-20']);
    expect(birlesik.oneri_sayisi).toBe(3);
  });
});

describe('useTakvim', () => {
  beforeEach(() => {
    Object.values(apiMock).forEach((fn) => fn.mockReset());
    apiMock.takvimiGetir.mockImplementation((bas: string, bit: string) =>
      Promise.resolve(ornekGorunum(bas, bit)),
    );
    apiMock.takvimBugunuGetir.mockResolvedValue(ORNEK_BUGUN);
    apiMock.takvimAyarlariniGetir.mockResolvedValue(ORNEK_AYARLAR);
    apiMock.projeleriGetir.mockResolvedValue(ORNEK_PROJELER);
    apiMock.gorevGuncelle.mockResolvedValue({ ...ORNEK_GOREV, durum: 'tamam' });
    apiMock.hedefGuncelle.mockResolvedValue({});
    apiMock.calismaBaslat.mockResolvedValue({
      id: 1,
      baslangic: 1700000000,
      bitis: null,
      gorev_id: '0f1e2d',
      proje_id: 'osmanli-tarihi-2',
      gorev_basligi: 'Mohaç bölümünü oku',
    });
    apiMock.onerileriOnayla.mockResolvedValue(undefined);
    apiMock.onerileriReddet.mockResolvedValue(undefined);
  });

  it('hafta görünümünde haftalık aralığı, ayarları ve projeleri yükler', async () => {
    const { result } = renderHook(() =>
      useTakvim({
        gorunum: 'hafta',
        tarih: '2026-12-16',
        onOgeAc: vi.fn(),
        onYeniOge: vi.fn(),
        onTarihSec: vi.fn(),
      }),
    );

    await waitFor(() => {
      expect(result.current.yukleniyor).toBe(false);
    });

    expect(apiMock.takvimiGetir).toHaveBeenCalledWith(
      '2026-12-14',
      '2026-12-20',
      expect.any(AbortSignal),
    );
    expect(result.current.veri?.gorevler).toHaveLength(1);
    expect(result.current.ayarlar.gunluk_sinir_dk).toBe(300);
    expect(result.current.projeler).toEqual(ORNEK_PROJELER);
  });

  it('bugün görünümünde takvimBugunuGetir çağırır', async () => {
    const { result } = renderHook(() =>
      useTakvim({
        gorunum: 'bugun',
        tarih: '2026-12-16',
        onOgeAc: vi.fn(),
        onYeniOge: vi.fn(),
        onTarihSec: vi.fn(),
      }),
    );

    await waitFor(() => {
      expect(result.current.yukleniyor).toBe(false);
    });

    expect(apiMock.takvimBugunuGetir).toHaveBeenCalledWith(expect.any(AbortSignal));
    expect(result.current.bugunVeri?.bugun).toBe('2026-12-16');
  });

  it('gorevler görünümünde 62 gün sınırını aşan aralığı iki isteğe böler', async () => {
    const { result } = renderHook(() =>
      useTakvim({
        gorunum: 'gorevler',
        tarih: '2026-12-16',
        onOgeAc: vi.fn(),
        onYeniOge: vi.fn(),
        onTarihSec: vi.fn(),
      }),
    );

    await waitFor(() => {
      expect(result.current.yukleniyor).toBe(false);
    });

    expect(apiMock.takvimiGetir).toHaveBeenCalledTimes(2);
    for (const [bas, bit] of apiMock.takvimiGetir.mock.calls) {
      expect(gunFarki(bas as string, bit as string) + 1).toBeLessThanOrEqual(62);
    }
  });

  it('gorevTamamla iyimser güncelleme yapar ve hata olunca geri alır', async () => {
    let reddet!: (err: unknown) => void;
    apiMock.gorevGuncelle.mockReturnValue(
      new Promise((_, reject) => {
        reddet = reject;
      }),
    );

    const { result } = renderHook(() =>
      useTakvim({
        gorunum: 'hafta',
        tarih: '2026-12-16',
        onOgeAc: vi.fn(),
        onYeniOge: vi.fn(),
        onTarihSec: vi.fn(),
      }),
    );

    await waitFor(() => {
      expect(result.current.veri).not.toBeNull();
    });

    let islem!: Promise<void>;
    act(() => {
      islem = result.current.eylemler.gorevTamamla('0f1e2d', true);
    });

    // İyimser güncelleme anında görünür.
    expect(result.current.veri?.gorevler[0].durum).toBe('tamam');

    await act(async () => {
      reddet(new ApiHatasi(500, 'sunucu_hatasi', 'Sunucu hatası'));
      await islem;
    });

    // Hata sonrası eski durum geri gelir ve bildirim gösterilir.
    expect(result.current.veri?.gorevler[0].durum).toBe('acik');
    expect(result.current.bildirim).toBe('Sunucu hatası');
  });

  it('calismaBaslat sonrası calismaDegistiBildir çağırır ve CALISMA_OLAYI ile yeniler', async () => {
    const { result } = renderHook(() =>
      useTakvim({
        gorunum: 'hafta',
        tarih: '2026-12-16',
        onOgeAc: vi.fn(),
        onYeniOge: vi.fn(),
        onTarihSec: vi.fn(),
      }),
    );

    await waitFor(() => {
      expect(result.current.yukleniyor).toBe(false);
    });

    const oncekiCagri = apiMock.takvimiGetir.mock.calls.length;

    await act(async () => {
      await result.current.eylemler.calismaBaslat('0f1e2d');
    });

    expect(apiMock.calismaBaslat).toHaveBeenCalledWith({ gorev_id: '0f1e2d' });
    expect(apiMock.calismaDegistiBildir).toHaveBeenCalledTimes(1);
    expect(apiMock.takvimiGetir.mock.calls.length).toBeGreaterThan(oncekiCagri);

    const olayOncesi = apiMock.takvimiGetir.mock.calls.length;
    await act(async () => {
      window.dispatchEvent(new Event(CALISMA_OLAYI));
    });
    await waitFor(() => {
      expect(apiMock.takvimiGetir.mock.calls.length).toBeGreaterThan(olayOncesi);
    });
  });

  it('visibilitychange görünür olunca veriyi yeniler', async () => {
    const { result } = renderHook(() =>
      useTakvim({
        gorunum: 'hafta',
        tarih: '2026-12-16',
        onOgeAc: vi.fn(),
        onYeniOge: vi.fn(),
        onTarihSec: vi.fn(),
      }),
    );

    await waitFor(() => {
      expect(result.current.yukleniyor).toBe(false);
    });

    const onceki = apiMock.takvimiGetir.mock.calls.length;
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await waitFor(() => {
      expect(apiMock.takvimiGetir.mock.calls.length).toBeGreaterThan(onceki);
    });
  });
});

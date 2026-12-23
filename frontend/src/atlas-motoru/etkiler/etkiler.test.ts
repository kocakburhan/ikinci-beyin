import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import type { Map as Harita } from 'maplibre-gl';
import type { AtlasKaydi, AtlasTarih, SinirVerisiDizini } from '../../api/atlas';
import type { MotorSecenekleri } from '../arayuz';
import type { Sahne } from '../veri';
import {
  SULUBOYA_SURE_MS,
  suluboyaDurumu,
  suluboyaKur,
  tuvalOlcegi,
} from './suluboya';
import {
  ATLAS_ESIGI,
  KURE_ESIGI,
  hedefZoom,
  kureEsikleri,
  kureKur,
  kureOlcegiMi,
  kureOlcegiZoomMu,
  kureZoom,
  ACILIS_UCUS_SURESI,
  projeksiyonBelirtimi,
  projeksiyonOrani,
  ucusPlani,
} from './kure';
import {
  buyukDaireYayi,
  duraklariCikar,
  guzergahOrnekle,
  izKur,
} from './iz';
import {
  MERCEK_MAX_YARICAP,
  MERCEK_MIN_YARICAP,
  mercekKonumu,
  mercekMaskesi,
  mercekYaricapi,
  mercekYili,
  yilBicimle,
} from './mercek';

const bosDizin: SinirVerisiDizini = {
  surum: '1',
  atif: '',
  siyasi: '',
  etiketler: '',
  glifler: '',
  zemin: { kara: '', kabartma: '', sehirler: '' },
};

function ornekSecenek(ek: Partial<MotorSecenekleri> = {}): MotorSecenekleri {
  return {
    kap: document.createElement('div'),
    dizin: bosDizin,
    tema: 'acik',
    kip: 'tam',
    azaltilmisHareket: false,
    baslangic: { yil: 1141, kadraj: { merkez: [36, 58], yakinlik: 4.8 } },
    ...ek,
  };
}

function ornekSahne(ek: Partial<Sahne> = {}): Sahne {
  return {
    dizin: bosDizin,
    yil: 1141,
    tema: 'acik',
    katman: {
      siyasi: true,
      kabartma: true,
      sehirler: true,
      baglantilar: true,
      guzergahlar: true,
      olay: true,
      kisi: true,
      kurum: true,
      yer: true,
    },
    secim: { kayit: null, vurgulananDonem: null },
    kayitlar: [],
    ...ek,
  };
}

function tarih(baslangic: number, bitis = baslangic): AtlasTarih {
  return { baslangic, bitis, edtf: String(baslangic), gosterim: String(baslangic), yaklasik: false, belirsiz: false, ozgun: null };
}

function kayit(id: string, ek: Partial<AtlasKaydi> = {}): AtlasKaydi {
  return {
    id,
    tip: 'olay',
    baslik: id,
    ozet: '',
    yol: '',
    tarih: tarih(1141),
    koordinat: null,
    konumlar: [],
    guzergah: [],
    baglantilar: [],
    devletler: [],
    projeler: [],
    onem: 1,
    nufus: null,
    ...ek,
  };
}

function sahteHarita(zoomDegeri = 4.2) {
  const kaynaklar = new Map<string, { setData: ReturnType<typeof vi.fn> }>();
  const katmanlar = new Map<string, Record<string, unknown>>();
  let projeksiyon: unknown = { type: 'mercator' };
  return {
    harita: {
      on: vi.fn(),
      off: vi.fn(),
      once: vi.fn(),
      isStyleLoaded: vi.fn(() => true),
      getZoom: vi.fn(() => zoomDegeri),
      getCenter: vi.fn(() => ({ wrap: () => ({ toArray: () => [58, 36] }) })),
      getPitch: vi.fn(() => 0),
      getBearing: vi.fn(() => 0),
      getProjection: vi.fn(() => projeksiyon),
      setProjection: vi.fn((p: unknown) => {
        projeksiyon = p;
      }),
      jumpTo: vi.fn(),
      flyTo: vi.fn(),
      addSource: vi.fn((id: string) => {
        kaynaklar.set(id, { setData: vi.fn() });
      }),
      getSource: vi.fn((id: string) => kaynaklar.get(id)),
      removeSource: vi.fn((id: string) => {
        kaynaklar.delete(id);
      }),
      addLayer: vi.fn((katman: { id: string }) => {
        katmanlar.set(katman.id, katman);
      }),
      getLayer: vi.fn((id: string) => katmanlar.get(id)),
      removeLayer: vi.fn((id: string) => {
        katmanlar.delete(id);
      }),
    } as unknown as Harita,
    kaynaklar,
    katmanlar,
  };
}

describe('Suluboya sınır geçişi ve hayalet çizgiler', () => {
  let rafId = 0;
  const bekleyenKareler = new Map<number, FrameRequestCallback>();

  beforeEach(() => {
    rafId = 0;
    bekleyenKareler.clear();
    vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((cb) => {
      const id = ++rafId;
      bekleyenKareler.set(id, cb);
      return id;
    });
    vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation((id) => {
      bekleyenKareler.delete(id);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('süre 600-900 ms aralığında ve maske/hayalet eğrileri uçlarda sıfırlanır', () => {
    expect(SULUBOYA_SURE_MS).toBeGreaterThanOrEqual(600);
    expect(SULUBOYA_SURE_MS).toBeLessThanOrEqual(900);

    const bas = suluboyaDurumu(0);
    expect(bas).toEqual({ t: 0, yikama: 0, hayalet: 0, bitti: false });

    const orta = suluboyaDurumu(SULUBOYA_SURE_MS * 0.45);
    expect(orta.yikama).toBeGreaterThan(0.4);
    expect(orta.yikama).toBeLessThan(1);
    expect(orta.hayalet).toBeGreaterThan(0.5);
    expect(orta.bitti).toBe(false);

    const son = suluboyaDurumu(SULUBOYA_SURE_MS);
    expect(son).toEqual({ t: 1, yikama: 1, hayalet: 0, bitti: true });

    const tasma = suluboyaDurumu(SULUBOYA_SURE_MS * 2);
    expect(tasma.bitti).toBe(true);
    expect(tasma.hayalet).toBe(0);
  });

  it('büyük tuvallerde çözünürlüğü orantılı sınırlar', () => {
    expect(tuvalOlcegi(800, 600, 1280)).toEqual({ genislik: 800, yukseklik: 600 });
    expect(tuvalOlcegi(2560, 1280, 1280)).toEqual({ genislik: 1280, yukseklik: 640 });
  });

  it('azaltılmış harekette anında biter ve kare döngüsü başlatmaz', async () => {
    const etki = suluboyaKur(ornekSecenek({ azaltilmisHareket: true }), () => ornekSahne());
    const onceki = document.createElement('canvas');
    onceki.width = 400;
    onceki.height = 300;
    const ac = new AbortController();

    await etki.suluboya({ onceki, eskiYil: 1100, yeniYil: 1141, sinyal: ac.signal });
    expect(bekleyenKareler.size).toBe(0);
    etki.yokEt();
  });

  it('sinyal iptalinde kare döngüsünü durdurup hemen çözülür', async () => {
    const etki = suluboyaKur(ornekSecenek({ azaltilmisHareket: false }), () => ornekSahne());
    const onceki = document.createElement('canvas');
    onceki.width = 400;
    onceki.height = 300;
    const ac = new AbortController();

    let cozuldu = false;
    const p = etki.suluboya({ onceki, eskiYil: 1100, yeniYil: 1141, sinyal: ac.signal }).then(() => {
      cozuldu = true;
    });

    expect(bekleyenKareler.size).toBe(1);
    ac.abort();
    await p;
    expect(cozuldu).toBe(true);
    expect(bekleyenKareler.size).toBe(0);
    etki.yokEt();
  });
});

describe('Küre ↔ atlas geçişi', () => {
  it('dünya ölçeği eşiğini ve projeksiyon oranını doğru hesaplar', () => {
    expect(kureOlcegiMi(2)).toBe(true);
    expect(kureOlcegiMi(KURE_ESIGI)).toBe(true);
    expect(kureOlcegiMi(2.51)).toBe(false);

    expect(projeksiyonOrani(2)).toBe(1);
    expect(projeksiyonOrani(KURE_ESIGI)).toBe(1);
    expect(projeksiyonOrani(ATLAS_ESIGI)).toBe(0);
    expect(projeksiyonOrani(6)).toBe(0);
    expect(projeksiyonOrani((KURE_ESIGI + ATLAS_ESIGI) / 2)).toBeCloseTo(0.5);
  });

  it('azaltılmış harekette ayrık, normal kipte interpolasyonlu projeksiyon üretir', () => {
    expect(projeksiyonBelirtimi(true, 2.2)).toEqual({ type: 'globe' });
    expect(projeksiyonBelirtimi(true, 5.0)).toEqual({ type: 'mercator' });

    const normal = projeksiyonBelirtimi(false, 4.0);
    expect(Array.isArray(normal.type)).toBe(true);
    expect((normal.type as unknown[])[0]).toBe('interpolate');
  });

  it('dünya ↔ bölge uçuşunu algılar ve azaltılmış harekette anlık geçiş seçer', () => {
    const kuredenBolgeye = ucusPlani(2.2, { merkez: [37, 60], yakinlik: 5 }, false);
    expect(kuredenBolgeye.anlik).toBe(false);
    expect(kuredenBolgeye.gecisVar).toBe(true);
    expect(kuredenBolgeye.hedefProjeksiyon).toBe('mercator');

    const bolgedenKureye = ucusPlani(5, { merkez: [20, 40], yakinlik: 2.1 }, false);
    expect(bolgedenKureye.gecisVar).toBe(true);
    expect(bolgedenKureye.hedefProjeksiyon).toBe('globe');

    const dura = ucusPlani(2.2, { merkez: [37, 60], yakinlik: 5 }, true);
    expect(dura.anlik).toBe(true);
    expect(dura.sureMs).toBe(0);
  });

  it('kadrajaGit normal kipte flyTo, azaltılmış harekette jumpTo çağırır', () => {
    const s1 = sahteHarita(0.3);
    const k1 = kureKur(s1.harita, ornekSecenek({ azaltilmisHareket: false }));
    k1.kadrajaGit({ merkez: [37, 60], yakinlik: 5 });
    expect(s1.harita.setProjection).toHaveBeenCalled();
    expect(s1.harita.flyTo).toHaveBeenCalledOnce();
    k1.yokEt();

    const s2 = sahteHarita(4.5);
    const k2 = kureKur(s2.harita, ornekSecenek({ azaltilmisHareket: true }));
    k2.kadrajaGit({ merkez: [20, 30], yakinlik: 2.1 });
    expect(s2.harita.setProjection).toHaveBeenCalledWith({ type: 'globe' });
    expect(s2.harita.jumpTo).toHaveBeenCalledOnce();
    expect(s2.harita.flyTo).not.toHaveBeenCalled();
    k2.yokEt();
  });

  it('küre zoomunu ekran boyutuna göre hesaplar ve projeksiyon eşiklerini hizalar', () => {
    expect(kureZoom(0, 0)).toBe(0);
    const zTel = kureZoom(390, 844, 36);
    const zMasa = kureZoom(1280, 800, 36);
    const zGenis = kureZoom(2560, 1600, 36);
    expect(zTel).toBeGreaterThan(0.5);
    expect(zMasa).toBeGreaterThan(zTel);
    expect(zGenis).toBeCloseTo(zMasa + 1, 2);

    // Geniş ekranda küre hedef zoom'u küre eşiğinde kalır, bölge ölçeği (4.8 -> z=4.2) düz atlas olur.
    const esik = kureEsikleri(2560, 1600, 36);
    expect(hedefZoom(2.0, 2560, 1600, 36)).toBeCloseTo(zGenis, 4);
    expect(hedefZoom(KURE_ESIGI, 2560, 1600, 36)).toBeLessThanOrEqual(esik.kure + 1e-6);
    expect(esik.atlas).toBeLessThan(4.2);
    expect(hedefZoom(4.8, 2560, 1600, 36)).toBeCloseTo(4.2, 4);
    expect(kureOlcegiZoomMu(zGenis, 2560, 1600, 36)).toBe(true);
    expect(kureOlcegiZoomMu(4.2, 2560, 1600, 36)).toBe(false);
  });

  it('pencere boyutu değişince küre modunda zoomu günceller, düz atlasta dokunmaz', () => {
    const dinleyiciler = new Map<string, () => void>();
    const olcu = { w: 1280, h: 800 };
    const kap = {
      get clientWidth() {
        return olcu.w;
      },
      get clientHeight() {
        return olcu.h;
      },
    } as unknown as HTMLElement;
    const s = sahteHarita(2.05);
    (s.harita as unknown as { getContainer: () => HTMLElement }).getContainer = () => kap;
    (s.harita.on as ReturnType<typeof vi.fn>).mockImplementation((olay: string, fn: () => void) => {
      dinleyiciler.set(olay, fn);
    });
    const k = kureKur(s.harita, ornekSecenek({ kap, baslangic: { yil: 1141, kadraj: { merkez: [36, 58], yakinlik: 2 } } }));

    olcu.w = 2560;
    olcu.h = 1600;
    dinleyiciler.get('resize')?.();
    expect(s.harita.jumpTo).toHaveBeenCalledWith({
      zoom: expect.closeTo(kureZoom(2560, 1600, 36), 2),
    });

    (s.harita.jumpTo as ReturnType<typeof vi.fn>).mockClear();
    k.kadrajaGit({ merkez: [36, 58], yakinlik: 5 }, { ucus: false });
    (s.harita.jumpTo as ReturnType<typeof vi.fn>).mockClear();
    olcu.w = 1440;
    olcu.h = 900;
    dinleyiciler.get('resize')?.();
    expect(s.harita.jumpTo).not.toHaveBeenCalled();
    k.yokEt();
  });
});

describe('Açılışta küreden yakınlaşma', () => {
  function dinleyen(zoomDegeri = 4.2) {
    const dinleyiciler = new Map<string, (e?: unknown) => void>();
    const s = sahteHarita(zoomDegeri);
    const kap = { clientWidth: 1280, clientHeight: 800 } as unknown as HTMLElement;
    (s.harita as unknown as { getContainer: () => HTMLElement }).getContainer = () => kap;
    for (const ad of ['on', 'once'] as const)
      (s.harita[ad] as ReturnType<typeof vi.fn>).mockImplementation((olay: string, fn: (e?: unknown) => void) => {
        dinleyiciler.set(olay, fn);
      });
    return { s, kap, dinleyiciler };
  }

  it('stil kaynakları inmeden de küre projeksiyonunu uygular', () => {
    const { s, dinleyiciler } = dinleyen(1);
    (s.harita.isStyleLoaded as ReturnType<typeof vi.fn>).mockReturnValue(false);
    const k = kureKur(s.harita, ornekSecenek());
    dinleyiciler.get('load')?.();
    expect(s.harita.setProjection).toHaveBeenCalled();
    expect(JSON.stringify(s.harita.getProjection())).toContain('globe');
    k.yokEt();
  });

  it('önce uzak küreye atlar, harita yüklenince hedefe uzun bir uçuş yapar', () => {
    vi.useFakeTimers();
    try {
      const { s, dinleyiciler } = dinleyen();
      const k = kureKur(s.harita, ornekSecenek());
      k.kadrajaGit({ merkez: [40, 60], yakinlik: 5 }, { acilis: true });
      expect(s.harita.jumpTo).toHaveBeenCalledWith(
        expect.objectContaining({ center: [60, 40], zoom: expect.closeTo(kureZoom(1280, 800, 40), 2) }),
      );
      expect(s.harita.flyTo).not.toHaveBeenCalled();
      dinleyiciler.get('idle')?.();
      // Harita hemen yüklense de küre bir an görünür.
      expect(s.harita.flyTo).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1000);
      expect(s.harita.flyTo).toHaveBeenCalledOnce();
      expect(s.harita.flyTo).toHaveBeenCalledWith(
        expect.objectContaining({ center: [60, 40], zoom: 4.5, duration: ACILIS_UCUS_SURESI }),
      );
      // Zamanlayıcı ikinci bir uçuş başlatmaz.
      vi.advanceTimersByTime(5000);
      expect(s.harita.flyTo).toHaveBeenCalledOnce();
      k.yokEt();
    } finally {
      vi.useRealTimers();
    }
  });

  it('harita yavaş yüklenirse en geç birkaç saniyede uçar; kullanıcı oynatırsa uçmaz', () => {
    vi.useFakeTimers();
    try {
      const a = dinleyen();
      const k1 = kureKur(a.s.harita, ornekSecenek());
      k1.kadrajaGit({ merkez: [40, 60], yakinlik: 5 }, { acilis: true });
      vi.advanceTimersByTime(3000);
      expect(a.s.harita.flyTo).toHaveBeenCalledOnce();
      k1.yokEt();

      const b = dinleyen();
      const k2 = kureKur(b.s.harita, ornekSecenek());
      k2.kadrajaGit({ merkez: [40, 60], yakinlik: 5 }, { acilis: true });
      b.dinleyiciler.get('movestart')?.({ originalEvent: new Event('wheel') });
      vi.advanceTimersByTime(3000);
      b.dinleyiciler.get('idle')?.();
      expect(b.s.harita.flyTo).not.toHaveBeenCalled();
      k2.yokEt();
    } finally {
      vi.useRealTimers();
    }
  });

  it('azaltılmış harekette açılış doğrudan hedefe atlar', () => {
    const { s } = dinleyen();
    const k = kureKur(s.harita, ornekSecenek({ azaltilmisHareket: true }));
    k.kadrajaGit({ merkez: [40, 60], yakinlik: 5 }, { acilis: true });
    expect(s.harita.flyTo).not.toHaveBeenCalled();
    expect(s.harita.jumpTo).toHaveBeenCalledWith(expect.objectContaining({ center: [60, 40], zoom: 4.5 }));
    k.yokEt();
  });
});

describe('Belgeli güzergâhta ışıklı iz', () => {
  it('önce guzergah, yoksa konumlar sırasını çıkarır', () => {
    const k1 = kayit('sefer', {
      guzergah: [
        { sira: 2, ad: 'B', koordinat: [41, 29], tarih: tarih(1526), dayanak: [] },
        { sira: 1, ad: 'A', koordinat: [45, 19], tarih: tarih(1526), dayanak: [] },
      ],
      konumlar: [
        { sira: 1, ad: 'K1', yer: null, koordinat: [10, 10], tarih: tarih(1526), tur: 'diger', kesinlik: 'kesin', yaricap_km: null, dayanak: [] },
        { sira: 2, ad: 'K2', yer: null, koordinat: [20, 20], tarih: tarih(1526), tur: 'diger', kesinlik: 'kesin', yaricap_km: null, dayanak: [] },
      ],
    });
    expect(duraklariCikar(k1)).toEqual([
      [45, 19],
      [41, 29],
    ]);

    const k2 = kayit('kisi', {
      konumlar: [
        { sira: 2, ad: 'Tirmiz', yer: null, koordinat: [37.2, 67.3], tarih: tarih(1142), tur: 'siginma', kesinlik: 'kesin', yaricap_km: null, dayanak: [] },
        { sira: 1, ad: 'Merv', yer: null, koordinat: [37.6, 61.8], tarih: tarih(1141), tur: 'ikamet', kesinlik: 'kesin', yaricap_km: null, dayanak: [] },
      ],
    });
    expect(duraklariCikar(k2)).toEqual([
      [37.6, 61.8],
      [37.2, 67.3],
    ]);
  });

  it('büyük daire yayı uçları korur ve kuzey yarımkürede kuzeye doğru kavislenir', () => {
    const yay = buyukDaireYayi([45, 0], [45, 90], 16);
    expect(yay[0][0]).toBeCloseTo(0, 4);
    expect(yay[0][1]).toBeCloseTo(45, 4);
    expect(yay.at(-1)![0]).toBeCloseTo(90, 4);
    expect(yay.at(-1)![1]).toBeCloseTo(45, 4);
    const orta = yay[8];
    expect(orta[0]).toBeCloseTo(45, 3);
    expect(orta[1]).toBeGreaterThan(52); // büyük daire yayı 45° enleminin kuzeyinden geçer

    const ayni = buyukDaireYayi([37, 60], [37, 60]);
    expect(ayni.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
  });

  it('ilerleme değerine göre konumu ve izi doğru örnekler', () => {
    const duraklar: [number, number][] = [
      [0, 0],
      [0, 30],
      [0, 60],
    ];
    const bas = guzergahOrnekle(duraklar, 0)!;
    expect(bas.uc[0]).toBeCloseTo(0, 4);
    expect(bas.uc[1]).toBeCloseTo(0, 4);

    const orta = guzergahOrnekle(duraklar, 0.5)!;
    expect(orta.uc[0]).toBeCloseTo(30, 3);
    expect(orta.uc[1]).toBeCloseTo(0, 3);

    const son = guzergahOrnekle(duraklar, 1)!;
    expect(son.uc[0]).toBeCloseTo(60, 4);
    expect(son.izYolu).toEqual(son.tamYol);
  });

  it('azaltılmış harekette sabit çizgi kurar, null çağrısında katmanları temizler', () => {
    const sefer = kayit('sefer', {
      guzergah: [
        { sira: 1, ad: 'Merv', koordinat: [37.6, 61.8], tarih: tarih(1141), dayanak: [] },
        { sira: 2, ad: 'Semerkant', koordinat: [39.6, 66.9], tarih: tarih(1141), dayanak: [] },
      ],
    });
    const { harita, katmanlar, kaynaklar } = sahteHarita();
    const iz = izKur(harita, ornekSecenek({ azaltilmisHareket: true }), () =>
      ornekSahne({ kayitlar: [sefer] }),
    );
    iz.izSur({ kayit: 'sefer', ilerleme: 0.6 });
    expect(katmanlar.has('atlas-iz-cizgi')).toBe(true);
    expect(katmanlar.has('atlas-iz-hale')).toBe(false);
    expect(katmanlar.has('atlas-iz-uc-hale')).toBe(false);

    iz.izSur(null);
    expect(katmanlar.size).toBe(0);
    expect(kaynaklar.size).toBe(0);
    iz.yokEt();
  });
});

describe('Zaman merceği', () => {
  it('ekran boyutuna göre yarıçapı sınırlar', () => {
    expect(mercekYaricapi(300, 500)).toBe(MERCEK_MIN_YARICAP);
    expect(mercekYaricapi(1200, 900)).toBe(MERCEK_MAX_YARICAP);
    expect(mercekYaricapi(600, 500)).toBe(110);
  });

  it('hedef yılı ve astronomik MÖ biçimini doğru hesaplar', () => {
    expect(mercekYili(1141, 100)).toBe(1041);
    expect(mercekYili(50, 100)).toBe(-50);
    expect(yilBicimle(1141)).toBe('1141');
    expect(yilBicimle(1)).toBe('1');
    expect(yilBicimle(0)).toBe('MÖ 1');
    expect(yilBicimle(-1)).toBe('MÖ 2');
    expect(yilBicimle(-329)).toBe('MÖ 330');
  });

  it('konumu kap sınırlarına kıstırır ve yumuşak geçişli maske üretir', () => {
    expect(mercekKonumu([-20, 900], 800, 600)).toEqual([0, 600]);
    expect(mercekKonumu([240, 310], 800, 600)).toEqual([240, 310]);
    expect(mercekMaskesi(240, 310, 120)).toContain('radial-gradient(circle 120px at 240px 310px');
  });
});

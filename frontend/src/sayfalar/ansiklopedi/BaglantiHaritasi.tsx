import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { Link } from 'react-router';
import { Cip } from '../../bilesenler';
import {
  balonHaritasiCiz,
  ekranNoktasindakiBalonuBul,
  ekranNoktasindakiDugumuBul,
  ekrandanDunyaya,
  haritaTemasiOku,
  haritayiCiz,
  tipPastelRengi,
} from './haritaCizim';
import {
  MAX_OLCEK,
  MIN_OLCEK,
  baslangicAdimSayisi,
  enBoyOraninaGoreOlcekle,
  fizigiIsit,
  fizikAdimi,
  fizikDurumuOlustur,
  grafFizikAyarlari,
  hizliYerlestir,
  odagiGorunurAlanaKaydir,
  sigdirKamerasiHesapla,
  yerelAgHesapla,
  type FizikDurumu,
  type HaritaDugumu,
  type HaritaKamera,
  type HaritaSayfaOzeti,
  type KenarBosluklari,
} from './haritaFizigi';
import {
  balonYerlesimiHesapla,
  disBaglantiliMaddeleriBul,
  donemGruplariniHesapla,
  konuGruplariniHesapla,
  sigdirBalonKamerasiHesapla,
  type GrupBaglantisi,
  type KonumluBalon,
} from './haritaGruplama';
import type { WikiHaritaDonemi, WikiTipi } from './tipler';
import { WIKI_TIPLERI, WIKI_TIP_HARITASI, durumBilgisi, wikiYolundanAdrese } from './yardimcilar';
import './BaglantiHaritasi.css';

export interface BaglantiHaritasiOzellikleri {
  sayfalar: HaritaSayfaOzeti[];
  donemListesi?: WikiHaritaDonemi[];
  odak?: string;
  onOdak: (id: string | undefined) => void;
}

type OzelSuzgec = 'tumu' | 'kaynaksiz' | 'baglantisiz';
type AgKapsami = 'genel' | 'yerel';
type HaritaGorunumModu = 'gruplu' | 'tumu';
type AktifDuzey = 'donem' | 'konu' | 'madde' | 'tumu' | 'yerel';
type YerelDerinlik = 1 | 2 | 3;

interface SuruklemeDurumu {
  tur: 'pan' | 'dugum' | 'balon';
  pointerId: number;
  baslangicX: number;
  baslangicY: number;
  sonX: number;
  sonY: number;
  hareketEtti: boolean;
  dugumId?: string;
  balonId?: string;
}

interface CiftParmakDurumu {
  baslangicMesafe: number;
  baslangicOlcek: number;
  oncekiOrtaX: number;
  oncekiOrtaY: number;
}

function koyuTemaAktifMi(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.dataset.tema === 'koyu';
}

function hareketAzaltmaAktifMi(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function darEkranMi(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth <= 640;
}

function baslangicSahneBoyutu(): { genislik: number; yukseklik: number } {
  if (typeof window === 'undefined') {
    return { genislik: 800, yukseklik: 520 };
  }
  const pencereW = window.innerWidth || 800;
  const pencereH = window.innerHeight || 600;

  if (pencereW <= 640) {
    return {
      genislik: Math.max(260, pencereW - 24),
      yukseklik: Math.max(400, Math.min(640, Math.round(pencereH * 0.66))),
    };
  }

  return {
    genislik: Math.max(480, Math.min(1280, pencereW - 240)),
    yukseklik: Math.max(440, Math.min(780, Math.round(pencereH * 0.68))),
  };
}

function sahneBosluklariHesapla(
  genislik: number,
  yukseklik: number,
  onizlemeAcik: boolean,
  lejantAcik: boolean,
): KenarBosluklari {
  const mobil = genislik <= 640;
  if (mobil) {
    return {
      ust: 46,
      sol: 20,
      sag: onizlemeAcik ? 56 : 48,
      alt: onizlemeAcik ? Math.min(260, Math.round(yukseklik * 0.48)) : lejantAcik ? 72 : 30,
    };
  }

  return {
    ust: 44,
    sol: 30,
    sag: onizlemeAcik ? Math.min(352, Math.round(genislik * 0.36)) : 62,
    alt: lejantAcik ? 62 : 34,
  };
}

export function BaglantiHaritasi({
  sayfalar,
  donemListesi,
  odak,
  onOdak,
}: BaglantiHaritasiOzellikleri) {
  const kokRef = useRef<HTMLDivElement | null>(null);
  const sahneRef = useRef<HTMLDivElement | null>(null);
  const kanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [koyuMu, setKoyuMu] = useState<boolean>(() => koyuTemaAktifMi());
  const [hareketAzalt, setHareketAzalt] = useState<boolean>(() => hareketAzaltmaAktifMi());

  const [kapsam, setKapsam] = useState<AgKapsami>('genel');
  const [gorunumModu, setGorunumModu] = useState<HaritaGorunumModu>('gruplu');
  const [seciliDonemId, setSeciliDonemId] = useState<string | null>(null);
  const [seciliKonuId, setSeciliKonuId] = useState<string | null>(null);
  const [derinlik, setDerinlik] = useState<YerelDerinlik>(1);
  const [ozelSuzgec, setOzelSuzgec] = useState<OzelSuzgec>('tumu');
  const [kaynaksizVurgula, setKaynaksizVurgula] = useState(false);
  const [baglantisizVurgula, setBaglantisizVurgula] = useState(false);
  const [suzgecPaneliAcik, setSuzgecPaneliAcik] = useState(false);
  const [lejantAcik, setLejantAcik] = useState<boolean>(() => !darEkranMi());
  const [listeAcik, setListeAcik] = useState(false);

  const [uzerindekiId, setUzerindekiId] = useState<string | undefined>(undefined);
  const [uzerindekiBalonId, setUzerindekiBalonId] = useState<string | undefined>(undefined);
  const [surukleniyor, setSurukleniyor] = useState(false);
  const [boyut, setBoyut] = useState<{ genislik: number; yukseklik: number }>(() =>
    baslangicSahneBoyutu(),
  );

  const boyutRef = useRef(boyut);
  boyutRef.current = boyut;

  const tumFizikRef = useRef<FizikDurumu | null>(null);
  const konuFizikRef = useRef<FizikDurumu | null>(null);
  const aktifFizikRef = useRef<FizikDurumu | null>(null);
  const kameraRef = useRef<HaritaKamera>({ x: 0, y: 0, olcek: 1 });
  const otomatikSigdirAktifRef = useRef(true);
  const oncekiEnBoyOraniRef = useRef(boyut.genislik / Math.max(1, boyut.yukseklik));
  const rafRef = useRef<number | null>(null);
  const aktifIsaretcilerRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const suruklemeRef = useRef<SuruklemeDurumu | null>(null);
  const ciftParmakRef = useRef<CiftParmakDurumu | null>(null);

  const guvenliDonemListesi = useMemo(() => donemListesi ?? [], [donemListesi]);

  // Tüm sayfaların temel grafı (derece, bağlantısız, komşu önizlemesi, Yerel ağ ve Tümü için)
  const tumFizikDurumu = useMemo(() => {
    const enBoy = boyutRef.current.genislik / Math.max(1, boyutRef.current.yukseklik);
    const yeni = fizikDurumuOlustur(sayfalar, tumFizikRef.current, enBoy);
    if (yeni.dugumler.length > 1) {
      const ayarlar = grafFizikAyarlari(yeni.dugumler.length, enBoy);
      hizliYerlestir(yeni, baslangicAdimSayisi(yeni.dugumler.length, hareketAzalt), ayarlar);
      if (hareketAzalt) {
        yeni.durdu = true;
        yeni.sicaklik = 0;
      }
    }
    return yeni;
  }, [sayfalar, hareketAzalt]);

  useEffect(() => {
    tumFizikRef.current = tumFizikDurumu;
  }, [tumFizikDurumu]);

  // Odak gerçekten mevcut sayfalarda var mı?
  const gecerliOdakDugumu: HaritaDugumu | null = useMemo(() => {
    if (!odak) return null;
    const indeks = tumFizikDurumu.dugumIndeksi.get(odak);
    if (indeks === undefined) return null;
    return tumFizikDurumu.dugumler[indeks] ?? null;
  }, [tumFizikDurumu, odak]);

  // Odak yoksa yerel ağ otomatik genel ağa döner
  const etkinKapsam: AgKapsami = kapsam === 'yerel' && gecerliOdakDugumu ? 'yerel' : 'genel';

  // İstatistikler (özel süzme etiketleri için)
  const istatistikler = useMemo(() => {
    let kaynaksizSayisi = 0;
    let baglantisizSayisi = 0;
    const baglantisizIdler = new Set<string>();
    const mevcutTipler = new Set<WikiTipi>();

    for (const d of tumFizikDurumu.dugumler) {
      if (d.kaynaksiz) kaynaksizSayisi += 1;
      if (d.baglantisiz) {
        baglantisizSayisi += 1;
        baglantisizIdler.add(d.id);
      }
      mevcutTipler.add(d.sayfa.tip);
    }
    return { kaynaksizSayisi, baglantisizSayisi, baglantisizIdler, mevcutTipler };
  }, [tumFizikDurumu]);

  // Özel süzgece göre süzülmüş sayfalar (gruplu görünüm de bu kümeyle çalışır)
  const suzulenSayfalar = useMemo(() => {
    if (ozelSuzgec === 'tumu') return sayfalar;
    if (ozelSuzgec === 'kaynaksiz') {
      return sayfalar.filter((s) => s.kaynak_sayisi <= 0);
    }
    return sayfalar.filter((s) => istatistikler.baglantisizIdler.has(s.id));
  }, [sayfalar, ozelSuzgec, istatistikler.baglantisizIdler]);

  // Düzey 0: Dönem grupları
  const donemGrubu = useMemo(
    () => donemGruplariniHesapla(suzulenSayfalar, guvenliDonemListesi),
    [suzulenSayfalar, guvenliDonemListesi],
  );

  const seciliDonem = useMemo(() => {
    if (!seciliDonemId) return null;
    return donemGrubu.balonlar.find((b) => b.id === seciliDonemId) ?? null;
  }, [donemGrubu, seciliDonemId]);

  const donemSayfalari = useMemo(() => {
    if (!seciliDonem) return [] as HaritaSayfaOzeti[];
    const idSeti = new Set(seciliDonem.sayfaIdleri);
    return suzulenSayfalar.filter((s) => idSeti.has(s.id));
  }, [seciliDonem, suzulenSayfalar]);

  // Düzey 1: Seçili dönemin konu grupları
  const konuGrubu = useMemo(
    () => (seciliDonem ? konuGruplariniHesapla(donemSayfalari) : null),
    [seciliDonem, donemSayfalari],
  );

  const seciliKonu = useMemo(() => {
    if (!konuGrubu || !seciliKonuId) return null;
    return konuGrubu.balonlar.find((b) => b.id === seciliKonuId) ?? null;
  }, [konuGrubu, seciliKonuId]);

  const konuSayfalari = useMemo(() => {
    if (!seciliKonu) return [] as HaritaSayfaOzeti[];
    const idSeti = new Set(seciliKonu.sayfaIdleri);
    return donemSayfalari.filter((s) => idSeti.has(s.id));
  }, [seciliKonu, donemSayfalari]);

  // Etkin harita düzeyi
  const aktifDuzey: AktifDuzey = useMemo(() => {
    if (etkinKapsam === 'yerel') return 'yerel';
    if (gorunumModu === 'tumu') return 'tumu';
    if (!seciliDonem) return 'donem';
    if (!seciliKonu) return 'konu';
    return 'madde';
  }, [etkinKapsam, gorunumModu, seciliDonem, seciliKonu]);

  const balonModuMu = aktifDuzey === 'donem' || aktifDuzey === 'konu';

  // Dışarıdan odak gelirse (veya Madde seç / komşu tıklamasıyla) gruplu modda o maddenin konusuna in
  useEffect(() => {
    if (!gecerliOdakDugumu) return;
    if (etkinKapsam !== 'genel' || gorunumModu !== 'gruplu') return;

    const hedefDonemId = donemGrubu.sayfaDonemHaritasi.get(gecerliOdakDugumu.id);
    if (!hedefDonemId) return;

    if (seciliDonem?.id === hedefDonemId && seciliKonu?.sayfaIdleri.includes(gecerliOdakDugumu.id)) {
      return;
    }

    const hedefDonem = donemGrubu.balonlar.find((b) => b.id === hedefDonemId);
    if (!hedefDonem) return;

    const idSeti = new Set(hedefDonem.sayfaIdleri);
    const hedefDonemSayfalari = suzulenSayfalar.filter((s) => idSeti.has(s.id));
    const hedefKonular = konuGruplariniHesapla(hedefDonemSayfalari);
    const hedefKonuId = hedefKonular.sayfaKonuHaritasi.get(gecerliOdakDugumu.id) ?? null;

    setSeciliDonemId(hedefDonemId);
    setSeciliKonuId(hedefKonuId);
  }, [
    gecerliOdakDugumu,
    etkinKapsam,
    gorunumModu,
    donemGrubu,
    suzulenSayfalar,
    seciliDonem,
    seciliKonu,
  ]);

  // Düzey 2: Yalnızca seçili konunun maddeleri için hafif fizik durumu
  const konuFizikDurumu = useMemo(() => {
    if (aktifDuzey !== 'madde') return null;
    const enBoy = boyutRef.current.genislik / Math.max(1, boyutRef.current.yukseklik);
    const yeni = fizikDurumuOlustur(konuSayfalari, konuFizikRef.current, enBoy);
    if (yeni.dugumler.length > 1) {
      const ayarlar = grafFizikAyarlari(yeni.dugumler.length, enBoy);
      hizliYerlestir(yeni, baslangicAdimSayisi(yeni.dugumler.length, hareketAzalt), ayarlar);
      if (hareketAzalt) {
        yeni.durdu = true;
        yeni.sicaklik = 0;
      }
    }
    return yeni;
  }, [aktifDuzey, konuSayfalari, hareketAzalt]);

  useEffect(() => {
    konuFizikRef.current = konuFizikDurumu;
  }, [konuFizikDurumu]);

  const aktifFizikDurumu =
    aktifDuzey === 'madde' && konuFizikDurumu ? konuFizikDurumu : tumFizikDurumu;

  useEffect(() => {
    aktifFizikRef.current = aktifFizikDurumu;
    oncekiEnBoyOraniRef.current = boyutRef.current.genislik / Math.max(1, boyutRef.current.yukseklik);
  }, [aktifFizikDurumu]);

  // Düzey 2'de kümeden dışarıya bağlantısı olan maddeler
  const disBaglantiIdler = useMemo(() => {
    if (aktifDuzey !== 'madde' || !seciliKonu) return undefined;
    return disBaglantiliMaddeleriBul(new Set(seciliKonu.sayfaIdleri), sayfalar);
  }, [aktifDuzey, seciliKonu, sayfalar]);

  // Düzey 0/1 balon yerleşimi ve bağlantıları
  const { konumluBalonlar, aktifBalonBaglantilari } = useMemo((): {
    konumluBalonlar: KonumluBalon[];
    aktifBalonBaglantilari: GrupBaglantisi[];
  } => {
    if (aktifDuzey === 'donem') {
      const ham = donemGrubu.balonlar.map((b) => ({
        id: b.id,
        baslik: b.baslik,
        altMetin: b.yilAraligi,
        maddeSayisi: b.maddeSayisi,
        ozelGrupMu: b.donemlerUstuMu,
      }));
      return {
        konumluBalonlar: balonYerlesimiHesapla(ham, boyut.genislik, boyut.yukseklik, 'kronolojik'),
        aktifBalonBaglantilari: donemGrubu.baglantilar,
      };
    }

    if (aktifDuzey === 'konu' && konuGrubu) {
      const ham = konuGrubu.balonlar.map((b) => ({
        id: b.id,
        baslik: b.baslik,
        altMetin: '',
        maddeSayisi: b.maddeSayisi,
        ozelGrupMu: b.digerMi,
      }));
      return {
        konumluBalonlar: balonYerlesimiHesapla(ham, boyut.genislik, boyut.yukseklik, 'konu'),
        aktifBalonBaglantilari: konuGrubu.baglantilar,
      };
    }

    return { konumluBalonlar: [], aktifBalonBaglantilari: [] };
  }, [aktifDuzey, donemGrubu, konuGrubu, boyut.genislik, boyut.yukseklik]);

  // Görünür düğüm kümesi (madde düzeyleri için)
  const gorunurIdler = useMemo(() => {
    if (aktifDuzey === 'madde') {
      return new Set(aktifFizikDurumu.dugumler.map((d) => d.id));
    }

    let temelIdler: Set<string>;
    if (etkinKapsam === 'yerel' && gecerliOdakDugumu) {
      temelIdler = yerelAgHesapla(tumFizikDurumu, gecerliOdakDugumu.id, derinlik).gorunurIdler;
    } else {
      temelIdler = new Set(tumFizikDurumu.dugumler.map((d) => d.id));
    }

    if (ozelSuzgec === 'tumu') {
      return temelIdler;
    }

    const suzulen = new Set<string>();
    for (const d of tumFizikDurumu.dugumler) {
      if (!temelIdler.has(d.id)) continue;
      if (ozelSuzgec === 'kaynaksiz' && d.kaynaksiz) {
        suzulen.add(d.id);
      } else if (ozelSuzgec === 'baglantisiz' && d.baglantisiz) {
        suzulen.add(d.id);
      }
    }
    return suzulen;
  }, [
    aktifDuzey,
    aktifFizikDurumu,
    tumFizikDurumu,
    etkinKapsam,
    gecerliOdakDugumu,
    derinlik,
    ozelSuzgec,
  ]);

  const gorunurDugumler = useMemo(
    () => aktifFizikDurumu.dugumler.filter((d) => gorunurIdler.has(d.id)),
    [aktifFizikDurumu, gorunurIdler],
  );

  // Erişilebilir liste ("Madde seç") için gösterilecek maddeler:
  // Yerel ağda yerel ağ maddeleri, Genel ağda süzülmüş tüm maddeler (başka konuya hızlı geçiş için)
  const listeDugumleri = useMemo(() => {
    if (etkinKapsam === 'yerel') {
      return gorunurDugumler;
    }
    const idSeti = new Set(suzulenSayfalar.map((s) => s.id));
    return tumFizikDurumu.dugumler.filter((d) => idSeti.has(d.id));
  }, [etkinKapsam, suzulenSayfalar, tumFizikDurumu, gorunurDugumler]);

  const gorunurKenarSayisi = useMemo(() => {
    let toplam = 0;
    for (const kenar of aktifFizikDurumu.kenarlar) {
      if (gorunurIdler.has(kenar.kaynak) && gorunurIdler.has(kenar.hedef)) {
        toplam += 1;
      }
    }
    return toplam;
  }, [aktifFizikDurumu, gorunurIdler]);

  const gosterilecekOgeVar = balonModuMu
    ? konumluBalonlar.length > 0
    : gorunurDugumler.length > 0;
  const kanvasVar = tumFizikDurumu.dugumler.length > 0 && gosterilecekOgeVar;

  // Aktif madde düzeyindeki odak düğümü (kamera kaydırma için aktif fizikten)
  const aktifOdakDugumu = useMemo(() => {
    if (!gecerliOdakDugumu || balonModuMu) return null;
    const idx = aktifFizikDurumu.dugumIndeksi.get(gecerliOdakDugumu.id);
    return idx !== undefined ? aktifFizikDurumu.dugumler[idx] ?? null : null;
  }, [gecerliOdakDugumu, balonModuMu, aktifFizikDurumu]);

  const cizimVerisiRef = useRef({
    balonModuMu,
    konumluBalonlar,
    aktifBalonBaglantilari,
    uzerindekiBalonId,
    gorunurIdler,
    gorunurDugumler,
    odakId: gecerliOdakDugumu?.id,
    uzerindekiId,
    kaynaksizVurgula,
    baglantisizVurgula,
    disBaglantiIdler,
    koyuMu,
    lejantAcik,
    boyut,
  });

  cizimVerisiRef.current = {
    balonModuMu,
    konumluBalonlar,
    aktifBalonBaglantilari,
    uzerindekiBalonId,
    gorunurIdler,
    gorunurDugumler,
    odakId: gecerliOdakDugumu?.id,
    uzerindekiId,
    kaynaksizVurgula,
    baglantisizVurgula,
    disBaglantiIdler,
    koyuMu,
    lejantAcik,
    boyut,
  };

  const tekKareCiz = useCallback(() => {
    const kanvas = kanvasRef.current;
    if (!kanvas) return;

    const ctx = kanvas.getContext('2d');
    if (!ctx) return;

    const {
      balonModuMu: balonModu,
      konumluBalonlar: balonlar,
      aktifBalonBaglantilari: balonBaglantilari,
      uzerindekiBalonId: uBalonId,
      gorunurIdler: gIdler,
      odakId: oId,
      uzerindekiId: uId,
      kaynaksizVurgula: kVurgula,
      baglantisizVurgula: bVurgula,
      disBaglantiIdler: disIdler,
      koyuMu: koyu,
      boyut: b,
    } = cizimVerisiRef.current;

    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    const hedefW = Math.max(1, Math.round(b.genislik * dpr));
    const hedefH = Math.max(1, Math.round(b.yukseklik * dpr));

    if (kanvas.width !== hedefW || kanvas.height !== hedefH) {
      kanvas.width = hedefW;
      kanvas.height = hedefH;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const tema = haritaTemasiOku(kokRef.current, koyu);

    if (balonModu) {
      balonHaritasiCiz(ctx, {
        balonlar,
        baglantilar: balonBaglantilari,
        kamera: kameraRef.current,
        genislik: b.genislik,
        yukseklik: b.yukseklik,
        uzerindekiId: uBalonId,
        tema,
      });
      return;
    }

    const durum = aktifFizikRef.current;
    if (!durum) return;

    haritayiCiz(ctx, {
      dugumler: durum.dugumler,
      kenarlar: durum.kenarlar,
      gorunurIdler: gIdler,
      kamera: kameraRef.current,
      genislik: b.genislik,
      yukseklik: b.yukseklik,
      odakId: oId,
      uzerindekiId: uId,
      kaynaksizVurgula: kVurgula,
      baglantisizVurgula: bVurgula,
      disBaglantiIdler: disIdler,
      tema,
    });
  }, []);

  const animasyonuBaslat = useCallback(() => {
    if (rafRef.current !== null) return;
    if (cizimVerisiRef.current.balonModuMu) {
      tekKareCiz();
      return;
    }

    if (hareketAzalt) {
      tekKareCiz();
      return;
    }

    const dongu = () => {
      rafRef.current = null;
      if (cizimVerisiRef.current.balonModuMu) {
        tekKareCiz();
        return;
      }

      const durum = aktifFizikRef.current;
      if (!durum) return;

      const {
        boyut: b,
        gorunurDugumler: gDugumler,
        odakId: oId,
        lejantAcik: lAcik,
      } = cizimVerisiRef.current;

      const enBoy = b.genislik / Math.max(1, b.yukseklik);
      const ayarlar = grafFizikAyarlari(durum.dugumler.length, enBoy);
      const devam = !durum.durdu ? fizikAdimi(durum, ayarlar) : false;

      if (otomatikSigdirAktifRef.current && gDugumler.length > 0 && !suruklemeRef.current) {
        const bosluk = sahneBosluklariHesapla(b.genislik, b.yukseklik, Boolean(oId), lAcik);
        const hedef = sigdirKamerasiHesapla(gDugumler, b.genislik, b.yukseklik, bosluk);
        if (!devam) {
          kameraRef.current = hedef;
        } else {
          const k = kameraRef.current;
          const karisim = 0.22;
          kameraRef.current = {
            x: k.x + (hedef.x - k.x) * karisim,
            y: k.y + (hedef.y - k.y) * karisim,
            olcek: k.olcek + (hedef.olcek - k.olcek) * karisim,
          };
        }
      }

      tekKareCiz();

      if (devam || suruklemeRef.current?.tur === 'dugum') {
        rafRef.current = window.requestAnimationFrame(dongu);
      }
    };

    rafRef.current = window.requestAnimationFrame(dongu);
  }, [hareketAzalt, tekKareCiz]);

  const kamerayiSigdir = useCallback(() => {
    otomatikSigdirAktifRef.current = true;
    const {
      balonModuMu: balonModu,
      konumluBalonlar: balonlar,
      gorunurDugumler: gDugumler,
      boyut: { genislik, yukseklik },
      odakId,
      lejantAcik: lAcik,
    } = cizimVerisiRef.current;
    const bosluk = sahneBosluklariHesapla(
      genislik,
      yukseklik,
      !balonModu && Boolean(odakId),
      lAcik,
    );
    kameraRef.current = balonModu
      ? sigdirBalonKamerasiHesapla(balonlar, genislik, yukseklik, bosluk)
      : sigdirKamerasiHesapla(gDugumler, genislik, yukseklik, bosluk);
    tekKareCiz();
  }, [tekKareCiz]);

  // Tema değişimini izle (documentElement[data-tema])
  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const gozlemci = new MutationObserver(() => {
      setKoyuMu(koyuTemaAktifMi());
    });
    gozlemci.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-tema'],
    });
    return () => gozlemci.disconnect();
  }, []);

  // Hareket azaltma tercihini izle
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const sorgu = window.matchMedia('(prefers-reduced-motion: reduce)');
    const dinle = (olay: MediaQueryListEvent) => setHareketAzalt(olay.matches);
    sorgu.addEventListener('change', dinle);
    return () => sorgu.removeEventListener('change', dinle);
  }, []);

  // Sahne boyutunu izle (ResizeObserver)
  useEffect(() => {
    const sahne = sahneRef.current;
    if (!sahne) return;

    const guncelle = () => {
      const rect = sahne.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setBoyut((onceki) =>
          Math.abs(onceki.genislik - rect.width) < 0.5 &&
          Math.abs(onceki.yukseklik - rect.height) < 0.5
            ? onceki
            : { genislik: rect.width, yukseklik: rect.height },
        );
      }
    };

    guncelle();

    if (typeof ResizeObserver !== 'undefined') {
      const gozlemci = new ResizeObserver(guncelle);
      gozlemci.observe(sahne);
      return () => gozlemci.disconnect();
    }

    window.addEventListener('resize', guncelle);
    return () => window.removeEventListener('resize', guncelle);
  }, [kanvasVar]);

  // Veri, düzey veya kapsam değiştiğinde kamerayı sığdır ve gerekirse madde fiziğini başlat
  useEffect(() => {
    otomatikSigdirAktifRef.current = true;
    const {
      balonModuMu: balonModu,
      konumluBalonlar: balonlar,
      gorunurDugumler: gDugumler,
      boyut: b,
      odakId,
      lejantAcik: lAcik,
    } = cizimVerisiRef.current;
    const bosluk = sahneBosluklariHesapla(
      b.genislik,
      b.yukseklik,
      !balonModu && Boolean(odakId),
      lAcik,
    );
    kameraRef.current = balonModu
      ? sigdirBalonKamerasiHesapla(balonlar, b.genislik, b.yukseklik, bosluk)
      : sigdirKamerasiHesapla(gDugumler, b.genislik, b.yukseklik, bosluk);
    tekKareCiz();

    if (!balonModu && !aktifFizikDurumu.durdu && !hareketAzalt) {
      animasyonuBaslat();
    }

    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [
    aktifDuzey,
    seciliDonemId,
    seciliKonuId,
    aktifFizikDurumu,
    etkinKapsam,
    derinlik,
    ozelSuzgec,
    hareketAzalt,
    animasyonuBaslat,
    tekKareCiz,
  ]);

  // Sahne boyutu (ResizeObserver) değiştiğinde otomatik sığdır
  useEffect(() => {
    if (balonModuMu) {
      if (otomatikSigdirAktifRef.current && konumluBalonlar.length > 0) {
        const { lejantAcik: lAcik } = cizimVerisiRef.current;
        const bosluk = sahneBosluklariHesapla(boyut.genislik, boyut.yukseklik, false, lAcik);
        kameraRef.current = sigdirBalonKamerasiHesapla(
          konumluBalonlar,
          boyut.genislik,
          boyut.yukseklik,
          bosluk,
        );
      }
      tekKareCiz();
      return;
    }

    const durum = aktifFizikRef.current;
    if (!durum) return;

    const yeniOran = boyut.genislik / Math.max(1, boyut.yukseklik);
    const eskiOran = oncekiEnBoyOraniRef.current;
    const oranDegisti =
      eskiOran > 0 && Math.abs(Math.log(yeniOran / eskiOran)) > 0.14;
    const yonDegisti = (eskiOran < 1) !== (yeniOran < 1);

    if (
      oranDegisti &&
      (otomatikSigdirAktifRef.current || yonDegisti) &&
      durum.dugumler.length > 1 &&
      durum.dugumler.length <= 200
    ) {
      enBoyOraninaGoreOlcekle(durum, eskiOran, yeniOran);
      oncekiEnBoyOraniRef.current = yeniOran;

      const ayarlar = grafFizikAyarlari(durum.dugumler.length, yeniOran);
      if (hareketAzalt) {
        fizigiIsit(durum, 0.45);
        hizliYerlestir(durum, 48, ayarlar);
        durum.durdu = true;
        durum.sicaklik = 0;
      } else {
        fizigiIsit(durum, 0.45);
        animasyonuBaslat();
      }
    }

    if (otomatikSigdirAktifRef.current && gorunurDugumler.length > 0) {
      const { odakId, lejantAcik: lAcik } = cizimVerisiRef.current;
      const bosluk = sahneBosluklariHesapla(boyut.genislik, boyut.yukseklik, Boolean(odakId), lAcik);
      kameraRef.current = sigdirKamerasiHesapla(
        gorunurDugumler,
        boyut.genislik,
        boyut.yukseklik,
        bosluk,
      );
    }

    tekKareCiz();
  }, [
    balonModuMu,
    konumluBalonlar,
    boyut,
    gorunurDugumler,
    hareketAzalt,
    animasyonuBaslat,
    tekKareCiz,
  ]);

  // Odak değiştiğinde kullanıcı yakınlaştırmasını bozmadan odağın önizleme altında kalmamasını sağla
  useEffect(() => {
    if (!aktifOdakDugumu || balonModuMu) return;
    const { boyut: b, lejantAcik: lAcik } = cizimVerisiRef.current;
    const bosluk = sahneBosluklariHesapla(b.genislik, b.yukseklik, true, lAcik);

    if (etkinKapsam === 'yerel') {
      if (otomatikSigdirAktifRef.current) {
        kameraRef.current = sigdirKamerasiHesapla(gorunurDugumler, b.genislik, b.yukseklik, bosluk);
      } else {
        kameraRef.current = odagiGorunurAlanaKaydir(
          kameraRef.current,
          aktifOdakDugumu,
          b.genislik,
          b.yukseklik,
          bosluk,
        );
      }
    } else {
      kameraRef.current = odagiGorunurAlanaKaydir(
        kameraRef.current,
        aktifOdakDugumu,
        b.genislik,
        b.yukseklik,
        bosluk,
      );
    }
    tekKareCiz();
  }, [aktifOdakDugumu, balonModuMu, etkinKapsam, gorunurDugumler, tekKareCiz]);

  // Görsel durum değişince anında yeniden çiz
  useEffect(() => {
    tekKareCiz();
  }, [
    kanvasVar,
    gecerliOdakDugumu,
    uzerindekiId,
    uzerindekiBalonId,
    kaynaksizVurgula,
    baglantisizVurgula,
    koyuMu,
    tekKareCiz,
  ]);

  // Tekerlek ile zoom
  useEffect(() => {
    if (!kanvasVar) return;
    const kanvas = kanvasRef.current;
    if (!kanvas) return;

    const tekerlekDinle = (olay: WheelEvent) => {
      olay.preventDefault();
      otomatikSigdirAktifRef.current = false;
      const rect = kanvas.getBoundingClientRect();
      const w = rect.width || boyutRef.current.genislik;
      const h = rect.height || boyutRef.current.yukseklik;
      const sx = olay.clientX - rect.left;
      const sy = olay.clientY - rect.top;

      const kamera = kameraRef.current;
      const oncekiDunya = ekrandanDunyaya(sx, sy, kamera, w, h);
      const carpan = Math.exp(-olay.deltaY * 0.0014);
      const yeniOlcek = Math.max(MIN_OLCEK, Math.min(MAX_OLCEK, kamera.olcek * carpan));

      kameraRef.current = {
        x: oncekiDunya.x - (sx - w * 0.5) / yeniOlcek,
        y: oncekiDunya.y - (sy - h * 0.5) / yeniOlcek,
        olcek: yeniOlcek,
      };
      tekKareCiz();
    };

    kanvas.addEventListener('wheel', tekerlekDinle, { passive: false });
    return () => kanvas.removeEventListener('wheel', tekerlekDinle);
  }, [kanvasVar, tekKareCiz]);

  const olcegiDegistir = useCallback(
    (carpan: number) => {
      otomatikSigdirAktifRef.current = false;
      const kamera = kameraRef.current;
      const yeniOlcek = Math.max(MIN_OLCEK, Math.min(MAX_OLCEK, kamera.olcek * carpan));
      kameraRef.current = { ...kamera, olcek: yeniOlcek };
      tekKareCiz();
    },
    [tekKareCiz],
  );

  const tumDonemlereDon = useCallback(() => {
    setSeciliDonemId(null);
    setSeciliKonuId(null);
    setUzerindekiBalonId(undefined);
    setUzerindekiId(undefined);
    if (odak) onOdak(undefined);
  }, [odak, onOdak]);

  const donemeDon = useCallback(() => {
    setSeciliKonuId(null);
    setUzerindekiBalonId(undefined);
    setUzerindekiId(undefined);
    if (odak) onOdak(undefined);
  }, [odak, onOdak]);

  const yerelKonum = (olay: PointerEvent<HTMLCanvasElement>) => {
    const rect = olay.currentTarget.getBoundingClientRect();
    return {
      x: olay.clientX - rect.left,
      y: olay.clientY - rect.top,
      w: rect.width || boyut.genislik,
      h: rect.height || boyut.yukseklik,
    };
  };

  const handlePointerDown = (olay: PointerEvent<HTMLCanvasElement>) => {
    const kanvas = kanvasRef.current;
    if (!kanvas) return;

    const { x, y, w, h } = yerelKonum(olay);
    aktifIsaretcilerRef.current.set(olay.pointerId, { x, y });
    if (typeof kanvas.setPointerCapture === 'function') {
      try {
        kanvas.setPointerCapture(olay.pointerId);
      } catch {
        // Test ortamında pointer capture desteklenmeyebilir.
      }
    }

    // İki parmak zoom (pinch) başlangıcı
    if (aktifIsaretcilerRef.current.size === 2) {
      const durum = aktifFizikRef.current;
      if (suruklemeRef.current?.tur === 'dugum' && suruklemeRef.current.dugumId && durum) {
        const idx = durum.dugumIndeksi.get(suruklemeRef.current.dugumId);
        if (idx !== undefined) durum.dugumler[idx].sabit = false;
      }
      suruklemeRef.current = null;
      setSurukleniyor(false);

      const noktalar = Array.from(aktifIsaretcilerRef.current.values());
      const mesafe = Math.max(
        10,
        Math.hypot(noktalar[1].x - noktalar[0].x, noktalar[1].y - noktalar[0].y),
      );
      ciftParmakRef.current = {
        baslangicMesafe: mesafe,
        baslangicOlcek: kameraRef.current.olcek,
        oncekiOrtaX: (noktalar[0].x + noktalar[1].x) * 0.5,
        oncekiOrtaY: (noktalar[0].y + noktalar[1].y) * 0.5,
      };
      return;
    }

    if (aktifIsaretcilerRef.current.size > 2) return;

    if (balonModuMu) {
      const dokunmaR = olay.pointerType === 'touch' ? 32 : 24;
      const bulunanBalon = ekranNoktasindakiBalonuBul(
        konumluBalonlar,
        kameraRef.current,
        w,
        h,
        x,
        y,
        dokunmaR,
      );
      if (bulunanBalon) {
        suruklemeRef.current = {
          tur: 'balon',
          pointerId: olay.pointerId,
          baslangicX: x,
          baslangicY: y,
          sonX: x,
          sonY: y,
          hareketEtti: false,
          balonId: bulunanBalon.id,
        };
      } else {
        suruklemeRef.current = {
          tur: 'pan',
          pointerId: olay.pointerId,
          baslangicX: x,
          baslangicY: y,
          sonX: x,
          sonY: y,
          hareketEtti: false,
        };
      }
      return;
    }

    const durum = aktifFizikRef.current;
    if (!durum) return;

    const dokunmaYaricapi = olay.pointerType === 'touch' ? 24 : 18;
    const bulunan = ekranNoktasindakiDugumuBul(
      durum.dugumler,
      gorunurIdler,
      kameraRef.current,
      w,
      h,
      x,
      y,
      dokunmaYaricapi,
    );

    if (bulunan) {
      suruklemeRef.current = {
        tur: 'dugum',
        pointerId: olay.pointerId,
        baslangicX: x,
        baslangicY: y,
        sonX: x,
        sonY: y,
        hareketEtti: false,
        dugumId: bulunan.id,
      };
    } else {
      suruklemeRef.current = {
        tur: 'pan',
        pointerId: olay.pointerId,
        baslangicX: x,
        baslangicY: y,
        sonX: x,
        sonY: y,
        hareketEtti: false,
      };
    }
  };

  const handlePointerMove = (olay: PointerEvent<HTMLCanvasElement>) => {
    const { x, y, w, h } = yerelKonum(olay);

    if (aktifIsaretcilerRef.current.has(olay.pointerId)) {
      aktifIsaretcilerRef.current.set(olay.pointerId, { x, y });
    }

    // İki parmak pinch-to-zoom + orta nokta pan
    if (aktifIsaretcilerRef.current.size === 2 && ciftParmakRef.current) {
      otomatikSigdirAktifRef.current = false;
      const noktalar = Array.from(aktifIsaretcilerRef.current.values());
      const yeniMesafe = Math.max(
        10,
        Math.hypot(noktalar[1].x - noktalar[0].x, noktalar[1].y - noktalar[0].y),
      );
      const ortaX = (noktalar[0].x + noktalar[1].x) * 0.5;
      const ortaY = (noktalar[0].y + noktalar[1].y) * 0.5;

      const kamera = kameraRef.current;
      const oncekiDunya = ekrandanDunyaya(
        ciftParmakRef.current.oncekiOrtaX,
        ciftParmakRef.current.oncekiOrtaY,
        kamera,
        w,
        h,
      );
      const yeniOlcek = Math.max(
        MIN_OLCEK,
        Math.min(
          MAX_OLCEK,
          ciftParmakRef.current.baslangicOlcek *
            (yeniMesafe / ciftParmakRef.current.baslangicMesafe),
        ),
      );

      kameraRef.current = {
        x: oncekiDunya.x - (ortaX - w * 0.5) / yeniOlcek,
        y: oncekiDunya.y - (ortaY - h * 0.5) / yeniOlcek,
        olcek: yeniOlcek,
      };
      ciftParmakRef.current.oncekiOrtaX = ortaX;
      ciftParmakRef.current.oncekiOrtaY = ortaY;
      tekKareCiz();
      return;
    }

    const durum = aktifFizikRef.current;
    const suruk = suruklemeRef.current;
    if (suruk && suruk.pointerId === olay.pointerId) {
      const toplamMesafe = Math.hypot(x - suruk.baslangicX, y - suruk.baslangicY);
      if (toplamMesafe > 5) {
        if (!suruk.hareketEtti) {
          suruk.hareketEtti = true;
          otomatikSigdirAktifRef.current = false;
          setSurukleniyor(true);
          if (suruk.tur === 'dugum' && suruk.dugumId && durum) {
            const idx = durum.dugumIndeksi.get(suruk.dugumId);
            if (idx !== undefined) {
              durum.dugumler[idx].sabit = true;
              if (!hareketAzalt) {
                fizigiIsit(durum, 0.36);
                animasyonuBaslat();
              }
            }
          }
        }
      }

      if (suruk.hareketEtti) {
        if (suruk.tur === 'pan' || suruk.tur === 'balon') {
          const dx = x - suruk.sonX;
          const dy = y - suruk.sonY;
          kameraRef.current = {
            ...kameraRef.current,
            x: kameraRef.current.x - dx / kameraRef.current.olcek,
            y: kameraRef.current.y - dy / kameraRef.current.olcek,
          };
          tekKareCiz();
        } else if (suruk.tur === 'dugum' && suruk.dugumId && durum) {
          const idx = durum.dugumIndeksi.get(suruk.dugumId);
          if (idx !== undefined) {
            const dunya = ekrandanDunyaya(x, y, kameraRef.current, w, h);
            durum.dugumler[idx].x = dunya.x;
            durum.dugumler[idx].y = dunya.y;
            durum.dugumler[idx].vx = 0;
            durum.dugumler[idx].vy = 0;
            if (!hareketAzalt) {
              fizigiIsit(durum, 0.25);
              animasyonuBaslat();
            } else {
              tekKareCiz();
            }
          }
        }
      }

      suruk.sonX = x;
      suruk.sonY = y;
      return;
    }

    // Fare ile gezinme (hover)
    if (olay.pointerType === 'mouse') {
      if (balonModuMu) {
        const bulunan = ekranNoktasindakiBalonuBul(
          konumluBalonlar,
          kameraRef.current,
          w,
          h,
          x,
          y,
          24,
        );
        const yeniHover = bulunan?.id;
        if (yeniHover !== uzerindekiBalonId) {
          setUzerindekiBalonId(yeniHover);
        }
      } else if (durum) {
        const bulunan = ekranNoktasindakiDugumuBul(
          durum.dugumler,
          gorunurIdler,
          kameraRef.current,
          w,
          h,
          x,
          y,
          16,
        );
        const yeniHover = bulunan?.id;
        if (yeniHover !== uzerindekiId) {
          setUzerindekiId(yeniHover);
        }
      }
    }
  };

  const handlePointerEnd = (olay: PointerEvent<HTMLCanvasElement>, iptal = false) => {
    const durum = aktifFizikRef.current;
    aktifIsaretcilerRef.current.delete(olay.pointerId);

    if (aktifIsaretcilerRef.current.size < 2) {
      ciftParmakRef.current = null;
    }

    const suruk = suruklemeRef.current;
    if (suruk && suruk.pointerId === olay.pointerId) {
      if (suruk.tur === 'dugum' && suruk.dugumId && durum) {
        const idx = durum.dugumIndeksi.get(suruk.dugumId);
        if (idx !== undefined) {
          durum.dugumler[idx].sabit = false;
        }
      }

      if (!iptal && !suruk.hareketEtti) {
        if (suruk.tur === 'balon' && suruk.balonId) {
          setUzerindekiBalonId(undefined);
          if (aktifDuzey === 'donem') {
            setSeciliDonemId(suruk.balonId);
            setSeciliKonuId(null);
          } else if (aktifDuzey === 'konu') {
            setSeciliKonuId(suruk.balonId);
          }
        } else if (suruk.tur === 'dugum' && suruk.dugumId) {
          onOdak(suruk.dugumId);
        } else if (suruk.tur === 'pan' && odak) {
          onOdak(undefined);
        }
      }

      suruklemeRef.current = null;
      setSurukleniyor(false);
    }
  };

  const handleKeyDown = (olay: KeyboardEvent<HTMLCanvasElement>) => {
    const adim = 48 / kameraRef.current.olcek;
    if (olay.key === '+' || olay.key === '=') {
      olay.preventDefault();
      olcegiDegistir(1.22);
    } else if (olay.key === '-' || olay.key === '_') {
      olay.preventDefault();
      olcegiDegistir(1 / 1.22);
    } else if (olay.key === '0') {
      olay.preventDefault();
      kamerayiSigdir();
    } else if (olay.key === 'ArrowLeft') {
      olay.preventDefault();
      otomatikSigdirAktifRef.current = false;
      kameraRef.current = { ...kameraRef.current, x: kameraRef.current.x - adim };
      tekKareCiz();
    } else if (olay.key === 'ArrowRight') {
      olay.preventDefault();
      otomatikSigdirAktifRef.current = false;
      kameraRef.current = { ...kameraRef.current, x: kameraRef.current.x + adim };
      tekKareCiz();
    } else if (olay.key === 'ArrowUp') {
      olay.preventDefault();
      otomatikSigdirAktifRef.current = false;
      kameraRef.current = { ...kameraRef.current, y: kameraRef.current.y - adim };
      tekKareCiz();
    } else if (olay.key === 'ArrowDown') {
      olay.preventDefault();
      otomatikSigdirAktifRef.current = false;
      kameraRef.current = { ...kameraRef.current, y: kameraRef.current.y + adim };
      tekKareCiz();
    } else if (olay.key === 'Escape') {
      if (odak) {
        olay.preventDefault();
        onOdak(undefined);
      } else if (aktifDuzey === 'madde') {
        olay.preventDefault();
        donemeDon();
      } else if (aktifDuzey === 'konu') {
        olay.preventDefault();
        tumDonemlereDon();
      }
    }
  };

  // Önizleme kartı için odak düğümünün giden ve gelen komşuları (tüm sayfalar üzerinden)
  const odakKomsulari = useMemo(() => {
    if (!gecerliOdakDugumu) return { gidenler: [] as HaritaDugumu[], gelenler: [] as HaritaDugumu[] };
    const bul = (idler: readonly string[]) =>
      idler
        .map((id) => {
          const idx = tumFizikDurumu.dugumIndeksi.get(id);
          return idx !== undefined ? tumFizikDurumu.dugumler[idx] : undefined;
        })
        .filter((d): d is HaritaDugumu => Boolean(d));

    return {
      gidenler: bul(gecerliOdakDugumu.gidenler),
      gelenler: bul(gecerliOdakDugumu.gelenler),
    };
  }, [tumFizikDurumu, gecerliOdakDugumu]);

  const lejantTipleri = useMemo(() => {
    const bulunanlar = WIKI_TIPLERI.filter((t) => istatistikler.mevcutTipler.has(t.tip));
    return bulunanlar.length > 0 ? bulunanlar : WIKI_TIPLERI;
  }, [istatistikler.mevcutTipler]);

  const aktifOzelAyarSayisi =
    (ozelSuzgec !== 'tumu' ? 1 : 0) + (kaynaksizVurgula ? 1 : 0) + (baglantisizVurgula ? 1 : 0);

  const odakAdresi = gecerliOdakDugumu ? wikiYolundanAdrese(gecerliOdakDugumu.sayfa.yol) : null;
  const odakTipBilgisi = gecerliOdakDugumu ? WIKI_TIP_HARITASI[gecerliOdakDugumu.sayfa.tip] : null;
  const odakDurumu = gecerliOdakDugumu ? durumBilgisi(gecerliOdakDugumu.sayfa.durum) : null;

  const duyuruMetni = gecerliOdakDugumu
    ? `Seçili madde: ${gecerliOdakDugumu.sayfa.baslik}, ${odakTipBilgisi?.tekil ?? ''}, ${gecerliOdakDugumu.gidenler.length} giden ve ${gecerliOdakDugumu.gelenler.length} gelen bağlantı.`
    : aktifDuzey === 'donem'
      ? `${donemGrubu.balonlar.length} dönem ve ${suzulenSayfalar.length} madde gösteriliyor.`
      : aktifDuzey === 'konu' && seciliDonem && konuGrubu
        ? `${seciliDonem.baslik}: ${konuGrubu.balonlar.length} konu ve ${donemSayfalari.length} madde gösteriliyor.`
        : `${gorunurDugumler.length} madde ve ${gorunurKenarSayisi} bağlantı gösteriliyor.`;

  const kanvasEtiketi =
    aktifDuzey === 'donem'
      ? `Ansiklopedi bağlantı haritası. ${donemGrubu.balonlar.length} dönem ve ${suzulenSayfalar.length} madde. Bir dönemi açmak için balonuna dokunun.`
      : aktifDuzey === 'konu' && seciliDonem && konuGrubu
        ? `Ansiklopedi bağlantı haritası. ${seciliDonem.baslik} dönemi, ${konuGrubu.balonlar.length} konu. Bir konuyu açmak için balonuna dokunun.`
        : `Ansiklopedi bağlantı haritası. ${gorunurDugumler.length} madde ve ${gorunurKenarSayisi} bağlantı. Yakınlaştırmak için artı, uzaklaştırmak için eksi, sığdırmak için sıfır, kaydırmak için ok tuşlarını kullanabilirsiniz.`;

  const isaretciAktif = balonModuMu ? Boolean(uzerindekiBalonId) : Boolean(uzerindekiId);

  return (
    <section
      ref={kokRef}
      className="baglanti-haritasi"
      aria-label="Bağlantı haritası"
    >
      {/* Üst kompakt araç çubuğu */}
      <div className="baglanti-haritasi__cubuk">
        <div className="baglanti-haritasi__grup">
          <div className="baglanti-haritasi__bolumlu" role="group" aria-label="Ağ kapsamı">
            <button
              type="button"
              className={`baglanti-haritasi__bolum-dugme ${
                etkinKapsam === 'genel' ? 'baglanti-haritasi__bolum-dugme--aktif' : ''
              }`}
              aria-pressed={etkinKapsam === 'genel'}
              onClick={() => setKapsam('genel')}
            >
              Genel ağ
            </button>
            <button
              type="button"
              className={`baglanti-haritasi__bolum-dugme ${
                etkinKapsam === 'yerel' ? 'baglanti-haritasi__bolum-dugme--aktif' : ''
              }`}
              aria-pressed={etkinKapsam === 'yerel'}
              disabled={!gecerliOdakDugumu}
              title={
                gecerliOdakDugumu
                  ? 'Seçili maddenin yerel ağını göster'
                  : 'Yerel ağ için önce bir madde seçin'
              }
              onClick={() => setKapsam('yerel')}
            >
              Yerel ağ
            </button>
          </div>

          {etkinKapsam === 'genel' ? (
            <div className="baglanti-haritasi__bolumlu" role="group" aria-label="Harita görünümü">
              <button
                type="button"
                className={`baglanti-haritasi__bolum-dugme ${
                  gorunumModu === 'gruplu' ? 'baglanti-haritasi__bolum-dugme--aktif' : ''
                }`}
                aria-pressed={gorunumModu === 'gruplu'}
                onClick={() => setGorunumModu('gruplu')}
              >
                Gruplu
              </button>
              <button
                type="button"
                className={`baglanti-haritasi__bolum-dugme ${
                  gorunumModu === 'tumu' ? 'baglanti-haritasi__bolum-dugme--aktif' : ''
                }`}
                aria-pressed={gorunumModu === 'tumu'}
                onClick={() => setGorunumModu('tumu')}
              >
                Tümü
              </button>
            </div>
          ) : (
            <div className="baglanti-haritasi__derinlik" role="group" aria-label="Yerel ağ derinliği">
              <span>Derinlik:</span>
              {([1, 2, 3] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  className={`baglanti-haritasi__derinlik-dugme ${
                    derinlik === d ? 'baglanti-haritasi__derinlik-dugme--aktif' : ''
                  }`}
                  aria-pressed={derinlik === d}
                  aria-label={`${d} adım derinlik`}
                  onClick={() => setDerinlik(d)}
                >
                  {d}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="baglanti-haritasi__grup">
          <button
            type="button"
            className={`baglanti-haritasi__cip-dugme ${
              suzgecPaneliAcik || aktifOzelAyarSayisi > 0 ? 'baglanti-haritasi__cip-dugme--aktif' : ''
            }`}
            aria-expanded={suzgecPaneliAcik}
            onClick={() => setSuzgecPaneliAcik((v) => !v)}
          >
            <svg className="harita-simge" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 6h4m4 0h10M3 18h10m4 0h4M9 4a2 2 0 1 0 0 4 2 2 0 1 0 0-4M15 16a2 2 0 1 0 0 4 2 2 0 1 0 0-4" />
            </svg>
            <span className="harita-arac-metni">
              Süz ve vurgula{aktifOzelAyarSayisi > 0 ? ` (${aktifOzelAyarSayisi})` : ''}
            </span>
          </button>

          <button
            type="button"
            className={`baglanti-haritasi__cip-dugme ${
              lejantAcik ? 'baglanti-haritasi__cip-dugme--aktif' : ''
            }`}
            aria-pressed={lejantAcik}
            onClick={() => setLejantAcik((v) => !v)}
          >
            <svg className="harita-simge" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M8 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8M17 6a4 4 0 1 0 0 8 4 4 0 1 0 0-8M9 13a4 4 0 1 0 0 8 4 4 0 1 0 0-8" />
            </svg>
            <span className="harita-arac-metni">Lejant</span>
          </button>

          <button
            type="button"
            className={`baglanti-haritasi__cip-dugme ${
              listeAcik ? 'baglanti-haritasi__cip-dugme--aktif' : ''
            }`}
            aria-expanded={listeAcik}
            onClick={() => setListeAcik((v) => !v)}
          >
            <svg className="harita-simge" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 5h1m4 0h13M3 12h1m4 0h13M3 19h1m4 0h13" />
            </svg>
            <span className="harita-arac-metni">Madde seç</span>
          </button>
        </div>
      </div>

      {/* Gruplu görünüm yol (kırıntı) çubuğu */}
      {etkinKapsam === 'genel' && gorunumModu === 'gruplu' && tumFizikDurumu.dugumler.length > 0 ? (
        <nav className="baglanti-haritasi__kirinti" aria-label="Harita konumu">
          {seciliDonem ? (
            <button
              type="button"
              className="baglanti-haritasi__kirinti-dugme"
              onClick={tumDonemlereDon}
            >
              Tüm dönemler
            </button>
          ) : (
            <span className="baglanti-haritasi__kirinti-etkin" aria-current="location">
              Tüm dönemler
            </span>
          )}

          {seciliDonem ? (
            <>
              <span className="baglanti-haritasi__kirinti-ayrac" aria-hidden="true">
                ›
              </span>
              {seciliKonu ? (
                <button
                  type="button"
                  className="baglanti-haritasi__kirinti-dugme"
                  onClick={donemeDon}
                >
                  {seciliDonem.baslik}
                </button>
              ) : (
                <span className="baglanti-haritasi__kirinti-etkin" aria-current="location">
                  {seciliDonem.baslik}
                </span>
              )}
            </>
          ) : null}

          {seciliKonu ? (
            <>
              <span className="baglanti-haritasi__kirinti-ayrac" aria-hidden="true">
                ›
              </span>
              <span className="baglanti-haritasi__kirinti-etkin" aria-current="location">
                {seciliKonu.baslik}
              </span>
            </>
          ) : null}
        </nav>
      ) : null}

      {/* Harita içi özel süzme ve vurgulama paneli */}
      {suzgecPaneliAcik ? (
        <div className="baglanti-haritasi__suzgec-paneli" role="region" aria-label="Harita süzme ve vurgulama">
          <div className="baglanti-haritasi__grup" role="group" aria-label="Gösterim süzmesi">
            <span className="baglanti-haritasi__suzgec-etiket">Göster:</span>
            <button
              type="button"
              className={`baglanti-haritasi__cip-dugme ${
                ozelSuzgec === 'tumu' ? 'baglanti-haritasi__cip-dugme--aktif' : ''
              }`}
              aria-pressed={ozelSuzgec === 'tumu'}
              onClick={() => setOzelSuzgec('tumu')}
            >
              Tümü ({tumFizikDurumu.dugumler.length})
            </button>
            <button
              type="button"
              className={`baglanti-haritasi__cip-dugme ${
                ozelSuzgec === 'kaynaksiz' ? 'baglanti-haritasi__cip-dugme--aktif' : ''
              }`}
              aria-pressed={ozelSuzgec === 'kaynaksiz'}
              onClick={() => setOzelSuzgec('kaynaksiz')}
            >
              Kaynaksızlar ({istatistikler.kaynaksizSayisi})
            </button>
            <button
              type="button"
              className={`baglanti-haritasi__cip-dugme ${
                ozelSuzgec === 'baglantisiz' ? 'baglanti-haritasi__cip-dugme--aktif' : ''
              }`}
              aria-pressed={ozelSuzgec === 'baglantisiz'}
              onClick={() => setOzelSuzgec('baglantisiz')}
            >
              Bağlantısızlar ({istatistikler.baglantisizSayisi})
            </button>
          </div>

          <div className="baglanti-haritasi__grup" role="group" aria-label="Özel vurgular">
            <span className="baglanti-haritasi__suzgec-etiket">Vurgula:</span>
            <button
              type="button"
              className={`baglanti-haritasi__cip-dugme ${
                kaynaksizVurgula ? 'baglanti-haritasi__cip-dugme--aktif' : ''
              }`}
              aria-pressed={kaynaksizVurgula}
              onClick={() => setKaynaksizVurgula((v) => !v)}
            >
              Kaynaksızlar
            </button>
            <button
              type="button"
              className={`baglanti-haritasi__cip-dugme ${
                baglantisizVurgula ? 'baglanti-haritasi__cip-dugme--aktif' : ''
              }`}
              aria-pressed={baglantisizVurgula}
              onClick={() => setBaglantisizVurgula((v) => !v)}
            >
              Bağlantısızlar
            </button>
          </div>
        </div>
      ) : null}

      {/* Ana geniş kanvas sahnesi */}
      <div
        ref={sahneRef}
        className={`baglanti-haritasi__sahne ${
          !balonModuMu && gecerliOdakDugumu ? 'baglanti-haritasi__sahne--onizleme-acik' : ''
        }`}
      >
        {tumFizikDurumu.dugumler.length === 0 ? (
          <div className="baglanti-haritasi__bos" role="status">
            <h2 className="baglanti-haritasi__bos-baslik">Haritada gösterilecek madde yok</h2>
            <p className="baglanti-haritasi__bos-metin">
              Mevcut süzmelere uyan ansiklopedi maddesi bulunamadı. Süzmeleri genişlettiğinizde
              bağlantı haritası burada görünür.
            </p>
          </div>
        ) : !gosterilecekOgeVar ? (
          <div className="baglanti-haritasi__bos" role="status">
            <h2 className="baglanti-haritasi__bos-baslik">Bu harita süzmesine uyan madde yok</h2>
            <p className="baglanti-haritasi__bos-metin">
              {ozelSuzgec === 'kaynaksiz'
                ? 'Gösterilen maddelerin tamamında en az bir kaynak bulunuyor.'
                : 'Gösterilen maddelerin tamamı diğer maddelerle bağlantılı.'}
            </p>
            <button
              type="button"
              className="baglanti-haritasi__ikincil-dugme"
              onClick={() => setOzelSuzgec('tumu')}
            >
              Tüm maddeleri göster
            </button>
          </div>
        ) : (
          <>
            <canvas
              ref={kanvasRef}
              tabIndex={0}
              role="img"
              aria-label={kanvasEtiketi}
              className={`baglanti-haritasi__kanvas ${
                surukleniyor
                  ? 'baglanti-haritasi__kanvas--surukleniyor'
                  : isaretciAktif
                    ? 'baglanti-haritasi__kanvas--isaretci'
                    : ''
              }`}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={(e) => handlePointerEnd(e, false)}
              onPointerCancel={(e) => handlePointerEnd(e, true)}
              onPointerLeave={() => {
                setUzerindekiId(undefined);
                setUzerindekiBalonId(undefined);
              }}
              onKeyDown={handleKeyDown}
            />

            {/* Sol üst özet rozeti */}
            <div className="baglanti-haritasi__ozet-rozeti" aria-hidden="true">
              {aktifDuzey === 'donem' ? (
                <>
                  <span>{donemGrubu.balonlar.length} dönem</span>
                  <span>·</span>
                  <span>{suzulenSayfalar.length} madde</span>
                </>
              ) : aktifDuzey === 'konu' && konuGrubu ? (
                <>
                  <span>{konuGrubu.balonlar.length} konu</span>
                  <span>·</span>
                  <span>{donemSayfalari.length} madde</span>
                </>
              ) : (
                <>
                  <span>{gorunurDugumler.length} madde</span>
                  <span>·</span>
                  <span>{gorunurKenarSayisi} bağlantı</span>
                </>
              )}
            </div>

            {/* Sol alt lejant */}
            {lejantAcik ? (
              balonModuMu ? (
                <div className="baglanti-haritasi__lejant" aria-label="Harita lejantı">
                  <span>
                    {aktifDuzey === 'donem'
                      ? 'Dönemler kronolojik dizilir · Açmak için dokunun'
                      : 'Konular bağlantı yoğunluğuna göre ayrılır · Açmak için dokunun'}
                  </span>
                </div>
              ) : (
                <div className="baglanti-haritasi__lejant" aria-label="Madde türleri lejantı">
                  {lejantTipleri.map((tipBilgisi) => {
                    const renk = tipPastelRengi(tipBilgisi.tip, koyuMu);
                    return (
                      <span key={tipBilgisi.tip} className="baglanti-haritasi__lejant-oge">
                        <span
                          className="baglanti-haritasi__lejant-nokta"
                          style={{
                            backgroundColor: renk.dolgu,
                            borderColor: renk.kenar,
                          }}
                          aria-hidden="true"
                        />
                        <span>{tipBilgisi.tekil}</span>
                      </span>
                    );
                  })}
                </div>
              )
            ) : null}

            {/* Sağ alt kamera kontrolleri */}
            <div className="baglanti-haritasi__kamera-kontrolleri" role="group" aria-label="Harita yakınlaştırma">
              <button
                type="button"
                className="baglanti-haritasi__kamera-dugme"
                aria-label="Yakınlaştır"
                title="Yakınlaştır (+)"
                onClick={() => olcegiDegistir(1.25)}
              >
                +
              </button>
              <button
                type="button"
                className="baglanti-haritasi__kamera-dugme"
                aria-label="Uzaklaştır"
                title="Uzaklaştır (-)"
                onClick={() => olcegiDegistir(1 / 1.25)}
              >
                −
              </button>
              <button
                type="button"
                className="baglanti-haritasi__kamera-dugme baglanti-haritasi__kamera-dugme--metin"
                aria-label="Haritayı ekrana sığdır"
                title="Sığdır (0)"
                onClick={kamerayiSigdir}
              >
                Sığdır
              </button>
            </div>
          </>
        )}

        {/* Seçili madde kompakt önizleme kartı */}
        {!balonModuMu && gecerliOdakDugumu && odakTipBilgisi ? (
          <aside
            className="baglanti-haritasi__onizleme"
            aria-label={`${gecerliOdakDugumu.sayfa.baslik} önizlemesi`}
          >
            <div className="baglanti-haritasi__onizleme-ust">
              <h3 className="baglanti-haritasi__onizleme-baslik">
                {gecerliOdakDugumu.sayfa.baslik}
              </h3>
              <button
                type="button"
                className="baglanti-haritasi__kapat"
                aria-label="Önizlemeyi kapat"
                onClick={() => {
                  setKapsam('genel');
                  onOdak(undefined);
                }}
              >
                ×
              </button>
            </div>

            <div className="baglanti-haritasi__onizleme-rozetler">
              <span className="baglanti-haritasi__tip-rozet">
                <span
                  className="baglanti-haritasi__lejant-nokta"
                  style={{
                    backgroundColor: tipPastelRengi(gecerliOdakDugumu.sayfa.tip, koyuMu).dolgu,
                    borderColor: tipPastelRengi(gecerliOdakDugumu.sayfa.tip, koyuMu).kenar,
                  }}
                  aria-hidden="true"
                />
                {odakTipBilgisi.tekil}
              </span>
              {odakDurumu ? <Cip ton={odakDurumu.ton}>{odakDurumu.etiket}</Cip> : null}
              {gecerliOdakDugumu.kaynaksiz ? (
                <Cip ton="seftali">Kaynaksız</Cip>
              ) : (
                <Cip ton="sade">{gecerliOdakDugumu.sayfa.kaynak_sayisi} kaynak</Cip>
              )}
              {gecerliOdakDugumu.baglantisiz ? <Cip ton="sade">Bağlantısız</Cip> : null}
            </div>

            {gecerliOdakDugumu.sayfa.ozet ? (
              <p className="baglanti-haritasi__onizleme-ozet">
                {gecerliOdakDugumu.sayfa.ozet}
              </p>
            ) : null}

            <div className="baglanti-haritasi__komsu-bolumu">
              <span className="baglanti-haritasi__komsu-baslik">
                Bağlantılar: {odakKomsulari.gidenler.length} giden ·{' '}
                {odakKomsulari.gelenler.length} gelen
              </span>

              {odakKomsulari.gidenler.length > 0 ? (
                <div className="baglanti-haritasi__komsu-listesi" aria-label="Giden bağlantılar">
                  {odakKomsulari.gidenler.slice(0, 6).map((komsu) => (
                    <button
                      key={`giden-${komsu.id}`}
                      type="button"
                      className="baglanti-haritasi__komsu-dugme"
                      onClick={() => onOdak(komsu.id)}
                    >
                      → {komsu.sayfa.baslik}
                    </button>
                  ))}
                  {odakKomsulari.gidenler.length > 6 ? (
                    <span className="baglanti-haritasi__komsu-baslik">
                      +{odakKomsulari.gidenler.length - 6} daha
                    </span>
                  ) : null}
                </div>
              ) : null}

              {odakKomsulari.gelenler.length > 0 ? (
                <div className="baglanti-haritasi__komsu-listesi" aria-label="Gelen bağlantılar">
                  {odakKomsulari.gelenler.slice(0, 6).map((komsu) => (
                    <button
                      key={`gelen-${komsu.id}`}
                      type="button"
                      className="baglanti-haritasi__komsu-dugme"
                      onClick={() => onOdak(komsu.id)}
                    >
                      ← {komsu.sayfa.baslik}
                    </button>
                  ))}
                  {odakKomsulari.gelenler.length > 6 ? (
                    <span className="baglanti-haritasi__komsu-baslik">
                      +{odakKomsulari.gelenler.length - 6} daha
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="baglanti-haritasi__onizleme-eylemler">
              {odakAdresi ? (
                <Link to={odakAdresi} className="baglanti-haritasi__birincil-baglanti">
                  Maddeye git
                </Link>
              ) : null}
              <button
                type="button"
                className="baglanti-haritasi__ikincil-dugme"
                onClick={() => setKapsam((k) => (k === 'yerel' ? 'genel' : 'yerel'))}
              >
                {etkinKapsam === 'yerel' ? 'Genel ağ' : 'Yerel ağ'}
              </button>
            </div>
          </aside>
        ) : null}
      </div>

      {/* Klavye ve ekran okuyucu için erişilebilir liste alternatifi */}
      {listeAcik && listeDugumleri.length > 0 ? (
        <div
          className="baglanti-haritasi__liste-paneli"
          role="region"
          aria-label="Harita maddeleri erişilebilir listesi"
        >
          <ul className="baglanti-haritasi__liste">
            {listeDugumleri.map((dugum) => {
              const tip = WIKI_TIP_HARITASI[dugum.sayfa.tip];
              const adres = wikiYolundanAdrese(dugum.sayfa.yol);
              const aktif = dugum.id === gecerliOdakDugumu?.id;

              return (
                <li
                  key={dugum.id}
                  className={`baglanti-haritasi__liste-oge ${
                    aktif ? 'baglanti-haritasi__liste-oge--aktif' : ''
                  }`}
                >
                  <button
                    type="button"
                    className="baglanti-haritasi__liste-dugme"
                    aria-pressed={aktif}
                    onClick={() => onOdak(aktif ? undefined : dugum.id)}
                  >
                    <span className="baglanti-haritasi__liste-ad">{dugum.sayfa.baslik}</span>
                    <span className="baglanti-haritasi__liste-meta">
                      {tip.tekil} · {dugum.derece} bağlantı
                      {dugum.kaynaksiz ? ' · Kaynaksız' : ''}
                    </span>
                  </button>
                  {adres ? (
                    <Link to={adres} className="baglanti-haritasi__liste-git">
                      Aç
                    </Link>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      <div className="baglanti-haritasi__ekran-okuyucu" role="status" aria-live="polite">
        {duyuruMetni}
      </div>
    </section>
  );
}

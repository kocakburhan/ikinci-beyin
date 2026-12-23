import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type Ref,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import type { HaritaDugumu, HaritaOku } from '../../api';
import {
  baglantiEgrisi,
  cizgiKalinligi,
  cizgiRengi,
  haritayiPngYap,
  okEgrisi,
  tahminiKutuBoyutu,
  type KutuBoyutu,
} from './haritaCizim';
import { HaritaKutusu, SINA_GIZLI_GENISLIK, SINA_GIZLI_YUKSEKLIK } from './HaritaKutusu';
import { dalRengiBul, gorunenRenkler } from './haritaRenkleri';
import { yerlesimHesapla, type YerlesimGirdisi } from './haritaYerlesim';
import type { HaritaTuvaliOzellikleri, HaritaTuvaliTutamaci, KutuEylemi } from './tipler';
import './tuval.css';

export type OlcumFonksiyonu = (
  dugum: HaritaDugumu,
  el: HTMLElement | null,
  sinaGizli: boolean,
) => KutuBoyutu;

export interface HaritaTuvaliIcOzellikleri extends HaritaTuvaliOzellikleri {
  ref?: Ref<HaritaTuvaliTutamaci>;
  /** Testlerde veya özel ölçüm gerektiğinde kutu boyutunu enjekte etmek için. */
  olcumFonksiyonu?: OlcumFonksiyonu;
}

const EN_KUCUK_OLCEK = 0.25;
const EN_BUYUK_OLCEK = 2.5;
const UZUN_BASMA_MS = 450;
const HAREKET_ESIGI = 8;

interface Gorunum {
  x: number;
  y: number;
  olcek: number;
}

interface TasimaDurumu {
  id: string;
  baslik: string;
  ekranX: number;
  ekranY: number;
  hedefId: string | null;
}

function sinirla(deger: number, enAz: number, enCok: number): number {
  return Math.min(enCok, Math.max(enAz, deger));
}

function varsayilanOlcum(
  dugum: HaritaDugumu,
  el: HTMLElement | null,
  sinaGizli: boolean,
): KutuBoyutu {
  if (sinaGizli) {
    return { genislik: SINA_GIZLI_GENISLIK, yukseklik: SINA_GIZLI_YUKSEKLIK };
  }
  if (el && el.offsetWidth > 0 && el.offsetHeight > 0) {
    return {
      genislik: Math.round(el.offsetWidth),
      yukseklik: Math.round(el.offsetHeight),
    };
  }
  return tahminiKutuBoyutu(dugum, dugum.ust === null);
}

/** Bir düğümün tüm alt düğümlerinin (torunlar dahil) kümesini döner. */
function altAgacKimlikleri(dugumler: readonly HaritaDugumu[], baslangicId: string): Set<string> {
  const cocuklar = new Map<string, string[]>();
  for (const d of dugumler) {
    if (d.ust !== null) {
      const liste = cocuklar.get(d.ust) ?? [];
      liste.push(d.id);
      cocuklar.set(d.ust, liste);
    }
  }
  const sonuc = new Set<string>();
  const kuyruk = [...(cocuklar.get(baslangicId) ?? [])];
  while (kuyruk.length > 0) {
    const id = kuyruk.pop()!;
    if (sonuc.has(id)) continue;
    sonuc.add(id);
    for (const c of cocuklar.get(id) ?? []) {
      kuyruk.push(c);
    }
  }
  return sonuc;
}

/** Kendini sına kipinde görünen düğümleri ve hangilerinin "?" olarak gizli olduğunu hesaplar. */
function sinaGorunumunuHesapla(
  dugumler: readonly HaritaDugumu[],
  acilanlar: ReadonlySet<string>,
): { gorunenler: HaritaDugumu[]; gizliler: Set<string> } {
  const harita = new Map(dugumler.map((d) => [d.id, d]));

  function oneriZincirindeMi(d: HaritaDugumu): boolean {
    let simdiki: HaritaDugumu | undefined = d;
    const gorulen = new Set<string>();
    while (simdiki) {
      if (simdiki.oneri) return true;
      if (simdiki.ust === null || gorulen.has(simdiki.id)) return false;
      gorulen.add(simdiki.id);
      simdiki = harita.get(simdiki.ust);
    }
    return false;
  }

  const onaylilar = dugumler.filter((d) => !oneriZincirindeMi(d));
  const kok = onaylilar.find((d) => d.ust === null) ?? onaylilar[0];
  if (!kok) return { gorunenler: [], gizliler: new Set() };

  const cocuklar = new Map<string, HaritaDugumu[]>();
  for (const d of onaylilar) {
    if (d.id === kok.id) continue;
    const ustId = d.ust !== null && harita.has(d.ust) && !oneriZincirindeMi(harita.get(d.ust)!)
      ? d.ust
      : kok.id;
    const liste = cocuklar.get(ustId) ?? [];
    liste.push(d);
    cocuklar.set(ustId, liste);
  }

  const gorunenler: HaritaDugumu[] = [];
  const gizliler = new Set<string>();
  const ziyaret = new Set<string>();

  function gez(d: HaritaDugumu, acikMi: boolean) {
    if (ziyaret.has(d.id)) return;
    ziyaret.add(d.id);
    gorunenler.push(d);

    if (!acikMi) {
      gizliler.add(d.id);
      return;
    }

    for (const c of cocuklar.get(d.id) ?? []) {
      gez(c, acilanlar.has(c.id));
    }
  }

  gez(kok, true);
  return { gorunenler, gizliler };
}

function okUcuNoktalari(x: number, y: number, aci: number): string {
  const uz = 10;
  const x1 = x - uz * Math.cos(aci - Math.PI / 6);
  const y1 = y - uz * Math.sin(aci - Math.PI / 6);
  const x2 = x - uz * Math.cos(aci + Math.PI / 6);
  const y2 = y - uz * Math.sin(aci + Math.PI / 6);
  return `${x.toFixed(1)},${y.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`;
}

export function HaritaTuvali({
  ref,
  veri,
  kip,
  seciliId,
  katlananlar,
  acilanlar,
  okKaynagi,
  onSec,
  onEylem,
  onOneriOnayla,
  onOneriReddet,
  onTasi,
  onOkHedefi,
  onOkSec,
  onOkOneriOnayla,
  onOkOneriReddet,
  onSinaAc,
  onAnsiklopediAc,
  onKaynakAc,
  olcumFonksiyonu,
}: HaritaTuvaliIcOzellikleri) {
  const kapsayiciRef = useRef<HTMLDivElement | null>(null);
  const dunyaRef = useRef<HTMLDivElement | null>(null);
  const kutuElemanlariRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const gorunumRef = useRef<Gorunum>({ x: 400, y: 300, olcek: 1 });
  const ilkOrtalamaYapildiRef = useRef(false);

  // Sürükleme / yakınlaştırma parmak takibi
  const parmaklarRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const panBaslangicRef = useRef<{
    parmakId: number;
    basX: number;
    basY: number;
    gorunumX: number;
    gorunumY: number;
    suruklendi: boolean;
  } | null>(null);
  const ciftParmakRef = useRef<{ mesafe: number; ortaX: number; ortaY: number } | null>(null);
  const tiklamaBastirRef = useRef(false);

  const [surukleniyor, setSurukleniyor] = useState(false);
  const [tasima, setTasima] = useState<TasimaDurumu | null>(null);
  const [boyutlar, setBoyutlar] = useState<Record<string, KutuBoyutu>>({});
  const [koyuTema, setKoyuTema] = useState<boolean>(
    () => typeof document !== 'undefined' && document.documentElement.dataset.tema === 'koyu',
  );

  // Tema değişimini izle (SVG çizgi renkleri için)
  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const guncelle = () => {
      setKoyuTema(document.documentElement.dataset.tema === 'koyu');
    };
    const gozlemci = new MutationObserver(guncelle);
    gozlemci.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-tema'],
    });
    return () => gozlemci.disconnect();
  }, []);

  const transformUygula = useCallback((g: Gorunum) => {
    gorunumRef.current = g;
    if (dunyaRef.current) {
      dunyaRef.current.style.transform = `translate3d(${g.x}px, ${g.y}px, 0) scale(${g.olcek})`;
    }
  }, []);

  // Kipe göre görünen düğümler ve "?" kutuları
  const { etkinDugumler, sinaGizliler, etkinKatlananlar } = useMemo(() => {
    if (kip === 'sina') {
      const { gorunenler, gizliler } = sinaGorunumunuHesapla(veri.dugumler, acilanlar);
      return {
        etkinDugumler: gorunenler,
        sinaGizliler: gizliler,
        etkinKatlananlar: new Set<string>() as ReadonlySet<string>,
      };
    }
    return {
      etkinDugumler: veri.dugumler,
      sinaGizliler: new Set<string>(),
      etkinKatlananlar: katlananlar,
    };
  }, [kip, veri.dugumler, acilanlar, katlananlar]);

  const dugumHaritasi = useMemo(
    () => new Map(veri.dugumler.map((d) => [d.id, d])),
    [veri.dugumler],
  );

  const cocukSayilari = useMemo(() => {
    const sayilar = new Map<string, number>();
    for (const d of veri.dugumler) {
      if (d.ust !== null) {
        sayilar.set(d.ust, (sayilar.get(d.ust) ?? 0) + 1);
      }
    }
    return sayilar;
  }, [veri.dugumler]);

  const renkler = useMemo(() => gorunenRenkler(veri.dugumler), [veri.dugumler]);

  const olc = olcumFonksiyonu ?? varsayilanOlcum;

  // ResizeObserver ile kutu boyutlarını ölç (yalnızca >1px değişimde güncelle)
  const gozlemciRef = useRef<ResizeObserver | null>(null);
  const olcumGuncelle = useCallback(
    (id: string) => {
      const dugum = dugumHaritasi.get(id);
      if (!dugum) return;
      const el = kutuElemanlariRef.current.get(id) ?? null;
      const gizli = sinaGizliler.has(id);
      const yeni = olc(dugum, el, gizli);
      setBoyutlar((onceki) => {
        const eski = onceki[id];
        if (
          eski &&
          Math.abs(eski.genislik - yeni.genislik) <= 1 &&
          Math.abs(eski.yukseklik - yeni.yukseklik) <= 1
        ) {
          return onceki;
        }
        return { ...onceki, [id]: yeni };
      });
    },
    [dugumHaritasi, sinaGizliler, olc],
  );

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const gozlemci = new ResizeObserver((girdiler) => {
      const degisenler: Record<string, KutuBoyutu> = {};
      let farkVar = false;
      for (const girdi of girdiler) {
        const el = girdi.target as HTMLElement;
        const id = el.dataset.dugumId;
        if (!id) continue;
        const genislik = Math.round(el.offsetWidth || girdi.contentRect.width);
        const yukseklik = Math.round(el.offsetHeight || girdi.contentRect.height);
        if (genislik > 0 && yukseklik > 0) {
          degisenler[id] = { genislik, yukseklik };
          farkVar = true;
        }
      }
      if (!farkVar) return;
      setBoyutlar((onceki) => {
        let guncellendi = false;
        const sonraki = { ...onceki };
        for (const [id, b] of Object.entries(degisenler)) {
          const eski = onceki[id];
          if (
            !eski ||
            Math.abs(eski.genislik - b.genislik) > 1 ||
            Math.abs(eski.yukseklik - b.yukseklik) > 1
          ) {
            sonraki[id] = b;
            guncellendi = true;
          }
        }
        return guncellendi ? sonraki : onceki;
      });
    });
    gozlemciRef.current = gozlemci;
    for (const el of kutuElemanlariRef.current.values()) {
      gozlemci.observe(el);
    }
    return () => {
      gozlemci.disconnect();
      gozlemciRef.current = null;
    };
  }, []);

  const kutuRefAyarla = useCallback(
    (id: string, el: HTMLDivElement | null) => {
      const eski = kutuElemanlariRef.current.get(id);
      if (eski && eski !== el) {
        gozlemciRef.current?.unobserve(eski);
      }
      if (el) {
        kutuElemanlariRef.current.set(id, el);
        gozlemciRef.current?.observe(el);
        olcumGuncelle(id);
      } else {
        kutuElemanlariRef.current.delete(id);
      }
    },
    [olcumGuncelle],
  );

  // Yerleşimi yalnızca veri / katlama / boyut değişince yeniden hesapla
  const yerlesim = useMemo(() => {
    const girdiler: YerlesimGirdisi[] = etkinDugumler.map((d) => {
      const gizli = sinaGizliler.has(d.id);
      if (gizli) {
        return {
          id: d.id,
          ust: d.ust,
          genislik: SINA_GIZLI_GENISLIK,
          yukseklik: SINA_GIZLI_YUKSEKLIK,
        };
      }
      const olculen = boyutlar[d.id] ?? olc(d, kutuElemanlariRef.current.get(d.id) ?? null, false);
      return {
        id: d.id,
        ust: d.ust,
        genislik: olculen.genislik,
        yukseklik: olculen.yukseklik,
      };
    });
    return yerlesimHesapla(girdiler, etkinKatlananlar);
  }, [etkinDugumler, sinaGizliler, boyutlar, olc, etkinKatlananlar]);

  const kapsayiciBoyutu = useCallback(() => {
    const rect = kapsayiciRef.current?.getBoundingClientRect();
    if (rect && rect.width > 0 && rect.height > 0) {
      return { genislik: rect.width, yukseklik: rect.height };
    }
    return { genislik: 800, yukseklik: 600 };
  }, []);

  const ortala = useCallback(() => {
    const { genislik, yukseklik } = kapsayiciBoyutu();
    const { sinir } = yerlesim;
    const enCokYariX = Math.max(Math.abs(sinir.minX), Math.abs(sinir.maxX), 160) + 48;
    const enCokYariY = Math.max(Math.abs(sinir.minY), Math.abs(sinir.maxY), 100) + 48;
    const siganOlcek = Math.min(genislik / 2 / enCokYariX, yukseklik / 2 / enCokYariY, 1);
    const olcek = sinirla(siganOlcek, EN_KUCUK_OLCEK, EN_BUYUK_OLCEK);
    transformUygula({
      x: genislik / 2,
      y: yukseklik / 2,
      olcek,
    });
  }, [kapsayiciBoyutu, yerlesim, transformUygula]);

  const odakla = useCallback(
    (id: string) => {
      const kutu = yerlesim.kutular.get(id);
      if (!kutu) return;
      const { genislik, yukseklik } = kapsayiciBoyutu();
      const olcek = gorunumRef.current.olcek;
      transformUygula({
        x: genislik / 2 - kutu.x * olcek,
        y: yukseklik / 2 - kutu.y * olcek,
        olcek,
      });
    },
    [yerlesim, kapsayiciBoyutu, transformUygula],
  );

  const yakinlastir = useCallback(
    (oran: number) => {
      const { genislik, yukseklik } = kapsayiciBoyutu();
      const eski = gorunumRef.current;
      const yeniOlcek = sinirla(oran, EN_KUCUK_OLCEK, EN_BUYUK_OLCEK);
      const merkezX = genislik / 2;
      const merkezY = yukseklik / 2;
      const dunyaX = (merkezX - eski.x) / eski.olcek;
      const dunyaY = (merkezY - eski.y) / eski.olcek;
      transformUygula({
        x: merkezX - dunyaX * yeniOlcek,
        y: merkezY - dunyaY * yeniOlcek,
        olcek: yeniOlcek,
      });
    },
    [kapsayiciBoyutu, transformUygula],
  );

  const pngOlustur = useCallback(async () => {
    return haritayiPngYap({
      veri,
      katlananlar,
      boyutlar,
      koyuTema,
    });
  }, [veri, katlananlar, boyutlar, koyuTema]);

  useImperativeHandle(
    ref,
    () => ({
      ortala,
      odakla,
      yakinlastir,
      pngOlustur,
    }),
    [ortala, odakla, yakinlastir, pngOlustur],
  );

  // İlk açılışta kökü ortaya al
  useLayoutEffect(() => {
    if (!ilkOrtalamaYapildiRef.current && yerlesim.liste.length > 0) {
      ilkOrtalamaYapildiRef.current = true;
      ortala();
    } else {
      transformUygula(gorunumRef.current);
    }
  }, [yerlesim.liste.length, ortala, transformUygula]);

  // Seçilen kutu (ör. yeni eklenen dal) ekranın dışında ya da üst çubuğun altında kalırsa ona kaydır.
  const sonGorunurYapilanRef = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!seciliId) {
      sonGorunurYapilanRef.current = null;
      return;
    }
    if (sonGorunurYapilanRef.current === seciliId) return;
    const kutu = yerlesim.kutular.get(seciliId);
    if (!kutu) return;
    sonGorunurYapilanRef.current = seciliId;
    const { genislik, yukseklik } = kapsayiciBoyutu();
    const { x, y, olcek } = gorunumRef.current;
    const sol = x + (kutu.x - kutu.genislik / 2) * olcek;
    const sag = x + (kutu.x + kutu.genislik / 2) * olcek;
    const ust = y + (kutu.y - kutu.yukseklik / 2) * olcek;
    const alt = y + (kutu.y + kutu.yukseklik / 2) * olcek;
    const PAY = 16;
    const UST_PAY = 72;
    if (sol < PAY || sag > genislik - PAY || ust < UST_PAY || alt > yukseklik - PAY) {
      odakla(seciliId);
    }
  }, [seciliId, yerlesim, kapsayiciBoyutu, odakla]);

  // Boş alanda kaydırma ve iki parmak yakınlaştırma
  const onPointerDownZemin = (olay: ReactPointerEvent<HTMLDivElement>) => {
    if (olay.button !== 0 && olay.pointerType === 'mouse') return;
    // Düğme veya kutu üzerinden gelen olaylarda iki parmak değilse pan başlatma
    const hedefEl = olay.target as HTMLElement;
    const kutuIcinde = Boolean(hedefEl.closest('.harita-kutu, .harita-arac-cubugu, button'));

    parmaklarRef.current.set(olay.pointerId, { x: olay.clientX, y: olay.clientY });

    if (parmaklarRef.current.size === 2) {
      const [p1, p2] = Array.from(parmaklarRef.current.values());
      ciftParmakRef.current = {
        mesafe: Math.hypot(p2.x - p1.x, p2.y - p1.y),
        ortaX: (p1.x + p2.x) / 2,
        ortaY: (p1.y + p2.y) / 2,
      };
      panBaslangicRef.current = null;
      return;
    }

    if (kutuIcinde) return;

    olay.currentTarget.setPointerCapture?.(olay.pointerId);
    panBaslangicRef.current = {
      parmakId: olay.pointerId,
      basX: olay.clientX,
      basY: olay.clientY,
      gorunumX: gorunumRef.current.x,
      gorunumY: gorunumRef.current.y,
      suruklendi: false,
    };
  };

  const onPointerMoveZemin = (olay: ReactPointerEvent<HTMLDivElement>) => {
    if (parmaklarRef.current.has(olay.pointerId)) {
      parmaklarRef.current.set(olay.pointerId, { x: olay.clientX, y: olay.clientY });
    }

    // İki parmak yakınlaştırma
    if (parmaklarRef.current.size === 2 && ciftParmakRef.current) {
      const [p1, p2] = Array.from(parmaklarRef.current.values());
      const yeniMesafe = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const yeniOrtaX = (p1.x + p2.x) / 2;
      const yeniOrtaY = (p1.y + p2.y) / 2;

      if (ciftParmakRef.current.mesafe > 4) {
        const rect = kapsayiciRef.current?.getBoundingClientRect();
        const sol = rect?.left ?? 0;
        const ust = rect?.top ?? 0;
        const eski = gorunumRef.current;
        const oran = yeniMesafe / ciftParmakRef.current.mesafe;
        const yeniOlcek = sinirla(eski.olcek * oran, EN_KUCUK_OLCEK, EN_BUYUK_OLCEK);

        const yerelOrtaX = yeniOrtaX - sol;
        const yerelOrtaY = yeniOrtaY - ust;
        const dunyaX = (yerelOrtaX - eski.x) / eski.olcek;
        const dunyaY = (yerelOrtaY - eski.y) / eski.olcek;

        transformUygula({
          x: yerelOrtaX - dunyaX * yeniOlcek,
          y: yerelOrtaY - dunyaY * yeniOlcek,
          olcek: yeniOlcek,
        });
      }

      ciftParmakRef.current = {
        mesafe: yeniMesafe,
        ortaX: yeniOrtaX,
        ortaY: yeniOrtaY,
      };
      return;
    }

    const pan = panBaslangicRef.current;
    if (!pan || pan.parmakId !== olay.pointerId) return;

    const dx = olay.clientX - pan.basX;
    const dy = olay.clientY - pan.basY;
    if (!pan.suruklendi && Math.hypot(dx, dy) > 5) {
      pan.suruklendi = true;
      setSurukleniyor(true);
    }

    if (pan.suruklendi) {
      transformUygula({
        x: pan.gorunumX + dx,
        y: pan.gorunumY + dy,
        olcek: gorunumRef.current.olcek,
      });
    }
  };

  const onPointerUpZemin = (olay: ReactPointerEvent<HTMLDivElement>) => {
    parmaklarRef.current.delete(olay.pointerId);
    if (parmaklarRef.current.size < 2) {
      ciftParmakRef.current = null;
    }

    const pan = panBaslangicRef.current;
    if (pan && pan.parmakId === olay.pointerId) {
      if (pan.suruklendi) {
        tiklamaBastirRef.current = true;
      }
      panBaslangicRef.current = null;
      setSurukleniyor(false);
    }
  };

  const onClickZemin = () => {
    if (tiklamaBastirRef.current) {
      tiklamaBastirRef.current = false;
      return;
    }
    onSec(null);
  };

  const onWheelZemin = (olay: ReactWheelEvent<HTMLDivElement>) => {
    olay.preventDefault();
    const rect = kapsayiciRef.current?.getBoundingClientRect();
    const sol = rect?.left ?? 0;
    const ust = rect?.top ?? 0;
    const imlecX = olay.clientX - sol;
    const imlecY = olay.clientY - ust;

    const eski = gorunumRef.current;
    const carpan = olay.ctrlKey
      ? Math.exp(-olay.deltaY * 0.008)
      : olay.deltaY < 0
        ? 1.1
        : 1 / 1.1;
    const yeniOlcek = sinirla(eski.olcek * carpan, EN_KUCUK_OLCEK, EN_BUYUK_OLCEK);

    const dunyaX = (imlecX - eski.x) / eski.olcek;
    const dunyaY = (imlecY - eski.y) / eski.olcek;

    transformUygula({
      x: imlecX - dunyaX * yeniOlcek,
      y: imlecY - dunyaY * yeniOlcek,
      olcek: yeniOlcek,
    });
  };

  // Kutu uzun basma (450 ms) ve sürükleyip başka kutuya bırakma
  const onPointerDownKutu = useCallback(
    (id: string, olay: ReactPointerEvent<HTMLDivElement>) => {
      if (kip !== 'duzenle' || okKaynagi !== null) return;
      if (olay.button !== 0 && olay.pointerType === 'mouse') return;

      const dugum = dugumHaritasi.get(id);
      if (!dugum || dugum.ust === null) return; // Kök taşınamaz

      const basX = olay.clientX;
      const basY = olay.clientY;
      const parmakId = olay.pointerId;
      const gecersizHedefler = altAgacKimlikleri(veri.dugumler, id);
      gecersizHedefler.add(id);

      let tasimaAktif = false;
      let sonHedefId: string | null = null;

      const hedefBul = (clientX: number, clientY: number): string | null => {
        const rect = kapsayiciRef.current?.getBoundingClientRect();
        if (!rect) return null;
        const g = gorunumRef.current;
        const dunyaX = (clientX - rect.left - g.x) / g.olcek;
        const dunyaY = (clientY - rect.top - g.y) / g.olcek;

        for (const k of yerlesim.liste) {
          if (gecersizHedefler.has(k.id)) continue;
          if (
            dunyaX >= k.x - k.genislik / 2 &&
            dunyaX <= k.x + k.genislik / 2 &&
            dunyaY >= k.y - k.yukseklik / 2 &&
            dunyaY <= k.y + k.yukseklik / 2
          ) {
            return k.id;
          }
        }
        return null;
      };

      const zamanlayici = window.setTimeout(() => {
        tasimaAktif = true;
        const rect = kapsayiciRef.current?.getBoundingClientRect();
        setTasima({
          id,
          baslik: dugum.baslik || 'Başlıksız',
          ekranX: basX - (rect?.left ?? 0),
          ekranY: basY - (rect?.top ?? 0),
          hedefId: null,
        });
      }, UZUN_BASMA_MS);

      const temizle = () => {
        window.clearTimeout(zamanlayici);
        window.removeEventListener('pointermove', hareket);
        window.removeEventListener('pointerup', birak);
        window.removeEventListener('pointercancel', iptal);
      };

      const hareket = (e: PointerEvent) => {
        if (e.pointerId !== parmakId) return;
        if (!tasimaAktif) {
          if (Math.hypot(e.clientX - basX, e.clientY - basY) > HAREKET_ESIGI) {
            temizle();
          }
          return;
        }
        const rect = kapsayiciRef.current?.getBoundingClientRect();
        const yeniHedef = hedefBul(e.clientX, e.clientY);
        sonHedefId = yeniHedef;
        setTasima({
          id,
          baslik: dugum.baslik || 'Başlıksız',
          ekranX: e.clientX - (rect?.left ?? 0),
          ekranY: e.clientY - (rect?.top ?? 0),
          hedefId: yeniHedef,
        });
      };

      const birak = (e: PointerEvent) => {
        if (e.pointerId !== parmakId) return;
        temizle();
        if (tasimaAktif) {
          tiklamaBastirRef.current = true;
          const hedef = sonHedefId ?? hedefBul(e.clientX, e.clientY);
          setTasima(null);
          if (hedef && !gecersizHedefler.has(hedef) && hedef !== dugum.ust) {
            onTasi(id, hedef);
          }
        }
      };

      const iptal = (e: PointerEvent) => {
        if (e.pointerId !== parmakId) return;
        temizle();
        if (tasimaAktif) {
          setTasima(null);
        }
      };

      window.addEventListener('pointermove', hareket);
      window.addEventListener('pointerup', birak);
      window.addEventListener('pointercancel', iptal);
    },
    [kip, okKaynagi, dugumHaritasi, veri.dugumler, yerlesim.liste, onTasi],
  );

  const onKutuDokun = useCallback(
    (id: string) => {
      if (tiklamaBastirRef.current) {
        tiklamaBastirRef.current = false;
        return;
      }
      if (kip !== 'duzenle') return;
      if (okKaynagi !== null) {
        if (id !== okKaynagi) {
          onOkHedefi(id);
        }
        return;
      }
      onSec(id);
    },
    [kip, okKaynagi, onOkHedefi, onSec],
  );

  // Görünen bağlantı çizgileri
  const baglantilar = useMemo(() => {
    const sonuc: Array<{
      id: string;
      yol: string;
      renk: string;
      kalinlik: number;
    }> = [];

    for (const k of yerlesim.liste) {
      if (k.ust === null) continue;
      const ust = yerlesim.kutular.get(k.ust);
      if (!ust) continue;
      const egri = baglantiEgrisi(ust, k);
      const dal = dalRengiBul(veri.dugumler, k.id);
      sonuc.push({
        id: `${ust.id}-${k.id}`,
        yol: `M ${egri.bas.x.toFixed(1)} ${egri.bas.y.toFixed(1)} Q ${egri.kontrol.x.toFixed(1)} ${egri.kontrol.y.toFixed(1)} ${egri.son.x.toFixed(1)} ${egri.son.y.toFixed(1)}`,
        renk: cizgiRengi(dal, koyuTema),
        kalinlik: cizgiKalinligi(k.derinlik),
      });
    }
    return sonuc;
  }, [yerlesim, veri.dugumler, koyuTema]);

  // Görünen çapraz oklar
  const gorunenOklar = useMemo(() => {
    const sonuc: Array<{
      ok: HaritaOku;
      yol: string;
      uc: string;
      ortaX: number;
      ortaY: number;
    }> = [];

    for (const ok of veri.oklar) {
      if (kip === 'sina') {
        if (ok.oneri) continue;
        if (sinaGizliler.has(ok.kaynak) || sinaGizliler.has(ok.hedef)) continue;
      }
      const kaynak = yerlesim.kutular.get(ok.kaynak);
      const hedef = yerlesim.kutular.get(ok.hedef);
      if (!kaynak || !hedef) continue;

      const egri = okEgrisi(kaynak, hedef);
      sonuc.push({
        ok,
        yol: `M ${egri.bas.x.toFixed(1)} ${egri.bas.y.toFixed(1)} Q ${egri.kontrol.x.toFixed(1)} ${egri.kontrol.y.toFixed(1)} ${egri.son.x.toFixed(1)} ${egri.son.y.toFixed(1)}`,
        uc: okUcuNoktalari(egri.son.x, egri.son.y, egri.sonAci),
        ortaX: egri.orta.x,
        ortaY: egri.orta.y,
      });
    }
    return sonuc;
  }, [veri.oklar, kip, sinaGizliler, yerlesim]);

  // Seçili kutu ve araç çubuğu bilgisi
  const seciliKutu =
    kip === 'duzenle' && seciliId && okKaynagi === null
      ? yerlesim.kutular.get(seciliId) ?? null
      : null;
  const seciliDugum = seciliKutu ? dugumHaritasi.get(seciliKutu.id) ?? null : null;
  const seciliAltDalVar = seciliDugum ? (cocukSayilari.get(seciliDugum.id) ?? 0) > 0 : false;
  const seciliKatli = seciliDugum ? katlananlar.has(seciliDugum.id) : false;

  const aracEylemi = (eylem: KutuEylemi) => {
    if (!seciliDugum) return;
    onEylem(eylem, seciliDugum.id);
  };

  const tuvalSinif = [
    'harita-tuvali',
    surukleniyor ? 'harita-tuvali--surukleniyor' : '',
    okKaynagi !== null ? 'harita-tuvali--ok-modu' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const seciliYerlesim = seciliId ? yerlesim.kutular.get(seciliId) : undefined;
  const aracAltta = seciliYerlesim
    ? gorunumRef.current.y +
        (seciliYerlesim.y - seciliYerlesim.yukseklik / 2) * gorunumRef.current.olcek <
      140
    : false;

  return (
    <div
      ref={kapsayiciRef}
      className={tuvalSinif}
      data-kip={kip}
      onPointerDown={onPointerDownZemin}
      onPointerMove={onPointerMoveZemin}
      onPointerUp={onPointerUpZemin}
      onPointerCancel={onPointerUpZemin}
      onClick={onClickZemin}
      onWheel={onWheelZemin}
    >
      {okKaynagi !== null && kip === 'duzenle' ? (
        <div
          className="harita-tuvali__ok-bilgi"
          role="status"
          onPointerDown={(olay) => olay.stopPropagation()}
          onClick={(olay) => olay.stopPropagation()}
        >
          <span>Okun gideceği kutuya dokun</span>
          <button
            type="button"
            className="harita-tuvali__ok-iptal"
            onClick={() => onSec(null)}
          >
            İptal
          </button>
        </div>
      ) : null}

      <div ref={dunyaRef} className="harita-tuvali__dunya">
        <svg className="harita-tuvali__svg" width="1" height="1" aria-hidden="true">
          <g className="harita-tuvali__baglantilar">
            {baglantilar.map((b) => (
              <path
                key={b.id}
                data-baglanti={b.id}
                d={b.yol}
                fill="none"
                stroke={b.renk}
                strokeWidth={b.kalinlik}
                strokeLinecap="round"
              />
            ))}
          </g>

          <g className="harita-tuvali__oklar">
            {gorunenOklar.map(({ ok, yol, uc, ortaX, ortaY }) => {
              const etiket = ok.etiket.trim();
              const etiketGenislik = Math.max(40, etiket.length * 7.2 + 18);
              return (
                <g
                  key={ok.id}
                  data-ok-id={ok.id}
                  className={[
                    'harita-tuvali__ok-grubu',
                    kip !== 'duzenle' ? 'harita-tuvali__ok-grubu--pasif' : '',
                    ok.oneri ? 'harita-tuvali__ok-grubu--oneri' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={(olay) => {
                    olay.stopPropagation();
                    if (kip === 'duzenle') onOkSec(ok.id);
                  }}
                >
                  <path d={yol} className="harita-tuvali__ok-vurus" />
                  <path d={yol} className="harita-tuvali__ok-cizgi" />
                  <polygon points={uc} className="harita-tuvali__ok-ucu" />
                  {etiket ? (
                    <g transform={`translate(${ortaX.toFixed(1)}, ${ortaY.toFixed(1)})`}>
                      <rect
                        x={-etiketGenislik / 2}
                        y={-12}
                        width={etiketGenislik}
                        height={24}
                        rx={12}
                        className="harita-tuvali__ok-etiket-kutusu"
                      />
                      <text className="harita-tuvali__ok-etiket-metin">{etiket}</text>
                    </g>
                  ) : null}
                </g>
              );
            })}
          </g>
        </svg>

        {/* Öneri oklarının onay/red düğmeleri */}
        {kip === 'duzenle'
          ? gorunenOklar
              .filter(({ ok }) => ok.oneri)
              .map(({ ok, ortaX, ortaY }) => (
                <div
                  key={`ok-oneri-${ok.id}`}
                  className="harita-tuvali__ok-oneri"
                  style={{ left: `${ortaX}px`, top: `${ortaY + 28}px` }}
                  onPointerDown={(olay) => olay.stopPropagation()}
                  onClick={(olay) => olay.stopPropagation()}
                >
                  <button
                    type="button"
                    className="harita-tuvali__ok-oneri-dugme harita-tuvali__ok-oneri-dugme--ekle"
                    aria-label="Öneri oku ekle"
                    onClick={() => onOkOneriOnayla(ok.id)}
                  >
                    ✓
                  </button>
                  <button
                    type="button"
                    className="harita-tuvali__ok-oneri-dugme harita-tuvali__ok-oneri-dugme--reddet"
                    aria-label="Öneri oku reddet"
                    onClick={() => onOkOneriReddet(ok.id)}
                  >
                    ✕
                  </button>
                </div>
              ))
          : null}

        {/* Kutular */}
        {yerlesim.liste.map((kutu) => {
          const dugum = dugumHaritasi.get(kutu.id);
          if (!dugum) return null;
          const ustDugum = dugum.ust !== null ? dugumHaritasi.get(dugum.ust) : undefined;
          const ustOneriMi = Boolean(ustDugum?.oneri);
          const katliMi = kip !== 'sina' && katlananlar.has(dugum.id);
          const gizliCocukSayisi = katliMi ? altAgacKimlikleri(veri.dugumler, dugum.id).size : 0;

          return (
            <HaritaKutusu
              key={dugum.id}
              dugum={dugum}
              kokMu={dugum.ust === null}
              zeminRengi={renkler.get(dugum.id) ?? null}
              kip={kip}
              secili={kip === 'duzenle' && seciliId === dugum.id}
              okKaynagiMi={kip === 'duzenle' && okKaynagi === dugum.id}
              tasiniyorMu={tasima?.id === dugum.id}
              birakmaHedefiMi={tasima?.hedefId === dugum.id}
              ustOneriMi={ustOneriMi}
              katliMi={katliMi}
              gizliCocukSayisi={gizliCocukSayisi}
              sinaGizli={sinaGizliler.has(dugum.id)}
              x={kutu.x}
              y={kutu.y}
              onRef={kutuRefAyarla}
              onDokun={onKutuDokun}
              onPointerDownKutu={onPointerDownKutu}
              onOneriOnayla={onOneriOnayla}
              onOneriReddet={onOneriReddet}
              onSinaAc={onSinaAc}
              onAnsiklopediAc={onAnsiklopediAc}
              onKaynakAc={onKaynakAc}
            />
          );
        })}

        {/* Seçili kutunun araç çubuğu: kutunun üstünde yer yoksa altında açılır. */}
        {seciliKutu && seciliDugum ? (
          <div
            className={`harita-arac-cubugu${aracAltta ? ' harita-arac-cubugu--altta' : ''}`}
            role="toolbar"
            aria-label="Kutu eylemleri"
            style={{
              left: `${seciliKutu.x}px`,
              top: aracAltta
                ? `${seciliKutu.y + seciliKutu.yukseklik / 2 + 12}px`
                : `${seciliKutu.y - seciliKutu.yukseklik / 2 - 12}px`,
            }}
            onPointerDown={(olay) => olay.stopPropagation()}
            onClick={(olay) => olay.stopPropagation()}
          >
            <button
              type="button"
              className="harita-arac-cubugu__dugme"
              onClick={() => aracEylemi('alt-dal')}
            >
              Alt dal
            </button>
            <button
              type="button"
              className="harita-arac-cubugu__dugme"
              onClick={() => aracEylemi('duzenle')}
            >
              Düzenle
            </button>
            <button
              type="button"
              className="harita-arac-cubugu__dugme"
              onClick={() => aracEylemi('renk')}
            >
              Renk
            </button>
            <button
              type="button"
              className="harita-arac-cubugu__dugme"
              onClick={() => aracEylemi('ok')}
            >
              Ok çiz
            </button>
            {seciliAltDalVar ? (
              <button
                type="button"
                className="harita-arac-cubugu__dugme"
                onClick={() => aracEylemi('katla')}
              >
                {seciliKatli ? 'Aç' : 'Katla'}
              </button>
            ) : null}
            {seciliDugum.ust !== null ? (
              <button
                type="button"
                className="harita-arac-cubugu__dugme harita-arac-cubugu__dugme--sil"
                onClick={() => aracEylemi('sil')}
              >
                Sil
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Yakınlaştırma + / − düğmeleri */}
      <div
        className="harita-tuvali__yakinlik"
        onPointerDown={(olay) => olay.stopPropagation()}
        onClick={(olay) => olay.stopPropagation()}
      >
        <button
          type="button"
          className="harita-tuvali__yakinlik-dugme"
          aria-label="Yakınlaştır"
          onClick={() => yakinlastir(gorunumRef.current.olcek * 1.2)}
        >
          +
        </button>
        <button
          type="button"
          className="harita-tuvali__yakinlik-dugme"
          aria-label="Uzaklaştır"
          onClick={() => yakinlastir(gorunumRef.current.olcek / 1.2)}
        >
          −
        </button>
      </div>

      {/* Uzun basma sürükleme hayaleti */}
      {tasima ? (
        <div
          className="harita-tuvali__hayalet"
          style={{ left: `${tasima.ekranX}px`, top: `${tasima.ekranY}px` }}
        >
          {tasima.baslik}
        </div>
      ) : null}
    </div>
  );
}

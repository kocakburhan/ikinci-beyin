import type { Map as Harita, ProjectionSpecification } from 'maplibre-gl';
import type { AtlasMotoru, Kadraj, MotorSecenekleri } from '../arayuz';
import { lngLat, yakinlik, zoom } from '../veri';

export const KURE_ESIGI = 2.5;
export const ATLAS_ESIGI = 3.8;
export const KURE_DOLULUK = 0.8;

const MAPLIBRE_FOV_RAD = (36.87 * Math.PI) / 180;
const KURE_ARALIK = 0.2;
const ATLAS_GECIS_ARALIGI = 0.85;
/** Açılışta küreden hedefe yakınlaşma süresi ve haritanın yüklenmesi için en çok bekleme. */
export const ACILIS_UCUS_SURESI = 3200;
const ACILIS_EN_COK_BEKLEME = 2500;
/** Harita çabuk yüklense de küre bir an görünsün diye uçuştan önce en az bu kadar beklenir. */
const ACILIS_EN_AZ_BEKLEME = 1000;

export function kureOlcegiMi(yakinlikDegeri: number): boolean {
  return yakinlikDegeri <= KURE_ESIGI;
}

/**
 * Kürenin görünür alanın kısa kenarının `doluluk` oranını (~%80) doldurması için
 * gereken MapLibre zoom değerini hesaplar.
 */
export function kureZoom(
  genislik: number,
  yukseklik: number,
  enlem = 0,
  doluluk = KURE_DOLULUK,
): number {
  if (genislik <= 0 || yukseklik <= 0) return zoom(2);
  const d = yukseklik / (2 * Math.tan(MAPLIBRE_FOV_RAD / 2));
  const r = 0.5 * doluluk * Math.min(genislik, yukseklik);
  const R = (r * r + r * Math.hypot(r, d)) / d;
  const cosEnlem = Math.cos((Math.min(Math.abs(enlem), 85) * Math.PI) / 180);
  const dunya = R * 2 * Math.PI * cosEnlem;
  return Math.max(0, Math.min(6, Math.log2(dunya / 512)));
}

/** Ekran boyutuna göre küre → düz atlas geçişinin MapLibre zoom eşikleri. */
export function kureEsikleri(
  genislik: number,
  yukseklik: number,
  enlem = 0,
): { taban: number; kure: number; atlas: number } {
  const taban = genislik > 0 && yukseklik > 0 ? kureZoom(genislik, yukseklik, enlem) : zoom(2);
  const kure = Math.max(zoom(KURE_ESIGI), taban + KURE_ARALIK);
  const atlas = Math.max(zoom(ATLAS_ESIGI), kure + ATLAS_GECIS_ARALIGI);
  return { taban, kure, atlas };
}

/** Kadrajın yakınlığını ekran boyutuna göre MapLibre zoom değerine çevirir. */
export function hedefZoom(
  yakinlikDegeri: number,
  genislik: number,
  yukseklik: number,
  enlem = 0,
): number {
  if (!kureOlcegiMi(yakinlikDegeri) || genislik <= 0 || yukseklik <= 0) {
    return zoom(yakinlikDegeri);
  }
  const taban = kureZoom(genislik, yukseklik, enlem);
  const oran = Math.max(0, Math.min(1, (yakinlikDegeri - 2) / (KURE_ESIGI - 2)));
  return taban + oran * KURE_ARALIK;
}

export function kureOlcegiZoomMu(
  zoomDegeri: number,
  genislik: number,
  yukseklik: number,
  enlem = 0,
): boolean {
  const { kure } = kureEsikleri(genislik, yukseklik, enlem);
  return zoomDegeri <= kure + 0.01;
}

/** 1 = tam küre (globe), 0 = tam düz atlas (mercator). */
export function projeksiyonOrani(yakinlikDegeri: number): number {
  if (yakinlikDegeri <= KURE_ESIGI) return 1;
  if (yakinlikDegeri >= ATLAS_ESIGI) return 0;
  return 1 - (yakinlikDegeri - KURE_ESIGI) / (ATLAS_ESIGI - KURE_ESIGI);
}

export function projeksiyonBelirtimi(
  azaltilmisHareket: boolean,
  mevcutYakinlik: number,
  genislik = 0,
  yukseklik = 0,
  enlem = 0,
): ProjectionSpecification {
  if (azaltilmisHareket) {
    return { type: kureOlcegiMi(mevcutYakinlik) ? 'globe' : 'mercator' };
  }
  const { kure, atlas } = kureEsikleri(genislik, yukseklik, enlem);
  return {
    type: [
      'interpolate',
      ['linear'],
      ['zoom'],
      kure,
      'globe',
      atlas,
      'mercator',
    ] as unknown as ProjectionSpecification['type'],
  };
}

export interface UcusPlani {
  anlik: boolean;
  gecisVar: boolean;
  sureMs: number;
  egri: number;
  hedefProjeksiyon: 'globe' | 'mercator';
}

export function ucusPlani(
  baslangicYakinlik: number,
  hedef: Kadraj,
  azaltilmisHareket: boolean,
  ucus?: boolean,
): UcusPlani {
  const anlik = azaltilmisHareket || ucus === false;
  const baslangicKure = kureOlcegiMi(baslangicYakinlik);
  const hedefKure = kureOlcegiMi(hedef.yakinlik);
  const gecisVar = baslangicKure !== hedefKure;
  return {
    anlik,
    gecisVar,
    sureMs: anlik ? 0 : gecisVar ? 1450 : 1100,
    egri: gecisVar ? 1.35 : 1.25,
    hedefProjeksiyon: hedefKure ? 'globe' : 'mercator',
  };
}

function projeksiyonAyniMi(mevcut: ProjectionSpecification | undefined, hedef: ProjectionSpecification): boolean {
  if (!mevcut) return false;
  if (typeof mevcut.type === 'string' && typeof hedef.type === 'string') {
    return mevcut.type === hedef.type;
  }
  return JSON.stringify(mevcut.type) === JSON.stringify(hedef.type);
}

export function kureKur(harita: Harita, secenek: MotorSecenekleri) {
  let sonProjeksiyon: ProjectionSpecification | undefined;
  let kureModunda = kureOlcegiMi(secenek.baslangic.kadraj.yakinlik);
  let sonKureYakinlik = kureModunda ? secenek.baslangic.kadraj.yakinlik : 2;

  function olcu(): { genislik: number; yukseklik: number } {
    const kap = typeof harita.getContainer === 'function' ? harita.getContainer() : secenek.kap;
    return { genislik: kap?.clientWidth ?? 0, yukseklik: kap?.clientHeight ?? 0 };
  }

  function enlemOku(): number {
    const merkez = typeof harita.getCenter === 'function' ? harita.getCenter() : undefined;
    return typeof merkez?.lat === 'number' ? merkez.lat : secenek.baslangic.kadraj.merkez[0];
  }

  function uygula(kureMi: boolean, enlem = enlemOku()) {
    if (typeof harita.setProjection !== 'function') return;
    // isStyleLoaded() kaynakların (karolar) da inmesini bekler; açılışta hiç doğru dönmeyebilir
    // ve küre hiç devreye girmez. Stil ayrıştırılmadıysa setProjection hata verir, aşağıda yakalanır.
    const { genislik, yukseklik } = olcu();
    const belirtim = projeksiyonBelirtimi(
      secenek.azaltilmisHareket,
      kureMi ? 2 : ATLAS_ESIGI,
      genislik,
      yukseklik,
      enlem,
    );
    const mevcut = typeof harita.getProjection === 'function' ? harita.getProjection() : sonProjeksiyon;
    if (projeksiyonAyniMi(mevcut, belirtim)) return;
    try {
      harita.setProjection(belirtim);
      sonProjeksiyon = belirtim;
    } catch {
      // Stil henüz hazır değilse bir sonraki style.load olayında uygulanır.
    }
  }

  const stilHazir = () => {
    sonProjeksiyon = undefined;
    const { genislik, yukseklik } = olcu();
    const enlem = enlemOku();
    uygula(kureModunda, enlem);
    if (kureModunda && genislik > 0 && yukseklik > 0 && typeof harita.jumpTo === 'function') {
      const z = hedefZoom(sonKureYakinlik, genislik, yukseklik, enlem);
      if (Math.abs(harita.getZoom() - z) > 0.05) harita.jumpTo({ zoom: z });
    }
  };

  const hareketBitti = () => {
    const { genislik, yukseklik } = olcu();
    const enlem = enlemOku();
    const z = typeof harita.getZoom === 'function' ? harita.getZoom() : zoom(secenek.baslangic.kadraj.yakinlik);
    kureModunda = kureOlcegiZoomMu(z, genislik, yukseklik, enlem);
    if (secenek.azaltilmisHareket) uygula(kureModunda, enlem);
  };

  const stilVerisi = () => {
    if (typeof harita.getProjection !== 'function') return;
    uygula(kureModunda);
  };

  const boyutDegisti = () => {
    const { genislik, yukseklik } = olcu();
    if (genislik <= 0 || yukseklik <= 0) return;
    const enlem = enlemOku();
    uygula(kureModunda, enlem);
    if (kureModunda && typeof harita.jumpTo === 'function') {
      harita.jumpTo({ zoom: hedefZoom(sonKureYakinlik, genislik, yukseklik, enlem) });
    }
  };

  harita.on('load', stilHazir);
  harita.on('style.load', stilHazir);
  harita.on('styledata', stilVerisi);
  harita.on('moveend', hareketBitti);
  harita.on('resize', boyutDegisti);

  let acilisBekleyisi: (() => void) | undefined;

  /** Önce uzak küre, harita yüklenince (ya da en geç birkaç saniyede) hedefe uzun bir uçuş. */
  function acilisUcusu(kadraj: Kadraj) {
    const { genislik, yukseklik } = olcu();
    const enlem = kadraj.merkez[0];
    kureModunda = true;
    sonKureYakinlik = 2;
    uygula(true, enlem);
    harita.jumpTo({ center: lngLat(kadraj.merkez), zoom: hedefZoom(2, genislik, yukseklik, enlem), pitch: 0, bearing: 0 });
    let bitti = false;
    const ucus = () => {
      if (bitti) return;
      bitti = true;
      window.clearTimeout(zamanlayici);
      window.clearTimeout(kisa);
      harita.off('idle', yuklendi);
      acilisBekleyisi = undefined;
      kureModunda = kureOlcegiMi(kadraj.yakinlik);
      harita.flyTo({
        center: lngLat(kadraj.merkez),
        zoom: hedefZoom(kadraj.yakinlik, genislik, yukseklik, enlem),
        pitch: kadraj.egim ?? 0,
        bearing: kadraj.yon ?? 0,
        duration: ACILIS_UCUS_SURESI,
        curve: 1.1,
        essential: true,
      });
    };
    const baslangic = performance.now();
    let kisa: number | undefined;
    const yuklendi = () => {
      const kalan = ACILIS_EN_AZ_BEKLEME - (performance.now() - baslangic);
      if (kalan > 0) kisa = window.setTimeout(ucus, kalan);
      else ucus();
    };
    const zamanlayici = window.setTimeout(ucus, ACILIS_EN_COK_BEKLEME);
    harita.once('idle', yuklendi);
    // Kullanıcı beklerken haritayı kendisi oynatırsa ya da başka bir kadraj istenirse uçuş yapılmaz.
    acilisBekleyisi = () => {
      bitti = true;
      window.clearTimeout(zamanlayici);
      window.clearTimeout(kisa);
      harita.off('idle', yuklendi);
      acilisBekleyisi = undefined;
    };
  }
  const elleOynatildi = (e: { originalEvent?: unknown }) => {
    if (e.originalEvent) acilisBekleyisi?.();
  };
  harita.on('movestart', elleOynatildi);

  const kadrajaGit: AtlasMotoru['kadrajaGit'] = (kadraj, ayar) => {
    acilisBekleyisi?.();
    if (ayar?.acilis && !secenek.azaltilmisHareket && ayar.ucus !== false) {
      acilisUcusu(kadraj);
      return;
    }
    const { genislik, yukseklik } = olcu();
    const enlem = kadraj.merkez[0];
    const mevcutZ = harita.getZoom();
    const mevcutKure = kureOlcegiZoomMu(mevcutZ, genislik, yukseklik, enlemOku());
    const mevcutYakinlik = mevcutKure ? 2 : yakinlik(mevcutZ);
    const plan = ucusPlani(mevcutYakinlik, kadraj, secenek.azaltilmisHareket, ayar?.ucus);
    const hedefKure = kureOlcegiMi(kadraj.yakinlik);
    kureModunda = hedefKure;
    if (hedefKure) sonKureYakinlik = kadraj.yakinlik;

    const kamera = {
      center: lngLat(kadraj.merkez),
      zoom: hedefZoom(kadraj.yakinlik, genislik, yukseklik, enlem),
      pitch: kadraj.egim ?? 0,
      bearing: kadraj.yon ?? 0,
    };

    if (plan.anlik) {
      uygula(hedefKure, enlem);
      harita.jumpTo(kamera);
      return;
    }

    uygula(hedefKure, enlem);
    harita.flyTo({
      ...kamera,
      duration: plan.sureMs,
      curve: plan.egri,
      essential: true,
    });
  };

  function yokEt() {
    acilisBekleyisi?.();
    if (typeof harita.off === 'function') {
      harita.off('movestart', elleOynatildi);
      harita.off('load', stilHazir);
      harita.off('style.load', stilHazir);
      harita.off('styledata', stilVerisi);
      harita.off('moveend', hareketBitti);
      harita.off('resize', boyutDegisti);
    }
  }

  return { kadrajaGit, yokEt };
}

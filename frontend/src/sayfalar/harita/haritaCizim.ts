/**
 * Zihin haritası geometri yardımcıları ve 2x PNG çizim modülü.
 * Sözleşme: docs/ZIHIN-HARITASI.md §5.2 ("Dışa aktar: Resim"), §5.3.
 */
import type { HaritaDugumu, HaritaOku } from '../../api';
import { dalRengiBul, gorunenRenkler, yaziRengi } from './haritaRenkleri';
import {
  yerlesimHesapla,
  type YerlesimGirdisi,
  type YerlesimKutusu,
} from './haritaYerlesim';
import type { HaritaVerisi } from './tipler';

export interface Nokta {
  x: number;
  y: number;
}

export interface EgriVerisi {
  bas: Nokta;
  kontrol: Nokta;
  son: Nokta;
  orta: Nokta;
  sonAci: number;
}

export interface KutuBoyutu {
  genislik: number;
  yukseklik: number;
}

export interface PngSecenekleri {
  veri: HaritaVerisi;
  katlananlar: ReadonlySet<string>;
  boyutlar?: Readonly<Record<string, KutuBoyutu>>;
  koyuTema?: boolean;
  zeminRengi?: string;
}

/** Kutu merkezinden hedef noktaya giden ışının kutu kenarını kestiği noktayı döner. */
export function kenarNoktasi(
  merkez: Nokta,
  hedef: Nokta,
  genislik: number,
  yukseklik: number,
): Nokta {
  const dx = hedef.x - merkez.x;
  const dy = hedef.y - merkez.y;
  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) {
    return { x: merkez.x, y: merkez.y };
  }
  const yariG = Math.max(1, genislik / 2);
  const yariY = Math.max(1, yukseklik / 2);
  const tx = Math.abs(dx) > 0.001 ? yariG / Math.abs(dx) : Number.POSITIVE_INFINITY;
  const ty = Math.abs(dy) > 0.001 ? yariY / Math.abs(dy) : Number.POSITIVE_INFINITY;
  const t = Math.min(tx, ty);
  return {
    x: merkez.x + dx * t,
    y: merkez.y + dy * t,
  };
}

/** Üst kutu kenarından alt kutu kenarına yumuşak kuadratik Bézier eğrisi. */
export function baglantiEgrisi(ust: YerlesimKutusu, alt: YerlesimKutusu): EgriVerisi {
  const bas = kenarNoktasi({ x: ust.x, y: ust.y }, { x: alt.x, y: alt.y }, ust.genislik, ust.yukseklik);
  const son = kenarNoktasi({ x: alt.x, y: alt.y }, { x: ust.x, y: ust.y }, alt.genislik, alt.yukseklik);

  const dx = son.x - bas.x;
  const dy = son.y - bas.y;
  const uz = Math.hypot(dx, dy);

  const ortaDuzX = (bas.x + son.x) / 2;
  const ortaDuzY = (bas.y + son.y) / 2;

  let kontrolX = ortaDuzX;
  let kontrolY = ortaDuzY;

  if (uz > 1) {
    const nx = -dy / uz;
    const ny = dx / uz;
    const capraz = ust.x * dy - ust.y * dx;
    const yon = capraz >= 0 ? 1 : -1;
    const bukum = Math.min(24, uz * 0.12) * yon;
    kontrolX = ortaDuzX + nx * bukum;
    kontrolY = ortaDuzY + ny * bukum;
  }

  const orta = {
    x: 0.25 * bas.x + 0.5 * kontrolX + 0.25 * son.x,
    y: 0.25 * bas.y + 0.5 * kontrolY + 0.25 * son.y,
  };

  return {
    bas,
    kontrol: { x: kontrolX, y: kontrolY },
    son,
    orta,
    sonAci: Math.atan2(son.y - kontrolY, son.x - kontrolX),
  };
}

/** İki kutu arasındaki çapraz ok için yay eğrisi. */
export function okEgrisi(kaynak: YerlesimKutusu, hedef: YerlesimKutusu): EgriVerisi {
  const bas = kenarNoktasi(
    { x: kaynak.x, y: kaynak.y },
    { x: hedef.x, y: hedef.y },
    kaynak.genislik,
    kaynak.yukseklik,
  );
  const sonHam = kenarNoktasi(
    { x: hedef.x, y: hedef.y },
    { x: kaynak.x, y: kaynak.y },
    hedef.genislik,
    hedef.yukseklik,
  );

  const dx = sonHam.x - bas.x;
  const dy = sonHam.y - bas.y;
  const uz = Math.hypot(dx, dy);

  // Ok ucuna küçük boşluk bırak
  const geri = uz > 14 ? 4 : 0;
  const son =
    uz > 1
      ? { x: sonHam.x - (dx / uz) * geri, y: sonHam.y - (dy / uz) * geri }
      : sonHam;

  const ortaDuzX = (bas.x + son.x) / 2;
  const ortaDuzY = (bas.y + son.y) / 2;
  const bukum = uz > 1 ? Math.min(44, Math.max(18, uz * 0.16)) : 0;
  const kontrol =
    uz > 1
      ? { x: ortaDuzX + (-dy / uz) * bukum, y: ortaDuzY + (dx / uz) * bukum }
      : { x: ortaDuzX, y: ortaDuzY };

  const orta = {
    x: 0.25 * bas.x + 0.5 * kontrol.x + 0.25 * son.x,
    y: 0.25 * bas.y + 0.5 * kontrol.y + 0.25 * son.y,
  };

  return {
    bas,
    kontrol,
    son,
    orta,
    sonAci: Math.atan2(son.y - kontrol.y, son.x - kontrol.x),
  };
}

/** Derinlik arttıkça incelen bağlantı çizgisi kalınlığı. */
export function cizgiKalinligi(derinlik: number): number {
  return Math.max(1.5, 4.4 - derinlik * 0.75);
}

function hexToRgb(hex: string): [number, number, number] {
  const temiz = hex.replace('#', '');
  const sayi = Number.parseInt(temiz, 16);
  return [(sayi >> 16) & 255, (sayi >> 8) & 255, sayi & 255];
}

function rgbKaristir(a: string, b: string, aOrani: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const r = Math.round(ar * aOrani + br * (1 - aOrani));
  const g = Math.round(ag * aOrani + bg * (1 - aOrani));
  const bl = Math.round(ab * aOrani + bb * (1 - aOrani));
  return `#${[r, g, bl].map((k) => Math.max(0, Math.min(255, k)).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

/** Dal renginden temaya uygun okunaklı bağlantı çizgisi rengi üretir. */
export function cizgiRengi(dalRengi: string | null, koyuTema: boolean): string {
  if (!dalRengi) {
    return koyuTema ? '#B0405F' : '#8E2C48';
  }
  return koyuTema
    ? rgbKaristir(dalRengi, '#2A2024', 0.72)
    : rgbKaristir(dalRengi, '#3A2A32', 0.68);
}

/** Koyu tema için kutu zemin rengi (canvas'ta color-mix karşılığı). */
export function kutuZeminRengiCoz(renk: string | null, koyuTema: boolean): string {
  if (!renk) {
    return koyuTema ? '#2A2024' : '#FFFFFF';
  }
  return koyuTema ? rgbKaristir(renk, '#2A2024', 0.38) : renk;
}

/** DOM ölçümü yokken deterministik kutu boyutu tahmini (160–320 px genişlik). */
export function tahminiKutuBoyutu(dugum: HaritaDugumu, kokMu: boolean): KutuBoyutu {
  const baslik = dugum.baslik || 'Başlıksız';
  const enUzunSatir = Math.max(
    baslik.length * (kokMu ? 13 : 10.5),
    ...dugum.aciklama.split('\n').map((s) => s.length * 7.4),
  );
  const genislik = Math.round(Math.max(160, Math.min(320, enUzunSatir + 36)));
  const icGenislik = genislik - 28;
  const baslikSatir = Math.max(1, Math.ceil((baslik.length * (kokMu ? 13 : 10.5)) / icGenislik));

  let aciklamaSatir = 0;
  if (dugum.aciklama) {
    for (const s of dugum.aciklama.split('\n')) {
      aciklamaSatir += Math.max(1, Math.ceil((s.length * 7.4) / icGenislik));
    }
    aciklamaSatir = Math.min(6, aciklamaSatir);
  }

  const cipSatiri = dugum.ansiklopedi.length + dugum.kaynaklar.length > 0 ? 30 : 0;
  const oneriSatiri = dugum.oneri ? 54 : 0;
  const yukseklik = Math.round(
    44 + baslikSatir * (kokMu ? 31 : 25) + aciklamaSatir * 20 + cipSatiri + oneriSatiri,
  );

  return { genislik, yukseklik };
}

/** Dışa aktarılacak (öneri olmayan ve üstü öneri olmayan) düğüm ve okları süzer. */
export function disaAktarimVerisiSuz(veri: HaritaVerisi): {
  dugumler: HaritaDugumu[];
  oklar: HaritaOku[];
} {
  const harita = new Map(veri.dugumler.map((d) => [d.id, d]));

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

  const dugumler = veri.dugumler.filter((d) => !oneriZincirindeMi(d));
  const gecerliIdler = new Set(dugumler.map((d) => d.id));
  const oklar = veri.oklar.filter(
    (o) => !o.oneri && gecerliIdler.has(o.kaynak) && gecerliIdler.has(o.hedef),
  );

  return { dugumler, oklar };
}

/** Metni canvas genişliğine göre satırlara sarar (satır sonlarını korur). */
export function metniSar(
  ctx: CanvasRenderingContext2D,
  metin: string,
  enCokGenislik: number,
  enCokSatir?: number,
): string[] {
  if (!metin) return [];
  const sonuc: string[] = [];

  for (const paragraf of metin.split('\n')) {
    if (paragraf === '') {
      sonuc.push('');
      continue;
    }
    const kelimeler = paragraf.split(/\s+/);
    let satir = '';
    for (const kelime of kelimeler) {
      const aday = satir ? `${satir} ${kelime}` : kelime;
      if (ctx.measureText(aday).width <= enCokGenislik || !satir) {
        satir = aday;
      } else {
        sonuc.push(satir);
        satir = kelime;
      }
    }
    if (satir) sonuc.push(satir);
  }

  if (enCokSatir && sonuc.length > enCokSatir) {
    const kesilmis = sonuc.slice(0, enCokSatir);
    kesilmis[enCokSatir - 1] = `${kesilmis[enCokSatir - 1].replace(/\s+$/, '')}…`;
    return kesilmis;
  }
  return sonuc;
}

function yuvarlakDikdortgen(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  g: number,
  yk: number,
  r: number,
): void {
  const yaricap = Math.min(r, g / 2, yk / 2);
  ctx.beginPath();
  ctx.moveTo(x + yaricap, y);
  ctx.arcTo(x + g, y, x + g, y + yk, yaricap);
  ctx.arcTo(x + g, y + yk, x, y + yk, yaricap);
  ctx.arcTo(x, y + yk, x, y, yaricap);
  ctx.arcTo(x, y, x + g, y, yaricap);
  ctx.closePath();
}

export interface CizimSonucu {
  genislik: number;
  yukseklik: number;
  dugumSayisi: number;
  okSayisi: number;
}

/**
 * Haritayı verilen 2D bağlama (1x mantıksal koordinatlarda; çağıran 2x ölçekler) çizer.
 */
export function haritayiBaglamaCiz(
  ctx: CanvasRenderingContext2D,
  secenekler: PngSecenekleri,
): CizimSonucu {
  const koyuTema = secenekler.koyuTema ?? false;
  const zeminRengi = secenekler.zeminRengi ?? (koyuTema ? '#1E1719' : '#FBF4F1');
  const { dugumler, oklar } = disaAktarimVerisiSuz(secenekler.veri);

  const dugumHaritasi = new Map(dugumler.map((d) => [d.id, d]));
  const girdiler: YerlesimGirdisi[] = dugumler.map((d) => {
    const olculen = secenekler.boyutlar?.[d.id];
    const boyut = olculen ?? tahminiKutuBoyutu(d, d.ust === null);
    return {
      id: d.id,
      ust: d.ust,
      genislik: boyut.genislik,
      yukseklik: boyut.yukseklik,
    };
  });

  const yerlesim = yerlesimHesapla(girdiler, secenekler.katlananlar);
  const renkler = gorunenRenkler(dugumler);

  const kenarPayi = 56;
  const genislik = Math.max(320, Math.ceil(yerlesim.sinir.maxX - yerlesim.sinir.minX + kenarPayi * 2));
  const yukseklik = Math.max(240, Math.ceil(yerlesim.sinir.maxY - yerlesim.sinir.minY + kenarPayi * 2));
  const kaydirX = -yerlesim.sinir.minX + kenarPayi;
  const kaydirY = -yerlesim.sinir.minY + kenarPayi;

  // Tema zemini
  ctx.fillStyle = zeminRengi;
  ctx.fillRect(0, 0, genislik, yukseklik);

  ctx.save();
  ctx.translate(kaydirX, kaydirY);

  // 1. Bağlantı çizgileri
  for (const k of yerlesim.liste) {
    if (k.ust === null) continue;
    const ustKutu = yerlesim.kutular.get(k.ust);
    if (!ustKutu) continue;
    const egri = baglantiEgrisi(ustKutu, k);
    const dal = dalRengiBul(dugumler, k.id);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(egri.bas.x, egri.bas.y);
    ctx.quadraticCurveTo(egri.kontrol.x, egri.kontrol.y, egri.son.x, egri.son.y);
    ctx.strokeStyle = cizgiRengi(dal, koyuTema);
    ctx.lineWidth = cizgiKalinligi(k.derinlik);
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }

  // 2. Oklar (kesik çizgi + ok ucu + ortada etiket)
  const gorunenOklar = oklar.filter(
    (o) => yerlesim.kutular.has(o.kaynak) && yerlesim.kutular.has(o.hedef),
  );
  const okRengi = koyuTema ? '#C4AEB6' : '#766069';

  for (const ok of gorunenOklar) {
    const kaynak = yerlesim.kutular.get(ok.kaynak)!;
    const hedef = yerlesim.kutular.get(ok.hedef)!;
    const egri = okEgrisi(kaynak, hedef);

    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([6, 5]);
    ctx.moveTo(egri.bas.x, egri.bas.y);
    ctx.quadraticCurveTo(egri.kontrol.x, egri.kontrol.y, egri.son.x, egri.son.y);
    ctx.strokeStyle = okRengi;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);

    // Ok ucu
    const ucUz = 10;
    ctx.beginPath();
    ctx.moveTo(egri.son.x, egri.son.y);
    ctx.lineTo(
      egri.son.x - ucUz * Math.cos(egri.sonAci - Math.PI / 6),
      egri.son.y - ucUz * Math.sin(egri.sonAci - Math.PI / 6),
    );
    ctx.lineTo(
      egri.son.x - ucUz * Math.cos(egri.sonAci + Math.PI / 6),
      egri.son.y - ucUz * Math.sin(egri.sonAci + Math.PI / 6),
    );
    ctx.closePath();
    ctx.fillStyle = okRengi;
    ctx.fill();

    // Etiket
    if (ok.etiket.trim()) {
      ctx.font = '700 12px Nunito, system-ui, sans-serif';
      const metinG = ctx.measureText(ok.etiket).width;
      const hapG = metinG + 16;
      const hapY = 24;
      yuvarlakDikdortgen(ctx, egri.orta.x - hapG / 2, egri.orta.y - hapY / 2, hapG, hapY, 12);
      ctx.fillStyle = koyuTema ? '#2A2024' : '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = koyuTema ? '#3D2F35' : '#F1E1E4';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = koyuTema ? '#F3E7EA' : '#3A2A32';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ok.etiket, egri.orta.x, egri.orta.y);
    }
    ctx.restore();
  }

  // 3. Kutular
  for (const k of yerlesim.liste) {
    const dugum = dugumHaritasi.get(k.id);
    if (!dugum) continue;
    const kokMu = k.derinlik === 0;
    const hamRenk = renkler.get(k.id) ?? null;
    const dolgu = kutuZeminRengiCoz(hamRenk, koyuTema);
    const metinRengi = koyuTema
      ? '#F3E7EA'
      : hamRenk
        ? yaziRengi(hamRenk)
        : '#3A2A32';

    const sol = k.x - k.genislik / 2;
    const ust = k.y - k.yukseklik / 2;

    ctx.save();
    yuvarlakDikdortgen(ctx, sol, ust, k.genislik, k.yukseklik, 18);
    ctx.fillStyle = dolgu;
    ctx.fill();
    ctx.lineWidth = kokMu ? 3 : 1.5;
    ctx.strokeStyle = kokMu
      ? koyuTema
        ? '#B0405F'
        : '#8E2C48'
      : koyuTema
        ? '#3D2F35'
        : '#E8D6DA';
    ctx.stroke();

    const icX = sol + 14;
    const icGenislik = k.genislik - 28;
    let imlecY = ust + 16;

    // Başlık
    const baslikPunto = kokMu ? 26 : 20;
    const baslikSatirYukseklik = kokMu ? 31 : 25;
    ctx.font = `700 ${baslikPunto}px Literata, Georgia, serif`;
    ctx.fillStyle = metinRengi;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const baslikSatirlari = metniSar(ctx, dugum.baslik || 'Başlıksız', icGenislik);
    for (const s of baslikSatirlari) {
      ctx.fillText(s, icX, imlecY);
      imlecY += baslikSatirYukseklik;
    }

    // Açıklama
    if (dugum.aciklama) {
      imlecY += 6;
      ctx.font = '400 14px Nunito, system-ui, sans-serif';
      const kalanYukseklik = ust + k.yukseklik - 12 - imlecY;
      const enCokSatir = Math.max(1, Math.floor(kalanYukseklik / 20));
      const aciklamaSatirlari = metniSar(ctx, dugum.aciklama, icGenislik, enCokSatir);
      for (const s of aciklamaSatirlari) {
        ctx.fillText(s, icX, imlecY);
        imlecY += 20;
      }
    }

    ctx.restore();
  }

  ctx.restore();

  return {
    genislik,
    yukseklik,
    dugumSayisi: yerlesim.liste.length,
    okSayisi: gorunenOklar.length,
  };
}

/** Haritanın tamamını (öneriler hariç, katlananlar katlı) 2x ölçekte PNG Blob olarak üretir. */
export async function haritayiPngYap(secenekler: PngSecenekleri): Promise<Blob> {
  const OLCEK = 2;
  const koyuTema =
    secenekler.koyuTema ??
    (typeof document !== 'undefined' && document.documentElement.dataset.tema === 'koyu');
  const zeminRengi =
    secenekler.zeminRengi ??
    (typeof document !== 'undefined'
      ? getComputedStyle(document.documentElement).getPropertyValue('--renk-zemin').trim() ||
        (koyuTema ? '#1E1719' : '#FBF4F1')
      : koyuTema
        ? '#1E1719'
        : '#FBF4F1');

  const { dugumler } = disaAktarimVerisiSuz(secenekler.veri);
  const girdiler: YerlesimGirdisi[] = dugumler.map((d) => {
    const olculen = secenekler.boyutlar?.[d.id];
    const boyut = olculen ?? tahminiKutuBoyutu(d, d.ust === null);
    return { id: d.id, ust: d.ust, genislik: boyut.genislik, yukseklik: boyut.yukseklik };
  });
  const yerlesim = yerlesimHesapla(girdiler, secenekler.katlananlar);

  const kenarPayi = 56;
  const genislik = Math.max(320, Math.ceil(yerlesim.sinir.maxX - yerlesim.sinir.minX + kenarPayi * 2));
  const yukseklik = Math.max(240, Math.ceil(yerlesim.sinir.maxY - yerlesim.sinir.minY + kenarPayi * 2));

  const tuval = document.createElement('canvas');
  tuval.width = genislik * OLCEK;
  tuval.height = yukseklik * OLCEK;
  const ctx = tuval.getContext('2d');
  if (!ctx) {
    throw new Error('Resim oluşturulamadı.');
  }

  ctx.scale(OLCEK, OLCEK);
  haritayiBaglamaCiz(ctx, { ...secenekler, koyuTema, zeminRengi });

  return await new Promise<Blob>((coz, reddet) => {
    tuval.toBlob((blob) => {
      if (blob) coz(blob);
      else reddet(new Error('PNG çıktısı üretilemedi.'));
    }, 'image/png');
  });
}

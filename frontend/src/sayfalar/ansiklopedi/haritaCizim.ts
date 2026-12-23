import type {
  HaritaDugumu,
  HaritaKamera,
  HaritaKenari,
} from './haritaFizigi';
import type { GrupBaglantisi, KonumluBalon } from './haritaGruplama';
import type { WikiTipi } from './tipler';

export interface TipPastelRengi {
  dolgu: string;
  kenar: string;
}

export const ACIK_TIP_RENKLERI: Record<WikiTipi, TipPastelRengi> = {
  kisi: { dolgu: '#F3B6C6', kenar: '#B45370' },
  olay: { dolgu: '#F7C69C', kenar: '#B86A31' },
  yer: { dolgu: '#B2D99B', kenar: '#4C7E32' },
  kurum: { dolgu: '#C9BFE8', kenar: '#67589A' },
  kavram: { dolgu: '#AED5EA', kenar: '#3D7697' },
  donem: { dolgu: '#EED48B', kenar: '#9B7922' },
  tartisma: { dolgu: '#EFA9A0', kenar: '#AD4D43' },
};

export const KOYU_TIP_RENKLERI: Record<WikiTipi, TipPastelRengi> = {
  kisi: { dolgu: '#C97A92', kenar: '#F4B8C9' },
  olay: { dolgu: '#CE9263', kenar: '#F8CCA4' },
  yer: { dolgu: '#85B36E', kenar: '#BFE2AA' },
  kurum: { dolgu: '#978BC2', kenar: '#D2C9F0' },
  kavram: { dolgu: '#75A5C2', kenar: '#B7DCF0' },
  donem: { dolgu: '#C5A75B', kenar: '#F2DC9B' },
  tartisma: { dolgu: '#C9756B', kenar: '#F2B1A9' },
};

export function tipPastelRengi(tip: WikiTipi, koyuMu: boolean): TipPastelRengi {
  return koyuMu ? KOYU_TIP_RENKLERI[tip] : ACIK_TIP_RENKLERI[tip];
}

export interface HaritaTemaRenkleri {
  koyuMu: boolean;
  zemin: string;
  yuzey: string;
  nokta: string;
  metin: string;
  ikincil: string;
  kenar: string;
  kenarVurgu: string;
  kenarGelen: string;
  odakHalkasi: string;
  kaynaksizHalkasi: string;
  baglantisizHalkasi: string;
  etiketYastigi: string;
  etiketKenari: string;
  yaziTipi: string;
}

function cssDegiskeniOku(stiller: CSSStyleDeclaration | null, ad: string, yedek: string): string {
  if (!stiller) return yedek;
  const deger = stiller.getPropertyValue(ad).trim();
  return deger || yedek;
}

export function haritaTemasiOku(
  eleman: HTMLElement | null,
  koyuMu: boolean,
): HaritaTemaRenkleri {
  const stiller =
    eleman && typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
      ? window.getComputedStyle(eleman)
      : null;

  if (koyuMu) {
    return {
      koyuMu: true,
      zemin: cssDegiskeniOku(stiller, '--renk-zemin', '#1E1719'),
      yuzey: cssDegiskeniOku(stiller, '--renk-yuzey', '#2A2024'),
      nokta: 'rgba(196, 174, 182, 0.14)',
      metin: cssDegiskeniOku(stiller, '--renk-metin', '#F3E7EA'),
      ikincil: cssDegiskeniOku(stiller, '--renk-ikincil', '#C4AEB6'),
      kenar: 'rgba(218, 198, 206, 0.44)',
      kenarVurgu: cssDegiskeniOku(stiller, '--renk-baglanti', '#F2A7BA'),
      kenarGelen: cssDegiskeniOku(stiller, '--renk-fistik', '#8FBF73'),
      odakHalkasi: cssDegiskeniOku(stiller, '--renk-baglanti', '#F2A7BA'),
      kaynaksizHalkasi: cssDegiskeniOku(stiller, '--renk-seftali-metin', '#F2C094'),
      baglantisizHalkasi: cssDegiskeniOku(stiller, '--renk-ikincil', '#C4AEB6'),
      etiketYastigi: 'rgba(28, 21, 24, 0.88)',
      etiketKenari: 'rgba(242, 167, 186, 0.52)',
      yaziTipi: 'Nunito, system-ui, -apple-system, sans-serif',
    };
  }

  return {
    koyuMu: false,
    zemin: cssDegiskeniOku(stiller, '--renk-zemin', '#FBF4F1'),
    yuzey: cssDegiskeniOku(stiller, '--renk-yuzey', '#FFFFFF'),
    nokta: 'rgba(118, 96, 105, 0.14)',
    metin: cssDegiskeniOku(stiller, '--renk-metin', '#3A2A32'),
    ikincil: cssDegiskeniOku(stiller, '--renk-ikincil', '#766069'),
    kenar: 'rgba(112, 88, 98, 0.42)',
    kenarVurgu: cssDegiskeniOku(stiller, '--renk-bordo', '#8E2C48'),
    kenarGelen: cssDegiskeniOku(stiller, '--renk-yesil-metin', '#4A7A2C'),
    odakHalkasi: cssDegiskeniOku(stiller, '--renk-bordo', '#8E2C48'),
    kaynaksizHalkasi: cssDegiskeniOku(stiller, '--renk-seftali-metin', '#94501C'),
    baglantisizHalkasi: cssDegiskeniOku(stiller, '--renk-ikincil', '#766069'),
    etiketYastigi: 'rgba(251, 244, 241, 0.92)',
    etiketKenari: 'rgba(142, 44, 72, 0.36)',
    yaziTipi: 'Nunito, system-ui, -apple-system, sans-serif',
  };
}

export function dunyadanEkrana(
  wx: number,
  wy: number,
  kamera: HaritaKamera,
  genislik: number,
  yukseklik: number,
): { x: number; y: number } {
  return {
    x: (wx - kamera.x) * kamera.olcek + genislik * 0.5,
    y: (wy - kamera.y) * kamera.olcek + yukseklik * 0.5,
  };
}

export function ekrandanDunyaya(
  sx: number,
  sy: number,
  kamera: HaritaKamera,
  genislik: number,
  yukseklik: number,
): { x: number; y: number } {
  return {
    x: (sx - genislik * 0.5) / kamera.olcek + kamera.x,
    y: (sy - yukseklik * 0.5) / kamera.olcek + kamera.y,
  };
}

/**
 * Verilen ekran koordinatına en yakın (ve dokunma yarıçapı içindeki) görünür düğümü bulur.
 */
export function ekranNoktasindakiDugumuBul(
  dugumler: readonly HaritaDugumu[],
  gorunurIdler: ReadonlySet<string>,
  kamera: HaritaKamera,
  genislik: number,
  yukseklik: number,
  ekranX: number,
  ekranY: number,
  enAzDokunmaYaricapi = 20,
): HaritaDugumu | null {
  let enYakin: HaritaDugumu | null = null;
  let enKucukMesafeKare = Infinity;

  for (const dugum of dugumler) {
    if (!gorunurIdler.has(dugum.id)) continue;
    const ekran = dunyadanEkrana(dugum.x, dugum.y, kamera, genislik, yukseklik);
    const dx = ekranX - ekran.x;
    const dy = ekranY - ekran.y;
    const mesafeKare = dx * dx + dy * dy;
    const etkinYaricap = Math.max(enAzDokunmaYaricapi, dugum.yaricap * kamera.olcek + 6);

    if (mesafeKare <= etkinYaricap * etkinYaricap && mesafeKare < enKucukMesafeKare) {
      enKucukMesafeKare = mesafeKare;
      enYakin = dugum;
    }
  }

  return enYakin;
}

export interface HaritaCizimSecenekleri {
  dugumler: readonly HaritaDugumu[];
  kenarlar: readonly HaritaKenari[];
  gorunurIdler: ReadonlySet<string>;
  kamera: HaritaKamera;
  genislik: number;
  yukseklik: number;
  odakId?: string;
  uzerindekiId?: string;
  kaynaksizVurgula: boolean;
  baglantisizVurgula: boolean;
  disBaglantiIdler?: ReadonlySet<string>;
  tema: HaritaTemaRenkleri;
}

function etiketKisalt(baslik: string, sinir = 24): string {
  const temiz = baslik.trim();
  if (temiz.length <= sinir) return temiz;
  return `${temiz.slice(0, sinir - 1).trimEnd()}…`;
}

function noktaIzgarasiCiz(
  ctx: CanvasRenderingContext2D,
  kamera: HaritaKamera,
  genislik: number,
  yukseklik: number,
  renk: string,
): void {
  let dunyaAdimi = 34;
  if (kamera.olcek < 0.5) dunyaAdimi = 68;
  else if (kamera.olcek > 1.7) dunyaAdimi = 22;

  const ekranAdimi = dunyaAdimi * kamera.olcek;
  if (ekranAdimi < 10) return;

  const solDunya = ekrandanDunyaya(0, 0, kamera, genislik, yukseklik);
  const sagAltDunya = ekrandanDunyaya(genislik, yukseklik, kamera, genislik, yukseklik);

  const basX = Math.floor(solDunya.x / dunyaAdimi) * dunyaAdimi;
  const basY = Math.floor(solDunya.y / dunyaAdimi) * dunyaAdimi;

  ctx.fillStyle = renk;
  const noktaYaricapi = kamera.olcek > 1.3 ? 1.35 : 1.1;

  for (let wx = basX; wx <= sagAltDunya.x; wx += dunyaAdimi) {
    const sx = (wx - kamera.x) * kamera.olcek + genislik * 0.5;
    for (let wy = basY; wy <= sagAltDunya.y; wy += dunyaAdimi) {
      const sy = (wy - kamera.y) * kamera.olcek + yukseklik * 0.5;
      ctx.beginPath();
      ctx.arc(sx, sy, noktaYaricapi, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function okUcuCiz(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  aci: number,
  boyut: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - boyut * Math.cos(aci - 0.42), y - boyut * Math.sin(aci - 0.42));
  ctx.lineTo(x - boyut * Math.cos(aci + 0.42), y - boyut * Math.sin(aci + 0.42));
  ctx.closePath();
  ctx.fill();
}

interface EtiketKutusu {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface EkranDugumu {
  id: string;
  x: number;
  y: number;
  r: number;
}

function kutularCakisiyorMu(a: EtiketKutusu, b: EtiketKutusu, pay = 2): boolean {
  return !(a.x2 + pay < b.x1 || a.x1 - pay > b.x2 || a.y2 + pay < b.y1 || a.y1 - pay > b.y2);
}

function daireKutuCakisiyorMu(cx: number, cy: number, cr: number, kutu: EtiketKutusu): boolean {
  const yakinX = Math.max(kutu.x1, Math.min(cx, kutu.x2));
  const yakinY = Math.max(kutu.y1, Math.min(cy, kutu.y2));
  const dx = cx - yakinX;
  const dy = cy - yakinY;
  return dx * dx + dy * dy < cr * cr;
}

function kutuyuSinirla(
  kutu: EtiketKutusu,
  genislik: number,
  yukseklik: number,
  marj: number,
): EtiketKutusu {
  const w = kutu.x2 - kutu.x1;
  const h = kutu.y2 - kutu.y1;
  let x1 = kutu.x1;
  let y1 = kutu.y1;

  if (x1 < marj) x1 = marj;
  else if (x1 + w > genislik - marj) x1 = Math.max(marj, genislik - marj - w);

  if (y1 < marj) y1 = marj;
  else if (y1 + h > yukseklik - marj) y1 = Math.max(marj, yukseklik - marj - h);

  return { x1, y1, x2: x1 + w, y2: y1 + h };
}

function adayEtiketKutulari(
  nx: number,
  ny: number,
  nr: number,
  kutuW: number,
  kutuH: number,
): EtiketKutusu[] {
  const g = 6;
  const diag = nr * 0.72 + 4;
  return [
    // Alt
    { x1: nx - kutuW * 0.5, y1: ny + nr + g, x2: nx + kutuW * 0.5, y2: ny + nr + g + kutuH },
    // Üst
    { x1: nx - kutuW * 0.5, y1: ny - nr - g - kutuH, x2: nx + kutuW * 0.5, y2: ny - nr - g },
    // Sağ
    { x1: nx + nr + g, y1: ny - kutuH * 0.5, x2: nx + nr + g + kutuW, y2: ny + kutuH * 0.5 },
    // Sol
    { x1: nx - nr - g - kutuW, y1: ny - kutuH * 0.5, x2: nx - nr - g, y2: ny + kutuH * 0.5 },
    // Sağ-Alt
    { x1: nx + diag, y1: ny + diag, x2: nx + diag + kutuW, y2: ny + diag + kutuH },
    // Sol-Alt
    { x1: nx - diag - kutuW, y1: ny + diag, x2: nx - diag, y2: ny + diag + kutuH },
    // Sağ-Üst
    { x1: nx + diag, y1: ny - diag - kutuH, x2: nx + diag + kutuW, y2: ny - diag },
    // Sol-Üst
    { x1: nx - diag - kutuW, y1: ny - diag - kutuH, x2: nx - diag, y2: ny - diag },
  ];
}

function hexRgba(hex: string, alfa: number): string {
  const temiz = hex.replace('#', '');
  if (temiz.length !== 6) return hex;
  const r = parseInt(temiz.slice(0, 2), 16);
  const g = parseInt(temiz.slice(2, 4), 16);
  const b = parseInt(temiz.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alfa})`;
}

function yuvarlakYastikCiz(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  cizgiRengi?: string,
): void {
  if (typeof ctx.quadraticCurveTo === 'function') {
    const cr = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + cr, y);
    ctx.lineTo(x + w - cr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + cr);
    ctx.lineTo(x + w, y + h - cr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - cr, y + h);
    ctx.lineTo(x + cr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - cr);
    ctx.lineTo(x, y + cr);
    ctx.quadraticCurveTo(x, y, x + cr, y);
    ctx.closePath();
    ctx.fill();
    if (cizgiRengi) {
      ctx.strokeStyle = cizgiRengi;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    return;
  }

  ctx.fillRect(x, y, w, h);
}

/**
 * Bağlantı haritasının tamamını Canvas 2D üzerine çizer.
 */
export function haritayiCiz(
  ctx: CanvasRenderingContext2D,
  secenekler: HaritaCizimSecenekleri,
): void {
  const {
    dugumler,
    kenarlar,
    gorunurIdler,
    kamera,
    genislik,
    yukseklik,
    odakId,
    uzerindekiId,
    kaynaksizVurgula,
    baglantisizVurgula,
    disBaglantiIdler,
    tema,
  } = secenekler;

  // 1. Zemin ve hafif noktalı ızgara
  ctx.save();
  ctx.fillStyle = tema.zemin;
  ctx.fillRect(0, 0, genislik, yukseklik);
  noktaIzgarasiCiz(ctx, kamera, genislik, yukseklik, tema.nokta);

  // Vurgu kümesi (odak veya hover aktifse komşuları belirle)
  const aktifMerkezId =
    odakId && gorunurIdler.has(odakId)
      ? odakId
      : uzerindekiId && gorunurIdler.has(uzerindekiId)
        ? uzerindekiId
        : undefined;

  const komsuSeti = new Set<string>();
  const ekranKonumlari = new Map<string, EkranDugumu>();
  const ekranDugumleri: EkranDugumu[] = [];

  for (const d of dugumler) {
    if (!gorunurIdler.has(d.id)) continue;
    const p = dunyadanEkrana(d.x, d.y, kamera, genislik, yukseklik);
    const r = Math.max(3.5, Math.min(22, d.yaricap * kamera.olcek));
    const ekranKonum: EkranDugumu = { id: d.id, x: p.x, y: p.y, r };
    ekranKonumlari.set(d.id, ekranKonum);

    if (
      p.x >= -r - 36 &&
      p.x <= genislik + r + 36 &&
      p.y >= -r - 36 &&
      p.y <= yukseklik + r + 36
    ) {
      ekranDugumleri.push(ekranKonum);
    }

    if (aktifMerkezId && d.id === aktifMerkezId) {
      for (const k of d.gidenler) {
        if (gorunurIdler.has(k)) komsuSeti.add(k);
      }
      for (const k of d.gelenler) {
        if (gorunurIdler.has(k)) komsuSeti.add(k);
      }
    }
  }

  const vurguModu = Boolean(aktifMerkezId);

  // 2. Kenarlar ve yön okları (varsayılan çok soluk; vurgu modunda yalnız ilgili bağlantılar belirgin ve ok uçlu)
  const normalCizgiKalinligi = Math.max(0.85, Math.min(1.4, 1.05 * Math.pow(kamera.olcek, 0.3)));
  const vurguluCizgiKalinligi = Math.max(1.85, Math.min(2.9, 2.05 * Math.pow(kamera.olcek, 0.35)));

  for (const kenar of kenarlar) {
    if (!gorunurIdler.has(kenar.kaynak) || !gorunurIdler.has(kenar.hedef)) continue;
    const a = ekranKonumlari.get(kenar.kaynak);
    const b = ekranKonumlari.get(kenar.hedef);
    if (!a || !b) continue;

    // Ekran dışı kenarları atla (basit culling)
    const marj = 60;
    if (
      Math.max(a.x, b.x) < -marj ||
      Math.min(a.x, b.x) > genislik + marj ||
      Math.max(a.y, b.y) < -marj ||
      Math.min(a.y, b.y) > yukseklik + marj
    ) {
      continue;
    }

    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const mesafe = Math.hypot(dx, dy);
    if (mesafe < 2) continue;

    const aci = Math.atan2(dy, dx);
    const gidenVurgulu = aktifMerkezId === kenar.kaynak;
    const gelenVurgulu = aktifMerkezId === kenar.hedef;
    const kenarVurgulu = gidenVurgulu || gelenVurgulu;

    ctx.save();
    if (kenarVurgulu) {
      ctx.strokeStyle = gidenVurgulu || kenar.ciftYonlu ? tema.kenarVurgu : tema.kenarGelen;
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = vurguluCizgiKalinligi;
      ctx.globalAlpha = 0.94;
    } else {
      ctx.strokeStyle = tema.kenar;
      ctx.fillStyle = tema.kenar;
      ctx.lineWidth = normalCizgiKalinligi;
      ctx.globalAlpha = vurguModu ? 0.06 : 0.22;
    }

    const basX = a.x + Math.cos(aci) * (a.r + 1.5);
    const basY = a.y + Math.sin(aci) * (a.r + 1.5);
    const bitX = b.x - Math.cos(aci) * (b.r + 2.5);
    const bitY = b.y - Math.sin(aci) * (b.r + 2.5);

    if (mesafe > a.r + b.r + 5) {
      ctx.beginPath();
      ctx.moveTo(basX, basY);
      ctx.lineTo(bitX, bitY);
      ctx.stroke();

      // Ok uçları yalnızca vurgulu bağlantılarda çizilir
      if (kenarVurgulu) {
        const okBoyutu = Math.max(6, Math.min(9.5, 7.5 * Math.pow(kamera.olcek, 0.35)));
        okUcuCiz(ctx, bitX, bitY, aci, okBoyutu);
        if (kenar.ciftYonlu) {
          okUcuCiz(ctx, basX, basY, aci + Math.PI, okBoyutu);
        }
      }
    }
    ctx.restore();
  }

  // 3. Düğümler (yumuşak ışıklı pastel gövdeler; odak ve vurgulu düğümler üstte)
  const gorunurDugumler: HaritaDugumu[] = [];
  for (const d of dugumler) {
    if (gorunurIdler.has(d.id)) gorunurDugumler.push(d);
  }

  const cizimSirasi = [...gorunurDugumler].sort((a, b) => {
    const katman = (d: HaritaDugumu): number => {
      if (d.id === odakId) return 3;
      if (d.id === uzerindekiId) return 2;
      if (komsuSeti.has(d.id)) return 1;
      return 0;
    };
    return katman(a) - katman(b);
  });

  const isikEfektiAktif = gorunurDugumler.length <= 360;
  const gradyanDestekli = typeof ctx.createRadialGradient === 'function';

  for (const dugum of cizimSirasi) {
    const konum = ekranKonumlari.get(dugum.id);
    if (!konum) continue;

    if (
      konum.x < -konum.r - 32 ||
      konum.x > genislik + konum.r + 32 ||
      konum.y < -konum.r - 32 ||
      konum.y > yukseklik + konum.r + 32
    ) {
      continue;
    }

    const odakMi = dugum.id === odakId;
    const uzerindeMi = dugum.id === uzerindekiId;
    const komsuMu = komsuSeti.has(dugum.id);
    const ilgiliMi = !vurguModu || odakMi || uzerindeMi || komsuMu;
    const ozelVurguKaynaksiz = kaynaksizVurgula && dugum.kaynaksiz;
    const ozelVurguBaglantisiz = baglantisizVurgula && dugum.baglantisiz;

    const renk = tipPastelRengi(dugum.sayfa.tip, tema.koyuMu);

    ctx.save();
    ctx.globalAlpha = ilgiliMi || ozelVurguKaynaksiz || ozelVurguBaglantisiz ? 1 : 0.22;

    // Yumuşak pastel ışık halesi
    if (ilgiliMi && (isikEfektiAktif || odakMi || uzerindeMi)) {
      const haleCarpani = odakMi ? 2.6 : uzerindeMi ? 2.25 : 1.9;
      const haleYaricapi = konum.r * haleCarpani;
      const haleAlfas = odakMi
        ? tema.koyuMu
          ? 0.42
          : 0.34
        : uzerindeMi
          ? tema.koyuMu
            ? 0.34
            : 0.26
          : tema.koyuMu
            ? 0.24
            : 0.18;

      if (gradyanDestekli) {
        const grad = ctx.createRadialGradient(
          konum.x,
          konum.y,
          konum.r * 0.45,
          konum.x,
          konum.y,
          haleYaricapi,
        );
        grad.addColorStop(0, hexRgba(renk.dolgu, haleAlfas));
        grad.addColorStop(1, hexRgba(renk.dolgu, 0));
        ctx.beginPath();
        ctx.arc(konum.x, konum.y, haleYaricapi, 0, Math.PI * 2);
        ctx.fillStyle = grad;
        ctx.fill();
      } else {
        ctx.save();
        ctx.globalAlpha = haleAlfas * 0.55;
        ctx.beginPath();
        ctx.arc(konum.x, konum.y, konum.r * 1.48, 0, Math.PI * 2);
        ctx.fillStyle = renk.dolgu;
        ctx.fill();
        ctx.restore();
      }
    }

    // Özel vurgular: kaynaksız veya bağlantısız dış halkası
    if (ozelVurguKaynaksiz) {
      ctx.save();
      ctx.beginPath();
      ctx.setLineDash([4, 3]);
      ctx.arc(konum.x, konum.y, konum.r + 4.5, 0, Math.PI * 2);
      ctx.strokeStyle = tema.kaynaksizHalkasi;
      ctx.lineWidth = 1.9;
      ctx.stroke();
      ctx.restore();
    }

    if (ozelVurguBaglantisiz) {
      ctx.save();
      ctx.beginPath();
      ctx.setLineDash([2, 3]);
      ctx.arc(
        konum.x,
        konum.y,
        konum.r + (ozelVurguKaynaksiz ? 8.5 : 4.5),
        0,
        Math.PI * 2,
      );
      ctx.strokeStyle = tema.baglantisizHalkasi;
      ctx.lineWidth = 1.7;
      ctx.stroke();
      ctx.restore();
    }

    // Odak veya hover dış halkası
    if (odakMi || uzerindeMi) {
      ctx.beginPath();
      ctx.arc(konum.x, konum.y, konum.r + (odakMi ? 4.5 : 3), 0, Math.PI * 2);
      ctx.strokeStyle = tema.odakHalkasi;
      ctx.lineWidth = odakMi ? 2.2 : 1.4;
      ctx.globalAlpha = odakMi ? 0.96 : 0.7;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Düğüm gövdesi
    ctx.beginPath();
    ctx.arc(konum.x, konum.y, konum.r, 0, Math.PI * 2);
    ctx.fillStyle = renk.dolgu;
    ctx.fill();

    ctx.lineWidth = odakMi ? 2 : komsuMu || uzerindeMi ? 1.5 : 1.1;
    ctx.strokeStyle = odakMi ? tema.odakHalkasi : renk.kenar;
    ctx.stroke();

    // Konu dışına bağlantısı olan maddeler için hafif köşe işareti
    if (disBaglantiIdler?.has(dugum.id) && konum.r >= 5) {
      const disX = konum.x + konum.r * 0.78;
      const disY = konum.y - konum.r * 0.78;
      ctx.beginPath();
      ctx.arc(disX, disY, 2.7, 0, Math.PI * 2);
      ctx.fillStyle = tema.yuzey;
      ctx.fill();
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = tema.ikincil;
      ctx.stroke();
    }

    ctx.restore();
  }

  // 4. Etiketler (çoklu konumla düğüm + etiket çarpışmalarını ve kırpılmayı önle; odak her zaman okunaklı)
  const etiketAdaylari = [...gorunurDugumler].sort((a, b) => {
    const oncelik = (d: HaritaDugumu): number => {
      if (d.id === odakId) return 4000;
      if (d.id === uzerindekiId) return 3000;
      if (komsuSeti.has(d.id)) return 2000 + d.derece;
      return d.derece;
    };
    return oncelik(b) - oncelik(a);
  });

  const yerlesenKutular: EtiketKutusu[] = [];
  const yaziBoyutu = Math.max(11, Math.min(13.5, 11.5 * Math.pow(kamera.olcek, 0.2)));

  // Varsayılan yakınlıkta yalnız en önemli etiketler; yakınlaştırdıkça daha fazlası
  const maxEtiketSayisi =
    kamera.olcek < 0.35
      ? 8
      : kamera.olcek < 0.6
        ? 16
        : kamera.olcek < 0.9
          ? 28
          : kamera.olcek < 1.3
            ? 52
            : 110;

  interface CizilecekEtiket {
    metin: string;
    kutu: EtiketKutusu;
    odakMi: boolean;
    uzerindeMi: boolean;
    komsuMu: boolean;
    font: string;
  }

  const cizilecekEtiketler: CizilecekEtiket[] = [];
  const kenarMarj = 8;

  for (const dugum of etiketAdaylari) {
    const odakMi = dugum.id === odakId;
    const uzerindeMi = dugum.id === uzerindekiId;
    const zorunluMu = odakMi || uzerindeMi;

    if (!zorunluMu && cizilecekEtiketler.length >= maxEtiketSayisi) break;

    const konum = ekranKonumlari.get(dugum.id);
    if (!konum) continue;

    if (
      !zorunluMu &&
      (konum.x < -40 || konum.x > genislik + 40 || konum.y < -30 || konum.y > yukseklik + 30)
    ) {
      continue;
    }

    const komsuMu = komsuSeti.has(dugum.id);

    // Vurgu modundayken alakasız düğümlerin etiketlerini kalabalık etmesin diye atla
    if (vurguModu && !zorunluMu && !komsuMu && kamera.olcek < 1.35) {
      continue;
    }

    const etiket = etiketKisalt(dugum.sayfa.baslik, odakMi ? 32 : 24);
    const font = `${odakMi || uzerindeMi ? 700 : 600} ${yaziBoyutu}px ${tema.yaziTipi}`;
    ctx.font = font;
    const olcum = ctx.measureText(etiket);
    const metinGenisligi = Math.max(24, olcum.width || etiket.length * 6.5);
    const yastikX = 6;
    const yastikY = 3;
    const kutuW = metinGenisligi + yastikX * 2;
    const kutuH = yaziBoyutu + yastikY * 2 + 1;

    const adaylar = adayEtiketKutulari(konum.x, konum.y, konum.r, kutuW, kutuH);
    let secilenKutu: EtiketKutusu | null = null;
    let enDusukCeza = Infinity;

    for (let ai = 0; ai < adaylar.length; ai += 1) {
      const ham = adaylar[ai];
      const kirpildi =
        ham.x1 < kenarMarj ||
        ham.x2 > genislik - kenarMarj ||
        ham.y1 < kenarMarj ||
        ham.y2 > yukseklik - kenarMarj;

      if (!zorunluMu && kirpildi) continue;

      const kutu = zorunluMu ? kutuyuSinirla(ham, genislik, yukseklik, kenarMarj) : ham;

      let etiketCakismasi = 0;
      for (const mevcut of yerlesenKutular) {
        if (kutularCakisiyorMu(kutu, mevcut, 3)) {
          etiketCakismasi += 1;
          if (!zorunluMu) break;
        }
      }
      if (!zorunluMu && etiketCakismasi > 0) continue;

      let dugumCakismasi = 0;
      for (const diger of ekranDugumleri) {
        if (diger.id === dugum.id) continue;
        if (daireKutuCakisiyorMu(diger.x, diger.y, diger.r + 3.5, kutu)) {
          dugumCakismasi += 1;
          if (!zorunluMu) break;
        }
      }
      if (!zorunluMu && dugumCakismasi > 0) continue;

      if (!zorunluMu) {
        secilenKutu = kutu;
        break;
      }

      const ceza = etiketCakismasi * 120 + dugumCakismasi * 60 + (kirpildi ? 25 : 0) + ai * 2;
      if (ceza < enDusukCeza) {
        enDusukCeza = ceza;
        secilenKutu = kutu;
        if (ceza === 0) break;
      }
    }

    if (!secilenKutu) continue;

    yerlesenKutular.push(secilenKutu);
    cizilecekEtiketler.push({
      metin: etiket,
      kutu: secilenKutu,
      odakMi,
      uzerindeMi,
      komsuMu,
      font,
    });
  }

  // Normal etiketleri önce, odak/hover etiketlerini en üstte çiz
  cizilecekEtiketler.sort((a, b) => {
    const oncelik = (e: CizilecekEtiket): number => (e.odakMi ? 2 : e.uzerindeMi ? 1 : 0);
    return oncelik(a) - oncelik(b);
  });

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const e of cizilecekEtiketler) {
    const kutuW = e.kutu.x2 - e.kutu.x1;
    const kutuH = e.kutu.y2 - e.kutu.y1;
    const ortaX = (e.kutu.x1 + e.kutu.x2) * 0.5;
    const ortaY = (e.kutu.y1 + e.kutu.y2) * 0.5;
    const zorunluMu = e.odakMi || e.uzerindeMi;

    ctx.save();
    ctx.font = e.font;
    ctx.globalAlpha = !vurguModu || zorunluMu || e.komsuMu ? 0.98 : 0.42;

    ctx.fillStyle = tema.etiketYastigi;
    yuvarlakYastikCiz(
      ctx,
      e.kutu.x1,
      e.kutu.y1,
      kutuW,
      kutuH,
      6,
      zorunluMu ? tema.etiketKenari : undefined,
    );

    ctx.fillStyle = e.odakMi ? tema.odakHalkasi : tema.metin;
    ctx.fillText(e.metin, ortaX, ortaY);
    ctx.restore();
  }

  ctx.restore();
}

const ACIK_BALON_PALETI: readonly TipPastelRengi[] = [
  { dolgu: '#F5DFB0', kenar: '#A67C2E' }, // sıcak altın (dönem)
  { dolgu: '#F7C9D6', kenar: '#A34866' }, // toz pembe
  { dolgu: '#C8E3B5', kenar: '#4C7E32' }, // fıstık yeşili
  { dolgu: '#FAD5B4', kenar: '#B3662C' }, // şeftali
  { dolgu: '#D6CEEE', kenar: '#67589A' }, // lila
  { dolgu: '#BFE0F0', kenar: '#3D7697' }, // gök mavisi
];

const KOYU_BALON_PALETI: readonly TipPastelRengi[] = [
  { dolgu: '#5A4A28', kenar: '#EED48B' },
  { dolgu: '#5C3140', kenar: '#F2A7BA' },
  { dolgu: '#334C2C', kenar: '#A6D08A' },
  { dolgu: '#5C3E2A', kenar: '#F2C094' },
  { dolgu: '#3E3659', kenar: '#D2C9F0' },
  { dolgu: '#2C4657', kenar: '#B7DCF0' },
];

function balonRengiBul(balon: KonumluBalon, tema: HaritaTemaRenkleri): TipPastelRengi {
  if (balon.ozelGrupMu) {
    return tema.koyuMu
      ? { dolgu: '#342A2E', kenar: '#9D8690' }
      : { dolgu: '#F3E9E5', kenar: '#8A737C' };
  }
  const palet = tema.koyuMu ? KOYU_BALON_PALETI : ACIK_BALON_PALETI;
  return palet[balon.renkIndeksi % palet.length];
}

function metniSatirlaraBol(
  ctx: CanvasRenderingContext2D,
  metin: string,
  maxGenislik: number,
  maxSatir: number,
): string[] {
  const temiz = metin.trim();
  if (!temiz) return [];

  const kelimeler = temiz.split(/\s+/);
  const satirlar: string[] = [];
  let mevcut = '';

  const genislikOlc = (s: string): number => {
    const m = ctx.measureText(s);
    return m.width || s.length * 6.5;
  };

  const kisalt = (s: string): string => {
    if (genislikOlc(s) <= maxGenislik) return s;
    let kes = s;
    while (kes.length > 2 && genislikOlc(`${kes}…`) > maxGenislik) {
      kes = kes.slice(0, -1).trimEnd();
    }
    return `${kes}…`;
  };

  for (let i = 0; i < kelimeler.length; i += 1) {
    const kelime = kelimeler[i];
    const aday = mevcut ? `${mevcut} ${kelime}` : kelime;
    if (genislikOlc(aday) <= maxGenislik) {
      mevcut = aday;
    } else if (!mevcut) {
      satirlar.push(kisalt(kelime));
      if (satirlar.length >= maxSatir) return satirlar;
    } else {
      if (satirlar.length + 1 >= maxSatir) {
        const kalan = [mevcut, ...kelimeler.slice(i)].join(' ');
        satirlar.push(kisalt(kalan));
        return satirlar;
      }
      satirlar.push(mevcut);
      mevcut = kelime;
    }
  }

  if (mevcut && satirlar.length < maxSatir) {
    satirlar.push(kisalt(mevcut));
  }
  return satirlar;
}

/**
 * Verilen ekran koordinatındaki en yakın balonu bulur.
 */
export function ekranNoktasindakiBalonuBul(
  balonlar: readonly KonumluBalon[],
  kamera: HaritaKamera,
  genislik: number,
  yukseklik: number,
  ekranX: number,
  ekranY: number,
  enAzDokunmaYaricapi = 28,
): KonumluBalon | null {
  let enYakin: KonumluBalon | null = null;
  let enKucukMesafeKare = Infinity;

  for (const balon of balonlar) {
    const ekran = dunyadanEkrana(balon.x, balon.y, kamera, genislik, yukseklik);
    const dx = ekranX - ekran.x;
    const dy = ekranY - ekran.y;
    const mesafeKare = dx * dx + dy * dy;
    const etkinR = Math.max(enAzDokunmaYaricapi, balon.yaricap * kamera.olcek + 6);

    if (mesafeKare <= etkinR * etkinR && mesafeKare < enKucukMesafeKare) {
      enKucukMesafeKare = mesafeKare;
      enYakin = balon;
    }
  }

  return enYakin;
}

export interface HaritaBalonCizimSecenekleri {
  balonlar: readonly KonumluBalon[];
  baglantilar: readonly GrupBaglantisi[];
  kamera: HaritaKamera;
  genislik: number;
  yukseklik: number;
  uzerindekiId?: string;
  tema: HaritaTemaRenkleri;
}

/**
 * Düzey 0 (Dönemler) ve Düzey 1 (Konular) balon haritasını çizer.
 */
export function balonHaritasiCiz(
  ctx: CanvasRenderingContext2D,
  secenekler: HaritaBalonCizimSecenekleri,
): void {
  const { balonlar, baglantilar, kamera, genislik, yukseklik, uzerindekiId, tema } = secenekler;

  ctx.save();
  ctx.fillStyle = tema.zemin;
  ctx.fillRect(0, 0, genislik, yukseklik);
  noktaIzgarasiCiz(ctx, kamera, genislik, yukseklik, tema.nokta);

  const ekranKonumlari = new Map<string, { x: number; y: number; r: number; balon: KonumluBalon }>();
  for (const balon of balonlar) {
    const p = dunyadanEkrana(balon.x, balon.y, kamera, genislik, yukseklik);
    const r = Math.max(22, Math.min(115, balon.yaricap * kamera.olcek));
    ekranKonumlari.set(balon.id, { x: p.x, y: p.y, r, balon });
  }

  const vurguModu = Boolean(uzerindekiId && ekranKonumlari.has(uzerindekiId));
  const vurguluKomsular = new Set<string>();
  if (vurguModu && uzerindekiId) {
    for (const b of baglantilar) {
      if (b.kaynak === uzerindekiId) vurguluKomsular.add(b.hedef);
      else if (b.hedef === uzerindekiId) vurguluKomsular.add(b.kaynak);
    }
  }

  // 1. Birleşik balon bağlantıları (soluk, kalınlık bağlantı sayısıyla orantılı)
  const kavisDestekli = typeof ctx.quadraticCurveTo === 'function';
  const vurguluEtiketler: Array<{ x: number; y: number; metin: string }> = [];

  for (const bag of baglantilar) {
    const a = ekranKonumlari.get(bag.kaynak);
    const b = ekranKonumlari.get(bag.hedef);
    if (!a || !b) continue;

    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const mesafe = Math.hypot(dx, dy);
    if (mesafe < 2) continue;

    const ilgili = vurguModu && (bag.kaynak === uzerindekiId || bag.hedef === uzerindekiId);
    const kalinlik = Math.max(1.2, Math.min(7.5, (1.1 + Math.sqrt(bag.sayi) * 0.95) * Math.pow(kamera.olcek, 0.25)));

    // Aynı yatay/dikey çizgideki uzak balonların çizgisi aradaki balonların üstünden geçmesin diye kavis ver
    const ortaX = (a.x + b.x) * 0.5;
    const ortaY = (a.y + b.y) * 0.5;
    const dikX = -dy / mesafe;
    const dikY = dx / mesafe;
    const kavisMiktari = Math.min(95, Math.max(18, mesafe * 0.18));
    const kontrolX = ortaX + dikX * kavisMiktari;
    const kontrolY = ortaY + dikY * kavisMiktari;

    ctx.save();
    ctx.strokeStyle = ilgili ? tema.kenarVurgu : tema.kenar;
    ctx.lineWidth = ilgili ? Math.max(2.2, kalinlik + 0.8) : kalinlik;
    ctx.globalAlpha = ilgili ? 0.8 : vurguModu ? 0.06 : 0.22;

    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    if (kavisDestekli) {
      ctx.quadraticCurveTo(kontrolX, kontrolY, b.x, b.y);
    } else {
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
    ctx.restore();

    if (ilgili) {
      // Quadratic Bezier t=0.5 noktası: 0.25*A + 0.5*K + 0.25*B
      const tepeX = 0.25 * a.x + 0.5 * kontrolX + 0.25 * b.x;
      const tepeY = 0.25 * a.y + 0.5 * kontrolY + 0.25 * b.y;
      vurguluEtiketler.push({ x: tepeX, y: tepeY, metin: String(bag.sayi) });
    }
  }

  // 2. Balon gövdeleri ve metinleri
  const gradyanDestekli = typeof ctx.createRadialGradient === 'function';

  for (const balon of balonlar) {
    const konum = ekranKonumlari.get(balon.id);
    if (!konum) continue;

    if (
      konum.x < -konum.r - 40 ||
      konum.x > genislik + konum.r + 40 ||
      konum.y < -konum.r - 40 ||
      konum.y > yukseklik + konum.r + 40
    ) {
      continue;
    }

    const uzerindeMi = balon.id === uzerindekiId;
    const komsuMu = vurguluKomsular.has(balon.id);
    const ilgiliMi = !vurguModu || uzerindeMi || komsuMu;
    const renk = balonRengiBul(balon, tema);

    ctx.save();
    ctx.globalAlpha = ilgiliMi ? 1 : 0.34;

    // Yumuşak pastel ışık halesi
    if (ilgiliMi) {
      const haleR = konum.r * (uzerindeMi ? 1.48 : 1.3);
      const haleAlfa = uzerindeMi ? (tema.koyuMu ? 0.36 : 0.28) : tema.koyuMu ? 0.2 : 0.14;
      if (gradyanDestekli) {
        const grad = ctx.createRadialGradient(
          konum.x,
          konum.y,
          konum.r * 0.6,
          konum.x,
          konum.y,
          haleR,
        );
        grad.addColorStop(0, hexRgba(renk.dolgu, haleAlfa));
        grad.addColorStop(1, hexRgba(renk.dolgu, 0));
        ctx.beginPath();
        ctx.arc(konum.x, konum.y, haleR, 0, Math.PI * 2);
        ctx.fillStyle = grad;
        ctx.fill();
      }
    }

    // Hover dış halkası
    if (uzerindeMi) {
      ctx.beginPath();
      ctx.arc(konum.x, konum.y, konum.r + 5, 0, Math.PI * 2);
      ctx.strokeStyle = tema.odakHalkasi;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.85;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Balon gövdesi
    ctx.beginPath();
    ctx.arc(konum.x, konum.y, konum.r, 0, Math.PI * 2);
    ctx.fillStyle = renk.dolgu;
    ctx.fill();

    ctx.save();
    if (balon.ozelGrupMu) {
      ctx.setLineDash([5, 4]);
    }
    ctx.lineWidth = uzerindeMi ? 2.2 : 1.5;
    ctx.strokeStyle = uzerindeMi ? tema.odakHalkasi : renk.kenar;
    ctx.stroke();
    ctx.restore();

    // Balon içi metin (başlık + yıl aralığı + madde sayısı)
    const icGenislik = konum.r * 1.66;
    const baslikBoyutu = Math.max(10.5, Math.min(14.5, konum.r * 0.23));
    const altBoyutu = Math.max(9.5, Math.min(11.5, konum.r * 0.18));
    const baslikFont = `700 ${baslikBoyutu}px ${tema.yaziTipi}`;
    const altFont = `600 ${altBoyutu}px ${tema.yaziTipi}`;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.font = baslikFont;
    const baslikSatirlari = metniSatirlaraBol(ctx, balon.baslik, icGenislik, konum.r >= 42 ? 2 : 1);
    const yilVar = Boolean(balon.altMetin) && konum.r >= 34;
    const sayiMetni = `${balon.maddeSayisi} madde`;

    const satirYuksekligi = baslikBoyutu * 1.2;
    const altYukseklik = altBoyutu * 1.25;
    const toplamYukseklik =
      baslikSatirlari.length * satirYuksekligi +
      (yilVar ? altYukseklik + 2 : 0) +
      (konum.r >= 28 ? altYukseklik + 2 : 0);

    let y = konum.y - toplamYukseklik * 0.5 + satirYuksekligi * 0.5;

    ctx.fillStyle = tema.metin;
    ctx.font = baslikFont;
    for (const satir of baslikSatirlari) {
      ctx.fillText(satir, konum.x, y);
      y += satirYuksekligi;
    }

    if (yilVar) {
      y += 2;
      ctx.font = altFont;
      ctx.fillStyle = tema.ikincil;
      ctx.fillText(balon.altMetin, konum.x, y);
      y += altYukseklik;
    }

    if (konum.r >= 28) {
      y += 2;
      ctx.font = altFont;
      ctx.fillStyle = tema.ikincil;
      ctx.fillText(sayiMetni, konum.x, y);
    }

    ctx.restore();
  }

  // 3. Hover'da vurgulu bağlantı sayısı rozetleri
  if (vurguluEtiketler.length > 0) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const rozetFont = `700 11px ${tema.yaziTipi}`;
    for (const e of vurguluEtiketler) {
      ctx.save();
      ctx.font = rozetFont;
      const w = Math.max(22, (ctx.measureText(e.metin).width || 12) + 10);
      const h = 18;
      ctx.fillStyle = tema.etiketYastigi;
      yuvarlakYastikCiz(ctx, e.x - w * 0.5, e.y - h * 0.5, w, h, 9, tema.etiketKenari);
      ctx.fillStyle = tema.kenarVurgu;
      ctx.fillText(e.metin, e.x, e.y);
      ctx.restore();
    }
  }

  ctx.restore();
}

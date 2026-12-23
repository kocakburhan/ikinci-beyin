import type * as GeoJSON from 'geojson';
import type { AtlasKaydi, Koordinat, SinirVerisiDizini } from '../api/atlas';
import type { AtlasMotoru, KatmanGorunurlugu, Secim, Tema } from './arayuz';

export interface Sahne {
  dizin: SinirVerisiDizini;
  yil: number;
  tema: Tema;
  katman: KatmanGorunurlugu;
  secim: Secim;
  kayitlar: AtlasKaydi[];
  okuyucu?: Parameters<AtlasMotoru['okuyucuVerisi']>[0];
}

export const zoom = (yakinlik: number) => (yakinlik - 2) * 1.5;
export const yakinlik = (z: number) => z / 1.5 + 2;
export const lngLat = ([en, boy]: Koordinat): Koordinat => [boy, en];

export function siyasiAdres(d: SinirVerisiDizini, yil: number) {
  return d.siyasi_dilimler?.find((a) => a.baslangic <= yil && yil <= a.bitis)?.adres ?? d.siyasi;
}

/**
 * Bir konum bitişinden sonra bu kadar yıl haritada solarak kalır; böylece olaysız bir yılda
 * harita boş görünmez ve yakın geçmiş izlenebilir (backend/beyin/atlas/donem.py ile aynı).
 */
export const SOLMA_YILI = 25;

/** 0: konum o yıl geçerli; 1'e doğru: bitişinin üzerinden SOLMA_YILI'na yakın zaman geçmiş. */
export function solukluk(bitis: number, yil: number): number {
  const gecen = yil - bitis;
  return gecen <= 0 ? 0 : Math.min(1, gecen / SOLMA_YILI);
}

export function konumlar(k: AtlasKaydi, yil: number, secili: boolean) {
  return k.konumlar.filter(
    (a) =>
      a.tarih.baslangic < yil + 1 &&
      a.tarih.bitis >= yil - SOLMA_YILI &&
      (secili || k.tip !== 'kisi' || a.tur !== 'yonetim-merkezi') &&
      // Yönetim merkezi gibi süreklilik bildiren konumlar yalnızca geçerli oldukları yılda.
      (a.tarih.bitis >= yil || k.tip === 'olay'),
  );
}

export function baglar(kayitlar: AtlasKaydi[], secili: string | null, sinir = 12) {
  const dizin = new Map(kayitlar.map((k) => [k.id, k]));
  const tumu = new Map<string, { a: string; b: string; onem: number; vurgu: boolean }>();
  for (const k of kayitlar)
    for (const id of k.baglantilar) {
      const hedef = dizin.get(id);
      if (!hedef || id === k.id) continue;
      const [a, b] = [k.id, id].sort();
      tumu.set(JSON.stringify([a, b]), {
        a,
        b,
        onem: k.onem + hedef.onem,
        vurgu: a === secili || b === secili,
      });
    }
  const liste = [...tumu.values()].sort((a, b) => b.onem - a.onem);
  return [...liste.filter((b) => !b.vurgu).slice(0, sinir), ...liste.filter((b) => b.vurgu)];
}

// Koordinatlar bu noktadan sonra GeoJSON sırasındadır.
function yay([x, y]: Koordinat, [u, v]: Koordinat) {
  const dx = ((u - x + 540) % 360) - 180;
  const dy = v - y;
  return Array.from({ length: 33 }, (_, i) => {
    const t = i / 32,
      h = 0.58 * t * (1 - t);
    return [x + dx * t - dy * h, y + dy * t + Math.abs(dx) * h];
  });
}

// K10: iki uç yalnızca bir yaydır. Daha uzun rotada Catmull-Rom
// eğrisi her belgeli duraktan geçer. Okuyucunun verdiği çizgi değişmez.
function guzergah(p: Koordinat[]) {
  if (p.length === 2) return yay(p[0], p[1]);
  const yol: number[][] = [p[0]];
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 2] ?? p[0],
      b = p[i - 1],
      c = p[i],
      d = p[i + 1] ?? c;
    for (let j = 1; j < 12; j++) {
      const t = j / 12,
        u = 1 - t;
      yol.push(
        [0, 1].map(
          (k) =>
            (1 + 2 * t) * u * u * b[k] +
            t * t * (1 + 2 * u) * c[k] +
            0.5 * t * u * (u * (c[k] - a[k]) - t * (d[k] - b[k])),
        ),
      );
    }
    yol.push(c);
  }
  return yol;
}

function halka([x, y]: Koordinat, km: number) {
  const rad = Math.PI / 180,
    en = y * rad,
    d = km / 6371;
  return Array.from({ length: 65 }, (_, i) => {
    const a = ((i % 64) * Math.PI) / 32;
    const e = Math.asin(Math.sin(en) * Math.cos(d) + Math.cos(en) * Math.sin(d) * Math.cos(a));
    const b = Math.atan2(Math.sin(a) * Math.sin(d) * Math.cos(en), Math.cos(d) - Math.sin(en) * Math.sin(e));
    return [x + b / rad, e / rad];
  });
}

export function veriler({ kayitlar, secim, yil, katman, okuyucu }: Sahne) {
  const merkez = new Map<string, Koordinat>();
  const esikler = new Map<string, number>();
  const bagli = new Set(kayitlar.find((k) => k.id === secim.kayit)?.baglantilar);
  const features: GeoJSON.Feature[] = [];
  function ekle(tur: string, geometry: GeoJSON.Geometry, ozellik = {}) {
    features.push({ type: 'Feature', properties: { tur, ...ozellik }, geometry });
  }
  function rota(noktalar: Koordinat[], vurgu: boolean, sabit = false) {
    if (!katman.guzergahlar || noktalar.length < 2) return;
    const p = noktalar.map(lngLat);
    ekle(
      !sabit && p.length === 2 ? 'bag' : 'rota',
      { type: 'LineString', coordinates: sabit ? p : guzergah(p) },
      { vurgu, minz: 0 },
    );
  }
  for (const k of kayitlar) {
    if (k.tip === 'donem' || !katman[k.tip]) continue;
    const vurgu = k.id === secim.kayit;
    const oncelik = vurgu || bagli.has(k.id) || (!!secim.kayit && k.baglantilar.includes(secim.kayit));
    const onem = k.onem || Math.min(1, (k.nufus ?? 0) / 2000000);
    const minz = k.tip === 'yer' && !oncelik ? Math.round(7 * (1 - onem)) : 0;
    esikler.set(k.id, minz);
    function nokta(koordinat: Koordinat, ad: string, tur = '', km?: number | null, soluk = 0) {
      const p = lngLat(koordinat);
      const yonetim = k.tip === 'kisi' && tur === 'yonetim-merkezi';
      if (!yonetim && !merkez.has(k.id)) merkez.set(k.id, p);
      const simge = yonetim
        ? 'yonetim'
        : k.tip === 'olay' && ['savas-alani', 'kusatma'].includes(tur)
          ? 'savas'
          : k.tip;
      ekle(
        'nokta',
        { type: 'Point', coordinates: p },
        {
          id: k.id,
          ad,
          simge,
          vurgu,
          minz,
          oncelik,
          soluk,
          sira: vurgu ? 0 : (oncelik ? 1 : 3 - onem) + soluk * 2,
        },
      );
      if (km) ekle('alan', { type: 'Polygon', coordinates: [halka(p, km)] }, { minz, simge, soluk });
    }
    if (k.tip === 'yer' && k.koordinat) nokta(k.koordinat, k.baslik);
    for (const a of konumlar(k, yil, vurgu))
      nokta(
        a.koordinat,
        ((vurgu || k.tip === 'olay') && a.ad) || k.baslik,
        a.tur,
        a.kesinlik !== 'kesin' ? a.yaricap_km : null,
        vurgu ? 0 : solukluk(a.tarih.bitis, yil),
      );
    rota(
      k.guzergah
        .filter((a) => a.tarih.baslangic < yil + 1)
        .sort((a, b) => a.sira - b.sira)
        .map((a) => a.koordinat),
      vurgu,
    );
  }
  if (katman.baglantilar)
    for (const { a, b, vurgu } of baglar(
      kayitlar.filter((k) => merkez.has(k.id)),
      secim.kayit,
    )) {
      ekle(
        'bag',
        { type: 'LineString', coordinates: yay(merkez.get(a)!, merkez.get(b)!) },
        { vurgu, minz: Math.max(esikler.get(a)!, esikler.get(b)!) },
      );
    }
  for (const n of okuyucu?.noktalar ?? [])
    ekle(
      'nokta',
      { type: 'Point', coordinates: lngLat(n.koordinat) },
      { id: n.sayfa, ad: n.ad, simge: 'yer', vurgu: !!n.vurgu, minz: 0, oncelik: true, sira: 0 },
    );
  for (const r of okuyucu?.rotalar ?? []) rota(r.noktalar, true, true);
  return { type: 'FeatureCollection' as const, features };
}

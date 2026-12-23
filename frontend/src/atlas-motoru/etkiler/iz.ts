import type { GeoJSONSource, Map as Harita } from 'maplibre-gl';
import type { AtlasKaydi, Koordinat } from '../../api/atlas';
import type { AtlasMotoru, MotorSecenekleri, Tema } from '../arayuz';
import { lngLat, type Sahne } from '../veri';
import { sinirla } from './suluboya';

const RAD = Math.PI / 180;
const DER = 180 / Math.PI;

const KAYNAK_TAM = 'atlas-iz-tam';
const KAYNAK_YOL = 'atlas-iz-yol';
const KAYNAK_UC = 'atlas-iz-uc';

const KATMANLAR = [
  'atlas-iz-taban',
  'atlas-iz-durak',
  'atlas-iz-hale',
  'atlas-iz-cizgi',
  'atlas-iz-uc-hale',
  'atlas-iz-uc-cekirdek',
] as const;

type Vektor3 = [number, number, number];

function kureyeCevir([enlem, boylam]: Koordinat): Vektor3 {
  const lat = enlem * RAD;
  const lon = boylam * RAD;
  const c = Math.cos(lat);
  return [c * Math.cos(lon), c * Math.sin(lon), Math.sin(lat)];
}

function koordinataCevir([x, y, z]: Vektor3): [number, number] {
  const lat = Math.atan2(z, Math.hypot(x, y)) * DER;
  const lon = Math.atan2(y, x) * DER;
  return [lon, lat];
}

export function buyukDaireAcisi(a: Koordinat, b: Koordinat): number {
  const va = kureyeCevir(a);
  const vb = kureyeCevir(b);
  const nokta = sinirla(va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2], -1, 1);
  return Math.acos(nokta);
}

/** İki belgeli durak arasında [enlem, boylam] -> GeoJSON [boylam, enlem] büyük daire yayı. */
export function buyukDaireYayi(a: Koordinat, b: Koordinat, adim?: number): [number, number][] {
  const va = kureyeCevir(a);
  const vb = kureyeCevir(b);
  const aci = Math.acos(sinirla(va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2], -1, 1));
  if (aci < 1e-6) {
    return [lngLat(a), lngLat(b)];
  }
  const n = adim ?? Math.max(8, Math.min(64, Math.ceil((aci * DER) * 1.5)));
  const sinAci = Math.sin(aci);
  const noktalar: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const w0 = Math.sin((1 - t) * aci) / sinAci;
    const w1 = Math.sin(t * aci) / sinAci;
    noktalar.push(
      koordinataCevir([
        va[0] * w0 + vb[0] * w1,
        va[1] * w0 + vb[1] * w1,
        va[2] * w0 + vb[2] * w1,
      ]),
    );
  }
  return noktalar;
}

/** Kaydın belgeli duraklarını ([enlem, boylam]) çıkarır: önce guzergah, yoksa konumlar sırası. */
export function duraklariCikar(kayit: AtlasKaydi): Koordinat[] {
  if (kayit.guzergah.length >= 2) {
    return [...kayit.guzergah].sort((a, b) => a.sira - b.sira).map((d) => d.koordinat);
  }
  if (kayit.konumlar.length >= 2) {
    return [...kayit.konumlar]
      .sort((a, b) => a.sira - b.sira || a.tarih.baslangic - b.tarih.baslangic)
      .map((k) => k.koordinat);
  }
  return [];
}

export interface GuzergahOrnegi {
  tamYol: [number, number][];
  izYolu: [number, number][];
  uc: [number, number];
  durakNoktalari: [number, number][];
}

export function guzergahOrnekle(duraklar: Koordinat[], ilerleme: number): GuzergahOrnegi | null {
  if (duraklar.length < 2) return null;
  const p = sinirla(ilerleme, 0, 1);

  const parcaAcilari: number[] = [];
  let toplamAci = 0;
  for (let i = 1; i < duraklar.length; i++) {
    const a = buyukDaireAcisi(duraklar[i - 1], duraklar[i]);
    parcaAcilari.push(a);
    toplamAci += a;
  }

  const tamYol: [number, number][] = [];
  for (let i = 1; i < duraklar.length; i++) {
    const yay = buyukDaireYayi(duraklar[i - 1], duraklar[i]);
    if (i === 1) tamYol.push(...yay);
    else tamYol.push(...yay.slice(1));
  }

  const durakNoktalari = duraklar.map((d) => lngLat(d));

  if (toplamAci < 1e-6 || p <= 0) {
    const ilk = durakNoktalari[0];
    return { tamYol, izYolu: [ilk, ilk], uc: ilk, durakNoktalari };
  }
  if (p >= 1) {
    const son = durakNoktalari[durakNoktalari.length - 1];
    return { tamYol, izYolu: tamYol, uc: son, durakNoktalari };
  }

  const hedefMesafe = toplamAci * p;
  let biriken = 0;
  const izYolu: [number, number][] = [durakNoktalari[0]];
  let uc: [number, number] = durakNoktalari[0];

  for (let i = 1; i < duraklar.length; i++) {
    const parca = parcaAcilari[i - 1];
    if (biriken + parca < hedefMesafe) {
      const yay = buyukDaireYayi(duraklar[i - 1], duraklar[i]);
      izYolu.push(...yay.slice(1));
      biriken += parca;
      continue;
    }
    const yerelOran = parca > 1e-9 ? sinirla((hedefMesafe - biriken) / parca, 0, 1) : 1;
    const va = kureyeCevir(duraklar[i - 1]);
    const vb = kureyeCevir(duraklar[i]);
    const adimSayisi = Math.max(4, Math.min(48, Math.ceil(parca * yerelOran * DER * 1.5)));
    const sinAci = Math.sin(parca);
    for (let s = 1; s <= adimSayisi; s++) {
      const t = (s / adimSayisi) * yerelOran;
      if (sinAci < 1e-6) {
        uc = lngLat(duraklar[i]);
      } else {
        const w0 = Math.sin((1 - t) * parca) / sinAci;
        const w1 = Math.sin(t * parca) / sinAci;
        uc = koordinataCevir([
          va[0] * w0 + vb[0] * w1,
          va[1] * w0 + vb[1] * w1,
          va[2] * w0 + vb[2] * w1,
        ]);
      }
      izYolu.push(uc);
    }
    break;
  }

  return { tamYol, izYolu, uc, durakNoktalari };
}

function bosKoleksiyon(): GeoJSON.FeatureCollection {
  return { type: 'FeatureCollection', features: [] };
}

function temaPaleti(tema: Tema) {
  if (tema === 'koyu') {
    return {
      taban: '#ecc296',
      sabit: '#ffbd86',
      haleUc: '#ffd89a',
      cekirdek: '#fff9e6',
      cekirdekKenar: '#d97b3e',
      durak: '#f5dfbc',
      durakKenar: '#302a29',
      egim: [
        'interpolate',
        ['linear'],
        ['line-progress'],
        0,
        'rgba(255, 189, 134, 0.08)',
        0.5,
        'rgba(255, 198, 128, 0.48)',
        0.86,
        'rgba(255, 224, 152, 0.94)',
        1,
        'rgba(255, 249, 230, 1)',
      ],
      haleEgim: [
        'interpolate',
        ['linear'],
        ['line-progress'],
        0,
        'rgba(255, 189, 134, 0)',
        0.55,
        'rgba(255, 196, 120, 0.25)',
        0.9,
        'rgba(255, 226, 156, 0.65)',
        1,
        'rgba(255, 246, 214, 0.85)',
      ],
    };
  }
  return {
    taban: '#70432a',
    sabit: '#942944',
    haleUc: '#e69b42',
    cekirdek: '#fff9e6',
    cekirdekKenar: '#942944',
    durak: '#fff3da',
    durakKenar: '#942944',
    egim: [
      'interpolate',
      ['linear'],
      ['line-progress'],
      0,
      'rgba(148, 41, 68, 0.08)',
      0.5,
      'rgba(186, 72, 68, 0.52)',
      0.86,
      'rgba(232, 148, 62, 0.94)',
      1,
      'rgba(255, 246, 214, 1)',
    ],
    haleEgim: [
      'interpolate',
      ['linear'],
      ['line-progress'],
      0,
      'rgba(148, 41, 68, 0)',
      0.55,
      'rgba(204, 96, 62, 0.26)',
      0.9,
      'rgba(244, 174, 78, 0.62)',
      1,
      'rgba(255, 234, 168, 0.82)',
    ],
  };
}

export function izKur(harita: Harita, secenek: MotorSecenekleri, sahne: () => Readonly<Sahne>) {
  let aktifAyar: Parameters<AtlasMotoru['izSur']>[0] = null;
  let kuruluTema: Tema | undefined;
  let sonTamAnahtar: string | undefined;

  function temizle() {
    sonTamAnahtar = undefined;
    if (typeof harita.getLayer !== 'function' || typeof harita.removeLayer !== 'function') return;
    for (const id of KATMANLAR) {
      if (harita.getLayer(id)) harita.removeLayer(id);
    }
    if (typeof harita.getSource === 'function' && typeof harita.removeSource === 'function') {
      for (const id of [KAYNAK_UC, KAYNAK_YOL, KAYNAK_TAM]) {
        if (harita.getSource(id)) harita.removeSource(id);
      }
    }
    kuruluTema = undefined;
  }

  function katmanlariKur(tema: Tema): boolean {
    if (
      typeof harita.addSource !== 'function' ||
      typeof harita.addLayer !== 'function' ||
      typeof harita.getSource !== 'function'
    ) {
      return false;
    }
    if (typeof harita.isStyleLoaded === 'function' && !harita.isStyleLoaded()) return false;

    if (harita.getSource(KAYNAK_YOL) && kuruluTema === tema) return true;
    if (harita.getSource(KAYNAK_YOL)) temizle();

    const p = temaPaleti(tema);
    harita.addSource(KAYNAK_TAM, { type: 'geojson', data: bosKoleksiyon() });
    harita.addSource(KAYNAK_YOL, { type: 'geojson', lineMetrics: true, data: bosKoleksiyon() });
    harita.addSource(KAYNAK_UC, { type: 'geojson', data: bosKoleksiyon() });

    harita.addLayer({
      id: 'atlas-iz-taban',
      type: 'line',
      source: KAYNAK_TAM,
      filter: ['==', ['geometry-type'], 'LineString'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': p.taban,
        'line-width': 2,
        'line-dasharray': [2, 3],
        'line-opacity': 0.36,
      },
    });

    harita.addLayer({
      id: 'atlas-iz-durak',
      type: 'circle',
      source: KAYNAK_TAM,
      filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-radius': 3.5,
        'circle-color': p.durak,
        'circle-stroke-color': p.durakKenar,
        'circle-stroke-width': 1.5,
      },
    });

    if (secenek.azaltilmisHareket) {
      harita.addLayer({
        id: 'atlas-iz-cizgi',
        type: 'line',
        source: KAYNAK_YOL,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': p.sabit,
          'line-width': 3.2,
          'line-opacity': 0.92,
        },
      });
      harita.addLayer({
        id: 'atlas-iz-uc-cekirdek',
        type: 'circle',
        source: KAYNAK_UC,
        paint: {
          'circle-radius': 4.5,
          'circle-color': p.cekirdek,
          'circle-stroke-color': p.cekirdekKenar,
          'circle-stroke-width': 2,
        },
      });
    } else {
      harita.addLayer({
        id: 'atlas-iz-hale',
        type: 'line',
        source: KAYNAK_YOL,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-width': 10,
          'line-blur': 6,
          'line-opacity': 0.72,
          'line-gradient': p.haleEgim as never,
        },
      });
      harita.addLayer({
        id: 'atlas-iz-cizgi',
        type: 'line',
        source: KAYNAK_YOL,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-width': 3.6,
          'line-gradient': p.egim as never,
        },
      });
      harita.addLayer({
        id: 'atlas-iz-uc-hale',
        type: 'circle',
        source: KAYNAK_UC,
        paint: {
          'circle-radius': 13,
          'circle-color': p.haleUc,
          'circle-blur': 0.85,
          'circle-opacity': 0.65,
        },
      });
      harita.addLayer({
        id: 'atlas-iz-uc-cekirdek',
        type: 'circle',
        source: KAYNAK_UC,
        paint: {
          'circle-radius': 4.8,
          'circle-color': p.cekirdek,
          'circle-stroke-color': p.cekirdekKenar,
          'circle-stroke-width': 1.8,
        },
      });
    }

    kuruluTema = tema;
    return true;
  }

  function ciz() {
    if (!aktifAyar) {
      temizle();
      return;
    }
    const s = sahne();
    const kayit = s.kayitlar.find((k) => k.id === aktifAyar!.kayit);
    const ornek = kayit ? guzergahOrnekle(duraklariCikar(kayit), aktifAyar.ilerleme) : null;
    if (!ornek) {
      temizle();
      return;
    }
    if (!katmanlariKur(s.tema)) return;

    const tamKaynak = harita.getSource(KAYNAK_TAM) as GeoJSONSource | undefined;
    const yolKaynak = harita.getSource(KAYNAK_YOL) as GeoJSONSource | undefined;
    const ucKaynak = harita.getSource(KAYNAK_UC) as GeoJSONSource | undefined;

    const tamAnahtar = `${kayit!.id}:${ornek.durakNoktalari.length}:${ornek.durakNoktalari[0]?.join(',')}:${ornek.durakNoktalari.at(-1)?.join(',')}`;
    if (tamAnahtar !== sonTamAnahtar) {
      sonTamAnahtar = tamAnahtar;
      tamKaynak?.setData({
        type: 'FeatureCollection',
        features: [
          { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: ornek.tamYol } },
          ...ornek.durakNoktalari.map((c) => ({
            type: 'Feature' as const,
            properties: {},
            geometry: { type: 'Point' as const, coordinates: c },
          })),
        ],
      });
    }

    yolKaynak?.setData({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: ornek.izYolu } },
      ],
    });

    ucKaynak?.setData({
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: ornek.uc } }],
    });
  }

  const stilYenilendi = () => {
    if (aktifAyar) ciz();
  };

  harita.on('load', stilYenilendi);
  harita.on('style.load', stilYenilendi);
  harita.on('styledata', stilYenilendi);

  const izSur: AtlasMotoru['izSur'] = (ayar) => {
    aktifAyar = ayar;
    ciz();
  };

  function yokEt() {
    aktifAyar = null;
    if (typeof harita.off === 'function') {
      harita.off('load', stilYenilendi);
      harita.off('style.load', stilYenilendi);
      harita.off('styledata', stilYenilendi);
    }
    temizle();
  }

  return { izSur, yokEt };
}

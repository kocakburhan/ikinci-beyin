import type { ExpressionSpecification, StyleSpecification, LayerSpecification, Map as Harita } from 'maplibre-gl';
import { siyasiAdres, veriler, type Sahne } from './veri';

const acik = [
  '#ecbd84',
  '#becda2',
  '#c8b7cf',
  '#ead399',
  '#e2ac95',
  '#b7cabe',
  '#d6c5ac',
  '#e2c3a1',
  '#aebf9b',
  '#b6c4cf',
  '#e3bdab',
  '#d6c8a0',
];
const koyu = [
  '#865436',
  '#475835',
  '#65506e',
  '#776632',
  '#834b41',
  '#305654',
  '#665346',
  '#754e3b',
  '#475f44',
  '#415a71',
  '#75434a',
  '#635939',
];
type Filtre = NonNullable<Parameters<Harita['setFilter']>[1]>;
export const yilFiltresi = (yil: number) =>
  ['all', ['<=', ['get', 'bas'], yil], ['>=', ['get', 'son'], yil]] satisfies Filtre;
const olcek = ['>=', ['zoom'], ['coalesce', ['get', 'minz'], 0]] satisfies Filtre;

export function stil(s: Sahne): StyleSpecification {
  const { dizin: d, katman: k, yil } = s;
  const gece = s.tema === 'koyu';
  const kagit = gece ? '#302a29' : '#eddcb8';
  const su = gece ? '#1d343d' : '#a2c7cb';
  const murekkep = gece ? '#f5dfbc' : '#49301e';
  const hale = gece ? '#251e1c' : '#fff3da';
  const sinir = gece ? '#ecc296' : '#70432a';
  const vurgu = gece ? '#ffbd86' : '#942944';
  const layers: LayerSpecification[] = [];
  const sources: StyleSpecification['sources'] = {};
  function kaynak(id: string, adres: string, raster = false) {
    if (!adres) return false;
    const url = 'pmtiles://' + new URL(adres, document.baseURI).href;
    sources[id] = raster ? { type: 'raster', url, tileSize: 256 } : { type: 'vector', url };
    return true;
  }
  const font = (ad: string) => (d.glifler ? [ad.replace(' ', '-')] : [ad, ad.split(' ')[0], 'serif']);
  layers.push({ id: 'kagit', type: 'background', paint: { 'background-color': d.zemin.kara ? su : kagit } });
  const kara = kaynak('kara', d.zemin.kara);
  if (kara)
    layers.push({
      id: 'kara',
      type: 'fill',
      source: 'kara',
      'source-layer': 'kara',
      paint: { 'fill-color': kagit },
    });
  if (k.kabartma && kaynak('kabartma', d.zemin.kabartma, true))
    layers.push({
      id: 'kabartma',
      type: 'raster',
      source: 'kabartma',
      paint: { 'raster-opacity': gece ? 0.19 : 0.48, 'raster-saturation': -0.6, 'raster-fade-duration': 0 },
    });
  if (k.siyasi && kaynak('siyasi', siyasiAdres(d, yil))) {
    const ortak = { source: 'siyasi', 'source-layer': 'siyasi', filter: yilFiltresi(yil) };
    layers.push(
      {
        ...ortak,
        id: 'devlet',
        type: 'fill',
        paint: {
          'fill-color': ['to-color', ['at', ['get', 'renk'], ['literal', gece ? koyu : acik]]],
          'fill-opacity': k.kabartma && d.zemin.kabartma ? 0.57 : 0.8,
        },
      },
      {
        ...ortak,
        id: 'golge',
        type: 'line',
        paint: { 'line-color': sinir, 'line-width': 4, 'line-blur': 3, 'line-opacity': 0.16 },
      },
      {
        ...ortak,
        id: 'sinir',
        type: 'line',
        paint: { 'line-color': sinir, 'line-width': 1.1, 'line-opacity': 0.62 },
      },
    );
    const wd = s.kayitlar.find((a) => a.id === s.secim.vurgulananDonem)?.devletler;
    if (wd?.length)
      layers.push({
        ...ortak,
        id: 'donem',
        type: 'fill',
        filter: ['all', yilFiltresi(yil), ['in', ['get', 'wd'], ['literal', wd]]],
        paint: { 'fill-color': vurgu, 'fill-opacity': 0.26 },
      });
  }
  if (kara)
    layers.push(
      { id: 'gol', source: 'kara', 'source-layer': 'gol', type: 'fill', paint: { 'fill-color': su } },
      {
        id: 'nehir',
        source: 'kara',
        'source-layer': 'nehir',
        type: 'line',
        paint: { 'line-color': gece ? '#73b3c8' : '#4b8899', 'line-opacity': 0.68, 'line-width': 1.1 },
      },
    );
  if (k.sehirler && kaynak('sehirler', d.zemin.sehirler))
    layers.push({
      id: 'sehir',
      source: 'sehirler',
      'source-layer': 'sehirler',
      type: 'symbol',
      filter: olcek,
      layout: {
        'icon-image': gece ? 'atlas-sehir-gece' : 'atlas-sehir',
        'icon-allow-overlap': false,
        'icon-optional': false,
        'text-field': ['coalesce', ['get', 'ad_tr'], ['get', 'ad']],
        'text-offset': [0.55, 0],
        'text-font': font('Literata Regular'),
        'text-size': 12,
        'text-anchor': 'left',
        'text-optional': false,
        'symbol-sort-key': ['-', 0, ['get', 'nufus']],
      },
      paint: { 'text-color': murekkep, 'text-halo-color': hale, 'text-halo-width': 1.4 },
    });
  if (k.siyasi && kaynak('etiketler', d.etiketler))
    layers.push({
      id: 'etiket',
      source: 'etiketler',
      'source-layer': 'etiketler',
      type: 'symbol',
      filter: ['all', yilFiltresi(yil), olcek],
      layout: {
        'text-field': ['get', 'ad'],
        'text-font': font('Literata Italic'),
        'text-size': ['min', 27, ['max', 12, ['*', 18, ['get', 'olcek']]]],
        'text-rotate': ['get', 'aci'],
        'text-letter-spacing': 0.09,
        'text-max-width': 13,
        'text-padding': 8,
        'symbol-sort-key': ['-', 0, ['get', 'onem']],
      },
      paint: {
        'text-color': murekkep,
        'text-opacity': 0.84,
        'text-halo-color': hale,
        'text-halo-width': 0.7,
        'text-halo-blur': 1,
      },
    });
  sources.kayit = { type: 'geojson', data: veriler(s) };
  const tur = (t: string) => ['==', ['get', 'tur'], t] satisfies Filtre;
  // Bitişinin üzerinden yıllar geçmiş olay konumları solarak kalır (veri.ts SOLMA_YILI).
  const canlilik = (tam: number): ExpressionSpecification =>
    ['*', tam, ['-', 1, ['*', 0.62, ['coalesce', ['get', 'soluk'], 0]]]];
  layers.push(
    {
      id: 'alan',
      source: 'kayit',
      type: 'fill',
      filter: ['all', tur('alan'), olcek],
      paint: { 'fill-color': vurgu, 'fill-opacity': canlilik(0.14) },
    },
    {
      id: 'halka',
      source: 'kayit',
      type: 'line',
      filter: ['all', tur('alan'), olcek],
      paint: { 'line-color': vurgu, 'line-dasharray': [3, 2], 'line-opacity': canlilik(0.75) },
    },
    {
      id: 'rota',
      source: 'kayit',
      type: 'line',
      filter: tur('rota'),
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': vurgu, 'line-width': 3, 'line-opacity': ['case', ['get', 'vurgu'], 1, 0.65] },
    },
    {
      id: 'bag',
      source: 'kayit',
      type: 'line',
      filter: ['all', tur('bag'), olcek],
      paint: {
        'line-color': vurgu,
        'line-width': 2,
        'line-dasharray': [3, 3],
        'line-opacity': ['case', ['get', 'vurgu'], 0.95, 0.42],
      },
    },
  );
  for (const secili of [false, true]) {
    const filter = ['all', tur('nokta'), olcek, ['==', ['get', 'vurgu'], secili]] satisfies Filtre;
    layers.push(
      {
        id: secili ? 'odak' : 'nokta',
        type: 'symbol',
        source: 'kayit',
        filter,
        layout: {
          'icon-image': ['concat', 'atlas-', ['get', 'simge'], secili ? '-odak' : ''],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 0.5, 0.45, 2.2, 0.62, 3.2, 0.78, 4.2, 1],
          'icon-allow-overlap': true,
          'icon-padding': 1,
          'symbol-sort-key': ['get', 'sira'],
        },
        paint: { 'icon-opacity': canlilik(1) },
      },
      {
        id: secili ? 'odak-ad' : 'nokta-ad',
        type: 'symbol',
        source: 'kayit',
        filter,
        layout: {
          'symbol-sort-key': ['get', 'sira'],
          'icon-image': secili ? 'atlas-baslik-odak' : gece ? 'atlas-baslik-gece' : 'atlas-baslik',
          'icon-text-fit': 'both',
          'icon-text-fit-padding': [5, 9, 5, 9],
          'text-field': ['get', 'ad'],
          'text-font': font(secili ? 'Literata SemiBold' : 'Nunito Bold'),
          'text-size': secili
            ? ['interpolate', ['linear'], ['zoom'], 0.5, 11, 2.2, 13, 4.2, 16]
            : ['interpolate', ['linear'], ['zoom'], 0.5, 10, 2.2, 11, 4.2, 13],
          'text-variable-anchor': secili
            ? ['bottom', 'right', 'left', 'top']
            : ['top', 'right', 'left', 'bottom'],
          'text-radial-offset': secili
            ? ['interpolate', ['linear'], ['zoom'], 0.5, 1.5, 2.2, 2.0, 4.2, 2.8]
            : [
                'interpolate',
                ['linear'],
                ['zoom'],
                0.5,
                ['case', ['==', ['get', 'simge'], 'yer'], 0.7, 1.3],
                4.2,
                ['case', ['==', ['get', 'simge'], 'yer'], 1, 2.1],
              ],
        },
        paint: {
          'text-color': secili ? '#fff7df' : murekkep,
          'text-opacity': canlilik(1),
          'icon-opacity': canlilik(1),
        },
      },
    );
  }
  return {
    version: 8,
    sources,
    layers,
    ...(d.glifler ? { glyphs: d.glifler } : {}),
    transition: { duration: 0, delay: 0 },
  };
}

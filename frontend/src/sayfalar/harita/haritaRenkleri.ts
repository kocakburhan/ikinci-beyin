/** Zihin haritası renkleri (docs/ZIHIN-HARITASI.md §5.2, §5.3). */
import type { HaritaDugumu } from '../../api';

export interface HazirRenk {
  ad: string;
  hex: string;
}

export const HAZIR_RENKLER: readonly HazirRenk[] = [
  { ad: 'Toz pembe', hex: '#FBE3EA' },
  { ad: 'Fıstık', hex: '#D7EBC4' },
  { ad: 'Şeftali', hex: '#FDDDC0' },
  { ad: 'Lavanta', hex: '#E3DDF5' },
  { ad: 'Gök mavisi', hex: '#D6E8F7' },
  { ad: 'Nane', hex: '#CDEDE2' },
  { ad: 'Limon', hex: '#F8F0B8' },
  { ad: 'Kum', hex: '#EEE2CC' },
  { ad: 'Gül kurusu', hex: '#E7C3C9' },
  { ad: 'Ada çayı', hex: '#CBD8C3' },
  { ad: 'Leylak', hex: '#D9C6E6' },
  { ad: 'Bordo', hex: '#8E2C48' },
];

const HEX = /^#[0-9A-F]{6}$/;

export function gecerliRenk(renk: string | null | undefined): renk is string {
  return typeof renk === 'string' && HEX.test(renk.toUpperCase());
}

function rgb(hex: string): [number, number, number] {
  const sayi = Number.parseInt(hex.slice(1), 16);
  return [(sayi >> 16) & 255, (sayi >> 8) & 255, sayi & 255];
}

function hexYap([r, g, b]: [number, number, number]): string {
  return `#${[r, g, b].map((k) => Math.round(Math.min(255, Math.max(0, k))).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

function goreliParlaklik(hex: string): number {
  const [r, g, b] = rgb(hex).map((k) => {
    const d = k / 255;
    return d <= 0.03928 ? d / 12.92 : ((d + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function karsitlik(a: string, b: string): number {
  const [l1, l2] = [goreliParlaklik(a), goreliParlaklik(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

const KOYU_YAZI = '#3A2A32';
const ACIK_YAZI = '#FFFFFF';

/** Zemin rengine göre okunaklı yazı rengi (WCAG AA). */
export function yaziRengi(zemin: string): string {
  return karsitlik(zemin, KOYU_YAZI) >= karsitlik(zemin, ACIK_YAZI) ? KOYU_YAZI : ACIK_YAZI;
}

/** Rengi beyaza doğru açar; oran 0 aynen, 1 beyaz. */
export function acikTon(hex: string, oran: number): string {
  const [r, g, b] = rgb(hex);
  return hexYap([r + (255 - r) * oran, g + (255 - g) * oran, b + (255 - b) * oran]);
}

/** Ana dalların sırayla aldığı renkler (bordo hariç; kök zemini yüzey rengidir). */
const DAL_RENKLERI = HAZIR_RENKLER.slice(0, 11).map((r) => r.hex);

/**
 * Her kutunun görünen zemin rengi:
 * - Kök: null (tema yüzey rengi).
 * - Rengi seçilmiş kutu: kendi rengi.
 * - Ana dal: kökün çocukları arasındaki sırasına göre DAL_RENKLERI.
 * - Daha derin kutu: ana dalının rengi, derinlikle biraz açılarak (her seviye %25, en çok %60).
 */
export function gorunenRenkler(dugumler: readonly HaritaDugumu[]): Map<string, string | null> {
  const sonuc = new Map<string, string | null>();
  const cocuklar = new Map<string | null, HaritaDugumu[]>();
  for (const d of dugumler) {
    const liste = cocuklar.get(d.ust) ?? [];
    liste.push(d);
    cocuklar.set(d.ust, liste);
  }
  const kok = dugumler.find((d) => d.ust === null);
  if (!kok) return sonuc;
  sonuc.set(kok.id, gecerliRenk(kok.renk) ? kok.renk.toUpperCase() : null);
  const ziyaret = new Set([kok.id]);
  const yigin: Array<{ d: HaritaDugumu; dal: string; derinlik: number }> = [];
  (cocuklar.get(kok.id) ?? []).forEach((d, i) => {
    yigin.push({ d, dal: DAL_RENKLERI[i % DAL_RENKLERI.length], derinlik: 1 });
  });
  while (yigin.length > 0) {
    const { d, dal, derinlik } = yigin.pop()!;
    if (ziyaret.has(d.id)) continue;
    ziyaret.add(d.id);
    const kendi = gecerliRenk(d.renk) ? d.renk.toUpperCase() : null;
    sonuc.set(d.id, kendi ?? (derinlik === 1 ? dal : acikTon(dal, Math.min(0.6, 0.25 * (derinlik - 1)))));
    for (const c of cocuklar.get(d.id) ?? []) yigin.push({ d: c, dal, derinlik: derinlik + 1 });
  }
  return sonuc;
}

/** Ana dal rengi (çizgiler için): kutunun bağlı olduğu ana dalın görünen rengi. */
export function dalRengiBul(dugumler: readonly HaritaDugumu[], id: string): string | null {
  const harita = new Map(dugumler.map((d) => [d.id, d]));
  const renkler = gorunenRenkler(dugumler);
  let simdiki = harita.get(id);
  const gorulen = new Set<string>();
  while (simdiki && simdiki.ust !== null) {
    if (gorulen.has(simdiki.id)) return null;
    gorulen.add(simdiki.id);
    const ust = harita.get(simdiki.ust);
    if (ust && ust.ust === null) return renkler.get(simdiki.id) ?? null;
    simdiki = ust;
  }
  return null;
}

import type { TekrarIkonAdi } from './tekrarIkonlari';

/**
 * Derslerin rozet rengi ve simgesi. Projelerde renk/simge alanı olmadığından ders kimliğinden
 * kararlı biçimde seçilir (aynı ders her cihazda aynı görünür). Yalnızca süstür; veri iddiası taşımaz.
 * Renkler onaylı Tekrar demosunun paletidir.
 */
const RENKLER = ['#e5af76', '#8bc8b6', '#bd9ce8', '#82b4ec', '#f0a08c', '#a9c97f'] as const;
const SIMGELER: TekrarIkonAdi[] = ['landmark', 'castle', 'crown', 'book-open', 'scroll-text', 'feather'];

export const TUM_DERSLER_GORUNUMU = { renk: '#f387a8', simge: 'layers' as TekrarIkonAdi };

function ozet(metin: string): number {
  let h = 2166136261;
  for (let i = 0; i < metin.length; i += 1) {
    h ^= metin.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function dersGorunumu(projeId: string): { renk: string; simge: TekrarIkonAdi } {
  const h = ozet(projeId);
  return { renk: RENKLER[h % RENKLER.length], simge: SIMGELER[(h >>> 8) % SIMGELER.length] };
}

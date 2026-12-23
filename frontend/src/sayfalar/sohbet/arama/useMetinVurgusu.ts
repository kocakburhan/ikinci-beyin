import { useEffect } from 'react';
import type { Eslesme } from './aramaMotoru';

export const ARAMA_VURGU_ADI = 'sohbet-arama';
export const ETKIN_VURGU_ADI = 'sohbet-arama-etkin';

interface HighlightKayitDefteri {
  set(ad: string, vurgu: Highlight): void;
  delete(ad: string): void;
}

interface HighlightEkleme {
  add(aralik: AbstractRange): void;
}

function highlightDefteri(): HighlightKayitDefteri | null {
  if (typeof CSS === 'undefined') return null;
  const defter = (CSS as unknown as { highlights?: HighlightKayitDefteri }).highlights;
  if (!defter || typeof defter.set !== 'function' || typeof defter.delete !== 'function') {
    return null;
  }
  if (typeof Highlight === 'undefined') return null;
  return defter;
}

/**
 * Eşleşmeleri CSS Custom Highlight API ile vurgular. API olmayan ortamlarda
 * (jsdom, eski tarayıcı) sessizce hiçbir şey yapmaz; bileşen etkin mesaja
 * yine `mesajaGit` ile gider.
 */
export function useMetinVurgusu(
  eslesmeler: readonly Eslesme[],
  etkinIndeks: number,
): void {
  useEffect(() => {
    const defter = highlightDefteri();
    if (!defter) return;

    const tumu = new Highlight();
    const tumuEkle = tumu as unknown as HighlightEkleme;
    for (const eslesme of eslesmeler) {
      tumuEkle.add(eslesme.aralik);
    }
    defter.set(ARAMA_VURGU_ADI, tumu);

    const etkinEslesme = etkinIndeks >= 0 ? eslesmeler[etkinIndeks] : undefined;
    if (etkinEslesme) {
      const etkin = new Highlight();
      (etkin as unknown as HighlightEkleme).add(etkinEslesme.aralik);
      etkin.priority = 1;
      defter.set(ETKIN_VURGU_ADI, etkin);
    } else {
      defter.delete(ETKIN_VURGU_ADI);
    }

    return () => {
      defter.delete(ARAMA_VURGU_ADI);
      defter.delete(ETKIN_VURGU_ADI);
    };
  }, [eslesmeler, etkinIndeks]);
}

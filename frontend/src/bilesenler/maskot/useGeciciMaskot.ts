import { useCallback, useEffect, useRef, useState } from 'react';
import type { MaskotHali } from './gorseller';

/**
 * Bir olayın ardından maskotu kısa süre başka bir hâlde gösterir, sonra temel hâle döner.
 * Örnek: ajan yanıtı bitince 2,5 saniye sevinir.
 */
export function useGeciciMaskot(temel: MaskotHali) {
  const [gecici, setGecici] = useState<MaskotHali | null>(null);
  const zaman = useRef<number | undefined>(undefined);

  const goster = useCallback((hal: MaskotHali, sureMs = 2600) => {
    window.clearTimeout(zaman.current);
    setGecici(hal);
    zaman.current = window.setTimeout(() => setGecici(null), sureMs);
  }, []);

  useEffect(() => () => window.clearTimeout(zaman.current), []);

  return [gecici ?? temel, goster] as const;
}

/** Değer `onceki`den `sonraki`ye geçtiği anda bir kez çağrılır (ör. iş sürüyor → bitti). */
export function useGecis<T>(deger: T, gecisteCalis: (onceki: T, sonraki: T) => void) {
  const son = useRef(deger);
  const geriCagir = useRef(gecisteCalis);
  geriCagir.current = gecisteCalis;
  useEffect(() => {
    if (Object.is(son.current, deger)) return;
    const onceki = son.current;
    son.current = deger;
    geriCagir.current(onceki, deger);
  }, [deger]);
}

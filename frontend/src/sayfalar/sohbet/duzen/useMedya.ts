import { useSyncExternalStore } from 'react';

/** Bir medya sorgusunun güncel sonucunu döndürür; matchMedia yoksa (testler) `yedek`. */
export function useMedya(sorgu: string, yedek = false): boolean {
  return useSyncExternalStore(
    (bildir) => {
      if (typeof window === 'undefined' || !window.matchMedia) return () => {};
      const mq = window.matchMedia(sorgu);
      mq.addEventListener?.('change', bildir);
      return () => mq.removeEventListener?.('change', bildir);
    },
    () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(sorgu).matches : yedek),
    () => yedek,
  );
}

/** Liste ile sohbetin yan yana durduğu genişlik (Tailwind `lg`). */
export const YAN_YANA_SORGUSU = '(min-width: 1024px)';
/** Çalışma alanının sohbeti sıkıştırmadan üçüncü sütun olabildiği genişlik. */
export const UCUNCU_SUTUN_SORGUSU = '(min-width: 1440px)';

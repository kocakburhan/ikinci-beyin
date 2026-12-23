import type { HTMLAttributes, ReactNode } from 'react';

export type CipTonu = 'pembe' | 'yesil' | 'seftali' | 'sade' | 'hata';

export interface CipOzellikleri extends HTMLAttributes<HTMLSpanElement> {
  ton?: CipTonu;
  children: ReactNode;
}

const TON_SINIFLARI: Record<CipTonu, string> = {
  pembe: 'bg-toz-pembe text-toz-pembe-metin',
  yesil: 'bg-[var(--renk-yesil-kart-zemin)] text-yesil-metin',
  seftali: 'bg-seftali text-seftali-metin',
  hata: 'bg-hata-zemin text-hata',
  sade: 'bg-yuzey text-ikincil border border-cizgi',
};

/**
 * Etiket, kaynak atfı ve durum göstergeleri için yuvarlak çip bileşeni.
 */
export function Cip({
  ton = 'pembe',
  className = '',
  children,
  ...diger
}: CipOzellikleri) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-semibold leading-tight ${TON_SINIFLARI[ton]} ${className}`}
      {...diger}
    >
      {children}
    </span>
  );
}

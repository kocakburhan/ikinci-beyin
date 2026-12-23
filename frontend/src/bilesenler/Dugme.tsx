import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type DugmeTuru = 'birincil' | 'onay' | 'sade';

export interface DugmeOzellikleri extends ButtonHTMLAttributes<HTMLButtonElement> {
  tur?: DugmeTuru;
  children: ReactNode;
}

const TUR_SINIFLARI: Record<DugmeTuru, string> = {
  birincil:
    'bg-bordo text-bordo-uzeri border-transparent hover:bg-bordo-hover font-semibold',
  onay:
    'bg-onay-zemin text-onay-metin border-transparent hover:brightness-95 font-bold',
  sade:
    'bg-yuzey text-metin border border-cizgi hover:border-baglanti font-semibold',
};

/**
 * Prototipteki birincil (bordo), onay (fıstık) ve sade düğme bileşeni.
 * En az 44 px dokunma hedefi sağlar.
 */
export function Dugme({
  tur = 'birincil',
  className = '',
  type = 'button',
  children,
  ...diger
}: DugmeOzellikleri) {
  return (
    <button
      type={type}
      className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[14px] px-5 text-[15px] leading-none transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-55 ${TUR_SINIFLARI[tur]} ${className}`}
      {...diger}
    >
      {children}
    </button>
  );
}

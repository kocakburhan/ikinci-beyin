import type { HTMLAttributes, ReactNode } from 'react';

export type KartTonu = 'varsayilan' | 'pembe' | 'yesil' | 'seftali';

export interface KartOzellikleri extends HTMLAttributes<HTMLDivElement> {
  ton?: KartTonu;
  ustSeritRengi?: string;
  children: ReactNode;
}

const TON_SINIFLARI: Record<KartTonu, string> = {
  varsayilan: 'bg-yuzey border-cizgi',
  pembe: 'bg-[var(--renk-pembe-kart-zemin)] border-[var(--renk-pembe-kart-cizgi)]',
  yesil: 'bg-[var(--renk-yesil-kart-zemin)] border-[var(--renk-yesil-kart-cizgi)]',
  seftali: 'bg-[var(--renk-seftali-kart-zemin)] border-[var(--renk-seftali-kart-cizgi)]',
};

/**
 * 18 px köşe yarıçaplı standart yüzey kartı.
 */
export function Kart({
  ton = 'varsayilan',
  ustSeritRengi,
  className = '',
  style,
  children,
  ...diger
}: KartOzellikleri) {
  return (
    <div
      className={`rounded-[18px] border p-5 text-metin ${TON_SINIFLARI[ton]} ${className}`}
      style={
        ustSeritRengi
          ? { borderTopWidth: '6px', borderTopColor: ustSeritRengi, ...style }
          : style
      }
      {...diger}
    >
      {children}
    </div>
  );
}

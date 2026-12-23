import type { RozetTonu } from './yardimcilar';

interface BaglantiRozetiOzellikleri {
  metin: string;
  ton: RozetTonu;
  tahmini?: boolean;
  className?: string;
}

const ROZET_SINIFLARI: Record<RozetTonu, string> = {
  opencode:
    'bg-[var(--renk-yesil-kart-zemin)] text-yesil-metin border-[var(--renk-yesil-kart-cizgi)]',
  codex:
    'bg-[var(--renk-pembe-kart-zemin)] text-toz-pembe-metin border-[var(--renk-pembe-kart-cizgi)]',
  uygulama:
    'bg-seftali text-seftali-metin border-[var(--renk-seftali-kart-cizgi)]',
  bilinmiyor: 'bg-yuzey text-ikincil border-cizgi',
};

const NOKTA_SINIFLARI: Record<RozetTonu, string> = {
  opencode: 'bg-fistik',
  codex: 'bg-bordo',
  uygulama: 'bg-seftali-metin',
  bilinmiyor: 'bg-ikincil',
};

/**
 * İşi hangi bağlantının hangi modelle yaptığını gösteren sade, ayırt edilebilir rozet.
 */
export function BaglantiRozeti({
  metin,
  ton,
  tahmini = false,
  className = '',
}: BaglantiRozetiOzellikleri) {
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-semibold leading-snug ${
        tahmini ? 'border-dashed' : ''
      } ${ROZET_SINIFLARI[ton]} ${className}`}
    >
      <span
        aria-hidden="true"
        className={`h-2 w-2 shrink-0 rounded-full ${NOKTA_SINIFLARI[ton]}`}
      />
      <span className="break-words">{metin}</span>
    </span>
  );
}

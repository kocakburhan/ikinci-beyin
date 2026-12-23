import { SatirIciMetin } from '../SatirIciOgeler';
import type { HafizaIpucuBlokProps } from '../tipler';

export function HafizaIpucuBlok({ veri, ...geriCagrilar }: HafizaIpucuBlokProps) {
  return (
    <aside
      className="ib-blok-kart"
      data-blok-tur="hafiza-ipucu"
      aria-label={veri.baslik ?? 'Hafıza ipucu'}
      style={{
        backgroundColor: 'var(--oku-yesil-zemin)',
        borderColor: 'var(--oku-yesil-cizgi)',
      }}
    >
      <div
        className="mb-1.5 flex items-center gap-2 text-sm font-bold"
        style={{ color: 'var(--oku-yesil-metin)' }}
      >
        <span aria-hidden="true">💡</span>
        <span>{veri.baslik ?? 'Hafıza ipucu'}</span>
      </div>
      <div className="text-[15.5px] font-medium" style={{ color: 'var(--oku-metin)' }}>
        <SatirIciMetin metin={veri.metin} {...geriCagrilar} />
      </div>
      {veri.kaynak && (
        <div className="ib-blok-kaynak">
          <SatirIciMetin metin={veri.kaynak} {...geriCagrilar} />
        </div>
      )}
    </aside>
  );
}

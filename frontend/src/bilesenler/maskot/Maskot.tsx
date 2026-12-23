import { useEffect, useId, useRef, useState } from 'react';
import { davranisiBaslat } from './davranis';
import { KEMIKLI, YUZ_KADRAJI, gorselleriOnceYukle, halEtiketi, type MaskotHali } from './gorseller';
import { useMaskotAdi } from './MaskotAdi';
import { Sahne } from './sahneler';
import './maskot.css';

export type MaskotBoyutu = 'kucuk' | 'orta' | 'buyuk' | number;
export type MaskotBicimi = 'tam' | 'yuz';

export interface MaskotOzellikleri {
  /** Duruma uygun hâl; değişince kısa bir sahne geçişiyle yenisine döner. */
  hal?: MaskotHali;
  boyut?: MaskotBoyutu;
  /** `yuz`: yuvarlak içinde baş ve omuz. Varsayılan: küçük boyutta yüz, büyükte tam boy. */
  bicim?: MaskotBicimi;
  /** Yanındaki metin zaten durumu anlatıyorsa ekran okuyucudan gizler. */
  dekoratif?: boolean;
  className?: string;
}

const BOYUT_PIKSEL: Record<'kucuk' | 'orta' | 'buyuk', number> = {
  kucuk: 32,
  orta: 72,
  buyuk: 160,
};

const GECIS_MS = 460;

export function Maskot({
  hal = 'standart',
  boyut = 'orta',
  bicim,
  dekoratif = false,
  className = '',
}: MaskotOzellikleri) {
  const { ad } = useMaskotAdi();
  const piksel = typeof boyut === 'number' ? boyut : BOYUT_PIKSEL[boyut];
  const gercekBicim: MaskotBicimi = bicim ?? (piksel <= 56 ? 'yuz' : 'tam');
  const kucuk = piksel < 96;
  const kimlik = `m${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const kokRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    gorselleriOnceYukle();
  }, []);

  // Önceki sahne kısa bir süre küçülerek çekilir; yenisi zıplayarak gelir.
  const [onceki, setOnceki] = useState<MaskotHali | null>(null);
  const sonHal = useRef(hal);
  useEffect(() => {
    if (sonHal.current === hal) return;
    setOnceki(sonHal.current);
    sonHal.current = hal;
    const zaman = window.setTimeout(() => setOnceki(null), GECIS_MS);
    return () => window.clearTimeout(zaman);
  }, [hal]);

  useEffect(() => {
    const kok = kokRef.current;
    if (!kok) return;
    return davranisiBaslat(kok, { hal, kemikli: KEMIKLI.has(hal) });
  }, [hal]);

  return (
    <div
      ref={kokRef}
      role={dekoratif ? undefined : 'img'}
      aria-hidden={dekoratif || undefined}
      aria-label={dekoratif ? undefined : halEtiketi(hal, ad)}
      data-hal={hal}
      style={{ width: piksel, height: piksel }}
      className={`maskot maskot--${gercekBicim} maskot--${hal} ${kucuk ? 'maskot--kucuk' : ''} ${className}`}
    >
      <svg
        className="maskot__tuval"
        viewBox={gercekBicim === 'yuz' ? YUZ_KADRAJI[hal] : '0 0 512 512'}
        aria-hidden="true"
        focusable="false"
      >
        {onceki && onceki !== hal ? (
          <g className="maskot__katman maskot__katman--cikis">
            <Sahne hal={onceki} id={`${kimlik}o`} kucuk={kucuk} />
          </g>
        ) : null}
        <g key={hal} className="maskot__katman maskot__katman--giris">
          <Sahne hal={hal} id={kimlik} kucuk={kucuk} />
        </g>
        {/* Dokununca çıkan kalp ve geçişteki pofuduk bulut */}
        <g className="m-durt-kalp" aria-hidden="true">
          <path d="M256 92 C220 70 236 40 256 58 C276 40 292 70 256 92 Z" />
        </g>
        {onceki ? (
        <g key={`puf-${hal}`} className="m-puf" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <circle
              key={i}
              cx={256 + 150 * Math.cos((i * Math.PI) / 3 + 0.4)}
              cy={330 + 120 * Math.sin((i * Math.PI) / 3 + 0.4)}
              r={18 + (i % 3) * 6}
              style={{ animationDelay: `${i * 25}ms` }}
            />
          ))}
        </g>
        ) : null}
      </svg>
    </div>
  );
}

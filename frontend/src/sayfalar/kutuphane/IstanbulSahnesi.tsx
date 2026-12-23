import { useId } from 'react';

interface CamiSiluetiOzellikleri {
  x: number;
  y: number;
  olcek: number;
  renk: string;
}

const MINARE_KONUMLARI = [-53, -36, 36, 53] as const;
const PENCERE_INDEKSLERI = Array.from({ length: 13 }, (_, i) => i);

/**
 * Kubbe, dört minare ve sıcak ışıklı pencerelerden oluşan İstanbul cami silueti.
 * Hem büyük İstanbul sahnesinde hem de kitap/video kapaklarında kullanılır.
 */
export function CamiSilueti({ x, y, olcek, renk }: CamiSiluetiOzellikleri) {
  return (
    <g transform={`translate(${x} ${y}) scale(${olcek})`} fill={renk}>
      <path d="M-52 0v-14h8q1-14 16-14v-5h5q1-20 22-23l1-9 1 9q21 3 22 23h5v5q15 0 16 14h8V0Z" />
      {MINARE_KONUMLARI.map((konum, indeks) => (
        <path
          key={konum}
          transform={`translate(${konum} 0) scale(1 ${indeks === 0 || indeks === 3 ? 1 : 0.84})`}
          d="M-3 0v-35l-2-4h3v-15l-2-4h2v-8l2-20 2 20v8h2l-2 4v15h3l-2 4V0Z"
        />
      ))}
      {PENCERE_INDEKSLERI.map((i) => (
        <path
          key={i}
          fill="#ffcf91"
          opacity="0.65"
          d={`M${i * 6 - 37} -7v-5q1.5-4 3 0v5z`}
        />
      ))}
    </g>
  );
}

interface Bulut {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

interface TepeKatmani {
  renk: string;
  govdeYolu: string;
  catilar: readonly { x: number; y: number }[];
}

interface SuYansimasi {
  x: number;
  y: number;
  genislik: number;
  renk: string;
  opaklik: number;
}

interface Kus {
  x: number;
  y: number;
  olcek: number;
}

interface SahneGeometrisi {
  bulutlar: readonly Bulut[];
  tepeler: readonly TepeKatmani[];
  suYansimalari: readonly SuYansimasi[];
  kuslar: readonly Kus[];
}

function sahneGeometrisiOlustur(): SahneGeometrisi {
  let tohum = 347;
  const rastgele = () => {
    tohum = (tohum * 16807) % 2147483647;
    return tohum / 2147483647;
  };
  const yuvarla = (sayi: number) => Math.round(sayi * 100) / 100;

  const bulutlar: Bulut[] = Array.from({ length: 45 }, () => ({
    cx: yuvarla(rastgele() * 500),
    cy: yuvarla(rastgele() * 125),
    rx: yuvarla(rastgele() * 96),
    ry: yuvarla(rastgele() * 2),
  }));

  const tepeRenkleri = ['#b46666', '#824455', '#492938'] as const;
  const tepeler: TepeKatmani[] = tepeRenkleri.map((renk, i) => ({
    renk,
    govdeYolu: `M0 175V${94 + i * 24}q120 28 201 41T500 ${99 + i * 23}V175Z`,
    catilar: Array.from({ length: 115 }, (_, j) => ({
      x: yuvarla(j * 4.5),
      y: yuvarla(97 + i * 20 + Math.sin(j / 33) * 15 + rastgele() * 10),
    })),
  }));

  const suYansimalari: SuYansimasi[] = Array.from({ length: 320 }, (_, i) => ({
    x: yuvarla(rastgele() * 510 - 20),
    y: yuvarla(175 + rastgele() * 75),
    genislik: yuvarla(rastgele() * 34),
    renk: i % 3 ? '#fabe8b' : '#311f32',
    opaklik: yuvarla(rastgele() * 0.44),
  }));

  const kuslar: Kus[] = Array.from({ length: 9 }, () => ({
    x: yuvarla(63 + rastgele() * 110),
    y: yuvarla(30 + rastgele() * 53),
    olcek: yuvarla(0.4 + rastgele() * 0.8),
  }));

  return { bulutlar, tepeler, suYansimalari, kuslar };
}

const SAHNE = sahneGeometrisiOlustur();
const GALATA_PENCERELERI = [0, 1, 2, 3, 4] as const;

/**
 * Kaynak ayrıntı panelinin üstünde gösterilen gün batımı İstanbul silueti sahnesi.
 */
export function IstanbulSahnesi() {
  const benzersiz = useId().replace(/:/g, '');
  const gokyuzuId = `istanbul-gokyuzu-${benzersiz}`;
  const dokuId = `istanbul-doku-${benzersiz}`;

  return (
    <svg
      className="kaynak-sahne-gokyuzu"
      viewBox="0 0 500 250"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={gokyuzuId} x2="0" y2="1">
          <stop stopColor="#472d44" />
          <stop offset="0.65" stopColor="#ed9579" />
          <stop offset="0.68" stopColor="#bc6b66" />
          <stop offset="1" stopColor="#382232" />
        </linearGradient>
        <filter id={dokuId}>
          <feTurbulence baseFrequency="0.54" numOctaves="3" stitchTiles="stitch" />
        </filter>
      </defs>

      <path fill={`url(#${gokyuzuId})`} d="M0 0h500v250H0z" />
      <circle cx="371" cy="97" r="43" fill="#ffda9b" />

      {SAHNE.bulutlar.map((bulut, i) => (
        <ellipse
          key={i}
          cx={bulut.cx}
          cy={bulut.cy}
          rx={bulut.rx}
          ry={bulut.ry}
          fill="#f9af94"
          opacity="0.18"
        />
      ))}

      {SAHNE.tepeler.map((tepe) => (
        <g key={tepe.renk} fill={tepe.renk}>
          <path d={tepe.govdeYolu} />
          {tepe.catilar.map((cati, j) => (
            <path
              key={j}
              transform={`translate(${cati.x} ${cati.y})`}
              d="M0 0l4-3 5 3v23H0z"
            />
          ))}
        </g>
      ))}

      <CamiSilueti x={381} y={166} olcek={0.95} renk="#432636" />
      <CamiSilueti x={160} y={152} olcek={0.45} renk="#72384a" />

      {/* Galata Kulesi ve kıyı yamacı */}
      <path
        fill="#392433"
        d="M74 166v-47l-4-5h4v-9l10-29 10 29v9h4l-4 5v47ZM0 153l92 5 72 15H0z"
      />
      {GALATA_PENCERELERI.map((i) => (
        <rect
          key={i}
          x={75 + i * 4}
          y={108}
          width={2}
          height={5}
          fill="#e18263"
        />
      ))}

      {/* Boğaz suyu parıltıları */}
      {SAHNE.suYansimalari.map((yansima, i) => (
        <path
          key={i}
          d={`M${yansima.x} ${yansima.y}h${yansima.genislik}`}
          stroke={yansima.renk}
          opacity={yansima.opaklik}
        />
      ))}

      {/* Martılar */}
      {SAHNE.kuslar.map((kus, i) => (
        <path
          key={i}
          transform={`translate(${kus.x} ${kus.y}) scale(${kus.olcek})`}
          d="M-8-3Q-2-3 0 0Q2-5 9-6Q2-3 0 2Z"
          fill="#2c192b"
        />
      ))}

      {/* Yelkenli ve ön kıyı siluetleri */}
      <path
        d="M103 199h45l-8 6h-29ZM124 197v-34l-17 34Zm2 0v-27l13 27Z"
        fill="#321f2e"
      />
      <path
        d="M0 197l37 16 98 20 86 17H0ZM500 201l-96 25-90 24h186Z"
        fill="#2e1e2c"
      />

      <rect width="100%" height="100%" filter={`url(#${dokuId})`} opacity="0.19" />
    </svg>
  );
}

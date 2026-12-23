import type { CSSProperties, ReactNode } from 'react';
import { KATMAN, POZ, type MaskotHali } from './gorseller';
import { Mercek } from './Mercek';

/*
 * Bütün sahneler 512×512'lik ortak bir çizim alanında çizilir; civciv görselleri de bu
 * ölçüdedir. Hareketlerin hepsi maskot.css'tedir; burada yalnızca parçalar dizilir.
 */

type Stil = CSSProperties & Record<`--${string}`, string | number>;

export interface SahneOzellikleri {
  hal: MaskotHali;
  /** SVG kimlikleri (kırpma yolu, renk geçişi) her maskot için benzersiz olsun diye. */
  id: string;
  /** Küçük boyutta süs sayısı azaltılır. */
  kucuk: boolean;
}

export function Sahne({ hal, id, kucuk }: SahneOzellikleri) {
  switch (hal) {
    case 'standart':
      return <Civciv id={id} />;
    case 'yaziyor':
      return <YaziyorSahnesi id={id} kucuk={kucuk} />;
    case 'arastiriyor':
      return <ArastiriyorSahnesi id={id} kucuk={kucuk} />;
    case 'internette':
      return <InternetSahnesi id={id} kucuk={kucuk} />;
    case 'yardimci':
      return <YardimciSahnesi id={id} kucuk={kucuk} />;
    case 'mutlu':
      return <MutluSahnesi kucuk={kucuk} />;
    case 'alkis':
      return <AlkisSahnesi kucuk={kucuk} />;
    case 'dusunceli':
      return <DusunceSahnesi id={id} kucuk={kucuk} />;
    case 'okuyor':
      return <OkumaSahnesi kucuk={kucuk} />;
    case 'uyuyor':
      return <UykuSahnesi id={id} kucuk={kucuk} />;
    case 'sasirmis':
      return <SaskinSahnesi kucuk={kucuk} />;
  }
}

/* ------------------------------------------------------------------ */
/* Kemikli civciv: gövde nefes alır, baş eğilir, tüy yaylanır, göz kırpar */
/* ------------------------------------------------------------------ */

export function Civciv({ id, children }: { id: string; children?: ReactNode }) {
  return (
    <g className="m-eylem">
      <g className="m-civciv" id={`${id}-civciv`}>
        <g className="m-govde">
          <image href={KATMAN.govde} width="512" height="512" />
        </g>
        {children}
        <g className="m-bas-eylem">
          <g className="m-bas">
            <g className="m-tuy">
              <image href={KATMAN.tuy} width="512" height="512" />
            </g>
            <image href={KATMAN.bas} width="512" height="512" />
            <g className="m-yanak" aria-hidden="true">
              <ellipse cx="168" cy="206" rx="26" ry="13" />
              <ellipse cx="354" cy="198" rx="24" ry="12" />
            </g>
            <Gozkapaklari id={id} />
            <GozlukParlamasi id={id} />
          </g>
        </g>
      </g>
    </g>
  );
}

function Gozkapaklari({ id }: { id: string }) {
  return (
    <>
      <defs>
        <clipPath id={`${id}-gozler`}>
          <ellipse cx="212" cy="164" rx="29" ry="27" />
          <ellipse cx="316" cy="160" rx="27" ry="26" />
        </clipPath>
        <linearGradient id={`${id}-kapak`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFE7A0" />
          <stop offset="0.75" stopColor="#F7D06A" />
          <stop offset="1" stopColor="#EDBE55" />
        </linearGradient>
      </defs>
      <g clipPath={`url(#${id}-gozler)`}>
        <g className="m-gozkapagi">
          <path d="M178 112 H248 V182 Q213 200 178 182 Z" fill={`url(#${id}-kapak)`} />
          <path
            d="M182 182 Q213 197 245 182"
            fill="none"
            stroke="#7A4E22"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path d="M286 108 H347 V178 Q316 195 286 178 Z" fill={`url(#${id}-kapak)`} />
          <path
            d="M290 178 Q316 192 343 178"
            fill="none"
            stroke="#7A4E22"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
        </g>
      </g>
    </>
  );
}

function GozlukParlamasi({ id }: { id: string }) {
  return (
    <>
      <defs>
        <clipPath id={`${id}-camlar`}>
          <circle cx="208" cy="164" r="38" />
          <circle cx="324" cy="158" r="38" />
        </clipPath>
        <linearGradient id={`${id}-isik`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.75" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g clipPath={`url(#${id}-camlar)`}>
        <g className="m-parilti-bant">
          <rect x="120" y="60" width="22" height="220" fill={`url(#${id}-isik)`} transform="rotate(28 131 170)" />
          <rect x="150" y="60" width="9" height="220" fill={`url(#${id}-isik)`} transform="rotate(28 155 170)" />
        </g>
      </g>
    </>
  );
}

/** Tek parça duruş görseli; hareketler sınıflarla verilir. */
function Poz({ hal, children }: { hal: keyof typeof POZ; children?: ReactNode }) {
  return (
    <g className="m-eylem">
      <g className={`m-poz m-poz--${hal}`}>
        <image href={POZ[hal]} width="512" height="512" />
        {children}
      </g>
    </g>
  );
}

function Golge({ genislik = 150 }: { genislik?: number }) {
  return <ellipse className="m-golge" cx="256" cy="500" rx={genislik} ry="11" />;
}

/* --------------------------------- Süsler -------------------------------- */

function Yildiz({ x, y, r, gecikme = 0, sinif = 'm-pirilti' }: {
  x: number;
  y: number;
  r: number;
  gecikme?: number;
  sinif?: string;
}) {
  const k = r * 0.28;
  return (
    <path
      className={sinif}
      style={{ animationDelay: `${gecikme}s`, transformOrigin: `${x}px ${y}px` }}
      d={`M${x} ${y - r} Q${x + k} ${y - k} ${x + r} ${y} Q${x + k} ${y + k} ${x} ${y + r} Q${x - k} ${y + k} ${x - r} ${y} Q${x - k} ${y - k} ${x} ${y - r} Z`}
    />
  );
}

function Kalp({ x, y, r, gecikme, sinif = 'm-kalp' }: {
  x: number;
  y: number;
  r: number;
  gecikme: number;
  sinif?: string;
}) {
  return (
    <path
      className={sinif}
      style={{ animationDelay: `${gecikme}s`, transformOrigin: `${x}px ${y}px` } as Stil}
      d={`M${x} ${y + r * 0.9} C${x - r * 1.6} ${y - r * 0.1} ${x - r * 0.9} ${y - r * 1.3} ${x} ${y - r * 0.45} C${x + r * 0.9} ${y - r * 1.3} ${x + r * 1.6} ${y - r * 0.1} ${x} ${y + r * 0.9} Z`}
    />
  );
}

/* ------------------------------- Yazıyor -------------------------------- */

const YAZI_HARFLERI = ['a', 'ş', 'ğ', 'ü', 'ö', 'ç', 'ı', '¶', 'İ', '1453'];

function YaziyorSahnesi({ id, kucuk }: { id: string; kucuk: boolean }) {
  const harfler = kucuk ? YAZI_HARFLERI.slice(0, 4) : YAZI_HARFLERI;
  return (
    <g className="m-sahne-yaziyor">
      <Golge genislik={210} />
      <Civciv id={id}>
        {/* Kanat uçları klavyeye iner kalkar; alt yarıları kapağın arkasında kalır. */}
        <g className="m-kanat m-kanat--sol">
          <ellipse cx="190" cy="294" rx="38" ry="22" fill={`url(#${id}-kanat)`} />
          <path d="M168 284 q8 -8 18 -6 M178 292 q8 -6 18 -4" stroke="#E7B544" strokeWidth="3" fill="none" strokeLinecap="round" />
        </g>
        <g className="m-kanat m-kanat--sag">
          <ellipse cx="322" cy="294" rx="38" ry="22" fill={`url(#${id}-kanat)`} />
          <path d="M326 284 q8 -8 18 -6 M316 292 q8 -6 18 -4" stroke="#E7B544" strokeWidth="3" fill="none" strokeLinecap="round" />
        </g>
      </Civciv>
      <defs>
        <radialGradient id={`${id}-kanat`} cx="0.45" cy="0.35" r="0.75">
          <stop offset="0" stopColor="#FFF0B8" />
          <stop offset="0.6" stopColor="#FBD86E" />
          <stop offset="1" stopColor="#EDBB45" />
        </radialGradient>
        <linearGradient id={`${id}-kapak-dizustu`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--maskot-dizustu-ust)" />
          <stop offset="1" stopColor="var(--maskot-dizustu-alt)" />
        </linearGradient>
        <radialGradient id={`${id}-ekran-isigi`} cx="0.5" cy="0.6" r="0.6">
          <stop offset="0" stopColor="#FFF6D8" stopOpacity="0.55" />
          <stop offset="1" stopColor="#FFF6D8" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* Ekranın yüze vuran ışığı */}
      <ellipse className="m-ekran-isigi" cx="262" cy="214" rx="150" ry="110" fill={`url(#${id}-ekran-isigi)`} />
      {/* Masa */}
      <g className="m-masa">
        <rect x="40" y="440" width="432" height="18" rx="9" fill="var(--maskot-masa-ust)" />
        <rect x="56" y="456" width="400" height="56" rx="6" fill="var(--maskot-masa-on)" />
        <rect x="56" y="456" width="400" height="6" fill="var(--maskot-masa-golge)" opacity="0.6" />
      </g>
      {/* Dizüstü bilgisayar: arka kapak bize dönük */}
      <g className="m-dizustu">
        <path d="M112 312 Q114 300 126 300 H386 Q398 300 400 312 L410 432 Q411 442 400 442 H112 Q101 442 102 432 Z" fill={`url(#${id}-kapak-dizustu)`} />
        <path d="M126 306 H386" stroke="#fff" strokeOpacity="0.28" strokeWidth="4" strokeLinecap="round" />
        <rect x="92" y="438" width="328" height="10" rx="5" fill="var(--maskot-dizustu-taban)" />
        {/* Kapaktaki kitap simgesi hafifçe parlar */}
        <g className="m-dizustu-simge">
          <path d="M256 360 q-16 -10 -32 -6 v30 q16 -4 32 6 z" fill="#fff" opacity="0.9" />
          <path d="M256 360 q16 -10 32 -6 v30 q-16 -4 -32 6 z" fill="#fff" opacity="0.75" />
        </g>
      </g>
      {/* Uçuşan harfler */}
      <g className="m-harfler">
        {harfler.map((harf, i) => (
          <text
            key={harf}
            className="m-ucan-harf"
            x={150 + ((i * 73) % 220)}
            y="300"
            fontSize={harf.length > 2 ? 26 : 38}
            style={{ animationDelay: `${(i * 0.37).toFixed(2)}s`, '--sapma': `${(i % 2 ? 1 : -1) * (18 + (i % 3) * 10)}px` } as Stil}
          >
            {harf}
          </text>
        ))}
      </g>
      {/* Tuş tıkırtısı */}
      {!kucuk ? (
        <g className="m-tik">
          {[0, 1, 2].map((i) => (
            <path key={i} d={`M${120 + i * 136} 290 l-10 -14 M${126 + i * 136} 286 l0 -18 M${132 + i * 136} 290 l10 -14`} style={{ animationDelay: `${i * 0.23}s` }} />
          ))}
        </g>
      ) : null}
    </g>
  );
}

/* ----------------------------- Araştırıyor ------------------------------ */

function Kagit({ x, y, aci, gecikme, cizgi = 4 }: { x: number; y: number; aci: number; gecikme: number; cizgi?: number }) {
  return (
    <g className="m-kagit" style={{ animationDelay: `${gecikme}s`, '--aci': `${aci}deg`, transformOrigin: `${x + 40}px ${y + 50}px` } as Stil}>
      <rect x={x} y={y} width="80" height="100" rx="10" fill="var(--maskot-kagit)" stroke="var(--maskot-kagit-cizgi)" strokeWidth="2" />
      {Array.from({ length: cizgi }, (_, i) => (
        <rect key={i} x={x + 12} y={y + 18 + i * 17} width={i === cizgi - 1 ? 34 : 56} height="6" rx="3" fill="var(--maskot-kagit-cizgi)" />
      ))}
    </g>
  );
}

function ArastiriyorSahnesi({ id, kucuk }: { id: string; kucuk: boolean }) {
  return (
    <g className="m-sahne-arastiriyor">
      <Golge />
      {!kucuk ? (
        <g className="m-kagitlar">
          <Kagit x={18} y={250} aci={-12} gecikme={0} />
          <Kagit x={404} y={230} aci={10} gecikme={1.1} />
          <Kagit x={34} y={120} aci={-4} gecikme={2.0} cizgi={3} />
        </g>
      ) : null}
      <Civciv id={id} />
      <Mercek id={id} kucuk={kucuk} />
    </g>
  );
}

/* ------------------------------- İnternet ------------------------------- */

function InternetSahnesi({ id, kucuk }: { id: string; kucuk: boolean }) {
  const cx = kucuk ? 392 : 418;
  const cy = kucuk ? 92 : 104;
  const r = kucuk ? 50 : 62;
  return (
    <g className="m-sahne-internette">
      <Golge />
      <Civciv id={id} />
      <defs>
        <clipPath id={`${id}-kure`}>
          <circle cx={cx} cy={cy} r={r} />
        </clipPath>
        <radialGradient id={`${id}-deniz`} cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#DDF2FB" />
          <stop offset="0.55" stopColor="#A9D7EC" />
          <stop offset="1" stopColor="#6FA9C9" />
        </radialGradient>
      </defs>
      <g className="m-kure" style={{ transformOrigin: `${cx}px ${cy}px` }}>
        <circle cx={cx} cy={cy} r={r + 8} className="m-kure-hale" />
        <circle cx={cx} cy={cy} r={r} fill={`url(#${id}-deniz)`} />
        <g clipPath={`url(#${id}-kure)`}>
          <g className="m-kitalar" style={{ '--genislik': `${r * 2.4}px` } as Stil}>
            {[0, 1].map((kopya) => (
              <g key={kopya} transform={`translate(${cx - r * 1.2 + kopya * r * 2.4} ${cy - r})`} fill="#A6D08A" stroke="#7FB062" strokeWidth="1.5">
                <path d={`M${r * 0.2} ${r * 0.55} q${r * 0.25} -${r * 0.3} ${r * 0.55} -${r * 0.1} q${r * 0.2} ${r * 0.25} -${r * 0.05} ${r * 0.5} q-${r * 0.35} ${r * 0.2} -${r * 0.5} -${r * 0.4} z`} />
                <path d={`M${r * 1.05} ${r * 0.35} q${r * 0.4} -${r * 0.15} ${r * 0.6} ${r * 0.15} q${r * 0.1} ${r * 0.45} -${r * 0.3} ${r * 0.6} q-${r * 0.25} ${r * 0.35} -${r * 0.45} ${r * 0.05} q-${r * 0.1} -${r * 0.45} ${r * 0.15} -${r * 0.8} z`} />
                <path d={`M${r * 0.55} ${r * 1.35} q${r * 0.3} -${r * 0.1} ${r * 0.45} ${r * 0.2} q-${r * 0.05} ${r * 0.3} -${r * 0.35} ${r * 0.25} q-${r * 0.2} -${r * 0.2} -${r * 0.1} -${r * 0.45} z`} />
              </g>
            ))}
          </g>
          <ellipse cx={cx} cy={cy} rx={r * 0.45} ry={r} fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="2" />
          <path d={`M${cx - r} ${cy} H${cx + r} M${cx - r * 0.9} ${cy - r * 0.45} H${cx + r * 0.9} M${cx - r * 0.9} ${cy + r * 0.45} H${cx + r * 0.9}`} stroke="#fff" strokeOpacity="0.3" strokeWidth="2" />
        </g>
        <ellipse cx={cx - r * 0.35} cy={cy - r * 0.45} rx={r * 0.32} ry={r * 0.16} fill="#fff" opacity="0.55" transform={`rotate(-30 ${cx - r * 0.35} ${cy - r * 0.45})`} />
        {/* Yörüngedeki ışık */}
        <g className="m-yorunge" style={{ transformOrigin: `${cx}px ${cy}px` }}>
          <ellipse cx={cx} cy={cy} rx={r + 26} ry={(r + 26) * 0.32} fill="none" stroke="var(--maskot-parilti)" strokeOpacity="0.55" strokeWidth="2.5" strokeDasharray="6 8" />
          <g className="m-uydu" style={{ '--rx': `${r + 26}px`, '--ry': `${(r + 26) * 0.32}px`, transformOrigin: `${cx}px ${cy}px` } as Stil}>
            <circle cx={cx + r + 26} cy={cy} r="8" fill="var(--maskot-parilti)" />
          </g>
        </g>
      </g>
      {/* Bağlantı kartları süzülür */}
      {!kucuk ? (
        <g className="m-baglantilar">
          {[0, 1, 2].map((i) => (
            <g key={i} className="m-baglanti" style={{ animationDelay: `${i * 1.3}s` }}>
              <rect x={40 + i * 26} y={300 - i * 70} width="92" height="34" rx="17" fill="var(--maskot-kagit)" stroke="var(--maskot-kagit-cizgi)" strokeWidth="2" />
              <path d={`M${58 + i * 26} ${317 - i * 70} h10 m-4 -5 a5 5 0 0 1 0 10 m-12 -10 a5 5 0 0 0 0 10`} stroke="var(--renk-bordo)" strokeWidth="3" fill="none" strokeLinecap="round" />
              <rect x={78 + i * 26} y={313 - i * 70} width="40" height="8" rx="4" fill="var(--maskot-kagit-cizgi)" />
            </g>
          ))}
        </g>
      ) : null}
    </g>
  );
}

/* ------------------------------ Yardımcılar ----------------------------- */

function YardimciSahnesi({ id, kucuk }: { id: string; kucuk: boolean }) {
  return (
    <g className="m-sahne-yardimci">
      <Golge genislik={200} />
      <Civciv id={id} />
      {[0, 1, ...(kucuk ? [] : [2])].map((i) => (
        <g key={i} className="m-minik-yol" style={{ animationDelay: `${-i * 2.1}s`, '--y': `${i === 2 ? -4 : 0}px` } as Stil}>
          <g className="m-minik-yon" style={{ animationDelay: `${-i * 2.1}s` }}>
            <g className="m-minik">
              <ellipse cx="60" cy="510" rx="34" ry="5" className="m-golge" />
              <image href={POZ.standart} x="0" y="380" width="128" height="128" />
              <g className="m-minik-kagit">
                <rect x="38" y="358" width="48" height="34" rx="5" fill="var(--maskot-kagit)" stroke="var(--maskot-kagit-cizgi)" strokeWidth="2" transform="rotate(-8 62 375)" />
                <path d="M46 370 h28 M46 380 h20" stroke="var(--maskot-kagit-cizgi)" strokeWidth="4" strokeLinecap="round" transform="rotate(-8 62 375)" />
              </g>
            </g>
            <g className="m-toz">
              <circle cx="14" cy="502" r="6" />
              <circle cx="4" cy="496" r="4" />
            </g>
          </g>
        </g>
      ))}
    </g>
  );
}

/* --------------------------------- Mutlu -------------------------------- */

function MutluSahnesi({ kucuk }: { kucuk: boolean }) {
  return (
    <g className="m-sahne-mutlu">
      <Golge genislik={140} />
      <Poz hal="mutlu" />
      <g className="maskot__sus">
        <Kalp x={70} y={150} r={22} gecikme={0} />
        <Kalp x={440} y={120} r={18} gecikme={0.8} />
        {!kucuk ? <Kalp x={400} y={250} r={14} gecikme={1.5} /> : null}
        <Yildiz x={110} y={60} r={18} gecikme={0.3} />
        <Yildiz x={420} y={30} r={14} gecikme={1.1} />
        {!kucuk ? <Yildiz x={470} y={210} r={11} gecikme={1.8} /> : null}
      </g>
    </g>
  );
}

/* --------------------------------- Alkış -------------------------------- */

const KONFETI_RENKLERI = ['var(--renk-bordo)', '#A6D08A', '#F5B3C4', '#F9C98F', '#F5C842', '#9CCBE5'];

function AlkisSahnesi({ kucuk }: { kucuk: boolean }) {
  const adet = kucuk ? 8 : 16;
  return (
    <g className="m-sahne-alkis">
      <Golge genislik={140} />
      <Poz hal="alkis" />
      <g className="m-alkis-darbe">
        {[0, 1, 2, 3, 4].map((i) => {
          const aci = -60 + i * 30;
          return (
            <line key={i} x1="350" y1="282" x2={350 + 42 * Math.cos((aci * Math.PI) / 180)} y2={282 + 42 * Math.sin((aci * Math.PI) / 180)} transform={`translate(${14 * Math.cos((aci * Math.PI) / 180)} ${14 * Math.sin((aci * Math.PI) / 180)})`} />
          );
        })}
      </g>
      <g className="maskot__sus">
        {Array.from({ length: adet }, (_, i) => (
          <rect
            key={i}
            className="maskot__konfeti"
            x={30 + ((i * 97) % 460)}
            y={-20}
            width={i % 3 === 0 ? 10 : 14}
            height={i % 3 === 0 ? 10 : 7}
            rx="2"
            fill={KONFETI_RENKLERI[i % KONFETI_RENKLERI.length]}
            style={{ animationDelay: `${((i * 0.29) % 2.4).toFixed(2)}s`, '--don': `${(i % 2 ? 1 : -1) * (240 + i * 25)}deg`, '--kay': `${(i % 3 - 1) * 30}px` } as Stil}
          />
        ))}
      </g>
    </g>
  );
}

/* ------------------------------- Düşünceli ------------------------------ */

function disli(cx: number, cy: number, r: number, dis: number): string {
  const nokta: string[] = [];
  const adim = (Math.PI * 2) / (dis * 4);
  for (let i = 0; i < dis * 4; i += 1) {
    const yaricap = i % 4 < 2 ? r : r * 0.78;
    const a = i * adim;
    nokta.push(`${(cx + yaricap * Math.cos(a)).toFixed(1)} ${(cy + yaricap * Math.sin(a)).toFixed(1)}`);
  }
  return `M${nokta.join(' L')} Z M${cx + r * 0.3} ${cy} A${r * 0.3} ${r * 0.3} 0 1 0 ${cx - r * 0.3} ${cy} A${r * 0.3} ${r * 0.3} 0 1 0 ${cx + r * 0.3} ${cy} Z`;
}

function DusunceSahnesi({ id, kucuk }: { id: string; kucuk: boolean }) {
  return (
    <g className="m-sahne-dusunceli">
      <Golge genislik={130} />
      <Poz hal="dusunceli" />
      <g className="maskot__sus">
        <circle className="maskot__baloncuk" cx="372" cy="96" r="11" style={{ animationDelay: '0s' }} />
        <circle className="maskot__baloncuk" cx="404" cy="62" r="16" style={{ animationDelay: '0.25s' }} />
        <g className="maskot__baloncuk m-bulut" style={{ animationDelay: '0.5s' }}>
          <path
            d="M420 44 q-8 -36 30 -40 q14 -26 44 -10 q34 -8 36 24 q26 14 6 40 q4 30 -32 28 q-18 22 -48 6 q-34 6 -36 -22 q-22 -14 0 -26 z"
            className="m-bulut-govde"
          />
          {kucuk ? (
            <g>
              {[0, 1, 2].map((i) => (
                <circle key={i} className="maskot__nokta" cx={452 + i * 22} cy="42" r="7" style={{ animationDelay: `${i * 0.2}s` }} />
              ))}
            </g>
          ) : (
            <>
              <g className="m-disliler">
                <path className="m-disli m-disli--buyuk" d={disli(462, 44, 24, 8)} style={{ transformOrigin: '462px 44px' }} />
                <path className="m-disli m-disli--kucuk" d={disli(500, 28, 15, 6)} style={{ transformOrigin: '500px 28px' }} />
              </g>
              <g className="m-ampul">
                <defs>
                  <radialGradient id={`${id}-ampul`} cx="0.5" cy="0.4" r="0.6">
                    <stop offset="0" stopColor="#FFF8D2" />
                    <stop offset="1" stopColor="#F5C842" />
                  </radialGradient>
                </defs>
                <g className="m-ampul-isik">
                  {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
                    <line key={i} x1="476" y1="34" x2={476 + 44 * Math.cos((i * Math.PI) / 4)} y2={34 + 44 * Math.sin((i * Math.PI) / 4)} />
                  ))}
                </g>
                <circle cx="476" cy="32" r="20" fill={`url(#${id}-ampul)`} />
                <rect x="467" y="50" width="18" height="12" rx="3" fill="#B8A78F" />
                <path d="M470 24 q6 8 0 14 M482 24 q-6 8 0 14" stroke="#E0A400" strokeWidth="2.5" fill="none" />
              </g>
            </>
          )}
        </g>
      </g>
    </g>
  );
}

/* --------------------------------- Okuma -------------------------------- */

function OkumaSahnesi({ kucuk }: { kucuk: boolean }) {
  return (
    <g className="m-sahne-okuyor">
      <Golge genislik={180} />
      <Poz hal="okuyor">
        <g className="m-sayfa">
          <path d="M262 286 Q300 262 362 272 L360 296 Q300 288 262 300 Z" />
          <path d="M276 282 Q306 270 346 276" className="m-sayfa-cizgi" />
        </g>
      </Poz>
      <g className="maskot__sus">
        {(kucuk ? ['ş', '¶'] : ['ş', '1453', '¶', 'ğ', 'Ö']).map((harf, i) => (
          <text
            key={harf}
            className="maskot__harf"
            x={200 + ((i * 61) % 160)}
            y="262"
            fontSize={harf.length > 2 ? 22 : 30}
            style={{ animationDelay: `${(i * 0.7).toFixed(1)}s`, '--sapma': `${(i % 2 ? 1 : -1) * 26}px` } as Stil}
          >
            {harf}
          </text>
        ))}
      </g>
    </g>
  );
}

/* --------------------------------- Uyku --------------------------------- */

function UykuSahnesi({ id, kucuk }: { id: string; kucuk: boolean }) {
  return (
    <g className="m-sahne-uyuyor">
      <Golge genislik={200} />
      <Poz hal="uyuyor" />
      <defs>
        <radialGradient id={`${id}-balon`} cx="0.35" cy="0.3" r="0.7">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="0.5" stopColor="#DFF3FF" stopOpacity="0.55" />
          <stop offset="1" stopColor="#B9E0F5" stopOpacity="0.45" />
        </radialGradient>
      </defs>
      <g className="m-burun-balonu" style={{ transformOrigin: '268px 296px' }}>
        <circle cx="284" cy="288" r="20" fill={`url(#${id}-balon)`} stroke="#9CCBE5" strokeOpacity="0.7" strokeWidth="1.5" />
        <ellipse cx="278" cy="280" rx="6" ry="3.5" fill="#fff" />
      </g>
      <g className="maskot__sus">
        {[0, 1, 2].map((i) => (
          <text
            key={i}
            className="maskot__z"
            x={388 + i * 30}
            y={150 - i * 38}
            fontSize={36 + i * 12}
            style={{ animationDelay: `${i * 0.9}s` }}
          >
            Z
          </text>
        ))}
        {!kucuk ? (
          <g className="m-ay">
            <path d="M80 40 a34 34 0 1 0 40 46 a28 28 0 1 1 -40 -46 z" />
            <Yildiz x={150} y={34} r={9} gecikme={0.4} />
            <Yildiz x={40} y={110} r={7} gecikme={1.3} />
          </g>
        ) : null}
      </g>
    </g>
  );
}

/* -------------------------------- Şaşkın -------------------------------- */

function SaskinSahnesi({ kucuk }: { kucuk: boolean }) {
  return (
    <g className="m-sahne-sasirmis">
      <Golge genislik={150} />
      <Poz hal="sasirmis" />
      <g className="maskot__sus">
        <g className="m-unlem">
          <rect x="414" y="10" width="22" height="70" rx="11" />
          <circle cx="425" cy="100" r="12" />
        </g>
        <g className="maskot__cizgi">
          <path d="M80 70 l-26 -22 M70 110 l-34 -4 M100 40 l-12 -30" />
        </g>
        {!kucuk ? (
          <path className="m-ter" d="M392 128 q14 22 0 30 q-14 -8 0 -30 z" />
        ) : null}
      </g>
    </g>
  );
}

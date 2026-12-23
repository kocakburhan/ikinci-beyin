import { kaynakBasligi, type KaynakGorunumu } from '../../api/kaynaklar';
import { useKayitlar } from '../useKayitlar';
import { CamiSilueti, IstanbulSahnesi } from './IstanbulSahnesi';
import { yazarlarMetni } from './kutuphaneYardimcilari';
import './KaynakKapagi.css';

export interface KaynakKapagiOzellikleri {
  kaynak: KaynakGorunumu;
  buyuk?: boolean;
  onGeri?: () => void;
}

const PALET: readonly [string, string][] = [
  ['#652134', '#f8d59a'],
  ['#385950', '#ffe4ab'],
  ['#c29460', '#331f20'],
  ['#3b455b', '#f6cc94'],
  ['#c7b99c', '#432339'],
  ['#5d4463', '#ffdbb4'],
  ['#9d512d', '#fae5af'],
  ['#284655', '#e6d6a5'],
];

const KOSE_INDEKSLERI = [0, 1, 2, 3] as const;
const CIZGI_60 = Array.from({ length: 60 }, (_, i) => i);
const SATIR_10 = Array.from({ length: 10 }, (_, i) => i);
const SPIRAL_9 = Array.from({ length: 9 }, (_, i) => i);
const DELIK_10 = Array.from({ length: 10 }, (_, i) => i);
const SES_CUBUKLARI = [14, 24, 34, 20, 42, 28, 36, 18, 26, 12] as const;

function metinKarmasi(metin: string): number {
  let karma = 2166136261;
  for (let i = 0; i < metin.length; i += 1) {
    karma ^= metin.charCodeAt(i);
    karma = Math.imul(karma, 16777619);
  }
  return karma >>> 0;
}

function baslikBol(hamBaslik: string): { anaBaslik: string; altBaslik: string } {
  const temiz = hamBaslik.trim();
  const ayrac = temiz.indexOf(': ');
  if (ayrac >= 4 && ayrac <= 34 && temiz.length - ayrac - 2 >= 3) {
    return {
      anaBaslik: temiz.slice(0, ayrac).trim(),
      altBaslik: temiz.slice(ayrac + 2).trim(),
    };
  }
  return { anaBaslik: temiz, altBaslik: '' };
}

function satirlaraBol(metin: string, enFazlaSatir = 4, satirUzunlugu = 16): string[] {
  const kelimeler = metin.trim().split(/\s+/).filter(Boolean);
  if (kelimeler.length === 0) return [''];
  const satirlar: string[] = [''];
  for (const kelime of kelimeler) {
    const mevcut = satirlar[satirlar.length - 1];
    if (mevcut && `${mevcut} ${kelime}`.length > satirUzunlugu) {
      if (satirlar.length >= enFazlaSatir) {
        satirlar[satirlar.length - 1] = `${mevcut.slice(0, Math.max(1, satirUzunlugu - 1))}…`;
        break;
      }
      satirlar.push(kelime);
    } else {
      satirlar[satirlar.length - 1] = mevcut ? `${mevcut} ${kelime}` : kelime;
    }
  }
  return satirlar;
}

function metniKisalt(metin: string, sinir: number): string {
  const temiz = metin.trim();
  if (temiz.length <= sinir) return temiz;
  return `${temiz.slice(0, Math.max(1, sinir - 1)).trimEnd()}…`;
}

function RozetSuslemesi({ renk, yaprakSayisi }: { renk: string; yaprakSayisi: 8 | 12 }) {
  const adim = 360 / yaprakSayisi;
  return (
    <g transform="translate(78 141)" stroke={renk} strokeWidth="0.7" fill="none">
      {Array.from({ length: yaprakSayisi }, (_, i) => (
        <path
          key={i}
          transform={`rotate(${i * adim})`}
          d="M0-34 Q20-12 0 0Q-20-12 0-34Z M0-33V0"
        />
      ))}
    </g>
  );
}

interface KapakVerisi {
  kaynak: KaynakGorunumu;
  zemin: string;
  vurgu: string;
  karma: number;
  anaBaslik: string;
  altBaslik: string;
  yazar: string;
  yil: string;
}

function KitapKapakGrafigi({
  zemin,
  vurgu,
  karma,
  anaBaslik,
  altBaslik,
  yazar,
  yil,
  seritli = false,
}: KapakVerisi & { seritli?: boolean }) {
  const satirlar = satirlaraBol(anaBaslik, altBaslik ? 3 : 4, 16);
  const yazarMetni = metniKisalt(yazar.toLocaleUpperCase('tr'), 28);
  const altMetin = metniKisalt(altBaslik, 26);
  const yazarBoyutu = Math.min(9, 168 / Math.max(yazarMetni.length, 1));
  const satirAraligi = satirlar.length > 2 ? 13 : 17;

  return (
    <svg viewBox="0 0 150 210" focusable="false">
      <rect width="150" height="210" fill={zemin} />
      <g fill="none" stroke={vurgu} opacity="0.8">
        <rect x="14" y="8" width="128" height="194" />
        <rect x="17" y="11" width="122" height="188" strokeWidth="0.5" />
        {KOSE_INDEKSLERI.map((i) => (
          <path
            key={i}
            transform={`translate(${i % 2 ? 139 : 17} ${i < 2 ? 11 : 199}) scale(${i % 2 ? -1 : 1} ${i < 2 ? 1 : -1})`}
            d="M0 16Q0 0 16 0L7 7Z"
          />
        ))}
        <circle cx="78" cy="141" r="39" strokeWidth="0.6" />
        {CIZGI_60.map((i) => (
          <path
            key={i}
            transform={`rotate(${i * 6} 78 141)`}
            d={`M78 99v${i % 3 ? 2 : 5}`}
            strokeWidth="0.7"
          />
        ))}
      </g>

      <g textAnchor="middle" fontFamily="Literata, Georgia, serif" fill={vurgu}>
        {yazarMetni ? (
          <text x="78" y="31" fontSize={yazarBoyutu} letterSpacing="0.6">
            {yazarMetni}
          </text>
        ) : null}
        {satirlar.map((satir, i) => {
          const boyut = Math.min(15, 184 / Math.max(satir.length, 1), satirlar.length > 2 ? 11 : 15);
          return (
            <text
              key={`${satir}-${i}`}
              x="78"
              y={52 + i * satirAraligi}
              fontSize={boyut}
              fontWeight="bold"
            >
              {satir}
            </text>
          );
        })}
        {altMetin ? (
          <text x="78" y={52 + satirlar.length * satirAraligi + 1} fontSize="7.5" opacity="0.9">
            {altMetin}
          </text>
        ) : null}
        <text x="78" y="192" fontSize="7" letterSpacing="2">
          {yil}
        </text>
      </g>

      {karma % 3 === 0 ? (
        <CamiSilueti x={78} y={162} olcek={0.59} renk={vurgu} />
      ) : (
        <RozetSuslemesi renk={vurgu} yaprakSayisi={karma % 2 ? 12 : 8} />
      )}

      {seritli ? <path d="M114 0h14v42l-7-6-7 6Z" fill="#ae4057" opacity="0.92" /> : null}
    </svg>
  );
}

function TezKapakGrafigi({ zemin, vurgu, karma, anaBaslik, yazar, yil }: KapakVerisi) {
  const satirlar = satirlaraBol(anaBaslik, 3, 15);
  const yazarMetni = metniKisalt(yazar.toLocaleUpperCase('tr'), 26);
  const yazarBoyutu = Math.min(8.5, 160 / Math.max(yazarMetni.length, 1));

  return (
    <svg viewBox="0 0 150 210" focusable="false">
      <rect width="150" height="210" fill={zemin} />
      <rect x="14" y="10" width="128" height="190" fill="none" stroke={vurgu} strokeWidth="0.9" opacity="0.85" />
      <path d="M26 42h104M26 45h104M26 174h104M26 177h104" stroke={vurgu} strokeWidth="0.7" opacity="0.75" />

      <g textAnchor="middle" fontFamily="Literata, Georgia, serif" fill={vurgu}>
        <text x="78" y="30" fontSize="7.2" letterSpacing="2" opacity="0.88">
          TEZ
        </text>
        {satirlar.map((satir, i) => (
          <text
            key={`${satir}-${i}`}
            x="78"
            y={66 + i * 15}
            fontSize={Math.min(13.5, 174 / Math.max(satir.length, 1))}
            fontWeight="bold"
          >
            {satir}
          </text>
        ))}
        {yazarMetni ? (
          <text x="78" y="166" fontSize={yazarBoyutu} letterSpacing="0.5">
            {yazarMetni}
          </text>
        ) : null}
        <text x="78" y="191" fontSize="7.2" letterSpacing="2">
          {yil}
        </text>
      </g>

      <g transform="translate(78 128)" stroke={vurgu} strokeWidth="0.75" fill="none" opacity="0.88">
        <circle r="24" />
        <circle r="18" strokeWidth="0.5" />
        {Array.from({ length: karma % 2 ? 12 : 8 }, (_, i) => (
          <path
            key={i}
            transform={`rotate(${i * (karma % 2 ? 30 : 45)})`}
            d="M0-16 Q8-6 0 0Q-8-6 0-16Z"
          />
        ))}
      </g>
    </svg>
  );
}

function BelgeKapakGrafigi({
  zemin,
  spiralli,
}: {
  zemin: string;
  spiralli: boolean;
}) {
  return (
    <svg viewBox="0 0 150 210" focusable="false">
      <rect width="150" height="210" fill={zemin} />
      <rect x="24" y="23" width="112" height="160" rx="2" fill="#fffaef" opacity="0.92" />
      {SATIR_10.map((i) => (
        <path
          key={i}
          d={`M37 ${76 + 10 * i}h${i % 3 ? 85 : 60}`}
          stroke="#72564b"
          strokeWidth="3"
          opacity="0.5"
        />
      ))}
      <path d="M36 38h83v9H36ZM36 53h55v6H36Z" fill={zemin} />
      {spiralli
        ? SPIRAL_9.map((i) => (
            <rect key={i} x="1" y={14 + 22 * i} width="19" height="6" rx="3" fill="#d9c3a2" />
          ))
        : null}
      <path d="M107 0h18v55l-9-8-9 8Z" fill="#ae4057" />
    </svg>
  );
}

function VideoKapakGrafigi({ zemin, vurgu }: { zemin: string; vurgu: string }) {
  return (
    <svg viewBox="0 0 150 210" focusable="false">
      <rect width="150" height="210" fill={zemin} />
      <circle cx="90" cy="75" r="42" fill={vurgu} />
      <CamiSilueti x={64} y={158} olcek={1.06} renk="#251b2b" />
      <path fill="#251b2b" d="M0 156h150v54H0z" />
      {DELIK_10.map((i) => (
        <path
          key={i}
          d={`M4 ${5 + i * 21}h8v10H4ZM138 ${5 + i * 21}h8v10h-8Z`}
          fill="#eee4da"
          opacity="0.68"
        />
      ))}
      <circle cx="75" cy="108" r="29" fill="rgba(33, 19, 27, 0.85)" stroke="#ffffff" strokeWidth="1.4" />
      <path d="M67 94v28l22-14Z" fill="#ffffff" />
    </svg>
  );
}

function SlaytKapakGrafigi({ zemin, vurgu, yil }: { zemin: string; vurgu: string; yil: string }) {
  return (
    <svg viewBox="0 0 150 210" focusable="false">
      <rect width="150" height="210" fill={zemin} />
      <rect x="28" y="34" width="106" height="82" rx="4" fill="#fffaef" opacity="0.32" />
      <rect x="22" y="42" width="106" height="82" rx="4" fill="#fffaef" opacity="0.58" />
      <rect x="16" y="50" width="106" height="82" rx="4" fill="#fffaef" opacity="0.95" />
      <rect x="16" y="50" width="106" height="19" rx="4" fill={vurgu} opacity="0.45" />
      <path d="M26 59h52" stroke={zemin} strokeWidth="4" strokeLinecap="round" />
      <circle cx="29" cy="83" r="2.5" fill={zemin} />
      <path d="M36 83h44" stroke="#72564b" strokeWidth="3" opacity="0.6" />
      <circle cx="29" cy="96" r="2.5" fill={zemin} />
      <path d="M36 96h36" stroke="#72564b" strokeWidth="3" opacity="0.6" />
      <circle cx="29" cy="109" r="2.5" fill={zemin} />
      <path d="M36 109h40" stroke="#72564b" strokeWidth="3" opacity="0.6" />
      <rect x="90" y="95" width="7" height="22" rx="1.5" fill={zemin} opacity="0.7" />
      <rect x="100" y="85" width="7" height="32" rx="1.5" fill="#ae4057" opacity="0.85" />
      <rect x="110" y="102" width="7" height="15" rx="1.5" fill={zemin} opacity="0.5" />
      <text
        x="75"
        y="174"
        textAnchor="middle"
        fontFamily="Literata, Georgia, serif"
        fontSize="8"
        letterSpacing="2"
        fill={vurgu}
      >
        {yil}
      </text>
    </svg>
  );
}

function WebKapakGrafigi({ zemin, vurgu }: { zemin: string; vurgu: string }) {
  return (
    <svg viewBox="0 0 150 210" focusable="false">
      <rect width="150" height="210" fill={zemin} />
      <rect x="18" y="24" width="114" height="162" rx="6" fill="#fffaef" opacity="0.94" />
      <path d="M18 30a6 6 0 0 1 6-6h102a6 6 0 0 1 6 6v16H18Z" fill={vurgu} opacity="0.4" />
      <circle cx="29" cy="35" r="2.6" fill={zemin} opacity="0.7" />
      <circle cx="38" cy="35" r="2.6" fill={zemin} opacity="0.5" />
      <circle cx="47" cy="35" r="2.6" fill={zemin} opacity="0.35" />
      <rect x="57" y="31" width="64" height="8" rx="4" fill="#fffaef" opacity="0.85" />
      <rect x="30" y="60" width="76" height="10" rx="2" fill={zemin} opacity="0.85" />
      <rect x="30" y="77" width="90" height="36" rx="3" fill={vurgu} opacity="0.32" />
      <path d="M30 126h90M30 137h78M30 148h84M30 159h62" stroke="#72564b" strokeWidth="3" opacity="0.52" />
    </svg>
  );
}

function SesKapakGrafigi({ zemin, vurgu, yil }: { zemin: string; vurgu: string; yil: string }) {
  return (
    <svg viewBox="0 0 150 210" focusable="false">
      <rect width="150" height="210" fill={zemin} />
      <circle cx="75" cy="96" r="52" fill="none" stroke={vurgu} strokeWidth="0.7" opacity="0.4" />
      <circle cx="75" cy="96" r="39" fill="none" stroke={vurgu} strokeWidth="0.9" opacity="0.65" />
      <circle cx="75" cy="96" r="27" fill="rgba(26, 14, 21, 0.35)" stroke={vurgu} strokeWidth="1" />
      {SES_CUBUKLARI.map((yukseklik, i) => (
        <rect
          key={i}
          x={38 + i * 8}
          y={96 - yukseklik / 2}
          width="4"
          height={yukseklik}
          rx="2"
          fill={vurgu}
          opacity={i % 2 ? 0.95 : 0.72}
        />
      ))}
      <text
        x="75"
        y="182"
        textAnchor="middle"
        fontFamily="Literata, Georgia, serif"
        fontSize="8"
        letterSpacing="2"
        fill={vurgu}
      >
        {yil}
      </text>
    </svg>
  );
}

function GorselKapakGrafigi({ zemin, vurgu, yil }: { zemin: string; vurgu: string; yil: string }) {
  return (
    <svg viewBox="0 0 150 210" focusable="false">
      <rect width="150" height="210" fill={zemin} />
      <rect x="18" y="22" width="114" height="162" rx="3" fill="#fffaef" opacity="0.95" />
      <rect x="27" y="31" width="96" height="106" fill="#472d44" />
      <rect x="27" y="75" width="96" height="62" fill="#bc6b66" opacity="0.65" />
      <circle cx="96" cy="58" r="14" fill={vurgu} />
      <CamiSilueti x={74} y={122} olcek={0.62} renk="#2e1e2c" />
      <path d="M27 121h96v16H27Z" fill="#2e1e2c" />
      <path d="M36 152h78M48 163h54" stroke="#72564b" strokeWidth="3" opacity="0.52" />
      <text
        x="75"
        y="176"
        textAnchor="middle"
        fontFamily="Literata, Georgia, serif"
        fontSize="7.2"
        letterSpacing="1.8"
        fill="#72564b"
      >
        {yil}
      </text>
    </svg>
  );
}

function KapakGrafigi({ kaynak }: { kaynak: KaynakGorunumu }) {
  const anahtar = kaynak.citekey || kaynak.kunye.baslik || 'kaynak';
  const karma = metinKarmasi(anahtar);
  const [zemin, vurgu] = PALET[karma % PALET.length];
  const tamBaslik = kaynakBasligi(kaynak.kunye.baslik);
  const { anaBaslik, altBaslik } = baslikBol(tamBaslik);
  const yazar = yazarlarMetni(kaynak.kunye.yazarlar);
  const yil =
    kaynak.kunye.yil !== null && kaynak.kunye.yil !== undefined
      ? String(kaynak.kunye.yil)
      : '✦';

  const veri: KapakVerisi = {
    kaynak,
    zemin,
    vurgu,
    karma,
    anaBaslik,
    altBaslik,
    yazar,
    yil,
  };

  switch (kaynak.tur) {
    case 'ders-notu':
      return <BelgeKapakGrafigi zemin={zemin} spiralli />;
    case 'makale':
      return <BelgeKapakGrafigi zemin={zemin} spiralli={false} />;
    case 'video':
      return <VideoKapakGrafigi zemin={zemin} vurgu={vurgu} />;
    case 'bolum':
      return <KitapKapakGrafigi {...veri} seritli />;
    case 'tez':
      return <TezKapakGrafigi {...veri} />;
    case 'slayt':
      return <SlaytKapakGrafigi zemin={zemin} vurgu={vurgu} yil={yil} />;
    case 'web':
      return <WebKapakGrafigi zemin={zemin} vurgu={vurgu} />;
    case 'ses':
      return <SesKapakGrafigi zemin={zemin} vurgu={vurgu} yil={yil} />;
    case 'gorsel':
      return <GorselKapakGrafigi zemin={zemin} vurgu={vurgu} yil={yil} />;
    case 'kitap':
    default:
      return <KitapKapakGrafigi {...veri} />;
  }
}

function FavoriDugmesi({ citekey }: { citekey: string }) {
  const { kayitlar, degistir } = useKayitlar('kaynak');
  const favori = kayitlar.has(citekey);
  const etiket = favori ? 'Favorilerden çıkar' : 'Favorilere ekle';

  return (
    <button
      type="button"
      className="kaynak-sahne-dugme kaynak-sahne-favori"
      aria-pressed={favori}
      aria-label={etiket}
      title={etiket}
      onClick={() => degistir(citekey)}
    >
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill={favori ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M6 3h12q1 0 1 1v17l-7-5-7 5V4q0-1 1-1Z" />
      </svg>
    </button>
  );
}

/**
 * Kaynak kapağı bileşeni.
 * - Varsayılan (`buyuk=false`): liste satırları için sahnesiz ~52×73 küçük kapak.
 * - `buyuk=true`: ayrıntı paneli için tam genişlik İstanbul gün batımı sahnesi ve favori düğmesi.
 */
export function KaynakKapagi({ kaynak, buyuk = false, onGeri }: KaynakKapagiOzellikleri) {
  if (!buyuk) {
    return (
      <span className="kaynak-kapak" data-kaynak-turu={kaynak.tur} aria-hidden="true">
        <KapakGrafigi kaynak={kaynak} />
      </span>
    );
  }

  return (
    <div className="kaynak-sahne" data-kaynak-sahne="true">
      <IstanbulSahnesi />
      <span className="kaynak-kapak kaynak-kapak-buyuk" data-kaynak-turu={kaynak.tur} aria-hidden="true">
        <KapakGrafigi kaynak={kaynak} />
      </span>
      {onGeri ? (
        <button
          type="button"
          className="kaynak-sahne-dugme kaynak-sahne-geri"
          aria-label="Kütüphaneye dön"
          title="Kütüphaneye dön"
          onClick={onGeri}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M20 12H4l7-7m-7 7 7 7" />
          </svg>
        </button>
      ) : null}
      <FavoriDugmesi citekey={kaynak.citekey} />
    </div>
  );
}

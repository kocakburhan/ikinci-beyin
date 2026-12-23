import { useEffect, useId, useMemo, useState } from 'react';
import type { CalismaOturumu, TakvimGorevi } from '../../api';
import { TakvimIkonu } from './takvimIkonlari';
import { dakikaSaat, saatDakika, simdikiSaat, sureMetni } from './tarih';

const YILDIZLAR = Array.from({ length: 44 }, (_, i) => ({
  cx: (i * 71) % 300,
  cy: (i * i * 57) % 139,
  r: i % 6 ? 0.55 : 1.1,
}));

const HALKALAR = [38, 45, 60, 84];
const AGACLAR = [204, 214, 223, 278, 290, 245, 264];

/** Çalışma oturumunun duraklatma düşülmüş toplam süresini saniye olarak hesaplar. */
export function oturumSaniyesi(oturum: CalismaOturumu, simdiMs: number = Date.now()): number {
  const bitisMs =
    oturum.duraklatildi_an != null ? oturum.duraklatildi_an * 1000 : simdiMs;
  const duraklamaMs = (oturum.duraklama_saniye ?? 0) * 1000;
  return Math.max(0, Math.floor((bitisMs - oturum.baslangic * 1000 - duraklamaMs) / 1000));
}

/** Saniyeyi "24:13" ya da bir saati geçince "1:24:13" biçiminde yazar. */
export function sayacMetni(saniye: number): string {
  const s = Math.max(0, Math.floor(saniye));
  const sa = Math.floor(s / 3600);
  const dk = Math.floor((s % 3600) / 60);
  const sn = s % 60;
  const iki = (n: number) => String(n).padStart(2, '0');
  return sa > 0 ? `${sa}:${iki(dk)}:${iki(sn)}` : `${iki(dk)}:${iki(sn)}`;
}

/**
 * Bugünün sıradaki uygun görevini seçer:
 * bugünün açık, öneri olmayan görevleri içinde başlangıcı+süresi şimdiden sonra biten
 * ilk saatli görev (saat sırasıyla); yoksa ilk saatsiz görev.
 */
export function siradakiGoreviSec(
  gorevler: readonly TakvimGorevi[],
  bugun: string,
  simdikiDk: number = saatDakika(simdikiSaat()),
): TakvimGorevi | null {
  const uygunlar = gorevler.filter(
    (g) => g.gun === bugun && g.durum === 'acik' && !g.oneri,
  );

  const saatliler = uygunlar
    .filter((g): g is TakvimGorevi & { saat: string } => g.saat !== null)
    .sort((a, b) => saatDakika(a.saat) - saatDakika(b.saat));

  const siradakiSaatli = saatliler.find(
    (g) => saatDakika(g.saat) + (g.sure ?? 60) > simdikiDk,
  );
  if (siradakiSaatli) return siradakiSaatli;

  const saatsiz = uygunlar.find((g) => g.saat === null);
  return saatsiz ?? null;
}

function gorevZamanMetni(gorev: TakvimGorevi): string {
  const saatParcasi = gorev.saat
    ? `${gorev.saat} – ${dakikaSaat(saatDakika(gorev.saat) + (gorev.sure ?? 60))}`
    : 'Saati yok';
  return gorev.sure ? `${saatParcasi} · ${sureMetni(gorev.sure)}` : saatParcasi;
}

function GunBatimiSvg() {
  const kimlik = useId().replace(/[^a-zA-Z0-9]/g, '');
  const gokId = `tk-sky-${kimlik}`;
  const gunesId = `tk-sun-${kimlik}`;

  return (
    <svg
      className="tk-hero-art"
      viewBox="0 0 300 184"
      preserveAspectRatio="xMaxYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={gokId} x2="1" y2="1">
          <stop stopColor="#3c233b" />
          <stop offset="0.55" stopColor="#763550" />
          <stop offset="1" stopColor="#de7a69" />
        </linearGradient>
        <radialGradient id={gunesId}>
          <stop stopColor="#ffe4aa" />
          <stop offset="0.5" stopColor="#ffbd84" />
          <stop offset="1" stopColor="#ff9980" />
        </radialGradient>
      </defs>
      <path fill={`url(#${gokId})`} d="M0 0H300V184H0Z" />
      <g fill="#ffe1b4">
        {YILDIZLAR.map((y, i) => (
          <circle key={i} cx={y.cx} cy={y.cy} r={y.r} opacity="0.52" />
        ))}
      </g>
      <g fill="none" stroke="#ffc49d" strokeWidth="0.65" opacity="0.6">
        {HALKALAR.map((r) => (
          <circle key={r} cx="251" cy="103" r={r} />
        ))}
        <path d="M222 43h13m-6.5-6.5v13M275 22h8m-4-4v8" />
      </g>
      <circle cx="251" cy="103" r="30" fill={`url(#${gunesId})`} />
      <path fill="#a44e5e" d="M0 164Q72 115 120 145T226 126L265 108 300 124V184H0Z" />
      <path fill="#6f3349" d="M0 130Q65 111 133 156Q190 170 241 134L300 107V184H0Z" />
      <path fill="#402435" d="M0 155Q80 136 167 180Q235 130 300 147V184H0Z" />
      <g fill="#402435">
        {AGACLAR.map((x, i) => (
          <path
            key={x}
            transform={`translate(${x} ${148 + (x < 230 ? 10 : 0)}) scale(${0.65 + (i % 3) * 0.2})`}
            d="M0 -39 Q-6 -24 -4 -12 L-8 -4 H-2 V9 H2 V-4 H8 L4 -11 Q6 -26 0 -39"
          />
        ))}
      </g>
    </svg>
  );
}

export interface SiradakiKartOzellikleri {
  gorevler: readonly TakvimGorevi[];
  bugun: string;
  aktifOturum: CalismaOturumu | null;
  onOdakBaslat: (gorevId: string) => void | Promise<void>;
  onOdakPenceresiAc: () => void;
  onGorevEkle: () => void;
  /** Testler için isteğe bağlı dakika (0..1439). */
  simdikiDakika?: number;
}

export function SiradakiKart({
  gorevler,
  bugun,
  aktifOturum,
  onOdakBaslat,
  onOdakPenceresiAc,
  onGorevEkle,
  simdikiDakika,
}: SiradakiKartOzellikleri) {
  const [simdiMs, setSimdiMs] = useState(() => Date.now());

  useEffect(() => {
    if (!aktifOturum || aktifOturum.duraklatildi_an != null) return;
    setSimdiMs(Date.now());
    const id = window.setInterval(() => setSimdiMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [aktifOturum]);

  const oturumGorevi = useMemo(
    () => (aktifOturum?.gorev_id ? gorevler.find((g) => g.id === aktifOturum.gorev_id) ?? null : null),
    [aktifOturum?.gorev_id, gorevler],
  );

  const siradaki = useMemo(
    () => (aktifOturum ? null : siradakiGoreviSec(gorevler, bugun, simdikiDakika)),
    [aktifOturum, bugun, gorevler, simdikiDakika],
  );

  const durakli = aktifOturum?.duraklatildi_an != null;
  const sureYazi = aktifOturum ? sayacMetni(oturumSaniyesi(aktifOturum, simdiMs)) : null;

  const ustEtiket = aktifOturum ? 'ODAK OTURUMU' : siradaki ? 'SIRADAKİ GÖREV' : 'BUGÜN';
  const baslik = aktifOturum
    ? aktifOturum.gorev_basligi || oturumGorevi?.baslik || 'Serbest çalışma'
    : siradaki
      ? siradaki.baslik
      : 'Günün tamamlandı';
  const altMetin = aktifOturum
    ? durakli
      ? 'Duraklatıldı'
      : oturumGorevi
        ? gorevZamanMetni(oturumGorevi)
        : 'Odak oturumu sürüyor'
    : siradaki
      ? gorevZamanMetni(siradaki)
      : 'Yeni bir görev planlayabilirsin.';

  return (
    <section className="tk-hero tk-gunbatimi" aria-label={ustEtiket}>
      <GunBatimiSvg />
      <div className="tk-hero-ust">{ustEtiket}</div>
      <h2>{baslik}</h2>
      <small className="tk-hero-alt">{altMetin}</small>
      <div className="tk-hero-eylem">
        {aktifOturum ? (
          <button
            type="button"
            className="tk-hero-dugme"
            onClick={onOdakPenceresiAc}
            aria-label={`Odak oturumu ${sureYazi}, pencereyi aç`}
          >
            <TakvimIkonu ad={durakli ? 'pause' : 'play'} boyut={15} />
            <span className="tk-hero-sayac">{sureYazi}</span>
          </button>
        ) : siradaki ? (
          <button
            type="button"
            className="tk-hero-dugme"
            onClick={() => void onOdakBaslat(siradaki.id)}
          >
            <TakvimIkonu ad="play" boyut={15} />
            <span>Odaklan</span>
          </button>
        ) : (
          <button type="button" className="tk-hero-dugme" onClick={onGorevEkle}>
            <TakvimIkonu ad="plus" boyut={15} />
            <span>Görev ekle</span>
          </button>
        )}
      </div>
    </section>
  );
}

import { useEffect, useRef, useState } from 'react';
import type { KotaBilgisi, KotaPenceresi } from '../../api';
import {
  besSaatlikKotaYuzdesi,
  yenilenmeZamaniniBicimle,
  type SeciciBaglanti,
} from './sohbetYardimcilari';

const BAGLAM_UYARI_IPUCU = 'Sohbet uzadı; yeni sohbet açmak cevapları hızlandırır.';
const HALKA_YARICAP = 8.5;
const HALKA_CEVRE = 2 * Math.PI * HALKA_YARICAP;

function kotaRengi(yuzde: number): string {
  if (yuzde < 10) return 'var(--renk-bordo)';
  if (yuzde < 20) return 'var(--renk-seftali-metin)';
  return 'var(--renk-fistik)';
}

function kotaCubukSinifi(yuzde: number): string {
  if (yuzde < 10) return 'bg-bordo';
  if (yuzde < 20) return 'bg-seftali-metin';
  return 'bg-fistik';
}

function KotaSatiri({ baslik, pencere }: { baslik: string; pencere: KotaPenceresi }) {
  const yuzde = Math.max(0, Math.min(100, Math.round(pencere.kalan_yuzde)));
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2 text-[13px]">
        <span className="font-semibold text-metin">{baslik}</span>
        <span className="font-bold text-metin">%{yuzde}</span>
      </div>
      <div
        role="progressbar"
        aria-label={`${baslik} kalan kota`}
        aria-valuenow={yuzde}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2 w-full overflow-hidden rounded-full bg-zemin"
      >
        <div
          className={`h-full rounded-full transition-all ${kotaCubukSinifi(yuzde)}`}
          style={{ width: `${yuzde}%` }}
        />
      </div>
      {pencere.sifirlanma_zamani !== null ? (
        <p className="m-0 text-[12px] text-ikincil">
          Yenilenme: {yenilenmeZamaniniBicimle(pencere.sifirlanma_zamani)}
        </p>
      ) : null}
    </div>
  );
}

export function BaglamGostergesi({ yuzde }: { yuzde: number | null }) {
  const [ipucuAcik, setIpucuAcik] = useState(false);
  const kapsayiciRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!ipucuAcik) return;
    function disariTiklandi(olay: MouseEvent) {
      if (kapsayiciRef.current && !kapsayiciRef.current.contains(olay.target as Node)) {
        setIpucuAcik(false);
      }
    }
    function tusaBasildi(olay: KeyboardEvent) {
      if (olay.key === 'Escape') setIpucuAcik(false);
    }
    document.addEventListener('mousedown', disariTiklandi);
    document.addEventListener('keydown', tusaBasildi);
    return () => {
      document.removeEventListener('mousedown', disariTiklandi);
      document.removeEventListener('keydown', tusaBasildi);
    };
  }, [ipucuAcik]);

  if (yuzde === null) return null;

  const temiz = Math.max(0, Math.min(100, Math.round(yuzde)));
  const uyari = temiz > 80;

  if (!uyari) {
    return (
      <span
        aria-label={`Bağlam doluluğu yüzde ${temiz}`}
        className="shrink-0 text-[12px] font-semibold text-ikincil"
      >
        bağlam %{temiz}
      </span>
    );
  }

  return (
    <div ref={kapsayiciRef} className="relative shrink-0">
      <button
        type="button"
        title={BAGLAM_UYARI_IPUCU}
        aria-expanded={ipucuAcik}
        aria-label={`Bağlam doluluğu yüzde ${temiz}. ${BAGLAM_UYARI_IPUCU}`}
        onClick={() => setIpucuAcik((onceki) => !onceki)}
        className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[10px] border border-[var(--renk-seftali-kart-cizgi)] bg-seftali px-2 py-1 text-[12px] font-bold text-seftali-metin transition-colors hover:brightness-95"
      >
        bağlam %{temiz}
      </button>

      {ipucuAcik ? (
        <div
          role="status"
          className="absolute right-0 bottom-full z-30 mb-2 w-60 max-w-[calc(100vw-2rem)] rounded-[14px] border border-[var(--renk-seftali-kart-cizgi)] bg-yuzey p-3 text-[13px] leading-snug font-medium text-seftali-metin shadow-lg"
        >
          {BAGLAM_UYARI_IPUCU}
        </div>
      ) : null}
    </div>
  );
}

export function KotaHalkasi({
  kota,
  harness = 'codex',
}: {
  kota: KotaBilgisi | null;
  harness?: SeciciBaglanti;
}) {
  const [acik, setAcik] = useState(false);
  const kapsayiciRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!acik) return;
    function disariTiklandi(olay: MouseEvent) {
      if (kapsayiciRef.current && !kapsayiciRef.current.contains(olay.target as Node)) {
        setAcik(false);
      }
    }
    function tusaBasildi(olay: KeyboardEvent) {
      if (olay.key === 'Escape') setAcik(false);
    }
    document.addEventListener('mousedown', disariTiklandi);
    document.addEventListener('keydown', tusaBasildi);
    return () => {
      document.removeEventListener('mousedown', disariTiklandi);
      document.removeEventListener('keydown', tusaBasildi);
    };
  }, [acik]);

  const halkaYuzde = besSaatlikKotaYuzdesi(kota);
  if (halkaYuzde === null || !kota) return null;

  const bosluk = HALKA_CEVRE * (1 - halkaYuzde / 100);
  const renk = kotaRengi(halkaYuzde);
  const panelBaslik = harness === 'opencode' ? 'OpenCode kotası' : 'ChatGPT kotası';

  return (
    <div ref={kapsayiciRef} className="relative shrink-0">
      <button
        type="button"
        aria-expanded={acik}
        aria-haspopup="dialog"
        aria-label={`Kota durumu: yüzde ${halkaYuzde} kaldı`}
        onClick={() => setAcik((onceki) => !onceki)}
        className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[12px] border border-transparent transition-colors hover:border-cizgi hover:bg-yuzey"
      >
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
          <circle
            cx="12"
            cy="12"
            r={HALKA_YARICAP}
            fill="none"
            stroke="var(--renk-cizgi)"
            strokeWidth="3"
          />
          <circle
            cx="12"
            cy="12"
            r={HALKA_YARICAP}
            fill="none"
            stroke={renk}
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={HALKA_CEVRE}
            strokeDashoffset={bosluk}
            transform="rotate(-90 12 12)"
          />
        </svg>
      </button>

      {acik ? (
        <div
          role="dialog"
          aria-label="Kota ayrıntıları"
          className="absolute right-0 bottom-full z-30 mb-2 flex w-68 max-w-[calc(100vw-2rem)] flex-col gap-3 rounded-[16px] border border-cizgi bg-yuzey p-3.5 shadow-lg"
        >
          <p className="m-0 text-[13px] font-bold text-metin">{panelBaslik}</p>
          {kota.bes_saatlik ? (
            <KotaSatiri baslik="5 saatlik" pencere={kota.bes_saatlik} />
          ) : null}
          {kota.haftalik ? <KotaSatiri baslik="Haftalık" pencere={kota.haftalik} /> : null}
        </div>
      ) : null}
    </div>
  );
}

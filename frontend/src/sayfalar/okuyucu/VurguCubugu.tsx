import type { CSSProperties } from 'react';
import type { VurguRengi } from './tipler';
import { VURGU_RENKLERI } from './vurguKonum';

export interface SecimTaslagi {
  alinti: string;
  sayfa: string | null;
  onek: string;
  sonek: string;
  sol: number;
  ust: number;
}

export interface VurguCubuguProps {
  secim: SecimTaslagi;
  mesgul?: boolean;
  onVurgula: (renk: VurguRengi) => void;
  onNotEkle: () => void;
  onKapat: () => void;
  onSohbetteSor?: () => void;
  onKartaCevir?: () => void;
  onKanitaEkle?: () => void;
}

export function VurguCubugu({
  secim,
  mesgul = false,
  onVurgula,
  onNotEkle,
  onKapat,
  onSohbetteSor,
  onKartaCevir,
  onKanitaEkle,
}: VurguCubuguProps) {
  const pencereGenislik = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const pencereYukseklik = typeof window !== 'undefined' ? window.innerHeight : 768;

  const guvenliSol = Math.min(Math.max(secim.sol, 152), Math.max(152, pencereGenislik - 152));
  const guvenliUst = Math.min(Math.max(secim.ust, 12), Math.max(12, pencereYukseklik - 72));

  const stil: CSSProperties = {
    left: `${guvenliSol}px`,
    top: `${guvenliUst}px`,
  };

  return (
    <div
      role="toolbar"
      aria-label="Vurgulama araç çubuğu"
      style={stil}
      onMouseDown={(e) => e.preventDefault()}
      className="vurgu-secim-cubugu flex max-w-[calc(100vw-1.5rem)] flex-wrap items-center gap-1 rounded-[var(--yaricap-kart)] border border-cizgi bg-yuzey p-1.5"
    >
      {VURGU_RENKLERI.map((renk) => (
        <button
          key={renk.deger}
          type="button"
          disabled={mesgul}
          aria-label={renk.dugmeEtiketi}
          title={renk.ad}
          onClick={() => onVurgula(renk.deger)}
          className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[var(--yaricap-dugme-kucuk)] transition-colors hover:bg-zemin disabled:opacity-50"
        >
          <span className={`ib-vurgu-nokta ib-vurgu-nokta--${renk.deger}`} aria-hidden="true" />
        </button>
      ))}

      <span className="mx-0.5 h-6 w-px bg-cizgi" aria-hidden="true" />

      <button
        type="button"
        disabled={mesgul}
        onClick={onNotEkle}
        className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[var(--yaricap-dugme-kucuk)] bg-toz-pembe px-3 text-xs font-bold text-toz-pembe-metin transition-colors hover:brightness-95 disabled:opacity-50"
      >
        Not ekle
      </button>

      {onSohbetteSor ? (
        <button
          type="button"
          disabled={mesgul}
          onClick={onSohbetteSor}
          className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[var(--yaricap-dugme-kucuk)] bg-zemin px-3 text-xs font-bold text-metin transition-colors hover:bg-toz-pembe hover:text-toz-pembe-metin disabled:opacity-50"
        >
          Sohbette sor
        </button>
      ) : null}

      {onKartaCevir ? (
        <button
          type="button"
          disabled={mesgul}
          onClick={onKartaCevir}
          className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[var(--yaricap-dugme-kucuk)] bg-zemin px-3 text-xs font-bold text-metin transition-colors hover:bg-toz-pembe hover:text-toz-pembe-metin disabled:opacity-50"
        >
          Karta çevir
        </button>
      ) : null}

      {onKanitaEkle ? (
        <button
          type="button"
          disabled={mesgul}
          onClick={onKanitaEkle}
          className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[var(--yaricap-dugme-kucuk)] bg-zemin px-3 text-xs font-bold text-metin transition-colors hover:bg-toz-pembe hover:text-toz-pembe-metin disabled:opacity-50"
        >
          Yazıma kanıt ekle
        </button>
      ) : null}

      <button
        type="button"
        aria-label="Seçim çubuğunu kapat"
        onClick={onKapat}
        className="inline-flex min-h-[44px] min-w-[36px] cursor-pointer items-center justify-center rounded-[var(--yaricap-dugme-kucuk)] text-xs font-bold text-ikincil hover:bg-zemin hover:text-metin"
      >
        ✕
      </button>
    </div>
  );
}

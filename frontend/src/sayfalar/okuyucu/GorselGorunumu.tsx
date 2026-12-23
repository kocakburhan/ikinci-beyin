import { useState } from 'react';

export interface GorselGorunumuProps {
  dosyaAdresi: string;
  baslik: string;
}

export function GorselGorunumu({ dosyaAdresi, baslik }: GorselGorunumuProps) {
  const [olcek, setOlcek] = useState<number>(1);
  const [hata, setHata] = useState<boolean>(false);

  if (hata) {
    return (
      <div
        role="alert"
        className="rounded-[var(--yaricap-kart)] border border-cizgi bg-hata-zemin px-5 py-6 text-center text-sm font-semibold text-hata"
      >
        Özgün görüntü yüklenemedi.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 rounded-[var(--yaricap-kart)] border border-cizgi bg-yuzey px-4 py-2">
        <span className="text-xs font-bold tracking-wide text-ikincil">ÖZGÜN GÖRÜNTÜ</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Uzaklaştır"
            onClick={() => setOlcek((o) => Math.max(0.5, Number((o - 0.25).toFixed(2))))}
            disabled={olcek <= 0.5}
            className="min-h-[44px] min-w-[44px] rounded-[var(--yaricap-dugme-kucuk)] border border-cizgi bg-yuzey px-3 text-base font-bold text-metin disabled:opacity-40"
          >
            −
          </button>
          <button
            type="button"
            aria-label="Yakınlaştırmayı sıfırla"
            onClick={() => setOlcek(1)}
            className="min-h-[44px] rounded-[var(--yaricap-dugme-kucuk)] border border-cizgi bg-zemin px-3 text-xs font-bold text-metin"
          >
            %{Math.round(olcek * 100)}
          </button>
          <button
            type="button"
            aria-label="Yakınlaştır"
            onClick={() => setOlcek((o) => Math.min(3, Number((o + 0.25).toFixed(2))))}
            disabled={olcek >= 3}
            className="min-h-[44px] min-w-[44px] rounded-[var(--yaricap-dugme-kucuk)] border border-cizgi bg-yuzey px-3 text-base font-bold text-metin disabled:opacity-40"
          >
            +
          </button>
        </div>
      </div>

      <div className="flex justify-center overflow-auto rounded-[var(--yaricap-kart)] border border-cizgi bg-zemin p-4">
        <img
          src={dosyaAdresi}
          alt={baslik}
          onError={() => setHata(true)}
          style={{
            transform: `scale(${olcek})`,
            transformOrigin: 'top center',
          }}
          className="max-h-[75vh] max-w-full rounded-lg object-contain transition-transform"
        />
      </div>
    </div>
  );
}

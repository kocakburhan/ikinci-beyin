import { useEffect, useRef, useState } from 'react';
import type { Mesaj } from '../../../api';
import { MESAJ_ID_OZNITELIGI } from '../ortak/mesajaGit';
import { DonusturDiyalogu } from './DonusturDiyalogu';
import { alintiMetniOlustur } from './eylemYardimcilari';

export interface MesajEylemleriOzellikleri {
  mesaj: Mesaj;
  projeId: string | null;
  onAlintila?: (metin: string) => void;
  onIstekHazirla?: (metin: string) => void;
}

type KopyaDurumu = 'bosta' | 'kopyalandi' | 'hata';

const DUGME_SINIFI =
  'inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-[12px] border border-transparent px-2.5 py-1.5 text-[13px] font-medium text-ikincil transition-colors hover:bg-toz-pembe hover:text-metin focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-baglanti cursor-pointer';

export function MesajEylemleri({
  mesaj,
  projeId,
  onAlintila,
  onIstekHazirla,
}: MesajEylemleriOzellikleri) {
  const kokRef = useRef<HTMLDivElement>(null);
  const zamanlayiciRef = useRef<number | null>(null);
  const [kopyaDurumu, setKopyaDurumu] = useState<KopyaDurumu>('bosta');
  const [diyalogAcik, setDiyalogAcik] = useState(false);

  useEffect(() => {
    return () => {
      if (zamanlayiciRef.current !== null) {
        window.clearTimeout(zamanlayiciRef.current);
      }
    };
  }, []);

  if (mesaj.rol !== 'asistan' || !mesaj.icerik.trim()) {
    return null;
  }

  function kopyaZamanlayicisiKur(sureMs: number) {
    if (zamanlayiciRef.current !== null) {
      window.clearTimeout(zamanlayiciRef.current);
    }
    zamanlayiciRef.current = window.setTimeout(() => {
      setKopyaDurumu('bosta');
      zamanlayiciRef.current = null;
    }, sureMs);
  }

  async function kopyala() {
    const pano = navigator.clipboard;
    if (!pano || typeof pano.writeText !== 'function') {
      setKopyaDurumu('hata');
      kopyaZamanlayicisiKur(2000);
      return;
    }

    try {
      await pano.writeText(mesaj.icerik);
      setKopyaDurumu('kopyalandi');
      kopyaZamanlayicisiKur(2000);
    } catch {
      setKopyaDurumu('hata');
      kopyaZamanlayicisiKur(2000);
    }
  }

  function seciliMetniAl(): string | null {
    const secim = window.getSelection?.();
    if (!secim || secim.isCollapsed || secim.rangeCount === 0) {
      return null;
    }

    const secili = secim.toString().trim();
    if (!secili) {
      return null;
    }

    const mesajKapsayici = kokRef.current?.closest(`[${MESAJ_ID_OZNITELIGI}]`);
    if (!mesajKapsayici) {
      return null;
    }

    const aralik = secim.getRangeAt(0);
    const ortakAta = aralik.commonAncestorContainer;
    if (
      !mesajKapsayici.contains(aralik.startContainer) ||
      !mesajKapsayici.contains(aralik.endContainer) ||
      !mesajKapsayici.contains(ortakAta)
    ) {
      return null;
    }

    if (kokRef.current?.contains(ortakAta)) {
      return null;
    }

    return secili;
  }

  function alintila() {
    if (!onAlintila) return;
    const secili = seciliMetniAl();
    onAlintila(alintiMetniOlustur(secili ?? mesaj.icerik));
  }

  return (
    <div ref={kokRef} className="flex flex-wrap items-center gap-1 select-none">
      <button
        type="button"
        aria-label="Kopyala"
        onClick={() => void kopyala()}
        className={DUGME_SINIFI}
      >
        {kopyaDurumu === 'kopyalandi' ? (
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="shrink-0"
          >
            <polyline points="20 6 9 17 4 12" />
          </svg>
        ) : (
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
          </svg>
        )}
        <span className="hidden sm:inline">Kopyala</span>
      </button>

      {onAlintila ? (
        <button
          type="button"
          aria-label="Alıntıla"
          onMouseDown={(olay) => olay.preventDefault()}
          onClick={alintila}
          className={DUGME_SINIFI}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="shrink-0"
          >
            <path d="M3 21c3 0 7-1 7-8V5c0-1.25-.756-2.017-2-2H4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V20c0 1 0 1 1 1z" />
            <path d="M15 21c3 0 7-1 7-8V5c0-1.25-.757-2.017-2-2h-4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2h.75c0 2.25.25 4-2.75 4v3c0 1 0 1 1 1z" />
          </svg>
          <span className="hidden sm:inline">Alıntıla</span>
        </button>
      ) : null}

      {onIstekHazirla ? (
        <button
          type="button"
          aria-label="Dönüştür"
          onClick={() => setDiyalogAcik(true)}
          className={DUGME_SINIFI}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="shrink-0"
          >
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="12" y1="18" x2="12" y2="12" />
            <line x1="9" y1="15" x2="15" y2="15" />
          </svg>
          <span className="hidden sm:inline">Dönüştür</span>
        </button>
      ) : null}

      {kopyaDurumu !== 'bosta' ? (
        <span
          role="status"
          aria-live="polite"
          className={`px-1.5 text-[12px] font-medium ${
            kopyaDurumu === 'hata' ? 'text-hata' : 'text-ikincil'
          }`}
        >
          {kopyaDurumu === 'kopyalandi' ? 'Kopyalandı' : 'Kopyalanamadı'}
        </span>
      ) : null}

      {onIstekHazirla ? (
        <DonusturDiyalogu
          acik={diyalogAcik}
          projeId={projeId}
          yanit={mesaj.icerik}
          onIstekHazirla={onIstekHazirla}
          onKapat={() => setDiyalogAcik(false)}
        />
      ) : null}
    </div>
  );
}

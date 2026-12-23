import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { AtlasMotoru } from '../../atlas-motoru/arayuz';
import { mercekYaricapi } from '../../atlas-motoru/etkiler/mercek';
import { yilBicimle } from './yardimcilar-anlati';
import './ZamanMercegi.css';

export const MERCEK_FARKLARI = [25, 50, 100, 200, 500] as const;
export const VARSAYILAN_MERCEK_FARKI = 100;
const SAKLAMA_ANAHTARI = 'atlas-mercek-yil-farki';
const OK_ADIMI = 24;

export function mercekFarkiOku(): number {
  try {
    const deger = Number(window.localStorage.getItem(SAKLAMA_ANAHTARI));
    return (MERCEK_FARKLARI as readonly number[]).includes(deger) ? deger : VARSAYILAN_MERCEK_FARKI;
  } catch {
    return VARSAYILAN_MERCEK_FARKI;
  }
}

function mercekFarkiYaz(fark: number) {
  try {
    window.localStorage.setItem(SAKLAMA_ANAHTARI, String(fark));
  } catch {
    // Saklanamazsa yalnızca bu oturumda geçerli olur.
  }
}

function sinirla(deger: number, alt: number, ust: number): number {
  return Math.min(Math.max(deger, alt), ust);
}

export interface ZamanMercegiOzellikleri {
  motor: AtlasMotoru | null;
  /** Merceğin çizildiği harita kabı; konum bu kaba göre hesaplanır. */
  kap: HTMLElement | null;
  yil: number;
  onKapat: () => void;
}

/**
 * Zaman merceği: haritanın bir bölümünde aynı yerin seçilen yıl kadar önceki hâlini gösterir.
 * Mercek sürüklenerek ya da odaktayken ok tuşlarıyla gezdirilir.
 */
export function ZamanMercegi({ motor, kap, yil, onKapat }: ZamanMercegiOzellikleri) {
  const [fark, setFark] = useState<number>(mercekFarkiOku);
  const [boyut, setBoyut] = useState<{ g: number; y: number }>(() => ({
    g: kap?.clientWidth ?? 0,
    y: kap?.clientHeight ?? 0,
  }));
  const [nokta, setNokta] = useState<[number, number] | null>(null);
  const surukleme = useRef<{ id: number; dx: number; dy: number } | null>(null);

  // Kap boyutunu izle; ilk konum kabın ortası.
  useEffect(() => {
    if (!kap) return;
    const olc = () => setBoyut({ g: kap.clientWidth, y: kap.clientHeight });
    olc();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', olc);
      return () => window.removeEventListener('resize', olc);
    }
    const gozlemci = new ResizeObserver(olc);
    gozlemci.observe(kap);
    return () => gozlemci.disconnect();
  }, [kap]);

  const konum: [number, number] = nokta
    ? [sinirla(nokta[0], 0, boyut.g), sinirla(nokta[1], 0, boyut.y)]
    : [Math.round(boyut.g / 2), Math.round(boyut.y * 0.45)];
  const r = mercekYaricapi(boyut.g, boyut.y);

  useEffect(() => {
    if (!motor || boyut.g <= 0 || boyut.y <= 0) return;
    motor.mercek({ ekranNoktasi: konum, yilFarki: fark });
  }, [motor, konum[0], konum[1], fark, boyut.g, boyut.y]); // eslint-disable-line react-hooks/exhaustive-deps

  // Kapanınca (bileşen kalkınca) merceği motordan kaldır.
  useEffect(() => {
    if (!motor) return;
    return () => motor.mercek(null);
  }, [motor]);

  const farkSec = useCallback((yeni: number) => {
    setFark(yeni);
    mercekFarkiYaz(yeni);
  }, []);

  const basla = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    surukleme.current = { id: e.pointerId, dx: e.clientX - konum[0], dy: e.clientY - konum[1] };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const tasi = (e: PointerEvent<HTMLDivElement>) => {
    const s = surukleme.current;
    if (!s || s.id !== e.pointerId) return;
    setNokta([sinirla(e.clientX - s.dx, 0, boyut.g), sinirla(e.clientY - s.dy, 0, boyut.y)]);
  };

  const birak = (e: PointerEvent<HTMLDivElement>) => {
    if (surukleme.current?.id !== e.pointerId) return;
    surukleme.current = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
  };

  const tus = (e: KeyboardEvent<HTMLDivElement>) => {
    const yon: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    if (e.key === 'Escape') {
      e.preventDefault();
      onKapat();
      return;
    }
    const d = yon[e.key];
    if (!d) return;
    e.preventDefault();
    const adim = e.shiftKey ? OK_ADIMI * 4 : OK_ADIMI;
    setNokta([sinirla(konum[0] + d[0] * adim, 0, boyut.g), sinirla(konum[1] + d[1] * adim, 0, boyut.y)]);
  };

  const ofsetX = kap?.offsetLeft ?? 0;
  const ofsetY = kap?.offsetTop ?? 0;
  const hedefYil = Math.round(yil - fark);

  return (
    <>
      <div
        className="atlas-mercek-tutamak"
        role="application"
        tabIndex={0}
        aria-label={`Zaman merceği, ${yilBicimle(hedefYil)} yılını gösteriyor. Sürükleyin ya da ok tuşlarıyla taşıyın.`}
        style={{
          width: r * 2,
          height: r * 2,
          transform: `translate3d(${ofsetX + konum[0] - r}px, ${ofsetY + konum[1] - r}px, 0)`,
        }}
        onPointerDown={basla}
        onPointerMove={tasi}
        onPointerUp={birak}
        onPointerCancel={birak}
        onKeyDown={tus}
      />
      <section className="atlas-mercek-cubugu" aria-label="Zaman merceği">
        <span className="atlas-mercek-baslik">Zaman merceği</span>
        <div className="atlas-mercek-farklar" role="group" aria-label="Kaç yıl önce">
          {MERCEK_FARKLARI.map((f) => (
            <button
              key={f}
              type="button"
              className="atlas-mercek-fark"
              aria-pressed={f === fark}
              onClick={() => farkSec(f)}
            >
              {f}
            </button>
          ))}
          <span className="atlas-mercek-birim">yıl önce</span>
        </div>
        <button
          type="button"
          className="atlas-mercek-kapat"
          aria-label="Zaman merceğini kapat"
          onClick={onKapat}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
          </svg>
        </button>
      </section>
    </>
  );
}

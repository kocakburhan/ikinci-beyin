import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import type { Mesaj } from '../../../api';
import { MESAJ_ID_OZNITELIGI } from './mesajaGit';
import { mesajGunEtiketi } from './mesajTarihi';

const KUTU_SINIFI =
  'rounded-full border border-cizgi bg-yuzey px-3 py-1 text-[12px] font-semibold text-ikincil';

/** Gün değişiminde mesajların arasına giren sabit tarih ayırıcısı. */
export function TarihAyirici({ zaman }: { zaman: number }) {
  return (
    <div
      role="separator"
      aria-label={mesajGunEtiketi(zaman)}
      className="flex justify-center"
    >
      <span aria-hidden="true" className={KUTU_SINIFI}>
        {mesajGunEtiketi(zaman)}
      </span>
    </div>
  );
}

/** Kaydırırken üstte ortada beliren, kaydırma bitince solan tarih kutucuğu. */
export function KayanTarihKutusu({
  etiket,
  gorunur,
}: {
  etiket: string | null;
  gorunur: boolean;
}) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-x-0 top-2 z-10 flex justify-center transition-opacity duration-500 ease-out ${
        gorunur && etiket ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {etiket ? (
        <span className={`${KUTU_SINIFI} shadow-md`}>{etiket}</span>
      ) : null}
    </div>
  );
}

const GIZLEME_MS = 1200;
/** Kullanıcı dokunuşu/tekerleği bu süre içindeyse kaydırma elle yapılmış sayılır. */
const ELLE_ESIK_MS = 800;

/**
 * Kaydırma sırasında ekranın üstündeki mesajın gününü verir. Yalnız kullanıcının kendi
 * kaydırması kutucuğu gösterir; otomatik 'en alta kaydır' göstermez.
 */
export function useKayanTarih(
  listeRef: RefObject<HTMLElement | null>,
  mesajlar: Mesaj[],
) {
  const [etiket, setEtiket] = useState<string | null>(null);
  const [gorunur, setGorunur] = useState(false);
  const sonElleRef = useRef(0);
  const basiliRef = useRef(false);
  const zamanlayiciRef = useRef<number | null>(null);
  const mesajlarRef = useRef(mesajlar);
  mesajlarRef.current = mesajlar;

  useEffect(
    () => () => {
      if (zamanlayiciRef.current !== null)
        window.clearTimeout(zamanlayiciRef.current);
    },
    [],
  );

  const elle = useCallback(() => {
    sonElleRef.current = Date.now();
  }, []);

  const kaydirildi = useCallback(() => {
    const el = listeRef.current;
    if (!el) return;
    if (!basiliRef.current && Date.now() - sonElleRef.current > ELLE_ESIK_MS)
      return;
    sonElleRef.current = Date.now();

    const ust = el.getBoundingClientRect().top + 8;
    let zaman: number | null = null;
    for (const dugum of el.querySelectorAll<HTMLElement>(
      `[${MESAJ_ID_OZNITELIGI}]`,
    )) {
      if (dugum.getBoundingClientRect().bottom > ust) {
        const id = Number(dugum.getAttribute(MESAJ_ID_OZNITELIGI));
        zaman = mesajlarRef.current.find((m) => m.id === id)?.zaman ?? null;
        break;
      }
    }
    if (zaman === null) return;

    setEtiket(mesajGunEtiketi(zaman));
    setGorunur(true);
    if (zamanlayiciRef.current !== null)
      window.clearTimeout(zamanlayiciRef.current);
    zamanlayiciRef.current = window.setTimeout(() => {
      zamanlayiciRef.current = null;
      setGorunur(false);
    }, GIZLEME_MS);
  }, [listeRef]);

  /** Kaydırılan listeye verilecek olaylar (kaydırmanın elle yapıldığını anlamak için). */
  const olaylar = {
    onWheel: elle,
    onTouchMove: elle,
    onKeyDown: elle,
    onPointerDown: () => {
      basiliRef.current = true;
      elle();
    },
    onPointerUp: () => {
      basiliRef.current = false;
      elle();
    },
    onPointerCancel: () => {
      basiliRef.current = false;
    },
  };

  return { etiket, gorunur, kaydirildi, olaylar };
}

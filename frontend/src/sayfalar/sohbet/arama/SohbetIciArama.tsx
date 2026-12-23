import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { mesajaGit } from '../ortak/mesajaGit';
import { kapsayicidaAra, type Eslesme } from './aramaMotoru';
import {
  ARAMA_VURGU_ADI,
  ETKIN_VURGU_ADI,
  useMetinVurgusu,
} from './useMetinVurgusu';

export interface SohbetIciAramaOzellikleri {
  kapsayici: RefObject<HTMLElement | null>; // mesaj listesi
  icerikImzasi: unknown; // mesajlar değişince yeniden aramak için (ör. mesaj dizisi)
  dahaEskiVar: boolean; // sunucuda yüklenmemiş eski mesaj var mı
  eskiYukleniyor: boolean;
  onEskiYukle: () => void; // mevcut sayfalamayı tetikler
  onKapat: () => void;
}

const ARAMA_GECIKMESI_MS = 150;

const IKON_DUGME_SINIFI =
  'inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[12px] text-ikincil transition-colors hover:bg-toz-pembe hover:text-baglanti disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent disabled:hover:text-ikincil';

const VURGU_STILI = `
::highlight(${ARAMA_VURGU_ADI}) {
  background-color: var(--renk-seftali);
  color: var(--renk-seftali-metin);
}
::highlight(${ETKIN_VURGU_ADI}) {
  background-color: var(--renk-bordo);
  color: var(--renk-bordo-uzeri);
}
`;

export function SohbetIciArama({
  kapsayici,
  icerikImzasi,
  dahaEskiVar,
  eskiYukleniyor,
  onEskiYukle,
  onKapat,
}: SohbetIciAramaOzellikleri) {
  const [sorgu, setSorgu] = useState('');
  const [gecikmeliSorgu, setGecikmeliSorgu] = useState('');
  const [eslesmeler, setEslesmeler] = useState<Eslesme[]>([]);
  const [etkinIndeks, setEtkinIndeks] = useState(-1);

  const girisRef = useRef<HTMLInputElement | null>(null);
  const sonSorguRef = useRef<string | null>(null);
  const etkinRef = useRef<{ eslesme: Eslesme; indeks: number } | null>(null);

  useEffect(() => {
    girisRef.current?.focus();
  }, []);

  useEffect(() => {
    if (sorgu === gecikmeliSorgu) return;
    const zaman = window.setTimeout(() => {
      setGecikmeliSorgu(sorgu);
    }, ARAMA_GECIKMESI_MS);
    return () => window.clearTimeout(zaman);
  }, [sorgu, gecikmeliSorgu]);

  useEffect(() => {
    const temizSorgu = gecikmeliSorgu.trim();
    const oncekiSorgu = sonSorguRef.current;
    sonSorguRef.current = gecikmeliSorgu;

    if (!temizSorgu || !kapsayici.current) {
      etkinRef.current = null;
      setEslesmeler([]);
      setEtkinIndeks(-1);
      return;
    }

    const yeniEslesmeler = kapsayicidaAra(kapsayici.current, gecikmeliSorgu);
    if (yeniEslesmeler.length === 0) {
      etkinRef.current = null;
      setEslesmeler(yeniEslesmeler);
      setEtkinIndeks(-1);
      return;
    }

    let yeniIndeks = 0;
    if (oncekiSorgu === gecikmeliSorgu && etkinRef.current) {
      const onceki = etkinRef.current;
      const bulunan = yeniEslesmeler.findIndex(
        (aday) =>
          aday.mesajId === onceki.eslesme.mesajId &&
          aday.aralik.startContainer === onceki.eslesme.aralik.startContainer &&
          aday.aralik.startOffset === onceki.eslesme.aralik.startOffset &&
          aday.aralik.endContainer === onceki.eslesme.aralik.endContainer &&
          aday.aralik.endOffset === onceki.eslesme.aralik.endOffset,
      );
      if (bulunan >= 0) {
        yeniIndeks = bulunan;
      } else {
        yeniIndeks = Math.min(
          Math.max(onceki.indeks, 0),
          yeniEslesmeler.length - 1,
        );
      }
    }

    etkinRef.current = { eslesme: yeniEslesmeler[yeniIndeks], indeks: yeniIndeks };
    setEslesmeler(yeniEslesmeler);
    setEtkinIndeks(yeniIndeks);
  }, [gecikmeliSorgu, icerikImzasi, kapsayici]);

  const etkinEslesme = etkinIndeks >= 0 ? eslesmeler[etkinIndeks] : undefined;

  useEffect(() => {
    if (!etkinEslesme) return;
    mesajaGit(kapsayici.current, etkinEslesme.mesajId);
  }, [etkinEslesme, kapsayici]);

  useMetinVurgusu(eslesmeler, etkinIndeks);

  function etkinDegistir(hedef: number) {
    if (eslesmeler.length === 0) return;
    const toplam = eslesmeler.length;
    const yeniIndeks = ((hedef % toplam) + toplam) % toplam;
    etkinRef.current = { eslesme: eslesmeler[yeniIndeks], indeks: yeniIndeks };
    setEtkinIndeks(yeniIndeks);
  }

  function tusTut(olay: KeyboardEvent<HTMLElement>) {
    if (olay.key === 'Escape') {
      olay.preventDefault();
      onKapat();
    }
  }

  const sorguVar = gecikmeliSorgu.trim().length > 0;
  const sonucVar = eslesmeler.length > 0 && etkinIndeks >= 0;
  const durumMetni = !sorguVar
    ? '0 / 0'
    : sonucVar
      ? `${etkinIndeks + 1} / ${eslesmeler.length}`
      : 'Sonuç yok';

  return (
    <section
      role="search"
      aria-label="Sohbet içinde ara"
      onKeyDown={tusTut}
      className="w-full min-w-0 shrink-0 border-b border-cizgi bg-yuzey"
    >
      <style>{VURGU_STILI}</style>

      <div className="flex min-w-0 items-center gap-1 px-2 pt-1.5 sm:gap-1.5 sm:px-3">
        <label className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 rounded-[12px] border border-cizgi bg-zemin px-2.5 text-ikincil focus-within:border-baglanti">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
            className="shrink-0"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-4-4" />
          </svg>
          <input
            ref={girisRef}
            type="search"
            aria-label="Bu sohbette ara"
            placeholder="Bu sohbette ara…"
            value={sorgu}
            onChange={(olay) => setSorgu(olay.target.value)}
            onKeyDown={(olay) => {
              if (olay.key === 'Enter' && !olay.nativeEvent.isComposing) {
                olay.preventDefault();
                etkinDegistir(
                  olay.shiftKey ? etkinIndeks - 1 : etkinIndeks + 1,
                );
              }
            }}
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent py-2 text-[14px] text-metin outline-none placeholder:text-ikincil"
          />
        </label>

        <span
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="shrink-0 whitespace-nowrap px-0.5 text-center text-[12px] font-semibold tabular-nums text-ikincil"
        >
          {durumMetni}
        </span>

        <button
          type="button"
          aria-label="Önceki sonuç"
          onClick={() => etkinDegistir(etkinIndeks - 1)}
          disabled={!sonucVar}
          className={IKON_DUGME_SINIFI}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m6 15 6-6 6 6" />
          </svg>
        </button>

        <button
          type="button"
          aria-label="Sonraki sonuç"
          onClick={() => etkinDegistir(etkinIndeks + 1)}
          disabled={!sonucVar}
          className={IKON_DUGME_SINIFI}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>

        <button
          type="button"
          aria-label="Aramayı kapat"
          onClick={onKapat}
          className={IKON_DUGME_SINIFI}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-x-2 px-3 pb-1.5 text-[12px] text-ikincil">
        <p className="m-0">Yalnız yüklenmiş mesajlarda arar.</p>
        {dahaEskiVar ? (
          <button
            type="button"
            onClick={() => onEskiYukle()}
            disabled={eskiYukleniyor}
            aria-busy={eskiYukleniyor}
            className="inline-flex min-h-[44px] items-center rounded-[12px] px-2 text-[12px] font-semibold text-baglanti transition-colors hover:bg-toz-pembe disabled:cursor-not-allowed disabled:opacity-55"
          >
            {eskiYukleniyor ? 'Yükleniyor…' : 'Eski mesajları da yükle'}
          </button>
        ) : null}
      </div>
    </section>
  );
}

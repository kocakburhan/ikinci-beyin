import { useEffect, useRef, useState, type TouchEvent } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

export interface PdfGorunumuProps {
  dosyaAdresi: string;
  sayfa: number;
  onSayfaDegisti: (yeniSayfa: number) => void;
  onToplamSayfaBilindi?: (toplam: number) => void;
}

const EN_KUCUK_OLCEK = 0.5;
const EN_BUYUK_OLCEK = 3;
const OLCEK_ADIMI = 0.25;

function ikiParmakMesafesi(dokunuslar: TouchEvent<HTMLDivElement>['touches']): number | null {
  if (dokunuslar.length < 2) return null;
  const a = dokunuslar[0];
  const b = dokunuslar[1];
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

export default function PdfGorunumu({
  dosyaAdresi,
  sayfa,
  onSayfaDegisti,
  onToplamSayfaBilindi,
}: PdfGorunumuProps) {
  const tuvalRef = useRef<HTMLCanvasElement | null>(null);
  const kapsayiciRef = useRef<HTMLDivElement | null>(null);
  const belgeRef = useRef<PDFDocumentProxy | null>(null);
  const parmakBaslangicRef = useRef<{ mesafe: number; olcek: number } | null>(null);

  const [toplamSayfa, setToplamSayfa] = useState<number>(0);
  const [olcek, setOlcek] = useState<number>(1);
  const [belgeYukleniyor, setBelgeYukleniyor] = useState<boolean>(true);
  const [sayfaCiziliyor, setSayfaCiziliyor] = useState<boolean>(false);
  const [hata, setHata] = useState<string | null>(null);

  useEffect(() => {
    let iptal = false;
    let yuklemeGorevi: ReturnType<(typeof import('pdfjs-dist'))['getDocument']> | null = null;

    setBelgeYukleniyor(true);
    setHata(null);

    async function yukle() {
      try {
        const [pdfjs, workerModulu] = await Promise.all([
          import('pdfjs-dist'),
          import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
        ]);

        if (iptal) return;

        pdfjs.GlobalWorkerOptions.workerSrc = workerModulu.default;

        yuklemeGorevi = pdfjs.getDocument({
          url: dosyaAdresi,
          withCredentials: true,
          disableAutoFetch: true,
          disableStream: true,
          rangeChunkSize: 65536,
        });

        const belge = await yuklemeGorevi.promise;
        if (iptal) {
          await yuklemeGorevi.destroy();
          return;
        }

        belgeRef.current = belge;
        setToplamSayfa(belge.numPages);
        onToplamSayfaBilindi?.(belge.numPages);
        setBelgeYukleniyor(false);
      } catch {
        if (!iptal) {
          setHata('Özgün belge yüklenemedi. Lütfen tekrar deneyin.');
          setBelgeYukleniyor(false);
        }
      }
    }

    void yukle();

    return () => {
      iptal = true;
      belgeRef.current = null;
      if (yuklemeGorevi) {
        void yuklemeGorevi.destroy();
      }
    };
  }, [dosyaAdresi, onToplamSayfaBilindi]);

  useEffect(() => {
    const belge = belgeRef.current;
    const tuval = tuvalRef.current;
    if (!belge || !tuval || toplamSayfa === 0) return;

    let iptal = false;
    let aktifCizim: RenderTask | null = null;

    const hedefSayfa = Math.min(Math.max(1, sayfa), toplamSayfa);
    if (hedefSayfa !== sayfa) {
      onSayfaDegisti(hedefSayfa);
    }

    async function sayfayiCiz() {
      if (!belge || !tuval) return;
      setSayfaCiziliyor(true);
      try {
        const pdfSayfa = await belge.getPage(hedefSayfa);
        if (iptal) return;

        const kapsayiciGenislik = kapsayiciRef.current?.clientWidth
          ? Math.max(280, kapsayiciRef.current.clientWidth - 24)
          : 640;
        const temelGorunum = pdfSayfa.getViewport({ scale: 1 });
        const sigdirmaOrani = Math.min(1.5, kapsayiciGenislik / temelGorunum.width);
        const etkinOlcek = sigdirmaOrani * olcek;
        const gorunum = pdfSayfa.getViewport({ scale: etkinOlcek });
        const pikselOrani = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;

        tuval.width = Math.floor(gorunum.width * pikselOrani);
        tuval.height = Math.floor(gorunum.height * pikselOrani);
        tuval.style.width = `${Math.floor(gorunum.width)}px`;
        tuval.style.height = `${Math.floor(gorunum.height)}px`;

        const baglam = tuval.getContext('2d');
        if (!baglam) {
          setHata('Belge sayfası çizilemedi.');
          setSayfaCiziliyor(false);
          return;
        }

        baglam.setTransform(pikselOrani, 0, 0, pikselOrani, 0, 0);

        aktifCizim = pdfSayfa.render({
          canvas: tuval,
          canvasContext: baglam,
          viewport: gorunum,
        });

        await aktifCizim.promise;
        if (!iptal) {
          setSayfaCiziliyor(false);
        }
      } catch (err) {
        if (iptal) return;
        const ad = err instanceof Error ? err.name : '';
        if (ad === 'RenderingCancelledException') return;
        setHata('Sayfa görüntülenirken bir sorun oluştu.');
        setSayfaCiziliyor(false);
      }
    }

    void sayfayiCiz();

    return () => {
      iptal = true;
      aktifCizim?.cancel();
    };
  }, [sayfa, olcek, toplamSayfa, onSayfaDegisti]);

  const dokunmaBasladi = (e: TouchEvent<HTMLDivElement>) => {
    const mesafe = ikiParmakMesafesi(e.touches);
    if (mesafe !== null) {
      parmakBaslangicRef.current = { mesafe, olcek };
    }
  };

  const dokunmaSuruyor = (e: TouchEvent<HTMLDivElement>) => {
    const baslangic = parmakBaslangicRef.current;
    const mesafe = ikiParmakMesafesi(e.touches);
    if (!baslangic || mesafe === null || baslangic.mesafe <= 0) return;

    const yeni = Math.min(
      EN_BUYUK_OLCEK,
      Math.max(EN_KUCUK_OLCEK, Number(((baslangic.olcek * mesafe) / baslangic.mesafe).toFixed(2))),
    );
    setOlcek(yeni);
  };

  const dokunmaBitti = () => {
    parmakBaslangicRef.current = null;
  };

  const yakinlastir = () =>
    setOlcek((onceki) => Math.min(EN_BUYUK_OLCEK, Number((onceki + OLCEK_ADIMI).toFixed(2))));
  const uzaklastir = () =>
    setOlcek((onceki) => Math.max(EN_KUCUK_OLCEK, Number((onceki - OLCEK_ADIMI).toFixed(2))));

  if (hata) {
    return (
      <div
        role="alert"
        className="rounded-[var(--yaricap-kart)] border border-cizgi bg-hata-zemin px-5 py-6 text-center text-sm font-semibold text-hata"
      >
        {hata}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--yaricap-kart)] border border-cizgi bg-yuzey px-3 py-2 sm:px-4">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Uzaklaştır"
            onClick={uzaklastir}
            disabled={olcek <= EN_KUCUK_OLCEK}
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
            onClick={yakinlastir}
            disabled={olcek >= EN_BUYUK_OLCEK}
            className="min-h-[44px] min-w-[44px] rounded-[var(--yaricap-dugme-kucuk)] border border-cizgi bg-yuzey px-3 text-base font-bold text-metin disabled:opacity-40"
          >
            +
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={belgeYukleniyor || sayfa <= 1}
            onClick={() => onSayfaDegisti(Math.max(1, sayfa - 1))}
            className="min-h-[44px] rounded-[var(--yaricap-dugme-kucuk)] border border-cizgi bg-yuzey px-3 text-sm font-semibold text-metin disabled:opacity-40"
          >
            ← Önceki
          </button>
          <span className="text-sm font-semibold text-ikincil">
            {toplamSayfa > 0 ? `${sayfa} / ${toplamSayfa}` : '—'}
          </span>
          <button
            type="button"
            disabled={belgeYukleniyor || toplamSayfa === 0 || sayfa >= toplamSayfa}
            onClick={() => onSayfaDegisti(Math.min(toplamSayfa, sayfa + 1))}
            className="min-h-[44px] rounded-[var(--yaricap-dugme-kucuk)] border border-cizgi bg-yuzey px-3 text-sm font-semibold text-metin disabled:opacity-40"
          >
            Sonraki →
          </button>
        </div>
      </div>

      <div
        ref={kapsayiciRef}
        onTouchStart={dokunmaBasladi}
        onTouchMove={dokunmaSuruyor}
        onTouchEnd={dokunmaBitti}
        className="kaynak-pdf-alan relative flex min-h-[360px] items-start justify-center overflow-auto rounded-[var(--yaricap-kart)] border border-cizgi bg-zemin p-3"
      >
        {belgeYukleniyor && (
          <div role="status" aria-live="polite" className="py-16 text-sm font-semibold text-ikincil">
            Özgün belge hazırlanıyor…
          </div>
        )}

        <canvas
          ref={tuvalRef}
          aria-label={`Özgün belge sayfası ${sayfa}`}
          className={belgeYukleniyor ? 'hidden' : 'block rounded-lg bg-white shadow-sm'}
        />

        {!belgeYukleniyor && sayfaCiziliyor && (
          <div
            role="status"
            aria-live="polite"
            className="absolute top-3 right-3 rounded-full bg-yuzey px-3 py-1 text-xs font-semibold text-ikincil shadow-sm"
          >
            Sayfa çiziliyor…
          </div>
        )}
      </div>
    </div>
  );
}

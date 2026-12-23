import { useRef, useState, type ChangeEvent, type DragEvent, type ReactNode } from 'react';
import type { YuklemeIlerlemeBilgisi } from '../../api/kaynaklar';
import { DOSYA_SECICI_KABUL } from '../../sayfalar/kutuphane/kutuphaneYardimcilari';
import { Dugme } from '../Dugme';

export interface YuklemeIlerlemeCubuguOzellikleri {
  ilerleme: YuklemeIlerlemeBilgisi;
  etiket?: string;
}

export function YuklemeIlerlemeCubugu({
  ilerleme,
  etiket = 'Dosyalar yükleniyor…',
}: YuklemeIlerlemeCubuguOzellikleri) {
  return (
    <div className="flex flex-col gap-1.5 rounded-[12px] border border-[var(--renk-yesil-kart-cizgi)] bg-[var(--renk-yesil-kart-zemin)] p-3">
      <div className="flex items-center justify-between text-[13px] font-semibold text-metin">
        <span>{etiket}</span>
        <span className="text-yesil-metin">%{ilerleme.yuzde}</span>
      </div>
      <div
        role="progressbar"
        aria-label="Yükleme ilerlemesi"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={ilerleme.yuzde}
        className="h-2 w-full overflow-hidden rounded-full bg-yuzey"
      >
        <div
          className="h-full rounded-full bg-fistik transition-all"
          style={{ width: `${ilerleme.yuzde}%` }}
        />
      </div>
    </div>
  );
}

export interface DosyaYuklemeAlaniOzellikleri {
  fotoModu?: boolean;
  devreDisi?: boolean;
  onDosyaSec: (dosyalar: File[]) => void;
}

/**
 * Sürükle-bırak ve dosya/fotoğraf seçici alanı.
 */
export function DosyaYuklemeAlani({
  fotoModu = false,
  devreDisi = false,
  onDosyaSec,
}: DosyaYuklemeAlaniOzellikleri) {
  const [surukleniyor, setSurukleniyor] = useState(false);
  const dosyaGirdisiRef = useRef<HTMLInputElement | null>(null);
  const fotoGirdisiRef = useRef<HTMLInputElement | null>(null);

  function dosyaSecildi(olay: ChangeEvent<HTMLInputElement>) {
    if (olay.target.files && olay.target.files.length > 0) {
      onDosyaSec(Array.from(olay.target.files));
      olay.target.value = '';
    }
  }

  function surukleBirak(olay: DragEvent<HTMLDivElement>) {
    olay.preventDefault();
    setSurukleniyor(false);
    if (!devreDisi && olay.dataTransfer.files && olay.dataTransfer.files.length > 0) {
      onDosyaSec(Array.from(olay.dataTransfer.files));
    }
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!devreDisi) setSurukleniyor(true);
      }}
      onDragLeave={() => setSurukleniyor(false)}
      onDrop={surukleBirak}
      className={`flex flex-col items-center justify-center gap-2 rounded-[14px] border-2 border-dashed p-5 text-center transition-colors ${
        surukleniyor ? 'border-bordo bg-toz-pembe/30' : 'border-cizgi bg-zemin'
      }`}
    >
      <p className="m-0 text-[14px] font-semibold text-metin">
        {fotoModu
          ? 'Sayfa fotoğrafı çek veya galeriden seç'
          : 'Dosyalarını buraya sürükle veya seç'}
      </p>
      <p className="m-0 text-[12px] text-ikincil">
        PDF, PPTX, DOCX, EPUB ve fotoğraf (PNG, JPG, WebP) desteklenir.
      </p>
      <input
        ref={dosyaGirdisiRef}
        type="file"
        multiple
        accept={DOSYA_SECICI_KABUL}
        aria-label="Dosya seç"
        onChange={dosyaSecildi}
        className="sr-only"
      />
      <input
        ref={fotoGirdisiRef}
        type="file"
        accept="image/*"
        capture="environment"
        aria-label="Sayfa fotoğrafla"
        onChange={dosyaSecildi}
        className="sr-only"
      />
      <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
        <Dugme
          type="button"
          tur={fotoModu ? 'birincil' : 'sade'}
          onClick={() => fotoGirdisiRef.current?.click()}
          disabled={devreDisi}
        >
          Sayfa fotoğrafla
        </Dugme>
        <Dugme
          type="button"
          tur="sade"
          onClick={() => dosyaGirdisiRef.current?.click()}
          disabled={devreDisi}
        >
          Dosya seç
        </Dugme>
      </div>
    </div>
  );
}

export interface DosyaSeciciGirdisiOzellikleri {
  etiket?: string;
  coklu?: boolean;
  devreDisi?: boolean;
  onDosyaSec: (dosyalar: File[]) => void;
  children: (ac: () => void) => ReactNode;
}

/**
 * Gizli dosya seçici girdisini bir tetikleyici düğmeye bağlar.
 */
export function DosyaYukleyici({
  etiket = 'Dosya seç',
  coklu = true,
  devreDisi = false,
  onDosyaSec,
  children,
}: DosyaSeciciGirdisiOzellikleri) {
  const girdiRef = useRef<HTMLInputElement | null>(null);

  function dosyaSecildi(olay: ChangeEvent<HTMLInputElement>) {
    if (olay.target.files && olay.target.files.length > 0) {
      onDosyaSec(Array.from(olay.target.files));
      olay.target.value = '';
    }
  }

  return (
    <>
      <input
        ref={girdiRef}
        type="file"
        multiple={coklu}
        accept={DOSYA_SECICI_KABUL}
        aria-label={etiket}
        disabled={devreDisi}
        onChange={dosyaSecildi}
        className="sr-only"
      />
      {children(() => {
        if (!devreDisi) girdiRef.current?.click();
      })}
    </>
  );
}

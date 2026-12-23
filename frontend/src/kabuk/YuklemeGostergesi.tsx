import { Link } from 'react-router';
import { Dugme } from '../bilesenler';
import { useGenelYuklemeOzeti } from '../bilesenler/yukleme';

/**
 * Uygulama genelinde süren veya yarıda kalan dosya yüklemeleri için sade üst gösterge.
 * Yükleme yokken hiçbir şey çizmez.
 */
export function YuklemeGostergesi() {
  const { ozet, tekrarDene, hatalariTemizle } = useGenelYuklemeOzeti();

  if (ozet.aktifDosyaSayisi > 0) {
    const metin = `${ozet.aktifDosyaSayisi} dosya yükleniyor · %${ozet.yuzde}`;
    return (
      <div role="status" aria-live="polite" className="mb-3 flex min-w-0">
        <Link
          to={ozet.hedefYol ?? '/kutuphane?ekle=1'}
          className="inline-flex min-h-[44px] max-w-full min-w-0 items-center gap-2.5 rounded-full border border-[var(--renk-yesil-kart-cizgi)] bg-[var(--renk-yesil-kart-zemin)] px-4 py-2 text-[13px] font-semibold text-metin no-underline transition-colors hover:border-fistik"
        >
          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-fistik" aria-hidden="true" />
          <span className="min-w-0 truncate tabular-nums">{metin}</span>
          <span aria-hidden="true" className="shrink-0 text-yesil-metin">
            ›
          </span>
        </Link>
      </div>
    );
  }

  if (ozet.tekrarDenebilir && ozet.hataliDosyaSayisi > 0) {
    return (
      <div
        role="alert"
        className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-[14px] border border-hata/30 bg-hata-zemin px-3.5 py-2 text-[13px] font-medium text-hata"
      >
        <Link
          to={ozet.hataliHedefYol ?? '/kutuphane?ekle=1'}
          className="inline-flex min-h-[44px] min-w-0 items-center font-semibold text-hata no-underline hover:underline"
        >
          <span className="truncate">Yükleme yarıda kaldı</span>
        </Link>
        <div className="flex shrink-0 items-center gap-1.5">
          <Dugme
            type="button"
            tur="sade"
            onClick={() => tekrarDene()}
            className="min-h-[44px] px-3 text-[13px]"
          >
            Tekrar dene
          </Dugme>
          <button
            type="button"
            onClick={() => hatalariTemizle()}
            aria-label="Yükleme uyarısını kapat"
            className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border-none bg-transparent text-[18px] text-hata hover:bg-yuzey/50"
          >
            ×
          </button>
        </div>
      </div>
    );
  }

  return null;
}

import { Link } from 'react-router';
import { bakimSuruyor, bakimZamani, bulguSayisi, useBakim } from './bakim';

export function WikiSagligiOzeti() {
  const { veri, hata } = useBakim(true);
  const rapor = veri?.rapor;
  const adet = rapor ? bulguSayisi(rapor) : 0;
  const suruyor = bakimSuruyor(veri?.is);

  const ikonRengi = hata
    ? 'text-hata'
    : suruyor
      ? 'text-baglanti'
      : rapor
        ? adet === 0
          ? 'text-yesil-metin'
          : 'text-seftali-metin'
        : 'text-ikincil';

  const altMetin = hata
    ? 'Kontrol bilgisi yüklenemedi.'
    : suruyor
      ? 'Kontrol sürüyor.'
      : rapor
        ? `Son kontrol · ${bakimZamani(rapor.tarandi)}`
        : veri
          ? 'Henüz kontrol yapılmadı.'
          : 'Yükleniyor…';

  return (
    <Link
      to="/ansiklopedi/saglik"
      title={`Ansiklopedi sağlığı · ${altMetin}`}
      className="wiki-saglik-ozeti inline-flex min-h-[44px] max-w-full items-center gap-2.5 rounded-[14px] border border-cizgi bg-yuzey px-3 py-1.5 text-left text-metin no-underline transition-colors hover:border-baglanti hover:text-metin"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className={`h-5 w-5 shrink-0 fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.75] ${ikonRengi}`}
      >
        <path d="M2 12h5l3-9 4 18 3-9h5" />
      </svg>

      <span className="wiki-saglik-ozeti__metin flex min-w-0 flex-col leading-tight">
        <span className="truncate text-[13.5px] font-bold text-metin">
          Ansiklopedi sağlığı
        </span>
        <span className="truncate text-[12px] font-medium text-ikincil">
          {altMetin}
        </span>
      </span>

      {rapor ? (
        <span
          className={`wiki-saglik-ozeti__rozet shrink-0 rounded-[8px] px-2 py-1 text-[12px] font-extrabold whitespace-nowrap ${
            adet > 0
              ? 'bg-seftali text-seftali-metin'
              : 'bg-onay-zemin/40 text-yesil-metin'
          }`}
        >
          {adet > 0 ? (
            <>
              <span className="wiki-saglik-ozeti__sayi">{adet}</span>
              <span className="wiki-saglik-ozeti__etiket"> bulgu</span>
            </>
          ) : (
            <>
              <span
                aria-hidden="true"
                className="wiki-saglik-ozeti__sayi wiki-saglik-ozeti__sayi--sifir"
              >
                0
              </span>
              <span className="wiki-saglik-ozeti__etiket">Bulgu yok</span>
            </>
          )}
        </span>
      ) : null}
    </Link>
  );
}

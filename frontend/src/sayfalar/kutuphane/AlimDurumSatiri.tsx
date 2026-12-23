import { Maskot, useGeciciMaskot, useGecis } from '../../bilesenler';
import { alimDurumOzeti } from './kutuphaneYardimcilari';
import type { AlimTakipKaydi } from './useAlimTakibi';

export function AlimDurumSatiri({ kayit }: { kayit: AlimTakipKaydi }) {
  const ozet = alimDurumOzeti(kayit.alim);
  const [hal, goster] = useGeciciMaskot('standart');
  useGecis(ozet.bitti, (onceki, simdi) => {
    if (!onceki && simdi && !ozet.hatali && !kayit.zatenVardi) goster('alkis');
  });
  if (ozet.bitti && !ozet.hatali && hal === 'standart') return null;

  return (
    <div
      role={ozet.hatali ? 'alert' : ozet.bitti ? 'status' : undefined}
      className={`flex flex-wrap items-center gap-3 rounded-[14px] border px-4 py-2.5 text-[13px] ${
        ozet.hatali
          ? 'border-cizgi bg-hata-zemin text-hata'
          : 'border-[var(--renk-yesil-kart-cizgi)] bg-[var(--renk-yesil-kart-zemin)]'
      }`}
    >
      <Maskot hal={ozet.hatali ? 'sasirmis' : ozet.bitti ? hal : 'okuyor'} boyut={44} dekoratif />
      <span className="font-bold text-metin">{ozet.bitti ? kayit.ad : `İşleniyor: ${kayit.ad}`}</span>
      <span className={ozet.hatali ? undefined : 'text-ikincil'}>{ozet.metin}</span>
      {!ozet.bitti && <>
        <div
          role="progressbar"
          aria-label={`${kayit.ad} ilerleme`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={ozet.yuzde}
          className="h-2 min-w-[100px] flex-1 overflow-hidden rounded-full bg-yuzey"
        >
          <div className="h-full rounded-full bg-fistik transition-all" style={{ width: `${ozet.yuzde}%` }} />
        </div>
        <span className="font-bold text-yesil-metin">%{ozet.yuzde}</span>
      </>}
    </div>
  );
}

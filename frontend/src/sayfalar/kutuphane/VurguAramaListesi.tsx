import { Link } from 'react-router';
import { Cip, Kart, Maskot } from '../../bilesenler';
import type { GenelVurgu, VurguRengi } from '../okuyucu/tipler';
import { VURGU_RENKLERI } from '../okuyucu/vurguKonum';

export type VurguRenkFiltresi = VurguRengi | 'tumu';

export interface VurguAramaListesiOzellikleri {
  sorgu: string;
  yukleniyor: boolean;
  hata: string | null;
  vurgular: GenelVurgu[];
  renkFiltresi: VurguRenkFiltresi;
  onRenkDegisti: (renk: VurguRenkFiltresi) => void;
}

export function okuyucuAdresi(vurgu: GenelVurgu): string {
  const taban = `/okuyucu/kaynak/${encodeURIComponent(vurgu.citekey)}`;
  return vurgu.sayfa ? `${taban}?sayfa=${encodeURIComponent(vurgu.sayfa)}` : taban;
}

export function VurguAramaListesi({
  sorgu,
  yukleniyor,
  hata,
  vurgular,
  renkFiltresi,
  onRenkDegisti,
}: VurguAramaListesiOzellikleri) {
  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label="Vurgu rengine göre süz" className="flex flex-wrap gap-1.5">
        <button
          type="button"
          aria-pressed={renkFiltresi === 'tumu'}
          onClick={() => onRenkDegisti('tumu')}
          className={`inline-flex min-h-[44px] cursor-pointer items-center rounded-full border px-3.5 text-[13px] font-bold transition-colors ${
            renkFiltresi === 'tumu'
              ? 'border-bordo bg-bordo text-bordo-uzeri'
              : 'border-cizgi bg-yuzey text-metin hover:border-bordo'
          }`}
        >
          Tümü
        </button>
        {VURGU_RENKLERI.map((renk) => {
          const aktif = renkFiltresi === renk.deger;
          return (
            <button
              key={renk.deger}
              type="button"
              aria-pressed={aktif}
              aria-label={`${renk.ad} vurgular`}
              onClick={() => onRenkDegisti(renk.deger)}
              className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border px-3.5 text-[13px] font-bold transition-colors ${
                aktif
                  ? 'border-bordo bg-toz-pembe text-toz-pembe-metin'
                  : 'border-cizgi bg-yuzey text-metin hover:border-bordo'
              }`}
            >
              <span
                className={`ib-vurgu-nokta ib-vurgu-nokta--kucuk ib-vurgu-nokta--${renk.deger}`}
                aria-hidden="true"
              />
              {renk.ad}
            </button>
          );
        })}
      </div>

      {yukleniyor ? (
        <div role="status" className="flex items-center gap-3 py-4 text-[15px] text-ikincil">
          <Maskot hal="okuyor" boyut={44} dekoratif />
          Altını çizdiklerin aranıyor…
        </div>
      ) : hata ? (
        <Kart className="flex flex-col gap-3">
          <Maskot hal="sasirmis" boyut={96} dekoratif />
          <p role="alert" className="m-0 text-[15px] font-medium text-hata">
            {hata}
          </p>
        </Kart>
      ) : vurgular.length === 0 ? (
        <div className="ktp-bos">
          <Maskot hal="dusunceli" boyut={104} dekoratif />
          <p className="ktp-bos-metin">
            {sorgu.trim()
              ? `“${sorgu.trim()}” altını çizdiklerinde bulunamadı.`
              : renkFiltresi !== 'tumu'
                ? 'Bu renkte altını çizdiğin bir yer yok.'
                : 'Henüz hiçbir yerin altını çizmedin. Okurken metin seçip renkli kalemle işaretleyebilirsin.'}
          </p>
        </div>
      ) : (
        <div className="ktp-arama-listesi" aria-label="Altını çizdiklerim sonuçları">
          {vurgular.map((vurgu, indeks) => (
            <Link
              key={`${vurgu.citekey}-${vurgu.id}-${indeks}`}
              to={okuyucuAdresi(vurgu)}
              className="ktp-arama-satiri"
            >
              <div className="ktp-arama-ust">
                <span className="ktp-satir-baslik">
                  {vurgu.kaynak_basligi || vurgu.citekey}
                </span>
                {vurgu.sayfa ? <Cip ton="sade">{vurgu.sayfa}</Cip> : null}
              </div>
              <p className="ktp-arama-alinti">“{vurgu.alinti}”</p>
              {vurgu.not_metni ? (
                <p className="ktp-arama-alinti">Not: {vurgu.not_metni}</p>
              ) : null}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

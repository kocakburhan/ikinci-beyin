import { useState } from 'react';
import type { ArkaPlanCalistiran, ArkaPlanIsKarti } from '../../api';
import { Cip, Dugme, Kart } from '../../bilesenler';
import { BaglantiRozeti } from './BaglantiRozeti';
import {
  goreliZamanMetni,
  isCalistiranBilgisi,
  tamamlanmaSuresiMetni,
} from './yardimcilar';

const VARSAYILAN_GORUNEN_SAYI = 20;

interface TamamlananIslerBolumuOzellikleri {
  isler: ArkaPlanIsKarti[];
  simdi: number;
  varsayilanArkaPlan: ArkaPlanCalistiran;
}

/**
 * Biten veya hata veren arka plan işleri bölümü.
 */
export function TamamlananIslerBolumu({
  isler,
  simdi,
  varsayilanArkaPlan,
}: TamamlananIslerBolumuOzellikleri) {
  const [tumunuGoster, setTumunuGoster] = useState(false);

  const gosterilenler = tumunuGoster
    ? isler
    : isler.slice(0, VARSAYILAN_GORUNEN_SAYI);
  const dahaFazlaVar = isler.length > VARSAYILAN_GORUNEN_SAYI;

  return (
    <section aria-labelledby="tamamlanan-isler-baslik" className="flex flex-col gap-3">
      <div className="flex items-center gap-2.5">
        <h2
          id="tamamlanan-isler-baslik"
          className="m-0 text-[18px] font-extrabold text-metin"
        >
          Tamamlananlar
        </h2>
        <Cip ton="sade">{isler.length}</Cip>
      </div>

      {isler.length === 0 ? (
        <Kart className="py-5 text-center">
          <p className="m-0 text-[14px] text-ikincil">Henüz tamamlanan iş yok.</p>
        </Kart>
      ) : (
        <Kart className="flex flex-col gap-2.5">
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
            {gosterilenler.map((is) => {
              const hatali = is.durum === 'hata';
              const bitisZamani = goreliZamanMetni(is.bitti, simdi);
              const sure = tamamlanmaSuresiMetni(is.basladi, is.bitti);
              const calistiran = isCalistiranBilgisi(is, varsayilanArkaPlan);

              return (
                <li
                  key={is.id}
                  className={`flex flex-col gap-2 rounded-[14px] border p-3.5 ${
                    hatali
                      ? 'border-hata/40 bg-hata-zemin/60'
                      : 'border-ince-cizgi bg-zemin/40'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[15px] font-bold text-metin">
                          {is.ad}
                        </span>
                        {hatali ? <Cip ton="hata">Tamamlanamadı</Cip> : null}
                      </div>
                      {is.konu ? (
                        <span className="text-[14px] text-metin/90 break-words">
                          {is.konu}
                        </span>
                      ) : null}
                      {is.ayrinti ? (
                        <span className="text-[13px] text-ikincil break-words">
                          {is.ayrinti}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-0.5 text-right text-[12px] text-ikincil">
                      {bitisZamani ? (
                        <span className="font-semibold text-metin/85">
                          {bitisZamani}
                        </span>
                      ) : null}
                      {sure ? <span>{sure} sürdü</span> : null}
                    </div>
                  </div>

                  {hatali && is.hata_mesaji ? (
                    <p
                      role="alert"
                      className="m-0 rounded-[10px] bg-yuzey/80 px-3 py-2 text-[13px] font-medium text-hata break-words"
                    >
                      {is.hata_mesaji}
                    </p>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <BaglantiRozeti
                      metin={calistiran.metin}
                      ton={calistiran.ton}
                      tahmini={calistiran.tahmini}
                    />
                  </div>
                </li>
              );
            })}
          </ul>

          {dahaFazlaVar ? (
            <div className="flex justify-center border-t border-ince-cizgi pt-3">
              <Dugme
                tur="sade"
                onClick={() => setTumunuGoster((onceki) => !onceki)}
              >
                {tumunuGoster
                  ? `İlk ${VARSAYILAN_GORUNEN_SAYI} işi göster`
                  : `Tümünü göster (${isler.length})`}
              </Dugme>
            </div>
          ) : null}
        </Kart>
      )}
    </section>
  );
}

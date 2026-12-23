import { useState } from 'react';
import type { ArkaPlanCalistiran, ArkaPlanIsKarti } from '../../api';
import { Cip, Dugme, Kart } from '../../bilesenler';
import { BaglantiRozeti } from './BaglantiRozeti';
import {
  beklemeAciklamasi,
  isCalistiranBilgisi,
  siradakiAdGruplari,
} from './yardimcilar';

const VARSAYILAN_GORUNEN_SAYI = 20;

interface SiradakiIslerBolumuOzellikleri {
  isler: ArkaPlanIsKarti[];
  toplamSayi: number;
  simdi: number;
  varsayilanArkaPlan: ArkaPlanCalistiran;
}

/**
 * Çalışmayı bekleyen işler bölümü: iş adına göre özet çipleri ve sıralı liste.
 */
export function SiradakiIslerBolumu({
  isler,
  toplamSayi,
  simdi,
  varsayilanArkaPlan,
}: SiradakiIslerBolumuOzellikleri) {
  const [tumunuGoster, setTumunuGoster] = useState(false);

  const gruplar = siradakiAdGruplari(isler);
  const gosterilenler = tumunuGoster
    ? isler
    : isler.slice(0, VARSAYILAN_GORUNEN_SAYI);
  const dahaFazlaVar = isler.length > VARSAYILAN_GORUNEN_SAYI;

  return (
    <section aria-labelledby="siradaki-isler-baslik" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <h2
          id="siradaki-isler-baslik"
          className="m-0 text-[18px] font-extrabold text-metin"
        >
          Sırada
        </h2>
        <Cip ton="sade">{toplamSayi}</Cip>
      </div>

      {isler.length === 0 ? (
        <Kart className="py-5 text-center">
          <p className="m-0 text-[14px] text-ikincil">Sırada iş yok.</p>
        </Kart>
      ) : (
        <Kart className="flex flex-col gap-3.5">
          {gruplar.length > 0 ? (
            <div
              aria-label="Sıradaki iş dağılımı"
              className="flex flex-wrap gap-1.5"
            >
              {gruplar.map((grup) => (
                <Cip key={grup.ad} ton="sade">
                  {grup.ad} · {grup.adet}
                </Cip>
              ))}
            </div>
          ) : null}

          <ol className="m-0 flex list-none flex-col divide-y divide-ince-cizgi p-0">
            {gosterilenler.map((is, indeks) => {
              const siraNo = indeks + 1;
              const calistiran = isCalistiranBilgisi(is, varsayilanArkaPlan);
              const bekleme = beklemeAciklamasi(is, simdi);

              return (
                <li
                  key={is.id}
                  className="flex flex-col gap-1.5 py-2.5 first:pt-1 last:pb-1"
                >
                  <div className="flex items-start gap-3">
                    <span
                      aria-label={`Sıra ${siraNo}`}
                      className="mt-0.5 inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-zemin px-1.5 text-[12px] font-bold text-ikincil tabular-nums"
                    >
                      {siraNo}
                    </span>

                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                        <span className="text-[15px] font-bold text-metin">
                          {is.ad}
                        </span>
                        {is.deneme > 1 ? (
                          <span className="text-[12px] font-semibold text-ikincil">
                            {is.deneme}. deneme
                          </span>
                        ) : null}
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

                      {bekleme ? (
                        <div className="pt-0.5">
                          <Cip ton="seftali" className="whitespace-normal">
                            {bekleme}
                          </Cip>
                        </div>
                      ) : null}

                      {/* Yapacak bağlantı en üstteki özette yazar; her satırda tekrarlanmaz. */}
                      {calistiran.tahmini ? null : (
                        <div className="pt-1">
                          <BaglantiRozeti
                            metin={calistiran.metin}
                            ton={calistiran.ton}
                            tahmini={calistiran.tahmini}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>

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

          {toplamSayi > isler.length ? (
            <p className="m-0 text-center text-[12px] text-ikincil">
              İlk {isler.length} iş listeleniyor (toplam {toplamSayi}).
            </p>
          ) : null}
        </Kart>
      )}
    </section>
  );
}

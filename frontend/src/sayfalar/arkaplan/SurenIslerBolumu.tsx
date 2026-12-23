import type { ArkaPlanCalistiran, ArkaPlanIsKarti } from '../../api';
import { Cip, Kart } from '../../bilesenler';
import { BaglantiRozeti } from './BaglantiRozeti';
import {
  gecenSureMetni,
  ilerlemeSinirla,
  isCalistiranBilgisi,
} from './yardimcilar';

interface SurenIslerBolumuOzellikleri {
  isler: ArkaPlanIsKarti[];
  simdi: number;
  varsayilanArkaPlan: ArkaPlanCalistiran;
}

/**
 * Şu an çalışmakta olan arka plan işleri bölümü.
 */
export function SurenIslerBolumu({
  isler,
  simdi,
  varsayilanArkaPlan,
}: SurenIslerBolumuOzellikleri) {
  return (
    <section aria-labelledby="suren-isler-baslik" className="flex flex-col gap-3">
      <div className="flex items-center gap-2.5">
        <h2
          id="suren-isler-baslik"
          className="m-0 text-[18px] font-extrabold text-metin"
        >
          Şimdi yapılıyor
        </h2>
        <Cip ton={isler.length > 0 ? 'pembe' : 'sade'}>{isler.length}</Cip>
      </div>

      {isler.length === 0 ? (
        <Kart className="py-5 text-center">
          <p className="m-0 text-[14px] text-ikincil">Şu an çalışan iş yok.</p>
        </Kart>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {isler.map((is) => {
            const yuzde = ilerlemeSinirla(is.ilerleme);
            const sure = gecenSureMetni(is.basladi, simdi);
            const calistiran = isCalistiranBilgisi(is, varsayilanArkaPlan);

            return (
              <li key={is.id}>
                <Kart className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-[16px] font-bold text-metin">
                        {is.ad}
                      </span>
                      {is.konu ? (
                        <span className="text-[14px] font-medium text-metin/90 break-words">
                          {is.konu}
                        </span>
                      ) : null}
                      {is.ayrinti ? (
                        <span className="text-[13px] text-ikincil break-words">
                          {is.ayrinti}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      {sure ? <Cip ton="sade">{sure}</Cip> : null}
                      {is.deneme > 1 ? (
                        <Cip ton="seftali">{is.deneme}. deneme</Cip>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-[13px]">
                      <span className="text-ikincil break-words">
                        {is.ilerleme_metni ?? 'İşleniyor…'}
                      </span>
                      <span className="shrink-0 font-bold text-metin tabular-nums">
                        %{yuzde}
                      </span>
                    </div>
                    <div
                      role="progressbar"
                      aria-label={`${is.ad}${is.konu ? ` — ${is.konu}` : ''} ilerleme durumu`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={yuzde}
                      className="h-2.5 w-full overflow-hidden rounded-full bg-toz-pembe"
                    >
                      <div
                        className="h-full rounded-full bg-bordo transition-[width] duration-300"
                        style={{ width: `${yuzde}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ince-cizgi pt-2.5">
                    <BaglantiRozeti
                      metin={calistiran.metin}
                      ton={calistiran.ton}
                      tahmini={calistiran.tahmini}
                    />
                  </div>
                </Kart>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

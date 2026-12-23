import type { ArkaPlanCalistiran, ArkaPlanSayilar } from '../../api';
import { Kart } from '../../bilesenler';
import { BaglantiRozeti } from './BaglantiRozeti';
import { baglantiTonu, calistiranMetni } from './yardimcilar';

interface OzetBolumuOzellikleri {
  arkaPlan: ArkaPlanCalistiran;
  sayilar: ArkaPlanSayilar;
}

interface SayiKutusuOzellikleri {
  etiket: string;
  deger: number;
  vurguluHata?: boolean;
}

function SayiKutusu({ etiket, deger, vurguluHata = false }: SayiKutusuOzellikleri) {
  return (
    <div
      className={`flex flex-col gap-1 rounded-[14px] border px-3.5 py-3 ${
        vurguluHata
          ? 'border-hata/35 bg-hata-zemin text-hata'
          : 'border-ince-cizgi bg-zemin/60 text-metin'
      }`}
    >
      <span
        className={`text-[12px] font-semibold ${
          vurguluHata ? 'text-hata' : 'text-ikincil'
        }`}
      >
        {etiket}
      </span>
      <span className="text-[22px] font-extrabold leading-tight tabular-nums">
        {deger}
      </span>
    </div>
  );
}

/**
 * Üst özet kartı: yeni arka plan işlerini kimin yapacağı ve anlık sayılar.
 */
export function OzetBolumu({ arkaPlan, sayilar }: OzetBolumuOzellikleri) {
  const kimYapiyor = calistiranMetni(arkaPlan);
  const ton = baglantiTonu(arkaPlan.baglanti);

  return (
    <Kart aria-label="Arka plan işleri özeti" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-col gap-0.5">
          <span className="text-[13px] font-semibold text-ikincil">
            Yeni arka plan işlerini yapan
          </span>
          <span className="text-[14px] text-ikincil">
            Sıradaki yapay zeka işleri bu bağlantı ile çalıştırılır
          </span>
        </div>
        <BaglantiRozeti metin={kimYapiyor} ton={ton} />
      </div>

      <div className="grid grid-cols-2 gap-2.5 border-t border-ince-cizgi pt-3.5 sm:grid-cols-4">
        <SayiKutusu etiket="Şimdi yapılıyor" deger={sayilar.suren} />
        <SayiKutusu etiket="Sırada" deger={sayilar.siradaki} />
        <SayiKutusu etiket="Son 24 saat biten" deger={sayilar.son_24_saat_biten} />
        <SayiKutusu
          etiket="Son 24 saat hata"
          deger={sayilar.son_24_saat_hata}
          vurguluHata={sayilar.son_24_saat_hata > 0}
        />
      </div>
    </Kart>
  );
}

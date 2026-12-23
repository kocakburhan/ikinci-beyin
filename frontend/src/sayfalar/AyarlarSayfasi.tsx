import { BildirimAyarlari } from './ayarlar/bildirimAyarlari';
import { TakvimAyarKarti } from './ayarlar/TakvimAyarKarti';
import { GorunumKarti } from './ayarlar/GorunumKarti';
import { ArkaPlanIsleriKarti } from './ayarlar/ArkaPlanIsleriKarti';
import { BeyinBaglantisiKarti } from './ayarlar/BeyinBaglantisiKarti';
import { GirisVeGuvenlikKarti } from './ayarlar/GirisVeGuvenlikKarti';
import { YedeklerVeKurallarKarti } from './ayarlar/YedeklerVeKurallarKarti';

export default function AyarlarSayfasi() {
  return (
    <section aria-labelledby="ayarlar-baslik" className="mx-auto flex max-w-5xl flex-col gap-5">
      <header>
        <h1
          id="ayarlar-baslik"
          className="m-0 text-[26px] font-bold tracking-[-0.01em] text-metin md:text-[28px]"
        >
          Ayarlar
        </h1>
      </header>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
        <GorunumKarti />

        <BeyinBaglantisiKarti />

        <ArkaPlanIsleriKarti />

        <GirisVeGuvenlikKarti />

        <BildirimAyarlari />

        <TakvimAyarKarti />

        <YedeklerVeKurallarKarti />
      </div>
    </section>
  );
}

import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Maskot } from '../bilesenler';
import { goreliZaman } from './genel/genelYardimcilari';
import { SohbetListesi } from './sohbet/liste/SohbetListesi';
import { useSohbetDuzeni } from './sohbet/duzen/SohbetDuzeniBaglami';
import {
  useSohbetListesiVerisi,
  type SohbetListesiVerisi,
} from './sohbet/duzen/useSohbetListesiVerisi';

const GENEL_KAPSAM = { tur: 'genel' } as const;
const ALT_BASLIK = 'Proje açmadan, bütün projelerini bilen beyinle konuş.';
const BOS_METIN = 'Henüz genel sohbet yok. Proje açmadan, bütün projelerini bilen beyinle konuş.';

/**
 * Geniş ekranda liste solda dururken sağ tarafta gösterilen karşılama ve devam kısayolu.
 * Sayfa başlığı soldaki listedir; burada sohbet adı tekrar yazılmaz (aynı ad iki kez okunmasın).
 */
function DevamPaneli({ liste }: { liste: SohbetListesiVerisi }) {
  const son = liste.sohbetler[0] ?? null;
  return (
    <section
      aria-label="Karşılama"
      className="flex h-full flex-col items-center justify-center gap-4 rounded-[18px] border border-cizgi bg-zemin px-6 py-10 text-center"
    >
      <Maskot hal={liste.hata ? 'sasirmis' : son ? 'standart' : 'uyuyor'} boyut={112} dekoratif />
      <p className="m-0 max-w-md text-[16px] font-semibold text-metin">
        Soldan bir sohbet seç ya da yeni bir sohbet başlat.
      </p>
      {liste.yukleniyor ? null : son ? (
        <div className="flex flex-col items-center gap-1.5">
          <Link
            to={`/sohbet/${son.id}`}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] bg-bordo px-4 text-[15px] font-bold text-bordo-uzeri no-underline transition-colors hover:bg-bordo-hover"
          >
            Kaldığın yerden devam et
            <span aria-hidden="true">→</span>
          </Link>
          <span className="text-[13px] text-ikincil">
            En son sohbet · {goreliZaman(son.son_etkinlik)}
          </span>
        </div>
      ) : !liste.hata ? (
        <p className="m-0 max-w-sm text-[14px] text-ikincil">
          Soldaki “Yeni sohbet” düğmesiyle ilk sohbetini başlatabilirsin.
        </p>
      ) : null}
    </section>
  );
}

export default function GenelSohbetlerSayfasi() {
  const navigate = useNavigate();
  const duzen = useSohbetDuzeni();
  // Düzen dışında (tek başına çizildiğinde) liste verisini sayfa kendisi yükler.
  const yerel = useSohbetListesiVerisi(duzen ? null : GENEL_KAPSAM);
  const [sorgu, setSorgu] = useState('');

  if (duzen) {
    // Dar ekranda listeyi düzen kendisi sayfa olarak gösterir; burada ek içerik yok.
    return duzen.yanYana ? <DevamPaneli liste={duzen.liste} /> : null;
  }

  return (
    <div className="mx-auto flex h-[calc(100dvh-7.5rem)] max-w-5xl flex-col md:h-[calc(100dvh-3.5rem)]">
      <SohbetListesi
        baslik="Sohbetler"
        baslikDuzeyi="h1"
        altBaslik={ALT_BASLIK}
        sohbetler={yerel.sohbetler}
        yukleniyor={yerel.yukleniyor}
        hata={yerel.hata}
        onTekrarDene={() => void yerel.yukle()}
        aktifSohbetId={null}
        sorgu={sorgu}
        onSorguDegis={setSorgu}
        onAdGuncellendi={yerel.guncelle}
        onSilindi={yerel.cikar}
        yeniSohbet={{
          onAc: () =>
            void yerel.yeniSohbetAc().then((yeni) => {
              if (yeni) void navigate(`/sohbet/${yeni.id}`);
            }),
          aciliyor: yerel.yeniAciliyor,
          hata: yerel.yeniHata,
        }}
        bosMetin={BOS_METIN}
      />
    </div>
  );
}

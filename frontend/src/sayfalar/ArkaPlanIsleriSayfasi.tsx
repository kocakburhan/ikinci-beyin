import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useInRouterContext } from 'react-router';
import {
  ApiHatasi,
  arkaPlanIsleriniGetir,
  type ArkaPlanIsleriYaniti,
} from '../api';
import { Dugme, Kart } from '../bilesenler';
import { OzetBolumu } from './arkaplan/OzetBolumu';
import { SiradakiIslerBolumu } from './arkaplan/SiradakiIslerBolumu';
import { SurenIslerBolumu } from './arkaplan/SurenIslerBolumu';
import { TamamlananIslerBolumu } from './arkaplan/TamamlananIslerBolumu';

const YENILEME_ARALIGI_MS = 5000;

function AyarlaraDonBaglantisi() {
  const yonlendiriciIcinde = useInRouterContext();
  const sinif =
    'inline-flex min-h-[44px] items-center gap-1.5 self-start rounded-[12px] px-2 -ml-2 text-[14px] font-semibold text-baglanti transition-colors hover:text-baglanti-hover';

  if (yonlendiriciIcinde) {
    return (
      <Link to="/ayarlar" className={sinif}>
        <span aria-hidden="true">←</span>
        <span>Ayarlar</span>
      </Link>
    );
  }

  return (
    <a href="/ayarlar" className={sinif}>
      <span aria-hidden="true">←</span>
      <span>Ayarlar</span>
    </a>
  );
}

export default function ArkaPlanIsleriSayfasi() {
  const [veri, setVeri] = useState<ArkaPlanIsleriYaniti | null>(null);
  const [ilkYukleme, setIlkYukleme] = useState(true);
  const [hata, setHata] = useState<string | null>(null);
  const [yenileniyor, setYenileniyor] = useState(false);
  const denetleyiciRef = useRef<AbortController | null>(null);

  const veriyiGetir = useCallback(async (elleYenile = false) => {
    denetleyiciRef.current?.abort();
    const denetleyici = new AbortController();
    denetleyiciRef.current = denetleyici;

    if (elleYenile) {
      setYenileniyor(true);
    }

    try {
      const yanit = await arkaPlanIsleriniGetir(denetleyici.signal);
      if (!denetleyici.signal.aborted) {
        setVeri(yanit);
        setHata(null);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (!denetleyici.signal.aborted) {
        setHata(
          err instanceof ApiHatasi
            ? err.mesaj
            : 'Arka plan işleri şu an alınamadı.',
        );
      }
    } finally {
      if (!denetleyici.signal.aborted) {
        setIlkYukleme(false);
        setYenileniyor(false);
      }
    }
  }, []);

  useEffect(() => {
    let zamanlayici: number | null = null;

    const zamanlayiciDurdur = () => {
      if (zamanlayici !== null) {
        window.clearInterval(zamanlayici);
        zamanlayici = null;
      }
    };

    const zamanlayiciBaslat = () => {
      zamanlayiciDurdur();
      if (document.visibilityState === 'visible') {
        zamanlayici = window.setInterval(() => {
          void veriyiGetir(false);
        }, YENILEME_ARALIGI_MS);
      }
    };

    const gorunurlukDegisti = () => {
      if (document.visibilityState === 'visible') {
        void veriyiGetir(false);
        zamanlayiciBaslat();
      } else {
        zamanlayiciDurdur();
      }
    };

    void veriyiGetir(false);
    zamanlayiciBaslat();
    document.addEventListener('visibilitychange', gorunurlukDegisti);

    return () => {
      zamanlayiciDurdur();
      document.removeEventListener('visibilitychange', gorunurlukDegisti);
      denetleyiciRef.current?.abort();
    };
  }, [veriyiGetir]);

  return (
    <section
      aria-labelledby="arka-plan-baslik"
      className="mx-auto flex w-full max-w-4xl min-w-0 flex-col gap-5"
    >
      <header className="flex flex-col gap-1">
        <AyarlaraDonBaglantisi />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h1
              id="arka-plan-baslik"
              className="m-0 text-[26px] font-bold tracking-[-0.01em] text-metin md:text-[28px]"
            >
              Arka plan işleri
            </h1>
            <p className="m-0 text-[14px] text-ikincil">
              Kaynak işleme, kart üretimi ve bakım işlerinin canlı durumu
            </p>
          </div>
          {veri ? (
            <Dugme
              tur="sade"
              onClick={() => void veriyiGetir(true)}
              disabled={yenileniyor}
            >
              {yenileniyor ? 'Yenileniyor…' : 'Yenile'}
            </Dugme>
          ) : null}
        </div>
      </header>

      {hata && veri ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-hata/35 bg-hata-zemin px-4 py-3 text-[14px] font-medium text-hata"
        >
          <span>{hata}</span>
          <Dugme tur="sade" onClick={() => void veriyiGetir(true)}>
            Yeniden dene
          </Dugme>
        </div>
      ) : null}

      {ilkYukleme && !veri ? (
        <Kart className="py-8 text-center">
          <p role="status" className="m-0 text-[15px] text-ikincil">
            Arka plan işleri yükleniyor…
          </p>
        </Kart>
      ) : null}

      {!ilkYukleme && hata && !veri ? (
        <Kart className="flex flex-col items-center gap-3 py-8 text-center">
          <p role="alert" className="m-0 text-[15px] font-medium text-hata">
            {hata}
          </p>
          <Dugme tur="birincil" onClick={() => void veriyiGetir(true)}>
            Yeniden dene
          </Dugme>
        </Kart>
      ) : null}

      {veri ? (
        <>
          <OzetBolumu arkaPlan={veri.arka_plan} sayilar={veri.sayilar} />

          <SurenIslerBolumu
            isler={veri.suren}
            simdi={veri.simdi}
            varsayilanArkaPlan={veri.arka_plan}
          />

          <SiradakiIslerBolumu
            isler={veri.siradaki}
            toplamSayi={veri.sayilar.siradaki}
            simdi={veri.simdi}
            varsayilanArkaPlan={veri.arka_plan}
          />

          <TamamlananIslerBolumu
            isler={veri.biten}
            simdi={veri.simdi}
            varsayilanArkaPlan={veri.arka_plan}
          />
        </>
      ) : null}
    </section>
  );
}

import { Maskot } from '../bilesenler';
import { CevrimdisiSeridi } from '../cevrimdisi/CevrimdisiSeridi';
import { useOturum } from '../oturum';
import { GELEN_DEGISTI_OLAYI, gelenKutusunuGetir } from '../sayfalar/gelen/api';
import {
  EKSIK_BILGI_DEGISTI_OLAYI,
  eksikBilgileriGetir,
} from '../sayfalar/ana/eksikBilgilerApi';
import { OdakBandi } from './OdakBandi';
import { UygulamaIciBildirim } from './UygulamaIciBildirim';
import { YuklemeGostergesi } from './YuklemeGostergesi';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import {
  AnaSayfaIkonu,
  AnsiklopediIkonu,
  AyarlarIkonu,
  DahaFazlaIkonu,
  GelenIkonu,
  KutuphaneIkonu,
  ProjelerIkonu,
  SohbetlerIkonu,
  SitemIkonu,
  TakvimIkonu,
  TekrarIkonu,
  ZamanIkonu,
} from './ikonlar';

interface MenuOgesi {
  yol: string;
  etiket: string;
  ikon: () => ReactNode;
  tamEslesme?: boolean;
}

const SOL_MENU_OGELERI: MenuOgesi[] = [
  { yol: '/', etiket: 'Ana sayfa', ikon: AnaSayfaIkonu, tamEslesme: true },
  { yol: '/projeler', etiket: 'Projeler', ikon: ProjelerIkonu },
  { yol: '/takvim', etiket: 'Takvim', ikon: TakvimIkonu },
  { yol: '/sohbetler', etiket: 'Sohbetler', ikon: SohbetlerIkonu },
  { yol: '/kutuphane', etiket: 'Kütüphane', ikon: KutuphaneIkonu },
  { yol: '/ansiklopedi', etiket: 'Ansiklopedi', ikon: AnsiklopediIkonu },
  { yol: '/atlas', etiket: 'Atlas', ikon: ZamanIkonu },
  { yol: '/tekrar', etiket: 'Tekrar', ikon: TekrarIkonu },
  { yol: '/gelen', etiket: 'Gelen', ikon: GelenIkonu },
  { yol: '/sitem', etiket: 'Sitem', ikon: SitemIkonu },
];

const ALT_CUBUK_OGELERI: MenuOgesi[] = [
  { yol: '/', etiket: 'Ana sayfa', ikon: AnaSayfaIkonu, tamEslesme: true },
  { yol: '/projeler', etiket: 'Projeler', ikon: ProjelerIkonu },
  { yol: '/takvim', etiket: 'Takvim', ikon: TakvimIkonu },
  { yol: '/ansiklopedi', etiket: 'Ansiklopedi', ikon: AnsiklopediIkonu },
];

const DAHA_FAZLA_OGELERI: MenuOgesi[] = [
  { yol: '/gelen', etiket: 'Gelen', ikon: GelenIkonu },
  { yol: '/sohbetler', etiket: 'Sohbetler', ikon: SohbetlerIkonu },
  { yol: '/kutuphane', etiket: 'Kütüphane', ikon: KutuphaneIkonu },
  { yol: '/atlas', etiket: 'Atlas', ikon: ZamanIkonu },
  { yol: '/tekrar', etiket: 'Tekrar', ikon: TekrarIkonu },
  { yol: '/sitem', etiket: 'Sitem', ikon: SitemIkonu },
  { yol: '/ayarlar', etiket: 'Ayarlar', ikon: AyarlarIkonu },
];

/**
 * Geniş ekranda (tablet/masaüstü) sol menüyü, dar ekranda (< 768 px) alt sekme
 * çubuğunu gösteren ana uygulama kabuğu.
 */
export function UygulamaKabugu() {
  const [dahaFazlaAcik, setDahaFazlaAcik] = useState(false);
  const konum = useLocation();
  const { durum: oturumDurumu } = useOturum();
  const oturumAcik = oturumDurumu === 'acik';
  const [gelenAdedi, setGelenAdedi] = useState(0);

  // Gelen kutusunda bekleyen sayısı; sayfa değişince yenilenir, hata olursa rozet çıkmaz.
  const [gelenYenileme, setGelenYenileme] = useState(0);
  useEffect(() => {
    const yenile = () => setGelenYenileme((n) => n + 1);
    const gorunurOldu = () => {
      if (!document.hidden) yenile();
    };
    window.addEventListener(GELEN_DEGISTI_OLAYI, yenile);
    document.addEventListener('visibilitychange', gorunurOldu);
    return () => {
      window.removeEventListener(GELEN_DEGISTI_OLAYI, yenile);
      document.removeEventListener('visibilitychange', gorunurOldu);
    };
  }, []);

  useEffect(() => {
    if (!oturumAcik) return undefined;
    const denetleyici = new AbortController();
    gelenKutusunuGetir('bekliyor', denetleyici.signal)
      .then((liste) => {
        if (!denetleyici.signal.aborted) setGelenAdedi(liste.length);
      })
      .catch(() => {
        if (!denetleyici.signal.aborted) setGelenAdedi(0);
      });
    return () => denetleyici.abort();
  }, [konum.pathname, oturumAcik, gelenYenileme]);

  const [onemliBilgiSayisi, setOnemliBilgiSayisi] = useState(0);
  const [bilgiYenileme, setBilgiYenileme] = useState(0);
  useEffect(() => {
    const yenile = () => setBilgiYenileme((n) => n + 1);
    const gorunurOldu = () => {
      if (!document.hidden) yenile();
    };
    window.addEventListener(EKSIK_BILGI_DEGISTI_OLAYI, yenile);
    document.addEventListener('visibilitychange', gorunurOldu);
    return () => {
      window.removeEventListener(EKSIK_BILGI_DEGISTI_OLAYI, yenile);
      document.removeEventListener('visibilitychange', gorunurOldu);
    };
  }, []);

  // Önem 1 eksik bilgiler ana sayfa rozetinde; sayfa değişince ve bilgi değişince yenilenir.
  useEffect(() => {
    if (!oturumAcik) return undefined;
    const denetleyici = new AbortController();
    eksikBilgileriGetir(denetleyici.signal)
      .then((veri) => {
        if (!denetleyici.signal.aborted && veri && Array.isArray(veri.ogeler)) {
          setOnemliBilgiSayisi(veri.ogeler.filter((oge) => oge.onem === 1).length);
        }
      })
      .catch(() => {
        if (!denetleyici.signal.aborted) setOnemliBilgiSayisi(0);
      });
    return () => denetleyici.abort();
  }, [konum.pathname, oturumAcik, bilgiYenileme]);

  const dahaFazlaAktif = DAHA_FAZLA_OGELERI.some(
    (oge) => konum.pathname === oge.yol || konum.pathname.startsWith(`${oge.yol}/`),
  );

  return (
    <div className="flex min-h-dvh flex-col bg-zemin text-metin md:flex-row">
      {/* Sol menü (tablet ve masaüstü >= 768 px) */}
      <nav
        aria-label="Ana menü"
        className="hidden w-[88px] shrink-0 flex-col items-center gap-1.5 border-r border-cizgi bg-yuzey py-5 md:flex"
      >
        <Maskot boyut={48} bicim="yuz" dekoratif className="mb-3.5" />

        {SOL_MENU_OGELERI.map((oge) => (
          <NavLink
            key={oge.yol}
            to={oge.yol}
            end={oge.tamEslesme}
            className={({ isActive }) =>
              `flex min-h-[44px] w-[72px] flex-col items-center justify-center gap-1 rounded-[12px] py-2.5 text-[12px] transition-colors ${
                isActive
                  ? 'bg-toz-pembe font-semibold text-toz-pembe-metin'
                  : 'font-medium text-ikincil hover:text-metin'
              }`
            }
          >
            <span className="relative inline-flex">
              {oge.ikon()}
              {oge.yol === '/' && onemliBilgiSayisi > 0 ? (
                <span
                  data-testid="sol-ana-sayfa-rozeti"
                  aria-label={`${onemliBilgiSayisi} önemli bilgi bekliyor`}
                  className="absolute -right-2.5 -top-1.5 inline-flex min-w-[18px] items-center justify-center rounded-full bg-bordo px-1 text-[11px] font-bold leading-[18px] text-bordo-uzeri"
                >
                  {onemliBilgiSayisi > 99 ? '99+' : onemliBilgiSayisi}
                </span>
              ) : null}
              {oge.yol === '/gelen' && gelenAdedi > 0 ? (
                <span
                  data-testid="sol-gelen-rozeti"
                  aria-label={`${gelenAdedi} bekleyen`}
                  className="absolute -right-2.5 -top-1.5 inline-flex min-w-[18px] items-center justify-center rounded-full bg-bordo px-1 text-[11px] font-bold leading-[18px] text-bordo-uzeri"
                >
                  {gelenAdedi > 99 ? '99+' : gelenAdedi}
                </span>
              ) : null}
            </span>
            <span>{oge.etiket}</span>
          </NavLink>
        ))}

        {/* Ayarlar, menünün sonunda Sitem'in hemen altında durur (en alta itilmez). */}
        <NavLink
          to="/ayarlar"
          aria-label="Ayarlar"
          className={({ isActive }) =>
            `flex h-11 w-11 items-center justify-center rounded-[12px] transition-colors ${
              isActive
                ? 'bg-toz-pembe text-toz-pembe-metin'
                : 'text-ikincil hover:text-metin'
            }`
          }
        >
          <AyarlarIkonu />
        </NavLink>
      </nav>

      {/* Ana içerik alanı */}
      <main className="min-w-0 flex-1 px-4 py-6 pb-24 md:px-9 md:py-7 md:pb-7">
        <CevrimdisiSeridi />
        <UygulamaIciBildirim />
        {oturumAcik ? <OdakBandi /> : null}
        {oturumAcik ? <YuklemeGostergesi /> : null}
        <Suspense
          fallback={
            <div role="status" aria-live="polite" className="py-8 text-[15px] text-ikincil">
              Yükleniyor…
            </div>
          }
        >
          <Outlet />
        </Suspense>
      </main>

      {/* Dar ekran (< 768 px) için "Daha fazla" açılır menüsü */}
      {dahaFazlaAcik ? (
        <div
          id="daha-fazla-menusu"
          role="region"
          aria-label="Diğer sayfalar"
          className="fixed inset-x-3 bottom-[76px] z-30 rounded-[18px] border border-cizgi bg-yuzey p-2 shadow-lg md:hidden"
        >
          <div className="grid grid-cols-2 gap-1.5">
            {DAHA_FAZLA_OGELERI.map((oge) => (
              <NavLink
                key={oge.yol}
                to={oge.yol}
                onClick={() => setDahaFazlaAcik(false)}
                className={({ isActive }) =>
                  `flex min-h-[44px] items-center gap-2.5 rounded-[12px] px-3 py-2 text-[14px] transition-colors ${
                    isActive
                      ? 'bg-toz-pembe font-semibold text-toz-pembe-metin'
                      : 'font-medium text-ikincil hover:text-metin'
                  }`
                }
              >
                {oge.ikon()}
                <span>{oge.etiket}</span>
                {oge.yol === '/gelen' && gelenAdedi > 0 ? (
                  <span
                    data-testid="gelen-rozeti"
                    aria-label={`${gelenAdedi} bekleyen`}
                    className="ml-auto inline-flex min-w-[20px] items-center justify-center rounded-full bg-bordo px-1.5 text-[11px] font-bold leading-5 text-bordo-uzeri"
                  >
                    {gelenAdedi}
                  </span>
                ) : null}
              </NavLink>
            ))}
          </div>
        </div>
      ) : null}

      {/* Alt sekme çubuğu (dar ekran < 768 px) */}
      <nav
        aria-label="Alt menü"
        className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-around border-t border-cizgi bg-yuzey px-1 py-1.5 md:hidden"
      >
        {ALT_CUBUK_OGELERI.map((oge) => (
          <NavLink
            key={oge.yol}
            to={oge.yol}
            end={oge.tamEslesme}
            onClick={() => setDahaFazlaAcik(false)}
            className={({ isActive }) =>
              `flex min-h-[48px] min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-[12px] px-2 py-1 text-[11px] transition-colors ${
                isActive
                  ? 'bg-toz-pembe font-semibold text-toz-pembe-metin'
                  : 'font-medium text-ikincil hover:text-metin'
              }`
            }
          >
            <span className="relative inline-flex">
              {oge.ikon()}
              {oge.yol === '/' && onemliBilgiSayisi > 0 ? (
                <span
                  data-testid="alt-ana-sayfa-rozeti"
                  aria-label={`${onemliBilgiSayisi} önemli bilgi bekliyor`}
                  className="absolute -right-2 -top-1.5 inline-flex min-w-[16px] items-center justify-center rounded-full bg-bordo px-1 text-[10px] font-bold leading-4 text-bordo-uzeri"
                >
                  {onemliBilgiSayisi}
                </span>
              ) : null}
            </span>
            <span>{oge.etiket}</span>
          </NavLink>
        ))}

        <button
          type="button"
          aria-expanded={dahaFazlaAcik}
          aria-controls="daha-fazla-menusu"
          aria-label={gelenAdedi > 0 ? `Daha fazla, ${gelenAdedi} bekleyen` : undefined}
          onClick={() => setDahaFazlaAcik((onceki) => !onceki)}
          className={`flex min-h-[48px] min-w-[56px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[12px] px-2 py-1 text-[11px] transition-colors ${
            dahaFazlaAcik || dahaFazlaAktif
              ? 'bg-toz-pembe font-semibold text-toz-pembe-metin'
              : 'font-medium text-ikincil hover:text-metin'
          }`}
        >
          <span className="relative inline-flex">
            <DahaFazlaIkonu />
            {gelenAdedi > 0 ? (
              <span
                data-testid="daha-fazla-rozeti"
                aria-hidden="true"
                className="absolute -right-2 -top-1.5 inline-flex min-w-[16px] items-center justify-center rounded-full bg-bordo px-1 text-[10px] font-bold leading-4 text-bordo-uzeri"
              >
                {gelenAdedi}
              </span>
            ) : null}
          </span>
          <span>Daha fazla</span>
        </button>
      </nav>
    </div>
  );
}

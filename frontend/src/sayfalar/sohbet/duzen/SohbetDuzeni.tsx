import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Outlet, useMatch, useNavigate } from 'react-router';
import type { Sohbet } from '../../../api';
import { YeniSohbetDiyalogu } from '../../projeler/YeniSohbetDiyalogu';
import { SohbetListesi } from '../liste/SohbetListesi';
import {
  SohbetDuzeniBaglami,
  type ListeKapsami,
  type SohbetDuzeniDegeri,
} from './SohbetDuzeniBaglami';
import { useMedya, YAN_YANA_SORGUSU } from './useMedya';
import { usePanelGecmisi } from './usePanelGecmisi';
import { useSohbetListesiVerisi } from './useSohbetListesiVerisi';
import './sohbetDuzeni.css';

const GENEL_ALT_BASLIK = 'Proje açmadan, bütün projelerini bilen beyinle konuş.';

function ayniKapsam(a: ListeKapsami | null, b: ListeKapsami | null): boolean {
  if (!a || !b) return a === b;
  if (a.tur === 'genel' || b.tur === 'genel') return a.tur === b.tur;
  return a.projeId === b.projeId && a.projeAdi === b.projeAdi;
}

/**
 * `/sohbetler` ve `/sohbet/:id` için ortak düzen. Tek bir liste örneği hep bağlı kalır:
 * geniş ekranda sohbetin solunda kapanabilir sütun, dar ekranda `/sohbetler` sayfasının kendisi,
 * sohbet ekranında ise geri tuşuyla kapanan geçici panel. Böylece arama sorgusu ve kaydırma
 * konumu sohbetler arasında gidip gelirken korunur.
 */
export default function SohbetDuzeni() {
  const navigate = useNavigate();
  const yanYana = useMedya(YAN_YANA_SORGUSU);
  const listeSayfasi = useMatch('/sohbetler') !== null;
  const sohbetEslesmesi = useMatch('/sohbet/:id');
  const aktifSohbetId = sohbetEslesmesi ? Number(sohbetEslesmesi.params.id) : null;

  const [kapsam, setKapsam] = useState<ListeKapsami | null>(listeSayfasi ? { tur: 'genel' } : null);
  const liste = useSohbetListesiVerisi(kapsam);
  const [sorgu, setSorgu] = useState('');
  const [sutunGizli, setSutunGizli] = useState(false);
  const [projeYeniAcik, setProjeYeniAcik] = useState(false);
  const cekmece = usePanelGecmisi('sohbet-listesi');

  const kapsamBildir = useCallback((yeni: ListeKapsami) => {
    setKapsam((onceki) => (ayniKapsam(onceki, yeni) ? onceki : yeni));
  }, []);

  useEffect(() => {
    if (listeSayfasi) kapsamBildir({ tur: 'genel' });
  }, [listeSayfasi, kapsamBildir]);

  const kip: 'sutun' | 'sayfa' | 'cekmece' = yanYana
    ? listeSayfasi || !sutunGizli
      ? 'sutun'
      : 'cekmece'
    : listeSayfasi
      ? 'sayfa'
      : 'cekmece';
  const cekmeceAcik = kip === 'cekmece' && cekmece.acik;
  const listeGorunur = kip !== 'cekmece' || cekmeceAcik;

  const listeyiDegistir = useCallback(() => {
    if (yanYana && !listeSayfasi) {
      // Geniş ekranda sütun gizlenir/gösterilir; gizliyken çekmece hiç açılmaz.
      setSutunGizli((g) => !g);
      return;
    }
    if (cekmece.acik) cekmece.kapat();
    else cekmece.ac();
  }, [cekmece, listeSayfasi, yanYana]);

  // Çekmece açılınca odağı içine al, kapanınca açan düğmeye geri ver.
  const asideRef = useRef<HTMLElement | null>(null);
  const oncekiOdakRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!cekmeceAcik) return;
    oncekiOdakRef.current = document.activeElement as HTMLElement | null;
    asideRef.current?.focus();
    return () => {
      oncekiOdakRef.current?.focus?.();
    };
  }, [cekmeceAcik]);

  const sohbetGuncellendi = useCallback((s: Sohbet) => liste.guncelle(s), [liste]);

  const geriHedefi =
    kapsam?.tur === 'proje' ? `/projeler/${encodeURIComponent(kapsam.projeId)}` : '/sohbetler';

  const deger = useMemo<SohbetDuzeniDegeri>(
    () => ({
      yanYana,
      listeGorunur,
      listeyiDegistir,
      kapsamBildir,
      sohbetGuncellendi,
      listeyiYenile: liste.sessizYenile,
      liste,
    }),
    [yanYana, listeGorunur, listeyiDegistir, kapsamBildir, sohbetGuncellendi, liste],
  );

  async function yeniSohbet() {
    if (kapsam?.tur === 'proje') {
      setProjeYeniAcik(true);
      return;
    }
    const yeni = await liste.yeniSohbetAc();
    if (yeni) void navigate(`/sohbet/${yeni.id}`);
  }

  const baslik =
    kapsam?.tur === 'proje' ? (kapsam.projeAdi ?? 'Proje sohbetleri') : 'Sohbetler';
  const altBaslik =
    kapsam?.tur === 'proje' ? (
      <Link to={geriHedefi} className="text-[13px] font-semibold text-baglanti">
        Proje sayfasına git
      </Link>
    ) : (
      GENEL_ALT_BASLIK
    );

  const kapatDugmesi =
    kip === 'cekmece' ? (
      <button
        type="button"
        onClick={cekmece.kapat}
        aria-label="Sohbet listesini kapat"
        className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[12px] text-ikincil transition-colors hover:bg-zemin hover:text-metin"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    ) : null;

  const asideSinifi =
    kip === 'sutun'
      ? 'flex h-full w-[300px] shrink-0 flex-col overflow-hidden rounded-[18px] border border-cizgi bg-yuzey p-3 xl:w-[320px]'
      : kip === 'sayfa'
        ? 'mx-auto flex h-[calc(100dvh-7.5rem)] w-full max-w-5xl flex-col overflow-hidden rounded-[18px] border border-cizgi bg-yuzey p-3 md:h-[calc(100dvh-3.5rem)] md:p-4'
        : `fixed inset-y-0 left-0 z-40 flex w-[min(360px,88vw)] flex-col overflow-hidden border-r border-cizgi bg-yuzey p-3 pt-[max(0.75rem,env(safe-area-inset-top))] shadow-xl outline-none transition-transform duration-200 motion-reduce:transition-none ${
            cekmeceAcik ? 'translate-x-0' : 'invisible -translate-x-full'
          }`;

  return (
    <SohbetDuzeniBaglami.Provider value={deger}>
      <div
        className={
          kip === 'sutun'
            ? 'flex h-[calc(100dvh-3.5rem)] min-h-0 gap-4'
            : 'flex min-h-0 flex-col'
        }
      >
        {cekmeceAcik ? (
          <div
            aria-hidden="true"
            onClick={cekmece.kapat}
            className="fixed inset-0 z-[39] bg-black/40"
          />
        ) : null}
        <aside
          ref={asideRef}
          aria-label="Sohbet listesi"
          role={kip === 'cekmece' ? 'dialog' : undefined}
          aria-modal={cekmeceAcik ? true : undefined}
          inert={kip === 'cekmece' && !cekmeceAcik ? true : undefined}
          tabIndex={kip === 'cekmece' ? -1 : undefined}
          onKeyDown={(e) => {
            if (cekmeceAcik && e.key === 'Escape') {
              e.stopPropagation();
              cekmece.kapat();
            }
          }}
          className={asideSinifi}
        >
          <SohbetListesi
            baslik={baslik}
            altBaslik={altBaslik}
            sohbetler={liste.sohbetler}
            yukleniyor={liste.yukleniyor || kapsam === null}
            hata={liste.hata}
            onTekrarDene={() => void liste.yukle()}
            aktifSohbetId={aktifSohbetId}
            sorgu={sorgu}
            onSorguDegis={setSorgu}
            onAdGuncellendi={liste.guncelle}
            onSilindi={(id) => {
              liste.cikar(id);
              if (id === aktifSohbetId) void navigate(geriHedefi, { replace: true });
            }}
            yeniSohbet={{
              onAc: () => void yeniSohbet(),
              aciliyor: liste.yeniAciliyor,
              hata: liste.yeniHata,
              devreDisi: kapsam === null,
            }}
            bosMetin={
              kapsam?.tur === 'proje'
                ? 'Bu projede henüz sohbet yok.'
                : 'Henüz genel sohbet yok. Proje açmadan, bütün projelerini bilen beyinle konuş.'
            }
            ustEk={kapatDugmesi}
            baslikDuzeyi={listeSayfasi ? 'h1' : 'h2'}
          />
        </aside>
        <div className={kip === 'sayfa' ? 'hidden' : 'min-h-0 min-w-0 flex-1'}>
          <Suspense
            fallback={
              <p role="status" aria-live="polite" className="m-0 py-6 text-[15px] text-ikincil">
                Yükleniyor…
              </p>
            }
          >
            <Outlet />
          </Suspense>
        </div>
      </div>
      {projeYeniAcik && kapsam?.tur === 'proje' ? (
        <YeniSohbetDiyalogu projeId={kapsam.projeId} onKapat={() => setProjeYeniAcik(false)} />
      ) : null}
    </SohbetDuzeniBaglami.Provider>
  );
}

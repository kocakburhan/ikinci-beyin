import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { ApiHatasi } from '../api/istemci';
import { Cip, Dugme, Kart, Maskot } from '../bilesenler';
import { MarkdownGoster, type AtifBilgisi, type KendiniTestCevabi } from '../okuyucu';
import {
  SohbeteSorDiyalogu,
  type SohbetteSorIstegi,
} from '../sohbeteTasi/SohbeteSorDiyalogu';
import { useKayitlar } from './useKayitlar';
import { AnsiklopediYanPanel } from './ansiklopedi/AnsiklopediYanPanel';
import { wikiSayfaGetir, wikiVarSorgula } from './ansiklopedi/api';
import { kendiniTestGonder } from './ansiklopedi/kendiniTest';
import type { WikiSayfaDetayi } from './ansiklopedi/tipler';
import {
  WIKI_TIP_HARITASI,
  atifAdresiniOlustur,
  atifEtiketiOlustur,
  durumBilgisi,
  govdedenWikiIdleriniCikar,
  guncellemeTarihiBicimle,
  kullaniciDostuHataMesaji,
  wikiAdresindenYola,
  wikiYolundanAdrese,
} from './ansiklopedi/yardimcilar';

export default function AnsiklopediDetaySayfasi() {
  const { tur, sayfa: sayfaSlug } = useParams<{ tur: string; sayfa: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { kayitlar, degistir: kayitDegistir } = useKayitlar('wiki');

  const yol = useMemo(() => wikiAdresindenYola(tur, sayfaSlug), [tur, sayfaSlug]);

  const [sayfa, setSayfa] = useState<WikiSayfaDetayi | null>(null);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [bulunamadi, setBulunamadi] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [yenileSayaci, setYenileSayaci] = useState(0);

  const [varHaritasi, setVarHaritasi] = useState<Record<string, string | null>>({});
  const [uyariMesaji, setUyariMesaji] = useState<string | null>(null);
  const [sohbetIstegi, setSohbetIstegi] = useState<SohbetteSorIstegi | null>(null);
  const [govdeSecimi, setGovdeSecimi] = useState<{
    metin: string;
    sol: number;
    ust: number;
  } | null>(null);
  const govdeRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setUyariMesaji(null);

    if (!yol) {
      setSayfa(null);
      setBulunamadi(true);
      setHata(null);
      setYukleniyor(false);
      return;
    }

    const denetleyici = new AbortController();
    setYukleniyor(true);
    setBulunamadi(false);
    setHata(null);
    setVarHaritasi({});

    wikiSayfaGetir(yol, denetleyici.signal)
      .then(async (veri) => {
        const baslangic: Record<string, string | null> = {};
        for (const bag of veri.baglantilar) {
          baslangic[bag.id] = bag.yol;
        }

        const hedefler = govdedenWikiIdleriniCikar(veri.govde);
        let sonHarita = baslangic;
        if (hedefler.length > 0) {
          try {
            const sonuc = await wikiVarSorgula(hedefler, denetleyici.signal);
            sonHarita = { ...baslangic, ...sonuc };
          } catch (varHatasi: unknown) {
            if (varHatasi instanceof DOMException && varHatasi.name === 'AbortError') {
              return;
            }
            // Doğrulama isteği başarısız olursa mevcut bağlantı listesi korunur.
          }
        }

        if (denetleyici.signal.aborted) return;
        setVarHaritasi(sonHarita);
        setSayfa(veri);
        setYukleniyor(false);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (err instanceof ApiHatasi && (err.durum === 404 || err.durum === 400)) {
          setSayfa(null);
          setBulunamadi(true);
          setYukleniyor(false);
          return;
        }
        const mesaj =
          err instanceof ApiHatasi
            ? kullaniciDostuHataMesaji(err.mesaj, 'Ansiklopedi sayfası yüklenemedi.')
            : 'Ansiklopedi sayfası yüklenemedi.';
        setSayfa(null);
        setHata(mesaj);
        setYukleniyor(false);
      });

    return () => {
      denetleyici.abort();
    };
  }, [yol, yenileSayaci]);

  const sayfaVarMi = useCallback(
    (id: string) => {
      if (id in varHaritasi) {
        return varHaritasi[id] !== null;
      }
      return sayfa?.baglantilar.some((b) => b.id === id) ?? true;
    },
    [varHaritasi, sayfa],
  );

  const atifEtiketi = useCallback(
    (citekey: string) => atifEtiketiOlustur(sayfa?.kaynaklar ?? [], citekey),
    [sayfa],
  );

  const onWikiBaglanti = useCallback(
    (id: string) => {
      const hedefYol =
        varHaritasi[id] ?? sayfa?.baglantilar.find((b) => b.id === id)?.yol ?? null;
      if (!hedefYol) {
        setUyariMesaji('Bu bağlantı için henüz ansiklopedi sayfası oluşturulmadı.');
        return;
      }
      const adres = wikiYolundanAdrese(hedefYol);
      if (adres) {
        setUyariMesaji(null);
        navigate(adres);
      }
    },
    [varHaritasi, sayfa, navigate],
  );

  const onAtif = useCallback(
    (atif: AtifBilgisi) => {
      navigate(atifAdresiniOlustur(atif));
    },
    [navigate],
  );

  const maddeId = sayfa?.id;
  const testCevaplandi = useCallback(
    (cevap: KendiniTestCevabi) => {
      if (maddeId) void kendiniTestGonder(maddeId, cevap);
    },
    [maddeId],
  );

  // Madde gövdesindeki seçim için yüzen "Sohbette sor" düğmesi.
  const govdeSeciminiOlc = useCallback(() => {
    const kok = govdeRef.current;
    if (!kok) {
      setGovdeSecimi(null);
      return;
    }
    const secim = window.getSelection();
    if (!secim || secim.isCollapsed || secim.rangeCount === 0) {
      setGovdeSecimi(null);
      return;
    }
    const metin = secim.toString().trim();
    if (!metin) {
      setGovdeSecimi(null);
      return;
    }
    const range = secim.getRangeAt(0);
    const baslangicEl =
      range.startContainer instanceof Element
        ? range.startContainer
        : range.startContainer.parentElement;
    const bitisEl =
      range.endContainer instanceof Element
        ? range.endContainer
        : range.endContainer.parentElement;
    if (!baslangicEl || !bitisEl || !kok.contains(baslangicEl) || !kok.contains(bitisEl)) {
      setGovdeSecimi(null);
      return;
    }
    const dikdortgen =
      typeof range.getBoundingClientRect === 'function' ? range.getBoundingClientRect() : null;
    const olculebilir = dikdortgen && (dikdortgen.width > 0 || dikdortgen.height > 0);
    setGovdeSecimi({
      metin,
      sol: olculebilir ? dikdortgen.left + dikdortgen.width / 2 : 240,
      ust: olculebilir ? dikdortgen.bottom + 10 : 160,
    });
  }, []);

  useEffect(() => {
    let zamanlayici: number | undefined;
    const gecikmeliOlc = () => {
      if (zamanlayici !== undefined) window.clearTimeout(zamanlayici);
      zamanlayici = window.setTimeout(govdeSeciminiOlc, 80);
    };
    const hemenOlc = () => {
      if (zamanlayici !== undefined) window.clearTimeout(zamanlayici);
      govdeSeciminiOlc();
    };
    document.addEventListener('selectionchange', gecikmeliOlc);
    document.addEventListener('mouseup', hemenOlc);
    document.addEventListener('touchend', gecikmeliOlc);
    return () => {
      if (zamanlayici !== undefined) window.clearTimeout(zamanlayici);
      document.removeEventListener('selectionchange', gecikmeliOlc);
      document.removeEventListener('mouseup', hemenOlc);
      document.removeEventListener('touchend', gecikmeliOlc);
    };
  }, [govdeSeciminiOlc]);

  const secimiSohbeteSor = useCallback(() => {
    if (!govdeSecimi || !sayfa) return;
    const istek: SohbetteSorIstegi = {
      metin: govdeSecimi.metin,
      etiket: `Ansiklopedi: ${sayfa.baslik}`,
    };
    setGovdeSecimi(null);
    window.getSelection()?.removeAllRanges();
    setSohbetIstegi(istek);
  }, [govdeSecimi, sayfa]);

  const maddeyiSohbeteSor = useCallback(() => {
    if (!sayfa) return;
    const ozet = sayfa.ozet?.trim();
    setSohbetIstegi({
      metin: ozet ? `${sayfa.baslik}\n\n${ozet}` : sayfa.govde.slice(0, 1500),
      etiket: `Ansiklopedi: ${sayfa.baslik}`,
    });
  }, [sayfa]);

  const geriDon = useCallback(() => {
    if (location.key !== 'default') {
      navigate(-1);
    } else {
      navigate('/ansiklopedi');
    }
  }, [location.key, navigate]);

  if (yukleniyor) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8"
      >
        <div className="h-5 w-44 animate-pulse rounded bg-cizgi" />
        <div className="h-10 w-72 animate-pulse rounded bg-cizgi" />
        <div className="h-64 w-full animate-pulse rounded-[18px] border border-cizgi bg-yuzey" />
        <span className="sr-only">Ansiklopedi sayfası yükleniyor…</span>
      </div>
    );
  }

  if (bulunamadi) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-10 sm:px-6">
        <Kart className="flex flex-col items-center gap-3 py-10 text-center">
          <Maskot hal="sasirmis" boyut={112} dekoratif />
          <h1 className="m-0 font-okuma text-[26px] font-semibold text-metin">
            Sayfa bulunamadı
          </h1>
          <p className="m-0 max-w-md text-[15px] leading-relaxed text-ikincil">
            Aradığınız ansiklopedi sayfası henüz oluşturulmamış veya taşınmış olabilir.
          </p>
          <Link
            to="/ansiklopedi"
            className="mt-1 inline-flex min-h-[44px] items-center justify-center rounded-[14px] bg-bordo px-5 text-[15px] font-semibold text-bordo-uzeri hover:bg-bordo-hover hover:text-bordo-uzeri"
          >
            Ansiklopediye dön
          </Link>
        </Kart>
      </div>
    );
  }

  if (hata || !sayfa) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-10 sm:px-6">
        <Kart className="flex flex-col items-center gap-3 border-hata/30 bg-hata-zemin py-8 text-center text-hata">
          <Maskot hal="sasirmis" boyut={112} dekoratif />
          <p role="alert" className="m-0 text-[15px] font-semibold">
            {hata ?? 'Ansiklopedi sayfası yüklenemedi.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2.5">
            <Dugme tur="sade" onClick={() => setYenileSayaci((s) => s + 1)}>
              Tekrar dene
            </Dugme>
            <Link
              to="/ansiklopedi"
              className="inline-flex min-h-[44px] items-center justify-center rounded-[14px] border border-cizgi bg-yuzey px-5 text-[15px] font-semibold text-metin hover:border-baglanti"
            >
              Ansiklopediye dön
            </Link>
          </div>
        </Kart>
      </div>
    );
  }

  const tipBilgisi = WIKI_TIP_HARITASI[sayfa.tip];
  const durum = durumBilgisi(sayfa.durum);
  const guncelleme = guncellemeTarihiBicimle(sayfa.guncellendi);
  const kayitli = kayitlar.has(sayfa.id);

  const pencereGenislik = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const govdeSecimSol = govdeSecimi
    ? Math.min(Math.max(govdeSecimi.sol, 76), Math.max(76, pencereGenislik - 76))
    : 0;

  return (
    <div className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-5 px-4 py-5 sm:px-6 md:flex-row md:items-start md:gap-5 lg:gap-7 lg:px-8">
      <article className="flex min-w-0 flex-1 flex-col gap-4">
        {/* Ekmek kırıntısı */}
        <nav
          aria-label="Konum"
          className="flex flex-wrap items-center gap-1.5 text-[13.5px] text-ikincil"
        >
          <button
            type="button"
            onClick={geriDon}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-[10px] border-none bg-transparent px-1.5 font-semibold text-baglanti transition-colors hover:bg-yuzey hover:text-baglanti-hover"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-4 w-4 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M20 12H4l7-7m-7 7 7 7" />
            </svg>
            Geri
          </button>
          <span aria-hidden="true">·</span>
          <Link
            to="/ansiklopedi"
            className="inline-flex min-h-[44px] items-center px-1 font-semibold"
          >
            Ansiklopedi
          </Link>
          <span aria-hidden="true">›</span>
          <Link
            to={`/ansiklopedi?gorunum=kart&tip=${encodeURIComponent(sayfa.tip)}`}
            className="inline-flex min-h-[44px] items-center px-1 font-semibold"
          >
            {tipBilgisi.cogul}
          </Link>
          <span aria-hidden="true">›</span>
          <span className="min-w-0 truncate text-metin">{sayfa.baslik}</span>
        </nav>

        {/* Başlık ve üst bilgiler */}
        <header className="flex flex-col gap-2.5">
          <div className="flex items-start justify-between gap-3">
            <h1 className="m-0 min-w-0 flex-1 break-words font-okuma text-[28px] font-semibold leading-tight text-metin sm:text-[34px]">
              {sayfa.baslik}
            </h1>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={maddeyiSohbeteSor}
                className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[12px] border border-cizgi bg-yuzey px-3.5 text-sm font-bold text-metin transition-colors hover:border-bordo hover:text-bordo"
              >
                Sohbette sor
              </button>
            <button
              type="button"
              onClick={() => kayitDegistir(sayfa.id)}
              aria-pressed={kayitli}
              aria-label={kayitli ? 'Kaydedilenlerden çıkar' : 'Kaydet'}
              title={kayitli ? 'Kaydedilenlerden çıkar' : 'Kaydet'}
              className={`inline-flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-[12px] border transition-colors ${
                kayitli
                  ? 'border-baglanti/40 bg-toz-pembe text-toz-pembe-metin'
                  : 'border-cizgi bg-yuzey text-ikincil hover:border-baglanti hover:text-baglanti'
              }`}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill={kayitli ? 'currentColor' : 'none'}
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M6 3h12q1 0 1 1v17l-7-5-7 5V4q0-1 1-1Z" />
              </svg>
            </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Cip ton={tipBilgisi.cipTonu}>{tipBilgisi.tekil}</Cip>
            {durum ? <Cip ton={durum.ton}>{durum.etiket}</Cip> : null}
            <span className="text-[13px] text-ikincil">
              {[
                guncelleme ? `Son güncelleme ${guncelleme}` : null,
                sayfa.kaynak_sayisi > 0
                  ? `${sayfa.kaynak_sayisi} kaynaktan derlendi`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </div>

          {sayfa.esanlamlar.length > 0 ? (
            <p className="m-0 text-[13.5px] text-ikincil">
              <span className="font-semibold text-metin">Diğer adlar:</span>{' '}
              {sayfa.esanlamlar.join(', ')}
            </p>
          ) : null}

          {sayfa.durum === 'taslak' ? (
            <div
              role="note"
              className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[var(--renk-seftali-kart-cizgi)] bg-[var(--renk-seftali-kart-zemin)] px-4 py-3 text-[14px] font-semibold text-seftali-metin"
            >
              <span>Bu sayfa henüz onaylanmadı.</span>
              <Link
                to="/degisiklikler"
                className="inline-flex min-h-[36px] items-center justify-center rounded-[10px] border border-current px-3 py-1 text-[13px] font-bold text-seftali-metin no-underline transition-opacity hover:opacity-80"
              >
                Değişiklikleri gör
              </Link>
            </div>
          ) : sayfa.durum === 'eskimis' ? (
            <div
              role="note"
              className="rounded-[14px] border border-cizgi bg-yuzey px-4 py-3 text-[14px] font-semibold text-ikincil"
            >
              Bu sayfa eskimiş olarak işaretlendi.
            </div>
          ) : null}

          {uyariMesaji ? (
            <div
              role="status"
              className="flex items-center justify-between gap-3 rounded-[14px] border border-cizgi bg-toz-pembe px-4 py-2.5 text-[13.5px] font-semibold text-toz-pembe-metin"
            >
              <span>{uyariMesaji}</span>
              <button
                type="button"
                onClick={() => setUyariMesaji(null)}
                className="cursor-pointer border-none bg-transparent px-2 py-1 text-[12.5px] font-bold text-toz-pembe-metin"
              >
                Kapat
              </button>
            </div>
          ) : null}
        </header>

        {/* Sayfa gövdesi */}
        <section
          ref={govdeRef}
          className="overflow-hidden rounded-[18px] border border-cizgi bg-yuzey"
        >
          <MarkdownGoster
            metin={sayfa.govde}
            sayfaVarMi={sayfaVarMi}
            atifEtiketi={atifEtiketi}
            onWikiBaglanti={onWikiBaglanti}
            onAtif={onAtif}
            onCevap={testCevaplandi}
            className="px-5 py-6 sm:px-7 sm:py-7"
          />
        </section>

        {govdeSecimi ? (
          <button
            type="button"
            onClick={secimiSohbeteSor}
            onMouseDown={(e) => e.preventDefault()}
            style={{
              left: `${govdeSecimSol}px`,
              top: `${govdeSecimi.ust}px`,
              transform: 'translateX(-50%)',
            }}
            className="fixed z-40 inline-flex min-h-[44px] cursor-pointer items-center rounded-full border border-cizgi bg-yuzey px-4 text-sm font-bold text-metin shadow-lg transition-colors hover:border-bordo hover:text-bordo"
          >
            Sohbette sor
          </button>
        ) : null}

        {sohbetIstegi ? (
          <SohbeteSorDiyalogu
            {...sohbetIstegi}
            onKapat={() => setSohbetIstegi(null)}
          />
        ) : null}
      </article>

      <AnsiklopediYanPanel sayfa={sayfa} />
    </div>
  );
}

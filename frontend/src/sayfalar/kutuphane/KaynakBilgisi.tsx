import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useInRouterContext, useNavigate, type NavigateFunction } from 'react-router';
import { ApiHatasi } from '../../api';
import {
  kaynakBilgisiniGetir,
  kaynakNotlariniKaydet,
  type KaynakBilgisiVerisi,
  type KaynakGorunumu,
  type KaynakKatki,
} from '../../api/kaynaklar';
import { Cip, Dugme } from '../../bilesenler';
import { BAGLANTI_GEREKLI, useCevrimdisi } from '../../cevrimdisi/useCevrimdisi';
import { MarkdownGoster } from '../../okuyucu';
import { wikiVarSorgula } from '../ansiklopedi/api';
import { wikiYolundanAdrese } from '../ansiklopedi/yardimcilar';
import { teknikTerimleriSadelestir } from './kutuphaneYardimcilari';

export interface KaynakBilgisiOzellikleri {
  kaynak: KaynakGorunumu;
}

const UST_SEVIYE_BASLIK_DESENI = /^[ \t]*#{1,2}(?:[ \t]|$)/;
const UST_SEVIYE_BASLIK_UYARISI =
  'Not içinde satır başında # veya ## ile başlayan ana başlık kullanılamaz; alt başlık için ### kullanabilirsin.';

export function ustSeviyeBaslikVarMi(metin: string): boolean {
  return metin.split(/\r?\n/).some((satir) => UST_SEVIYE_BASLIK_DESENI.test(satir));
}

function iptalHatasiMi(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

function katkiAdresi(katki: KaynakKatki): string {
  const yolAdresi = katki.yol ? wikiYolundanAdrese(katki.yol) : null;
  if (yolAdresi) return yolAdresi;
  const sorgu = katki.baslik || katki.id;
  return sorgu ? `/ansiklopedi?q=${encodeURIComponent(sorgu)}` : '/ansiklopedi';
}

type YuklemeDurumu =
  | { citekey: string; hal: 'yukleniyor' }
  | { citekey: string; hal: 'hazir'; veri: KaynakBilgisiVerisi }
  | { citekey: string; hal: 'hata'; mesaj: string };

interface DuzenlemeDurumu {
  citekey: string;
  acik: boolean;
  taslak: string;
  kaydediliyor: boolean;
  hata: string | null;
  cakisma: boolean;
  guncelNotYukleniyor: boolean;
  sunucuKarsilastirma: string | null;
  kayitMesaji: string | null;
}

function bosDuzenleme(citekey: string, taslak = ''): DuzenlemeDurumu {
  return {
    citekey,
    acik: false,
    taslak,
    kaydediliyor: false,
    hata: null,
    cakisma: false,
    guncelNotYukleniyor: false,
    sunucuKarsilastirma: null,
    kayitMesaji: null,
  };
}

function KatkiBaglantisi({
  katki,
  routerIcinde,
}: {
  katki: KaynakKatki;
  routerIcinde: boolean;
}) {
  const adres = katkiAdresi(katki);
  const sinif =
    'flex min-h-[44px] min-w-0 items-center justify-between gap-2 rounded-[12px] border border-cizgi bg-zemin px-3 py-2 text-[13px] font-semibold text-metin no-underline transition-colors hover:border-baglanti hover:text-baglanti';
  const icerik = (
    <>
      <span className="min-w-0 break-words">{katki.baslik}</span>
      <span aria-hidden="true" className="shrink-0 text-ikincil">
        →
      </span>
    </>
  );

  if (routerIcinde) {
    return (
      <Link to={adres} className={sinif}>
        {icerik}
      </Link>
    );
  }
  return (
    <a href={adres} className={sinif}>
      {icerik}
    </a>
  );
}

interface KaynakBilgisiIcerikOzellikleri extends KaynakBilgisiOzellikleri {
  git?: NavigateFunction;
  routerIcinde: boolean;
}

function KaynakBilgisiIcerik({
  kaynak,
  git,
  routerIcinde,
}: KaynakBilgisiIcerikOzellikleri) {
  const citekey = kaynak.citekey;
  const cevrimdisi = useCevrimdisi();

  const [yenileSayaci, setYenileSayaci] = useState(0);
  const [yukleme, setYukleme] = useState<YuklemeDurumu>(() => ({
    citekey,
    hal: 'yukleniyor',
  }));
  const [duzenleme, setDuzenleme] = useState<DuzenlemeDurumu>(() => bosDuzenleme(citekey));

  const kayitDenetleyiciRef = useRef<AbortController | null>(null);
  const guncelNotDenetleyiciRef = useRef<AbortController | null>(null);
  const wikiDenetleyiciRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const denetleyici = new AbortController();

    kayitDenetleyiciRef.current?.abort();
    kayitDenetleyiciRef.current = null;
    guncelNotDenetleyiciRef.current?.abort();
    guncelNotDenetleyiciRef.current = null;
    wikiDenetleyiciRef.current?.abort();
    wikiDenetleyiciRef.current = null;

    setYukleme({ citekey, hal: 'yukleniyor' });
    setDuzenleme(bosDuzenleme(citekey));

    kaynakBilgisiniGetir(citekey, denetleyici.signal)
      .then((veri) => {
        if (denetleyici.signal.aborted) return;
        setYukleme({ citekey, hal: 'hazir', veri });
        setDuzenleme(bosDuzenleme(citekey, veri.notlar));
      })
      .catch((err) => {
        if (denetleyici.signal.aborted || iptalHatasiMi(err)) return;
        const mesaj =
          err instanceof ApiHatasi
            ? teknikTerimleriSadelestir(err.mesaj)
            : 'Kaynak bilgileri alınamadı.';
        setYukleme({ citekey, hal: 'hata', mesaj });
      });

    return () => {
      denetleyici.abort();
      kayitDenetleyiciRef.current?.abort();
      guncelNotDenetleyiciRef.current?.abort();
      wikiDenetleyiciRef.current?.abort();
    };
  }, [citekey, yenileSayaci]);

  const aktifYukleme: YuklemeDurumu =
    yukleme.citekey === citekey ? yukleme : { citekey, hal: 'yukleniyor' };
  const aktifDuzenleme: DuzenlemeDurumu =
    duzenleme.citekey === citekey ? duzenleme : bosDuzenleme(citekey);
  const aktifVeri = aktifYukleme.hal === 'hazir' ? aktifYukleme.veri : null;

  const onWikiBaglanti = useCallback(
    (id: string) => {
      if (!git) return;
      const eslesenKatki = aktifVeri?.katkilar.find((k) => k.id === id);
      if (eslesenKatki?.yol) {
        const adres = wikiYolundanAdrese(eslesenKatki.yol);
        if (adres) {
          void git(adres);
          return;
        }
      }

      wikiDenetleyiciRef.current?.abort();
      const denetleyici = new AbortController();
      wikiDenetleyiciRef.current = denetleyici;

      void wikiVarSorgula([id], denetleyici.signal)
        .then((sayfalar) => {
          if (denetleyici.signal.aborted) return;
          const yol = sayfalar[id];
          const adres = yol ? wikiYolundanAdrese(yol) : null;
          void git(adres ?? `/ansiklopedi?q=${encodeURIComponent(id)}`);
        })
        .catch((err) => {
          if (denetleyici.signal.aborted || iptalHatasiMi(err)) return;
          void git(`/ansiklopedi?q=${encodeURIComponent(id)}`);
        });
    },
    [aktifVeri, git],
  );

  function duzenlemeyiAc() {
    if (!aktifVeri) return;
    setDuzenleme({
      citekey,
      acik: true,
      taslak: aktifVeri.notlar,
      kaydediliyor: false,
      hata: null,
      cakisma: false,
      guncelNotYukleniyor: false,
      sunucuKarsilastirma: null,
      kayitMesaji: null,
    });
  }

  function duzenlemedenVazgec() {
    kayitDenetleyiciRef.current?.abort();
    kayitDenetleyiciRef.current = null;
    guncelNotDenetleyiciRef.current?.abort();
    guncelNotDenetleyiciRef.current = null;
    setDuzenleme(bosDuzenleme(citekey, aktifVeri?.notlar ?? ''));
  }

  async function notlariKaydet(olay: FormEvent) {
    olay.preventDefault();
    if (!aktifVeri || aktifDuzenleme.kaydediliyor) return;

    const gonderilecekNot =
      aktifDuzenleme.taslak.trim() === '' ? '' : aktifDuzenleme.taslak;

    if (ustSeviyeBaslikVarMi(gonderilecekNot)) {
      setDuzenleme((onceki) =>
        onceki.citekey === citekey
          ? { ...onceki, hata: UST_SEVIYE_BASLIK_UYARISI, kayitMesaji: null }
          : onceki,
      );
      return;
    }

    kayitDenetleyiciRef.current?.abort();
    const denetleyici = new AbortController();
    kayitDenetleyiciRef.current = denetleyici;

    setDuzenleme((onceki) =>
      onceki.citekey === citekey
        ? { ...onceki, kaydediliyor: true, hata: null, kayitMesaji: null }
        : onceki,
    );

    try {
      const guncel = await kaynakNotlariniKaydet(
        citekey,
        { notlar: gonderilecekNot, onceki: aktifVeri.notlar },
        denetleyici.signal,
      );
      if (denetleyici.signal.aborted) return;

      setYukleme({ citekey, hal: 'hazir', veri: guncel });
      setDuzenleme({
        citekey,
        acik: false,
        taslak: guncel.notlar,
        kaydediliyor: false,
        hata: null,
        cakisma: false,
        guncelNotYukleniyor: false,
        sunucuKarsilastirma: null,
        kayitMesaji: 'Notların kaydedildi.',
      });
    } catch (err) {
      if (denetleyici.signal.aborted || iptalHatasiMi(err)) return;

      if (err instanceof ApiHatasi && err.durum === 409) {
        setDuzenleme((onceki) =>
          onceki.citekey === citekey
            ? {
                ...onceki,
                kaydediliyor: false,
                cakisma: true,
                hata: null,
              }
            : onceki,
        );
        return;
      }

      const mesaj =
        err instanceof ApiHatasi
          ? teknikTerimleriSadelestir(err.mesaj)
          : 'Notlar kaydedilemedi. Lütfen tekrar dene.';
      setDuzenleme((onceki) =>
        onceki.citekey === citekey
          ? { ...onceki, kaydediliyor: false, hata: mesaj }
          : onceki,
      );
    } finally {
      if (kayitDenetleyiciRef.current === denetleyici) {
        kayitDenetleyiciRef.current = null;
      }
    }
  }

  async function guncelNotuGetir() {
    if (aktifDuzenleme.guncelNotYukleniyor) return;

    guncelNotDenetleyiciRef.current?.abort();
    const denetleyici = new AbortController();
    guncelNotDenetleyiciRef.current = denetleyici;

    setDuzenleme((onceki) =>
      onceki.citekey === citekey
        ? { ...onceki, guncelNotYukleniyor: true, hata: null }
        : onceki,
    );

    try {
      const guncel = await kaynakBilgisiniGetir(citekey, denetleyici.signal);
      if (denetleyici.signal.aborted) return;

      setYukleme({ citekey, hal: 'hazir', veri: guncel });
      setDuzenleme((onceki) =>
        onceki.citekey === citekey
          ? {
              ...onceki,
              guncelNotYukleniyor: false,
              sunucuKarsilastirma: guncel.notlar,
            }
          : onceki,
      );
    } catch (err) {
      if (denetleyici.signal.aborted || iptalHatasiMi(err)) return;
      const mesaj =
        err instanceof ApiHatasi
          ? teknikTerimleriSadelestir(err.mesaj)
          : 'Güncel not alınamadı. Lütfen tekrar dene.';
      setDuzenleme((onceki) =>
        onceki.citekey === citekey
          ? { ...onceki, guncelNotYukleniyor: false, hata: mesaj }
          : onceki,
      );
    } finally {
      if (guncelNotDenetleyiciRef.current === denetleyici) {
        guncelNotDenetleyiciRef.current = null;
      }
    }
  }

  if (aktifYukleme.hal === 'yukleniyor') {
    return (
      <section
        aria-label="Kaynak bilgisi"
        aria-busy="true"
        className="flex min-w-0 flex-col gap-3 rounded-[16px] border border-cizgi bg-yuzey p-4"
      >
        <div role="status" aria-live="polite" className="text-[13px] text-ikincil">
          Kaynak bilgileri yükleniyor…
        </div>
        <div className="h-3.5 w-24 animate-pulse rounded bg-cizgi" />
        <div className="h-14 w-full animate-pulse rounded-[12px] bg-zemin" />
        <div className="h-3.5 w-28 animate-pulse rounded bg-cizgi" />
        <div className="h-10 w-full animate-pulse rounded-[12px] bg-zemin" />
      </section>
    );
  }

  if (aktifYukleme.hal === 'hata') {
    return (
      <section
        aria-label="Kaynak bilgisi"
        className="flex min-w-0 flex-col gap-2.5 rounded-[16px] border border-cizgi bg-yuzey p-4"
      >
        <p role="alert" className="m-0 text-[13px] font-medium text-hata">
          {aktifYukleme.mesaj}
        </p>
        <Dugme
          type="button"
          tur="sade"
          onClick={() => setYenileSayaci((s) => s + 1)}
          className="self-start px-3.5 text-[13px]"
        >
          Tekrar dene
        </Dugme>
      </section>
    );
  }

  const { ozet, notlar, katkilar } = aktifYukleme.veri;
  const baslikUyarisiVar = aktifDuzenleme.acik && ustSeviyeBaslikVarMi(aktifDuzenleme.taslak);

  return (
    <section
      aria-label="Kaynak bilgisi"
      className="flex min-w-0 flex-col gap-4 rounded-[16px] border border-cizgi bg-yuzey p-4"
    >
      {/* 1. Özet */}
      <div className="flex min-w-0 flex-col gap-2">
        <h3 className="m-0 text-[12px] font-bold uppercase tracking-wide text-ikincil">
          Özet
        </h3>
        {ozet.trim() ? (
          <div className="min-w-0 rounded-[12px] bg-zemin px-3.5 py-2.5 text-[14px] leading-relaxed text-metin">
            <MarkdownGoster
              gomulu
              metin={ozet}
              onWikiBaglanti={git ? onWikiBaglanti : undefined}
              className="break-words"
            />
          </div>
        ) : (
          <p className="m-0 text-[13px] text-ikincil">
            Bu kaynak için henüz özet oluşturulmadı.
          </p>
        )}
      </div>

      {/* 2. Notlarım */}
      <div className="flex min-w-0 flex-col gap-2.5 border-t border-cizgi pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="m-0 text-[12px] font-bold uppercase tracking-wide text-ikincil">
            Notlarım
          </h3>
          {!aktifDuzenleme.acik ? (
            <Dugme
              type="button"
              tur="sade"
              onClick={duzenlemeyiAc}
              className="px-3 text-[13px]"
            >
              {notlar.trim() ? 'Düzenle' : 'Not ekle'}
            </Dugme>
          ) : null}
        </div>

        {!aktifDuzenleme.acik ? (
          <>
            {notlar.trim() ? (
              <div className="min-w-0 rounded-[12px] bg-zemin px-3.5 py-2.5 text-[14px] leading-relaxed text-metin">
                <MarkdownGoster
                  gomulu
                  metin={notlar}
                  onWikiBaglanti={git ? onWikiBaglanti : undefined}
                  className="break-words"
                />
              </div>
            ) : (
              <p className="m-0 text-[13px] text-ikincil">
                Henüz kişisel not eklemedin.
              </p>
            )}
            {aktifDuzenleme.kayitMesaji ? (
              <p role="status" className="m-0 text-[12px] font-semibold text-yesil-metin">
                {aktifDuzenleme.kayitMesaji}
              </p>
            ) : null}
          </>
        ) : (
          <form onSubmit={(e) => void notlariKaydet(e)} className="flex min-w-0 flex-col gap-2.5">
            {aktifDuzenleme.cakisma ? (
              <div
                role="alert"
                className="flex flex-col gap-2 rounded-[12px] border border-[var(--renk-seftali-kart-cizgi)] bg-[var(--renk-seftali-kart-zemin)] p-3 text-[13px] text-seftali-metin"
              >
                <p className="m-0 font-semibold">
                  Notlar başka bir yerde güncellenmiş. Yazdıkların korunuyor; güncel hâli
                  getirip karşılaştırabilir, sonra yeniden kaydedebilirsin.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Dugme
                    type="button"
                    tur="sade"
                    disabled={cevrimdisi || aktifDuzenleme.guncelNotYukleniyor || aktifDuzenleme.kaydediliyor}
                    title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
                    onClick={() => void guncelNotuGetir()}
                    className="px-3 text-[13px]"
                  >
                    {aktifDuzenleme.guncelNotYukleniyor
                      ? 'Güncel not alınıyor…'
                      : 'Güncel notu getir'}
                  </Dugme>
                  {aktifDuzenleme.sunucuKarsilastirma !== null ? (
                    <Dugme
                      type="button"
                      tur="sade"
                      disabled={aktifDuzenleme.kaydediliyor}
                      onClick={() => {
                        const sunucuNotu = aktifDuzenleme.sunucuKarsilastirma ?? '';
                        setDuzenleme((onceki) =>
                          onceki.citekey === citekey
                            ? {
                                ...onceki,
                                taslak: sunucuNotu,
                                cakisma: false,
                                sunucuKarsilastirma: null,
                                hata: null,
                              }
                            : onceki,
                        );
                      }}
                      className="px-3 text-[13px]"
                    >
                      Güncel notu taslağa al
                    </Dugme>
                  ) : null}
                </div>
                {aktifDuzenleme.sunucuKarsilastirma !== null ? (
                  <div className="rounded-[10px] border border-cizgi bg-yuzey p-2.5 text-[13px] text-metin">
                    <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-ikincil">
                      Kayıtlı güncel not
                    </div>
                    {aktifDuzenleme.sunucuKarsilastirma.trim() ? (
                      <div className="whitespace-pre-wrap break-words">
                        {aktifDuzenleme.sunucuKarsilastirma}
                      </div>
                    ) : (
                      <span className="text-ikincil">Kayıtlı not boş.</span>
                    )}
                  </div>
                ) : null}
              </div>
            ) : null}

            <label className="flex flex-col gap-1 text-[13px] font-semibold text-metin">
              <span className="sr-only">Notlarım</span>
              <textarea
                aria-label="Notlarım"
                value={aktifDuzenleme.taslak}
                onChange={(e) => {
                  const deger = e.target.value;
                  setDuzenleme((onceki) =>
                    onceki.citekey === citekey
                      ? {
                          ...onceki,
                          taslak: deger,
                          hata:
                            onceki.hata === UST_SEVIYE_BASLIK_UYARISI &&
                            !ustSeviyeBaslikVarMi(deger)
                              ? null
                              : onceki.hata,
                        }
                      : onceki,
                  );
                }}
                rows={5}
                disabled={aktifDuzenleme.kaydediliyor}
                placeholder="Bu kaynakla ilgili kişisel notlarını yaz… (Alt başlık için ### kullanabilirsin)"
                className="min-h-[112px] w-full resize-y rounded-[12px] border border-cizgi bg-zemin p-3 text-[14px] font-normal leading-relaxed text-metin placeholder:text-ikincil"
              />
            </label>

            {baslikUyarisiVar || aktifDuzenleme.hata ? (
              <p
                role="alert"
                className="m-0 rounded-[12px] bg-hata-zemin px-3 py-2 text-[13px] font-medium text-hata"
              >
                {aktifDuzenleme.hata ?? UST_SEVIYE_BASLIK_UYARISI}
              </p>
            ) : null}

            <div className="flex flex-wrap justify-end gap-2">
              <Dugme
                type="button"
                tur="sade"
                onClick={duzenlemedenVazgec}
                disabled={aktifDuzenleme.kaydediliyor}
                className="px-4 text-[14px]"
              >
                Vazgeç
              </Dugme>
              <Dugme
                type="submit"
                disabled={cevrimdisi || aktifDuzenleme.kaydediliyor}
                aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined}
                title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
                className="px-4 text-[14px]"
              >
                {aktifDuzenleme.kaydediliyor ? 'Kaydediliyor…' : 'Kaydet'}
              </Dugme>
            </div>
          </form>
        )}
      </div>

      {/* 3. Ansiklopedi katkıları */}
      <div className="flex min-w-0 flex-col gap-2 border-t border-cizgi pt-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="m-0 text-[12px] font-bold uppercase tracking-wide text-ikincil">
            Ansiklopedi katkıları
          </h3>
          {katkilar.length > 0 ? <Cip ton="pembe">{katkilar.length}</Cip> : null}
        </div>
        {katkilar.length === 0 ? (
          <p className="m-0 text-[13px] text-ikincil">
            Bu kaynağa henüz ansiklopedide atıf yapılmamış.
          </p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {katkilar.map((katki) => (
              <li key={`${katki.id}:${katki.yol}`} className="min-w-0">
                <KatkiBaglantisi katki={katki} routerIcinde={routerIcinde} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function KaynakBilgisiRouterli(props: KaynakBilgisiOzellikleri) {
  const git = useNavigate();
  return <KaynakBilgisiIcerik {...props} git={git} routerIcinde />;
}

export function KaynakBilgisi(props: KaynakBilgisiOzellikleri) {
  const routerIcinde = useInRouterContext();
  if (routerIcinde) {
    return <KaynakBilgisiRouterli {...props} />;
  }
  return <KaynakBilgisiIcerik {...props} routerIcinde={false} />;
}

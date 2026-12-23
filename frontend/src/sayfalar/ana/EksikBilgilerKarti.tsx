import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ApiHatasi } from '../../api/istemci';
import { Dugme, Kart } from '../../bilesenler';
import {
  bildirimTercihleriniGetir,
  cihazBildiriminiAc,
  type BildirimDurumu,
} from '../ayarlar/bildirimApi';
import {
  eksikBilgiBilmiyorum,
  eksikBilgiErtele,
  eksikBilgiKaydet,
  eksikBilgileriGetir,
  type EksikBilgiAlan,
  type EksikBilgiListesi,
  type EksikBilgiOge,
} from './eksikBilgilerApi';

const TESEKKUR_SURE_MS = 3500;

function gecerliListe(veri: unknown): EksikBilgiListesi | null {
  if (!veri || typeof veri !== 'object') return null;
  const ogeler = (veri as EksikBilgiListesi).ogeler;
  return Array.isArray(ogeler) ? (veri as EksikBilgiListesi) : null;
}

/** Önem sırasına göre kararlı sıralar: en önemliler önce, aynı önemde gelen sıra korunur. */
function onemSirali(ogeler: EksikBilgiOge[]): EksikBilgiOge[] {
  return ogeler
    .map((oge, sira) => ({ oge, sira }))
    .sort((a, b) => a.oge.onem - b.oge.onem || a.sira - b.sira)
    .map(({ oge }) => oge);
}

const GirdiSinifi =
  'min-h-[44px] w-full rounded-[12px] border border-cizgi bg-yuzey px-3 text-[15px] text-metin';

function AlanGirdisi({
  alan,
  deger,
  devreDisi,
  onDegis,
}: {
  alan: EksikBilgiAlan;
  deger: string;
  devreDisi: boolean;
  onDegis: (deger: string) => void;
}) {
  const kimlik = `eksik-bilgi-${alan.ad}`;
  const ortak = {
    id: kimlik,
    value: deger,
    required: alan.zorunlu,
    disabled: devreDisi,
    onChange: (olay: { target: { value: string } }) => onDegis(olay.target.value),
  };
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={kimlik} className="text-[14px] font-semibold text-metin">
        {alan.etiket}
      </label>
      {alan.tur === 'tarih' ? (
        <input {...ortak} type="date" className={GirdiSinifi} />
      ) : alan.tur === 'uzun_metin' ? (
        <textarea {...ortak} rows={3} className={`${GirdiSinifi} py-2.5`} />
      ) : alan.tur === 'secim' ? (
        <select {...ortak} className={GirdiSinifi}>
          <option value="">Seç</option>
          {(alan.secenekler ?? []).map((secenek) => {
            const deger = typeof secenek === 'string' ? secenek : secenek.deger;
            const etiket = typeof secenek === 'string' ? secenek : (secenek.etiket ?? secenek.deger);
            return (
              <option key={deger} value={deger}>
                {etiket}
              </option>
            );
          })}
        </select>
      ) : (
        <input {...ortak} type="text" className={GirdiSinifi} />
      )}
    </div>
  );
}

const ILK_LISTE_ADEDI = 4;

/** Birden çok derste aynı bilgi eksik olabilir; hangi projenin olduğu yazılır. */
function OgeAdi({ oge }: { oge: { baslik: string; proje_adi: string | null } }) {
  return (
    <span className="min-w-0 flex-1 break-words">
      {oge.baslik}
      {oge.proje_adi ? <span className="font-normal text-ikincil"> · {oge.proje_adi}</span> : null}
    </span>
  );
}

export function EksikBilgilerKarti({ onKaydedildi }: { onKaydedildi?: () => void }) {
  const [hepsiAcik, setHepsiAcik] = useState(false);
  const [aramaParametreleri] = useSearchParams();
  const bilgiParametresi = aramaParametreleri.get('bilgi');
  const [liste, setListe] = useState<EksikBilgiListesi | null>(null);
  const [yuklendi, setYuklendi] = useState(false);
  const [acikAnahtar, setAcikAnahtar] = useState<string | null>(null);
  const [kapali, setKapali] = useState(false);
  const [degerler, setDegerler] = useState<Record<string, string>>({});
  const [islem, setIslem] = useState(false);
  const [hataMesaji, setHataMesaji] = useState<string | null>(null);
  const [tesekkurAcik, setTesekkurAcik] = useState(false);
  // Teşekkür yalnızca bu ekranda bir öğe bitirildiyse görünür; boş listeyle açılışta görünmez.
  const [ogeBitirildi, setOgeBitirildi] = useState(false);
  const [bildirimDurumu, setBildirimDurumu] = useState<BildirimDurumu | null>(null);
  const [bildirimAciliyor, setBildirimAciliyor] = useState(false);
  const [bildirimMesaji, setBildirimMesaji] = useState<string | null>(null);
  const ogelerKutusu = useRef(new Map<string, HTMLElement>());
  const odaklandi = useRef(false);

  const ogeler = useMemo(() => (liste ? onemSirali(liste.ogeler) : []), [liste]);
  const onemliSayisi = ogeler.filter((oge) => oge.onem === 1).length;
  const acikBilgi = ogeler.find((oge) => oge.anahtar === acikAnahtar) ?? ogeler[0] ?? null;
  const digerleri = acikBilgi ? ogeler.filter((oge) => oge.anahtar !== acikBilgi.anahtar) : ogeler;
  const bolumKapali = kapali && onemliSayisi === 0;

  const kutuKaydet = (el: HTMLElement | null, anahtar: string) => {
    if (el) ogelerKutusu.current.set(anahtar, el);
    else ogelerKutusu.current.delete(anahtar);
  };

  useEffect(() => {
    const denetleyici = new AbortController();
    void eksikBilgileriGetir(denetleyici.signal)
      .then((veri) => {
        if (denetleyici.signal.aborted) return;
        const gecerli = gecerliListe(veri);
        if (!gecerli) return;
        const sirali = onemSirali(gecerli.ogeler);
        setListe(gecerli);
        const hedef = bilgiParametresi
          ? sirali.find((oge) => oge.anahtar === bilgiParametresi)
          : undefined;
        setAcikAnahtar((hedef ?? sirali[0])?.anahtar ?? null);
        if (hedef) setKapali(false);
      })
      .catch(() => {
        // Eksik bilgiler alınamazsa ana sayfa yine çalışır; bölüm sessizce gizli kalır.
      })
      .finally(() => {
        if (!denetleyici.signal.aborted) setYuklendi(true);
      });

    void bildirimTercihleriniGetir(denetleyici.signal)
      .then((veri) => {
        if (!denetleyici.signal.aborted && veri && typeof veri === 'object') setBildirimDurumu(veri);
      })
      .catch(() => {
        // Bildirim durumu alınamazsa "Bildirimleri aç" öğesi gösterilmez.
      });

    return () => denetleyici.abort();
    // bilgiParametresi ilk açılışta okunur; sonraki değişimler bölümü yeniden yüklemez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Açık öğe değişince alanlar boş başlar; sıradaki öğe kendiliğinden gelir.
  useEffect(() => {
    setDegerler({});
  }, [acikAnahtar]);

  // Hepsi bitince tek satırlık teşekkür görünür ve sonra kaybolur.
  useEffect(() => {
    if (!ogeBitirildi || !yuklendi || !liste || liste.ogeler.length > 0) {
      setTesekkurAcik(false);
      return undefined;
    }
    setTesekkurAcik(true);
    const zaman = window.setTimeout(() => setTesekkurAcik(false), TESEKKUR_SURE_MS);
    return () => window.clearTimeout(zaman);
  }, [ogeBitirildi, yuklendi, liste]);

  // ?bilgi=<anahtar> hedefindeki öğe açılır ve odağı alır.
  useEffect(() => {
    if (odaklandi.current || !bilgiParametresi || !acikBilgi) return;
    if (acikBilgi.anahtar !== bilgiParametresi) return;
    odaklandi.current = true;
    const kutu = ogelerKutusu.current.get(acikBilgi.anahtar);
    if (!kutu) return;
    kutu.scrollIntoView?.({ block: 'center' });
    const alan = kutu.querySelector<HTMLElement>('input, select, textarea');
    (alan ?? kutu).focus?.();
  }, [acikBilgi, bilgiParametresi]);

  async function listeyiYenile(): Promise<void> {
    const veri = await eksikBilgileriGetir();
    const gecerli = gecerliListe(veri);
    if (!gecerli) return;
    const sirali = onemSirali(gecerli.ogeler);
    setListe(gecerli);
    setAcikAnahtar(sirali[0]?.anahtar ?? null);
  }

  async function listeyiUygula(yanit: unknown): Promise<void> {
    const gecerli = gecerliListe(yanit);
    if (gecerli) {
      const sirali = onemSirali(gecerli.ogeler);
      setListe(gecerli);
      setAcikAnahtar(sirali[0]?.anahtar ?? null);
      setKapali(false);
      return;
    }
    await listeyiYenile();
  }

  function hatayiGoster(err: unknown, yedek: string) {
    setHataMesaji(err instanceof ApiHatasi ? err.mesaj : yedek);
  }

  async function kaydet(olay: FormEvent) {
    olay.preventDefault();
    if (!acikBilgi || islem) return;
    setIslem(true);
    setHataMesaji(null);
    const gonderilecek: Record<string, string> = {};
    for (const alan of acikBilgi.alanlar) {
      const deger = (degerler[alan.ad] ?? '').trim();
      if (deger) gonderilecek[alan.ad] = deger;
    }
    try {
      const yanit = await eksikBilgiKaydet(acikBilgi.anahtar, gonderilecek);
      setOgeBitirildi(true);
      onKaydedildi?.();
      await listeyiUygula(yanit);
    } catch (err) {
      hatayiGoster(err, 'Bilgi kaydedilemedi. Tekrar dene.');
      if (err instanceof ApiHatasi && err.kod === 'bilgi_dolu') {
        await listeyiYenile().catch(() => {});
      }
    } finally {
      setIslem(false);
    }
  }

  async function gizle(tur: 'ertele' | 'bilmiyorum') {
    if (!acikBilgi || islem) return;
    setIslem(true);
    setHataMesaji(null);
    try {
      const yanit = tur === 'ertele'
        ? await eksikBilgiErtele(acikBilgi.anahtar)
        : await eksikBilgiBilmiyorum(acikBilgi.anahtar);
      // Ertelenen bilgi hâlâ bekleniyor; "hepsi tamam" denmez.
      setOgeBitirildi(tur === 'bilmiyorum');
      await listeyiUygula(yanit);
    } catch (err) {
      hatayiGoster(err, 'İşlem yapılamadı. Tekrar dene.');
    } finally {
      setIslem(false);
    }
  }

  async function bildirimleriAc() {
    if (!bildirimDurumu || bildirimAciliyor || !bildirimDurumu.vapid_acik_anahtar) return;
    setBildirimAciliyor(true);
    setBildirimMesaji(null);
    try {
      const acildi = await cihazBildiriminiAc(bildirimDurumu.vapid_acik_anahtar);
      if (!acildi) {
        setBildirimMesaji(
          typeof Notification !== 'undefined' && Notification.permission === 'denied'
            ? 'Bildirimlere izin vermek için cihazının veya tarayıcının ayarlarını aç.'
            : 'Bildirimleri açmak için izin ver.',
        );
        return;
      }
      setBildirimDurumu({ ...bildirimDurumu, cihaz_abone: true });
      setBildirimMesaji('Bu cihazda bildirimler açıldı.');
    } catch (err) {
      setBildirimMesaji(err instanceof ApiHatasi ? err.mesaj : 'Bildirimler açılamadı. Tekrar dene.');
    } finally {
      setBildirimAciliyor(false);
    }
  }

  if (!yuklendi || !liste) return null;

  const bildirimDestekli = 'serviceWorker' in navigator && 'PushManager' in window
    && 'Notification' in window;
  const bildirimOgesiGorunur = Boolean(
    bildirimDurumu && !bildirimDurumu.cihaz_abone && bildirimDurumu.vapid_acik_anahtar
    && bildirimDestekli,
  );

  if (liste.ogeler.length === 0 && !bildirimOgesiGorunur) {
    if (!tesekkurAcik) return null;
    return (
      <section aria-label="Senden beklediklerim">
        <Kart className="p-4">
          <p className="m-0 text-[15px] font-semibold text-metin">Teşekkürler, hepsi tamam.</p>
          {bildirimMesaji ? (
            <p role="status" className="m-0 mt-1 text-[14px] text-ikincil">{bildirimMesaji}</p>
          ) : null}
        </Kart>
      </section>
    );
  }

  const baslikId = 'senden-beklediklerim-baslik';
  const zorunluAlanlarDolmu = (acikBilgi?.alanlar ?? [])
    .filter((alan) => alan.zorunlu)
    .every((alan) => (degerler[alan.ad] ?? '').trim().length > 0);
  const adresBaglantisi = acikBilgi && acikBilgi.alanlar.length === 0 ? acikBilgi.adres : null;

  return (
    <section aria-labelledby={baslikId}>
      <Kart
        ton={onemliSayisi > 0 ? 'pembe' : 'varsayilan'}
        style={onemliSayisi > 0 ? { borderTopWidth: '6px', borderTopColor: 'var(--renk-bordo)' } : undefined}
        className="flex flex-col gap-3 p-4 md:p-5"
      >
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 id={baslikId} className="m-0 text-[19px] font-bold text-metin">
            Senden beklediklerim
          </h2>
          {ogeler.length > 0 ? (
            <span className="text-[14px] font-semibold text-ikincil">
              {`${ogeler.length} bilgi kaldı`}
            </span>
          ) : null}
          <div className="flex-1" />
          {onemliSayisi === 0 ? (
            <Dugme
              type="button"
              tur="sade"
              aria-expanded={!bolumKapali}
              aria-controls="senden-beklediklerim-icerik"
              onClick={() => setKapali((onceki) => !onceki)}
              className="min-h-[36px] px-3.5 text-[14px]"
            >
              {bolumKapali ? 'Göster' : 'Kapat'}
            </Dugme>
          ) : null}
        </div>

        <div id="senden-beklediklerim-icerik" className="flex flex-col gap-3">
          {!bolumKapali && bildirimOgesiGorunur ? (
            <div className="flex flex-wrap items-center gap-2.5 rounded-[14px] border border-cizgi bg-yuzey px-3.5 py-3">
              <span className="min-w-0 flex-1 basis-[180px] text-[14px] font-semibold text-metin">
                Bildirimler bu cihazda kapalı.
              </span>
              <Dugme type="button" onClick={() => void bildirimleriAc()} disabled={bildirimAciliyor}>
                Bildirimleri aç
              </Dugme>
            </div>
          ) : null}
          {bildirimMesaji ? (
            <p role="status" className="m-0 text-[14px] text-ikincil">{bildirimMesaji}</p>
          ) : null}

          {!bolumKapali && acikBilgi ? (
            <>
              <div
                ref={(el) => kutuKaydet(el, acikBilgi.anahtar)}
                tabIndex={-1}
                className="flex flex-col gap-2.5 focus:outline-none"
              >
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                  <h3 className="m-0 text-[17px] font-bold text-metin">{acikBilgi.baslik}</h3>
                  <span className="text-[13px] font-semibold text-ikincil">{acikBilgi.sure}</span>
                </div>
                <p className="m-0 text-[15px] text-ikincil">{acikBilgi.neden}</p>
                {acikBilgi.proje_adi ? (
                  <p className="m-0 text-[13px] text-ikincil">{acikBilgi.proje_adi}</p>
                ) : null}

                {acikBilgi.alanlar.length > 0 ? (
                  <form onSubmit={(olay) => void kaydet(olay)} className="flex flex-col gap-3">
                    {acikBilgi.alanlar.map((alan) => (
                      <AlanGirdisi
                        key={alan.ad}
                        alan={alan}
                        deger={degerler[alan.ad] ?? ''}
                        devreDisi={islem}
                        onDegis={(deger) => setDegerler((onceki) => ({ ...onceki, [alan.ad]: deger }))}
                      />
                    ))}
                    {hataMesaji ? (
                      <p role="alert" className="m-0 text-[14px] font-semibold text-hata">{hataMesaji}</p>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-2.5">
                      <Dugme type="submit" disabled={islem || !zorunluAlanlarDolmu}>
                        Kaydet
                      </Dugme>
                      <Dugme type="button" tur="sade" disabled={islem} onClick={() => void gizle('ertele')} className="min-h-[36px] px-3.5 text-[14px]">
                        Sonra
                      </Dugme>
                      <Dugme type="button" tur="sade" disabled={islem} onClick={() => void gizle('bilmiyorum')} className="min-h-[36px] px-3.5 text-[14px]">
                        Bende yok
                      </Dugme>
                    </div>
                  </form>
                ) : (
                  <>
                    {hataMesaji ? (
                      <p role="alert" className="m-0 text-[14px] font-semibold text-hata">{hataMesaji}</p>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-2.5">
                      {adresBaglantisi ? (
                        <Link
                          to={adresBaglantisi}
                          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[14px] border border-transparent bg-bordo px-5 text-[15px] font-semibold leading-none text-bordo-uzeri transition-colors hover:bg-bordo-hover"
                        >
                          Sayfayı aç
                        </Link>
                      ) : null}
                      <Dugme type="button" tur="sade" disabled={islem} onClick={() => void gizle('ertele')} className="min-h-[36px] px-3.5 text-[14px]">
                        Sonra
                      </Dugme>
                      <Dugme type="button" tur="sade" disabled={islem} onClick={() => void gizle('bilmiyorum')} className="min-h-[36px] px-3.5 text-[14px]">
                        Bende yok
                      </Dugme>
                    </div>
                  </>
                )}
              </div>

              {digerleri.length > 0 ? (
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {(hepsiAcik ? digerleri : digerleri.slice(0, ILK_LISTE_ADEDI)).map((oge) => {
                    const sinif = 'flex min-h-[44px] w-full items-center gap-2 rounded-[12px] border border-cizgi bg-yuzey px-3.5 py-2.5 text-left text-[15px] font-semibold text-metin transition-colors hover:border-baglanti';
                    return (
                      <li key={oge.anahtar}>
                        {oge.alanlar.length === 0 && oge.adres ? (
                          <Link to={oge.adres} className={`${sinif} no-underline`}>
                            <OgeAdi oge={oge} />
                          </Link>
                        ) : (
                          <button
                            type="button"
                            className={`${sinif} cursor-pointer`}
                            onClick={() => {
                              setAcikAnahtar(oge.anahtar);
                              setKapali(false);
                              setHataMesaji(null);
                            }}
                          >
                            <OgeAdi oge={oge} />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : null}
              {digerleri.length > ILK_LISTE_ADEDI ? (
                <Dugme
                  type="button"
                  tur="sade"
                  aria-expanded={hepsiAcik}
                  onClick={() => setHepsiAcik((onceki) => !onceki)}
                  className="min-h-[36px] self-start px-3.5 text-[14px]"
                >
                  {hepsiAcik ? 'Daha az göster' : `${digerleri.length - ILK_LISTE_ADEDI} bilgi daha`}
                </Dugme>
              ) : null}
            </>
          ) : null}
        </div>
      </Kart>
    </section>
  );
}

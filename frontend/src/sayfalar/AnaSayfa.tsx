import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  ApiHatasi,
  beyinDurumunuGetir,
  genelSohbetOlustur,
  genelSohbetleriGetir,
  projeleriGetir,
  sohbetleriGetir,
  type Proje,
  type Sohbet,
} from '../api';
import {
  Cip,
  Dugme,
  Kart,
  Maskot,
  useGeciciMaskot,
  useKullaniciAdi,
  useMaskotAdi,
} from '../bilesenler';
import { onayBekleyenOzeti } from './ana/anaYardimcilari';
import { EksikBilgilerKarti } from './ana/EksikBilgilerKarti';
import { HizliSoruDiyalogu } from './ana/HizliSoruDiyalogu';
import { TakvimKarti } from './ana/TakvimKarti';
import { degisiklikListesiniGetir } from './degisiklikler/api';
import type { DegisiklikListeOgesi } from './degisiklikler/tipler';
import { goreliZaman } from './genel/genelYardimcilari';
import {
  PROJE_TURU_CIP_TONU,
  PROJE_TURU_ETIKETLERI,
  PROJE_TURU_SERIT_RENGI,
  tarihiBicimle,
} from './projeler/projeYardimcilari';
import { YeniProjeDiyalogu } from './projeler/YeniProjeDiyalogu';
import { kartOzetiniGetir } from './tekrar/api';
import { zayifKonulariGetir } from './sinav/api';
import type { ZayifKonu } from './sinav/tipler';
import { kotaYuzdesi } from './sohbet/sohbetYardimcilari';

const DAVET_KAPANDI_ANAHTARI = 'maskot-ad-daveti-kapandi';

function davetKapaliMi(): boolean {
  try {
    return window.localStorage.getItem(DAVET_KAPANDI_ANAHTARI) === '1';
  } catch {
    return false;
  }
}

interface SonSohbet extends Sohbet {
  projeAdi: string;
}

export default function AnaSayfa() {
  const navigate = useNavigate();
  const [projeler, setProjeler] = useState<Proje[]>([]);
  const [sonSohbetler, setSonSohbetler] = useState<SonSohbet[]>([]);
  const [genelSohbetler, setGenelSohbetler] = useState<Sohbet[]>([]);
  const [genelYukleniyor, setGenelYukleniyor] = useState(true);
  const [yeniGenelAciliyor, setYeniGenelAciliyor] = useState(false);
  const [yeniGenelHata, setYeniGenelHata] = useState<string | null>(null);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState<string | null>(null);
  const [diyalogAcik, setDiyalogAcik] = useState(false);
  // Gece yarısından sonra civciv uyuklar; açılışta önce sevinçle karşılar.
  const [maskotHali, maskotuGoster] = useGeciciMaskot(
    new Date().getHours() < 6 ? 'uyuyor' : 'standart',
  );
  useEffect(() => {
    maskotuGoster('mutlu', 2800);
  }, [maskotuGoster]);
  const [hizliSoruAcik, setHizliSoruAcik] = useState(false);
  const [bekleyenAdet, setBekleyenAdet] = useState<number | null>(null);
  const [bekleyenKartlar, setBekleyenKartlar] = useState<DegisiklikListeOgesi[]>([]);
  const [kota, setKota] = useState<number | null>(null);
  const [zayifKonular, setZayifKonular] = useState<ZayifKonu[] | null>(null);
  const [tekrarSayisi, setTekrarSayisi] = useState<number | null | 'hata'>(null);
  const { ad: maskotAdi, yuklendi: maskotAdiYuklendi, kaydet: maskotAdiniKaydet } = useMaskotAdi();
  const { ad: kullaniciAdi } = useKullaniciAdi();
  const [davetKapandi, setDavetKapandi] = useState<boolean>(davetKapaliMi);
  const [adGirdisi, setAdGirdisi] = useState('');
  const [adKaydediliyor, setAdKaydediliyor] = useState(false);
  const [adHatasi, setAdHatasi] = useState<string | null>(null);

  const yukle = useCallback(async () => {
    setYukleniyor(true);
    setHata(null);
    try {
      const liste = await projeleriGetir();
      const etkin = liste.filter((p) => !p.arsivli);
      setProjeler(etkin);

      const ilkUc = etkin.slice(0, 3);
      if (ilkUc.length > 0) {
        const sohbetGruplari = await Promise.all(
          ilkUc.map(async (proje) => {
            try {
              const sohbetler = await sohbetleriGetir(proje.id);
              return sohbetler.map((s) => ({ ...s, projeAdi: proje.ad }));
            } catch {
              return [];
            }
          }),
        );
        const birlesik = sohbetGruplari
          .flat()
          .sort((a, b) => b.son_etkinlik - a.son_etkinlik || b.id - a.id)
          .slice(0, 3);
        setSonSohbetler(birlesik);
      } else {
        setSonSohbetler([]);
      }
    } catch (err) {
      setHata(err instanceof ApiHatasi ? err.mesaj : 'Veriler yüklenemedi.');
    } finally {
      setYukleniyor(false);
    }
  }, []);

  useEffect(() => {
    void yukle();
  }, [yukle]);

  useEffect(() => {
    const denetleyici = new AbortController();
    void degisiklikListesiniGetir('bekliyor', denetleyici.signal)
      .then((yanit) => {
        if (!denetleyici.signal.aborted) {
          setBekleyenAdet(yanit.adet);
          setBekleyenKartlar(yanit.degisiklikler);
        }
      })
      .catch(() => {
        // Değişiklikler alınamazsa ana ekran yine çalışır.
      });

    void zayifKonulariGetir(undefined, denetleyici.signal)
      .then((yanit) => {
        if (!denetleyici.signal.aborted) setZayifKonular(yanit.konular);
      })
      .catch(() => {
        // Zayıf konular alınamazsa ana ekran yine çalışır.
        if (!denetleyici.signal.aborted) setZayifKonular([]);
      });

    void kartOzetiniGetir(denetleyici.signal)
      .then((ozet) => {
        if (!denetleyici.signal.aborted) setTekrarSayisi(ozet.vade + ozet.yeni);
      })
      .catch(() => {
        // Kart özeti alınamazsa ana ekran yine çalışır.
        if (!denetleyici.signal.aborted) setTekrarSayisi('hata');
      });

    void beyinDurumunuGetir()
      .then((durum) => {
        if (!denetleyici.signal.aborted) {
          setKota(kotaYuzdesi(durum.kota));
        }
      })
      .catch(() => {
        if (!denetleyici.signal.aborted) {
          setKota(null);
        }
      });

    void genelSohbetleriGetir()
      .then((liste) => {
        if (!denetleyici.signal.aborted) {
          setGenelSohbetler(liste);
        }
      })
      .catch(() => {
        if (!denetleyici.signal.aborted) {
          setGenelSohbetler([]);
        }
      })
      .finally(() => {
        if (!denetleyici.signal.aborted) {
          setGenelYukleniyor(false);
        }
      });

    return () => denetleyici.abort();
  }, []);

  async function yeniGenelSohbetAc() {
    if (yeniGenelAciliyor) return;
    setYeniGenelAciliyor(true);
    setYeniGenelHata(null);
    try {
      const yeni = await genelSohbetOlustur({ ad: 'Yeni sohbet' });
      navigate(`/sohbet/${yeni.id}`);
    } catch (err) {
      setYeniGenelHata(err instanceof ApiHatasi ? err.mesaj : 'Sohbet oluşturulamadı.');
    } finally {
      setYeniGenelAciliyor(false);
    }
  }

  async function maskotAdiniGonder(olay: FormEvent) {
    olay.preventDefault();
    if (adKaydediliyor) return;
    setAdKaydediliyor(true);
    setAdHatasi(null);
    try {
      await maskotAdiniKaydet(adGirdisi.trim());
      setAdGirdisi('');
      maskotuGoster('mutlu', 2800);
    } catch (err) {
      setAdHatasi(err instanceof ApiHatasi ? err.mesaj : 'Ad kaydedilemedi.');
    } finally {
      setAdKaydediliyor(false);
    }
  }

  function davetiKapat() {
    try {
      window.localStorage.setItem(DAVET_KAPANDI_ANAHTARI, '1');
    } catch {
      // Depolama kullanılamıyorsa yalnızca bu oturumda gizlenir.
    }
    setDavetKapandi(true);
    setAdHatasi(null);
  }

  const gosterilenProjeler = projeler.slice(0, 3);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header className="flex flex-wrap items-center gap-4">
        <div className="flex flex-col items-center gap-1">
          <Maskot boyut={96} hal={maskotHali} dekoratif />
          {maskotAdi ? (
            <span className="max-w-[140px] break-words text-center text-[13px] font-semibold text-ikincil">
              {maskotAdi}
            </span>
          ) : null}
        </div>
        <div className="min-w-0 flex-1 basis-[200px]">
          <h1 className="m-0 text-[26px] font-bold tracking-[-0.01em] text-metin md:text-[28px]">
            {kullaniciAdi ? `Hoş geldin, ${kullaniciAdi}` : 'Hoş geldin'}
          </h1>
          <p className="m-0 mt-1 text-[15px] text-ikincil">
            Bugün hangi proje veya notla devam etmek istersin?
          </p>
        </div>
        {kota !== null ? (
          <div
            aria-label={`Beyin kotası yüzde ${kota}`}
            className="inline-flex items-center gap-2 rounded-full border border-cizgi bg-yuzey px-3.5 py-2 text-[13px] font-semibold text-ikincil"
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${kota <= 15 ? 'bg-hata' : 'bg-fistik'}`}
            />
            Beyin kotası %{kota}
          </div>
        ) : null}
        <Dugme type="button" onClick={() => setDiyalogAcik(true)}>
          Yeni proje
        </Dugme>
      </header>

      <EksikBilgilerKarti onKaydedildi={() => maskotuGoster('mutlu', 2800)} />

      {maskotAdiYuklendi && !maskotAdi && !davetKapandi ? (
        <Kart ton="seftali" className="flex flex-col gap-2.5 p-4">
          <form
            onSubmit={maskotAdiniGonder}
            className="flex flex-wrap items-center gap-2.5"
          >
            <label
              htmlFor="ana-sayfa-maskot-adi"
              className="text-[14px] font-semibold text-seftali-metin"
            >
              Civcivine bir ad vermek ister misin?
            </label>
            <input
              id="ana-sayfa-maskot-adi"
              type="text"
              maxLength={20}
              value={adGirdisi}
              onChange={(e) => {
                setAdGirdisi(e.target.value);
                setAdHatasi(null);
              }}
              placeholder="Örn. Pıtırcık"
              aria-label="Civcivin adı"
              className="min-h-[44px] min-w-[140px] flex-1 basis-[160px] rounded-[12px] border border-cizgi bg-yuzey px-3 text-[15px] font-normal text-metin"
            />
            <div className="flex flex-wrap items-center gap-2">
              <Dugme type="submit" disabled={adKaydediliyor || !adGirdisi.trim()}>
                Kaydet
              </Dugme>
              <Dugme type="button" tur="sade" onClick={davetiKapat} disabled={adKaydediliyor}>
                Şimdilik değil
              </Dugme>
            </div>
          </form>
          {adHatasi ? (
            <p role="alert" className="m-0 text-[13px] font-semibold text-hata">
              {adHatasi}
            </p>
          ) : null}
        </Kart>
      ) : null}

      <section aria-label="Bugün" className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Link to="/tekrar" className="block text-inherit no-underline">
          <Kart
            ton="seftali"
            className="flex h-full flex-col gap-1.5 transition-colors hover:border-baglanti"
          >
            <span className="text-[13px] font-semibold text-seftali-metin">Tekrar zamanı</span>
            <span className="text-[18px] font-bold text-metin">
              {tekrarSayisi === null
                ? 'Kontrol ediliyor…'
                : tekrarSayisi === 'hata'
                  ? 'Kartlar şu an alınamadı'
                  : tekrarSayisi === 0
                    ? 'Bugün tekrar edilecek kart yok'
                    : `${tekrarSayisi} kart tekrar bekliyor`}
            </span>
            <span className="text-[14px] text-ikincil">
              {typeof tekrarSayisi === 'number' && tekrarSayisi > 0
                ? 'Tekrara başlamak için dokun'
                : 'Tekrar ekranını aç'}
            </span>
          </Kart>
        </Link>
        <Link to="/degisiklikler" className="block text-inherit no-underline">
          <Kart
            ton="pembe"
            className="flex h-full flex-col gap-1.5 transition-colors hover:border-baglanti"
          >
            <span className="text-[13px] font-semibold text-toz-pembe-metin">Onayını bekliyor</span>
            <span className="text-[18px] font-bold text-metin">
              {bekleyenAdet === null
                ? 'Kontrol ediliyor…'
                : bekleyenAdet === 0
                  ? 'Onay bekleyen değişiklik yok'
                  : `${bekleyenAdet} değişiklik kartı`}
            </span>
            <span className="text-[14px] text-ikincil">
              {bekleyenAdet === null
                ? 'Bekleyen değişiklikler getiriliyor'
                : bekleyenAdet === 0
                  ? 'Tüm değişiklikler güncel'
                  : onayBekleyenOzeti(bekleyenKartlar)}
            </span>
          </Kart>
        </Link>
        <ZayifKonuKarti konular={zayifKonular} />
        <TakvimKarti className="md:col-span-3" />
      </section>

      <section aria-labelledby="ana-projeler-baslik" className="flex flex-col gap-3.5">
        <div className="flex flex-wrap items-baseline gap-3">
          <h2 id="ana-projeler-baslik" className="m-0 text-[20px] font-bold text-metin">
            Projelerim
          </h2>
          <span className="text-[14px] text-ikincil">
            Her projenin kendi dosyaları, kuralları ve sohbetleri var
          </span>
          <div className="flex-1" />
          <Link to="/projeler" className="text-[14px] font-semibold">
            Tümünü gör
          </Link>
        </div>

        {yukleniyor ? (
          <p role="status" className="m-0 text-[15px] text-ikincil">
            Projeler yükleniyor…
          </p>
        ) : hata ? (
          <Kart>
            <p role="alert" className="m-0 text-[15px] text-hata">
              {hata}
            </p>
          </Kart>
        ) : gosterilenProjeler.length === 0 ? (
          <Kart className="flex flex-wrap items-center justify-between gap-3">
            <p className="m-0 text-[15px] text-ikincil">
              Henüz projen yok. İlk projeni oluşturarak başlayabilirsin.
            </p>
            <Dugme type="button" onClick={() => setDiyalogAcik(true)}>
              Yeni proje oluştur
            </Dugme>
          </Kart>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {gosterilenProjeler.map((proje) => (
              <Link
                key={proje.id}
                to={`/projeler/${proje.id}`}
                className="block text-inherit no-underline"
              >
                <Kart
                  ustSeritRengi={PROJE_TURU_SERIT_RENGI[proje.tur]}
                  className="flex h-full flex-col gap-3 transition-colors hover:border-baglanti"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Cip ton={PROJE_TURU_CIP_TONU[proje.tur]}>
                      {PROJE_TURU_ETIKETLERI[proje.tur]}
                    </Cip>
                    <span className="text-[12px] text-ikincil">
                      {tarihiBicimle(proje.guncellendi)}
                    </span>
                  </div>
                  <span className="text-[19px] font-bold text-metin">{proje.ad}</span>
                </Kart>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="ana-genel-sohbetler-baslik" className="flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="ana-genel-sohbetler-baslik" className="m-0 text-[20px] font-bold text-metin">
            Sohbetler
          </h2>
          <div className="flex-1" />
          <Dugme type="button" onClick={yeniGenelSohbetAc} disabled={yeniGenelAciliyor}>
            {yeniGenelAciliyor ? 'Açılıyor…' : 'Yeni sohbet'}
          </Dugme>
          <Link
            to="/sohbetler"
            className="inline-flex min-h-[44px] items-center text-[14px] font-semibold"
          >
            Tümü
          </Link>
        </div>

        {yeniGenelHata ? (
          <p role="alert" className="m-0 text-[14px] font-medium text-hata">
            {yeniGenelHata}
          </p>
        ) : null}

        {genelYukleniyor ? (
          <p role="status" className="m-0 text-[15px] text-ikincil">
            Sohbetler yükleniyor…
          </p>
        ) : genelSohbetler.length === 0 ? (
          <Kart>
            <p className="m-0 text-[15px] text-ikincil">
              Proje açmadan, bütün projelerini bilen beyinle konuş.
            </p>
          </Kart>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {genelSohbetler.slice(0, 3).map((sohbet) => (
              <Link
                key={sohbet.id}
                to={`/sohbet/${sohbet.id}`}
                className="block text-inherit no-underline"
              >
                <Kart className="flex h-full flex-col justify-between gap-3 transition-colors hover:border-baglanti">
                  <span className="break-words text-[18px] font-bold text-metin">{sohbet.ad}</span>
                  <span className="text-[13px] text-ikincil">
                    {goreliZaman(sohbet.son_etkinlik)}
                  </span>
                </Kart>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="kaldigin-yerler-baslik" className="flex flex-col gap-2.5">
        <h2 id="kaldigin-yerler-baslik" className="m-0 text-[16px] font-bold text-metin">
          Kaldığın yerler
        </h2>
        {sonSohbetler.length === 0 ? (
          <Kart className="py-3.5">
            <p className="m-0 text-[14px] text-ikincil">
              Henüz yakın zamanda açılmış bir sohbet yok.
            </p>
          </Kart>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {sonSohbetler.map((sohbet) => (
              <Link
                key={sohbet.id}
                to={`/sohbet/${sohbet.id}`}
                className="flex flex-col gap-1 rounded-[14px] border border-cizgi bg-yuzey px-3.5 py-3 text-metin no-underline transition-colors hover:border-baglanti"
              >
                <span className="text-[15px] font-semibold text-metin">{sohbet.ad}</span>
                <span className="text-[13px] text-ikincil">
                  {sohbet.projeAdi} · {tarihiBicimle(sohbet.son_etkinlik)}
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section aria-label="Hızlı işlemler" className="flex flex-wrap gap-3 pt-2">
        <Link
          to="/kutuphane?ekle=1"
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[14px] border border-cizgi bg-yuzey px-5 text-[15px] font-semibold text-metin no-underline transition-colors hover:border-baglanti hover:text-metin"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
            className="text-bordo"
          >
            <path d="M12 16V4M7 9l5-5 5 5M4 20h16" />
          </svg>
          Kaynak yükle
        </Link>
        <Link
          to="/kutuphane?ekle=foto"
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[14px] border border-cizgi bg-yuzey px-5 text-[15px] font-semibold text-metin no-underline transition-colors hover:border-baglanti hover:text-metin"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
            className="text-bordo"
          >
            <path d="M4 7h3l2-3h6l2 3h3v12H4z" />
            <circle cx="12" cy="13" r="4" />
          </svg>
          Sayfa fotoğrafla
        </Link>
        <Dugme
          type="button"
          tur="sade"
          aria-haspopup="dialog"
          className="min-h-[52px]"
          onClick={() => setHizliSoruAcik(true)}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2" aria-hidden="true" className="text-bordo">
            <path d="M5 5h14v10H9l-4 4z" />
          </svg>
          Hızlı soru
        </Dugme>
      </section>

      {hizliSoruAcik && (
        <HizliSoruDiyalogu
          projeler={projeler}
          projelerYukleniyor={yukleniyor}
          projeListesiHatali={hata !== null}
          onKapat={() => setHizliSoruAcik(false)}
          onProjeOlustur={() => {
            setHizliSoruAcik(false);
            setDiyalogAcik(true);
          }}
          onYenile={() => { void yukle(); }}
        />
      )}

      <YeniProjeDiyalogu
        acik={diyalogAcik}
        onKapat={() => setDiyalogAcik(false)}
        onOlusturuldu={(yeni) => {
          setProjeler((onceki) => [yeni, ...onceki]);
          setDiyalogAcik(false);
        }}
      />
    </div>
  );
}

function zayifKonuAdresi(yol: string | null): string | null {
  const eslesme = yol ? /^wiki\/([^/]+)\/([^/]+)\.md$/.exec(yol) : null;
  return eslesme ? `/ansiklopedi/${eslesme[1]}/${eslesme[2]}` : null;
}

function ZayifKonuKarti({ konular }: { konular: ZayifKonu[] | null }) {
  const ilk = konular?.[0];
  const adres = ilk ? zayifKonuAdresi(ilk.yol) : null;
  const kart = (
    <Kart ton="yesil" className="flex h-full flex-col gap-1.5">
      <span className="text-[13px] font-semibold text-yesil-metin">Zayıf konu</span>
      <span className="text-[18px] font-bold text-metin">
        {konular === null
          ? 'Kontrol ediliyor…'
          : ilk
            ? `${ilk.baslik ?? ilk.konu} · %${Math.round(ilk.oran * 100)}`
            : 'Henüz zayıf konu yok'}
      </span>
      <span className="text-[14px] text-ikincil">
        {ilk
          ? konular && konular.length > 1
            ? `${konular.length} konu tekrar bekliyor`
            : 'Deneme sınavı sonuçlarına göre'
          : 'Deneme sınavlarından sonra burada görünür'}
      </span>
    </Kart>
  );
  return adres ? (
    <Link to={adres} className="block text-inherit no-underline">
      {kart}
    </Link>
  ) : (
    kart
  );
}

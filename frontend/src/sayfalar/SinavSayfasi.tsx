import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { projeyiGetir, type Proje } from '../api';
import { Cip, Dugme, Kart, Maskot } from '../bilesenler';
import { BAGLANTI_GEREKLI, useCevrimdisi } from '../cevrimdisi/useCevrimdisi';
import type { AtifBilgisi } from '../okuyucu';
import {
  cevapTaslagiKaydet,
  sinavDetayGetir,
  sinaviBaslat,
  sinaviGonder,
} from './sinav/api';
import { CikmisSinavGorunumu } from './sinav/CikmisSinavGorunumu';
import { DegerlendirmeGorunumu } from './sinav/DegerlendirmeGorunumu';
import { GonderOnayDiyalogu } from './sinav/GonderOnayDiyalogu';
import { SoruCozumKarti, type TaslakKayitDurumu } from './sinav/SoruCozumKarti';
import type { SinavDetayi } from './sinav/tipler';
import { useIsTakip } from './sinav/useIsTakip';
import {
  atifAdresiniOlustur,
  sinavBasligi,
  sinavBicimiEtiketi,
  sinavDurumEtiketi,
  sinavHataMesaji,
  sinavTarihiBicimle,
  sureyiBicimle,
  wikiYolundanAdrese,
} from './sinav/yardimcilar';

const TASLAK_GECIKME_MS = 1000;

export default function SinavSayfasi() {
  const cevrimdisi = useCevrimdisi();
  const { projeId, dosya } = useParams<{ projeId: string; dosya: string }>();
  const navigate = useNavigate();

  const [proje, setProje] = useState<Proje | null>(null);
  const [sinav, setSinav] = useState<SinavDetayi | null>(null);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState<string | null>(null);

  const [aktifIndeks, setAktifIndeks] = useState(0);
  const [cevaplar, setCevaplar] = useState<Record<number, string>>({});
  const [kayitDurumlari, setKayitDurumlari] = useState<Record<number, TaslakKayitDurumu>>({});
  const [kayitHatalari, setKayitHatalari] = useState<Record<number, string | null>>({});

  const [kalanSaniye, setKalanSaniye] = useState<number | null>(null);

  const [baslatiliyor, setBaslatiliyor] = useState(false);
  const [baslatHata, setBaslatHata] = useState<string | null>(null);

  const [gonderOnayAcik, setGonderOnayAcik] = useState(false);
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const [gonderHata, setGonderHata] = useState<string | null>(null);

  const [degerlendirmeIsId, setDegerlendirmeIsId] = useState<number | null>(null);

  const zamanlayicilarRef = useRef<Record<number, ReturnType<typeof setTimeout>>>({});
  const cevaplarRef = useRef<Record<number, string>>({});
  cevaplarRef.current = cevaplar;

  const tumZamanlayicilariTemizle = useCallback(() => {
    for (const id of Object.values(zamanlayicilarRef.current)) {
      clearTimeout(id);
    }
    zamanlayicilarRef.current = {};
  }, []);

  useEffect(() => {
    return () => {
      tumZamanlayicilariTemizle();
    };
  }, [tumZamanlayicilariTemizle]);

  const yukle = useCallback(async () => {
    if (!projeId || !dosya) {
      setHata('Sınav bilgisi eksik.');
      setYukleniyor(false);
      return;
    }

    setYukleniyor(true);
    setHata(null);
    tumZamanlayicilariTemizle();

    try {
      const [detay, projeBilgi] = await Promise.all([
        sinavDetayGetir(projeId, dosya),
        projeyiGetir(projeId).catch(() => null),
      ]);
      setSinav(detay);
      setProje(projeBilgi);

      const ilkCevaplar: Record<number, string> = {};
      for (const s of detay.sorular) {
        ilkCevaplar[s.no] = s.cevap ?? '';
      }
      setCevaplar(ilkCevaplar);
      setKayitDurumlari({});
      setKayitHatalari({});
      setKalanSaniye(detay.oturum?.kalan_saniye ?? null);
      setDegerlendirmeIsId(detay.durum === 'degerlendiriliyor' ? detay.is_id : null);
      setAktifIndeks((onceki) =>
        detay.sorular.length > 0 ? Math.min(onceki, detay.sorular.length - 1) : 0,
      );
    } catch (err) {
      setHata(sinavHataMesaji(err, 'Sınav yüklenemedi. Lütfen tekrar dene.'));
    } finally {
      setYukleniyor(false);
    }
  }, [projeId, dosya, tumZamanlayicilariTemizle]);

  useEffect(() => {
    void yukle();
  }, [yukle]);

  // Kalan süre geri sayımı (yalnızca cevaplanıyor durumunda)
  useEffect(() => {
    if (sinav?.durum !== 'cevaplaniyor' || kalanSaniye === null || kalanSaniye <= 0) {
      return;
    }

    const aralik = setInterval(() => {
      setKalanSaniye((onceki) => {
        if (onceki === null) return null;
        return onceki > 0 ? onceki - 1 : 0;
      });
    }, 1000);

    return () => clearInterval(aralik);
  }, [sinav?.durum, kalanSaniye !== null && kalanSaniye > 0]);

  const degerlendirmeTakibi = useIsTakip(degerlendirmeIsId, () => {
    setDegerlendirmeIsId(null);
    void yukle();
  });

  const taslagiGonder = useCallback(
    async (soruNo: number, metin: string) => {
      if (!projeId || !dosya) return;
      setKayitDurumlari((onceki) => ({ ...onceki, [soruNo]: 'kaydediliyor' }));
      setKayitHatalari((onceki) => ({ ...onceki, [soruNo]: null }));

      try {
        await cevapTaslagiKaydet(projeId, dosya, soruNo, metin);
        setKayitDurumlari((onceki) => ({ ...onceki, [soruNo]: 'kaydedildi' }));
      } catch (err) {
        setKayitDurumlari((onceki) => ({ ...onceki, [soruNo]: 'hata' }));
        setKayitHatalari((onceki) => ({
          ...onceki,
          [soruNo]: sinavHataMesaji(err, 'Kaydedilemedi.'),
        }));
      }
    },
    [projeId, dosya],
  );

  const cevapDegisti = useCallback(
    (soruNo: number, yeniMetin: string, hemenKaydet = false) => {
      setCevaplar((onceki) => ({ ...onceki, [soruNo]: yeniMetin }));

      const mevcutZamanlayici = zamanlayicilarRef.current[soruNo];
      if (mevcutZamanlayici !== undefined) {
        clearTimeout(mevcutZamanlayici);
        delete zamanlayicilarRef.current[soruNo];
      }

      if (hemenKaydet) {
        void taslagiGonder(soruNo, yeniMetin);
        return;
      }

      zamanlayicilarRef.current[soruNo] = setTimeout(() => {
        delete zamanlayicilarRef.current[soruNo];
        void taslagiGonder(soruNo, yeniMetin);
      }, TASLAK_GECIKME_MS);
    },
    [taslagiGonder],
  );

  async function baslat() {
    if (!projeId || !dosya) return;
    setBaslatiliyor(true);
    setBaslatHata(null);
    try {
      const yanit = await sinaviBaslat(projeId, dosya);
      setSinav((onceki) =>
        onceki
          ? {
              ...onceki,
              durum: 'cevaplaniyor',
              oturum: yanit.oturum,
            }
          : onceki,
      );
      setKalanSaniye(yanit.oturum.kalan_saniye ?? null);
    } catch (err) {
      setBaslatHata(sinavHataMesaji(err, 'Sınav başlatılamadı. Lütfen tekrar dene.'));
    } finally {
      setBaslatiliyor(false);
    }
  }

  async function gonderOnayla() {
    if (!projeId || !dosya) return;
    setGonderiliyor(true);
    setGonderHata(null);

    try {
      // Bekleyen zamanlayıcılar varsa önce onların taslaklarını kaydet.
      const bekleyenSorular = Object.keys(zamanlayicilarRef.current).map(Number);
      tumZamanlayicilariTemizle();
      for (const no of bekleyenSorular) {
        await cevapTaslagiKaydet(projeId, dosya, no, cevaplarRef.current[no] ?? '');
      }

      const yanit = await sinaviGonder(projeId, dosya);
      setGonderOnayAcik(false);
      setSinav((onceki) =>
        onceki
          ? {
              ...onceki,
              durum: 'degerlendiriliyor',
              is_id: yanit.is_id,
            }
          : onceki,
      );
      setDegerlendirmeIsId(yanit.is_id);
    } catch (err) {
      setGonderHata(sinavHataMesaji(err, 'Cevaplar gönderilemedi. Lütfen tekrar dene.'));
    } finally {
      setGonderiliyor(false);
    }
  }

  const konuYolHaritasi = useMemo(() => {
    const harita = new Map<string, string>();
    if (!sinav) return harita;
    for (const s of sinav.sorular) {
      for (const k of s.konular) {
        if (k.yol) harita.set(k.id, k.yol);
      }
    }
    for (const ks of sinav.konu_sonuclari) {
      if (ks.yol) harita.set(ks.konu, ks.yol);
    }
    return harita;
  }, [sinav]);

  const onAtif = useCallback(
    (atif: AtifBilgisi) => {
      navigate(atifAdresiniOlustur(atif));
    },
    [navigate],
  );

  const onWikiBaglanti = useCallback(
    (hedefId: string) => {
      const yol = konuYolHaritasi.get(hedefId);
      if (!yol) return;
      const adres = wikiYolundanAdrese(yol);
      if (adres) {
        navigate(adres);
      }
    },
    [konuYolHaritasi, navigate],
  );

  const listeAdresi = projeId ? `/projeler/${encodeURIComponent(projeId)}/sinav` : '/projeler';

  if (yukleniyor) {
    return (
      <p role="status" className="mx-auto max-w-5xl py-6 text-[15px] text-ikincil">
        Sınav yükleniyor…
      </p>
    );
  }

  if (hata || !sinav) {
    return (
      <section className="mx-auto flex max-w-4xl flex-col gap-4">
        <Link
          to={listeAdresi}
          className="inline-flex min-h-[44px] items-center text-[14px] font-semibold"
        >
          ← Sınavlara dön
        </Link>
        <Kart className="flex flex-col gap-3">
          <p role="alert" className="m-0 text-[15px] font-medium text-hata">
            {hata ?? 'Sınav bulunamadı.'}
          </p>
          <div>
            <Dugme type="button" tur="sade" onClick={() => void yukle()}>
              Tekrar dene
            </Dugme>
          </div>
        </Kart>
      </section>
    );
  }

  const baslik = sinavBasligi(sinav);
  const bicim = sinavBicimiEtiketi(sinav.bicim);
  const tarih = sinavTarihiBicimle(sinav.tarih);
  const altSatir = [
    proje?.ad ?? null,
    bicim,
    `${sinav.soru_sayisi} soru`,
    tarih,
  ]
    .filter(Boolean)
    .join(' · ');

  const durumRozeti = sinavDurumEtiketi(sinav);
  const aktifSoru = sinav.sorular[aktifIndeks] ?? null;
  const bosSoruSayisi = sinav.sorular.filter(
    (s) => !(cevaplar[s.no] ?? '').trim(),
  ).length;
  const sureDoldu = sinav.durum === 'cevaplaniyor' && kalanSaniye !== null && kalanSaniye <= 0;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      {/* Prototipteki üst çubuk */}
      <header className="flex flex-wrap items-center gap-3 rounded-[18px] border border-cizgi bg-yuzey px-4 py-3 sm:px-5">
        <Link
          to={listeAdresi}
          aria-label="Sınavdan çık"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border border-cizgi text-metin no-underline hover:border-baglanti"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </Link>

        <div className="flex min-w-0 flex-1 basis-[180px] flex-col gap-0.5">
          <h1 className="m-0 truncate text-[17px] font-bold text-metin sm:text-[18px]">
            {baslik}
          </h1>
          <span className="truncate text-[13px] text-ikincil">{altSatir}</span>
        </div>

        {sinav.durum === 'cevaplaniyor' && sinav.sorular.length > 0 ? (
          <nav
            aria-label={`İlerleme: ${sinav.sorular.length} sorudan ${aktifIndeks + 1}.`}
            className="flex flex-wrap items-center gap-1.5"
          >
            {sinav.sorular.map((soru, idx) => {
              const aktif = idx === aktifIndeks;
              const dolu = (cevaplar[soru.no] ?? '').trim().length > 0;
              return (
                <button
                  key={soru.no}
                  type="button"
                  onClick={() => setAktifIndeks(idx)}
                  aria-label={`Soru ${soru.no}${dolu ? ' (yanıtlandı)' : ''}`}
                  aria-current={aktif ? 'step' : undefined}
                  className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center border-none bg-transparent px-1"
                >
                  <span
                    className={`block h-2 w-7 rounded-full transition-colors ${
                      aktif
                        ? 'bg-bordo'
                        : dolu
                          ? 'bg-fistik'
                          : 'bg-[var(--renk-anahtar-pasif)]'
                    }`}
                  />
                </button>
              );
            })}
          </nav>
        ) : (
          <Cip ton={durumRozeti.ton}>{durumRozeti.etiket}</Cip>
        )}

        {sinav.durum === 'cevaplaniyor' && kalanSaniye !== null ? (
          <div
            role={sureDoldu ? 'alert' : 'timer'}
            aria-live="off"
            className={`rounded-[12px] px-3.5 py-2 text-[14px] font-bold tabular-nums ${
              sureDoldu
                ? 'bg-seftali text-seftali-metin'
                : 'bg-zemin text-metin'
            }`}
          >
            {sureDoldu ? 'Süre doldu · 00:00' : `Kalan ${sureyiBicimle(kalanSaniye)}`}
          </div>
        ) : null}
      </header>

      {sureDoldu ? (
        <div
          role="alert"
          className="rounded-[14px] border border-[var(--renk-seftali-kart-cizgi)] bg-[var(--renk-seftali-kart-zemin)] px-4 py-3 text-[14px] font-semibold text-seftali-metin"
        >
          Önerilen sınav süresi doldu. İstersen cevaplarını tamamlamaya devam edip yine de gönderebilirsin.
        </div>
      ) : null}

      {/* Durum: hazir */}
      {sinav.durum === 'hazir' ? (
        <Kart className="mx-auto flex w-full max-w-2xl flex-col items-center gap-4 py-8 text-center">
          <Maskot boyut={112} hal="mutlu" dekoratif />
          <div className="flex flex-col gap-1.5">
            <h2 className="m-0 text-[22px] font-bold text-metin">{baslik}</h2>
            <p className="m-0 text-[15px] text-ikincil">
              {[
                `${sinav.soru_sayisi} soru`,
                sinav.sure_dakika ? `${sinav.sure_dakika} dakika` : null,
                sinav.toplam_puan ? `${sinav.toplam_puan} puan` : null,
                bicim,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <p className="m-0 max-w-md text-[14.5px] leading-relaxed text-ikincil">
            Hazır olduğunda sınavı başlatabilirsin. Yazdığın cevaplar otomatik olarak kaydedilir.
          </p>
          {baslatHata ? (
            <p role="alert" className="m-0 text-[14px] font-semibold text-hata">
              {baslatHata}
            </p>
          ) : null}
          <Dugme type="button" onClick={() => void baslat()} disabled={cevrimdisi || baslatiliyor} aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined} title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}>
            {baslatiliyor ? 'Başlatılıyor…' : 'Sınavı başlat'}
          </Dugme>
        </Kart>
      ) : null}

      {/* Durum: cevaplaniyor */}
      {sinav.durum === 'cevaplaniyor' && aktifSoru ? (
        <SoruCozumKarti
          soru={aktifSoru}
          toplamSoru={sinav.sorular.length}
          cevap={cevaplar[aktifSoru.no] ?? ''}
          kayitDurumu={kayitDurumlari[aktifSoru.no] ?? 'bosta'}
          kayitHatasi={kayitHatalari[aktifSoru.no] ?? null}
          oncekiVar={aktifIndeks > 0}
          sonrakiVar={aktifIndeks < sinav.sorular.length - 1}
          onCevapDegisti={(metin, hemen) => cevapDegisti(aktifSoru.no, metin, hemen)}
          onYenidenDene={() =>
            void taslagiGonder(aktifSoru.no, cevaplar[aktifSoru.no] ?? '')
          }
          onOnceki={() => setAktifIndeks((i) => Math.max(0, i - 1))}
          onSonraki={() =>
            setAktifIndeks((i) => Math.min(sinav.sorular.length - 1, i + 1))
          }
          onGonderAc={() => {
            setGonderHata(null);
            setGonderOnayAcik(true);
          }}
          onAtif={onAtif}
          onWikiBaglanti={onWikiBaglanti}
        />
      ) : null}

      {sinav.durum === 'cevaplaniyor' && !aktifSoru ? (
        <Kart>
          <p className="m-0 text-[15px] text-ikincil">Bu sınavda soru bulunamadı.</p>
        </Kart>
      ) : null}

      {/* Durum: degerlendiriliyor */}
      {sinav.durum === 'degerlendiriliyor' ? (
        <Kart
          role="status"
          aria-live="polite"
          className="mx-auto flex w-full max-w-xl flex-col items-center gap-4 py-10 text-center"
        >
          <Maskot boyut={112} hal="okuyor" dekoratif />
          <h2 className="m-0 text-[20px] font-bold text-metin">
            Sınavın değerlendiriliyor…
          </h2>
          <p className="m-0 text-[14.5px] leading-relaxed text-ikincil">
            {degerlendirmeTakibi.kayit?.ilerleme_metni ||
              'Cevapların ölçütlere göre inceleniyor. Bitince sonuçlar burada açılacak.'}
          </p>
          {degerlendirmeTakibi.hata ? (
            <div className="flex flex-col items-center gap-3">
              <p role="alert" className="m-0 text-[14px] font-semibold text-hata">
                {degerlendirmeTakibi.hata}
              </p>
              <Dugme type="button" tur="sade" onClick={() => void yukle()}>
                Sayfayı yenile
              </Dugme>
            </div>
          ) : null}
        </Kart>
      ) : null}

      {/* Durum: degerlendirildi */}
      {sinav.durum === 'degerlendirildi' ? (
        <DegerlendirmeGorunumu
          sinav={sinav}
          onAtif={onAtif}
          onWikiBaglanti={onWikiBaglanti}
        />
      ) : null}

      {/* Durum: cikmis */}
      {sinav.durum === 'cikmis' ? (
        <CikmisSinavGorunumu
          sorular={sinav.sorular}
          onAtif={onAtif}
          onWikiBaglanti={onWikiBaglanti}
        />
      ) : null}

      <GonderOnayDiyalogu
        acik={gonderOnayAcik}
        toplamSoru={sinav.sorular.length}
        bosSoruSayisi={bosSoruSayisi}
        gonderiliyor={gonderiliyor}
        hata={gonderHata}
        onVazgec={() => setGonderOnayAcik(false)}
        onOnayla={() => void gonderOnayla()}
      />
    </div>
  );
}

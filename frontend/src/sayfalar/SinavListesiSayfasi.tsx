import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { projeyiGetir, type Proje } from '../api';
import { Cip, Dugme, Kart, Maskot } from '../bilesenler';
import { sinavlariGetir, zayifKonulariGetir } from './sinav/api';
import type { SinavOzeti, ZayifKonu } from './sinav/tipler';
import { useIsTakip } from './sinav/useIsTakip';
import { YeniDenemeDiyalogu } from './sinav/YeniDenemeDiyalogu';
import {
  sinavBasligi,
  sinavBicimiEtiketi,
  sinavDurumEtiketi,
  sinavHataMesaji,
  sinavTarihiBicimle,
} from './sinav/yardimcilar';
import { ZayifKonularKutusu } from './sinav/ZayifKonularKutusu';

export default function SinavListesiSayfasi() {
  const { projeId } = useParams<{ projeId: string }>();

  const [proje, setProje] = useState<Proje | null>(null);
  const [sinavlar, setSinavlar] = useState<SinavOzeti[]>([]);
  const [zayifKonular, setZayifKonular] = useState<ZayifKonu[]>([]);

  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState<string | null>(null);
  const [zayifYukleniyor, setZayifYukleniyor] = useState(true);
  const [zayifHata, setZayifHata] = useState<string | null>(null);

  const [diyalogAcik, setDiyalogAcik] = useState(false);
  const [hazirlamaIsId, setHazirlamaIsId] = useState<number | null>(null);

  const listeyiYenile = useCallback(async () => {
    if (!projeId) return;
    try {
      const veri = await sinavlariGetir(projeId);
      setSinavlar(veri.sinavlar);
      const aktifHazirlama = veri.hazirlaniyor?.[0]?.is_id ?? null;
      setHazirlamaIsId(aktifHazirlama);
    } catch (err) {
      setHata(sinavHataMesaji(err, 'Sınav listesi yenilenemedi.'));
    }
  }, [projeId]);

  const yukle = useCallback(async () => {
    if (!projeId) return;
    setYukleniyor(true);
    setHata(null);
    setZayifYukleniyor(true);
    setZayifHata(null);

    try {
      const projeVeri = await projeyiGetir(projeId);
      setProje(projeVeri);

      if (projeVeri.tur !== 'ders') {
        setYukleniyor(false);
        setZayifYukleniyor(false);
        return;
      }

      const [sinavSonuc, zayifSonuc] = await Promise.allSettled([
        sinavlariGetir(projeId),
        zayifKonulariGetir(projeId),
      ]);

      if (sinavSonuc.status === 'fulfilled') {
        setSinavlar(sinavSonuc.value.sinavlar);
        const aktifHazirlama = sinavSonuc.value.hazirlaniyor?.[0]?.is_id ?? null;
        setHazirlamaIsId(aktifHazirlama);
      } else {
        setHata(sinavHataMesaji(sinavSonuc.reason, 'Sınav listesi alınamadı.'));
      }

      if (zayifSonuc.status === 'fulfilled') {
        setZayifKonular(zayifSonuc.value.konular);
      } else {
        setZayifHata(sinavHataMesaji(zayifSonuc.reason, 'Zayıf konular alınamadı.'));
      }
    } catch (err) {
      setHata(sinavHataMesaji(err, 'Ders bilgileri alınamadı.'));
    } finally {
      setYukleniyor(false);
      setZayifYukleniyor(false);
    }
  }, [projeId]);

  useEffect(() => {
    void yukle();
  }, [yukle]);

  const hazirlamaTakibi = useIsTakip(hazirlamaIsId, () => {
    setHazirlamaIsId(null);
    void listeyiYenile();
  });

  if (yukleniyor) {
    return (
      <p role="status" className="mx-auto max-w-5xl py-6 text-[15px] text-ikincil">
        Sınavlar yükleniyor…
      </p>
    );
  }

  if (hata && !proje) {
    return (
      <section className="mx-auto flex max-w-5xl flex-col gap-4">
        <Link
          to="/projeler"
          className="inline-flex min-h-[44px] items-center text-[14px] font-semibold"
        >
          ← Projelere dön
        </Link>
        <Kart className="flex flex-col gap-3">
          <p role="alert" className="m-0 text-[15px] font-medium text-hata">
            {hata}
          </p>
          <div>
            <Dugme tur="sade" onClick={() => void yukle()}>
              Tekrar dene
            </Dugme>
          </div>
        </Kart>
      </section>
    );
  }

  if (proje && proje.tur !== 'ders') {
    return (
      <section className="mx-auto flex max-w-4xl flex-col gap-4">
        <Link
          to={`/projeler/${encodeURIComponent(proje.id)}`}
          className="inline-flex min-h-[44px] items-center text-[14px] font-semibold"
        >
          ← {proje.ad} sayfasına dön
        </Link>
        <Kart className="flex flex-col gap-2">
          <h1 className="m-0 text-[20px] font-bold text-metin">
            Sınav modu yalnızca ders projelerinde kullanılır
          </h1>
          <p className="m-0 text-[15px] text-ikincil">
            Deneme sınavı oluşturmak ve zayıf konuları takip etmek için bir ders projesi açabilirsin.
          </p>
        </Kart>
      </section>
    );
  }

  const projeBaslik = proje?.ad ?? projeId ?? 'Ders';

  return (
    <section aria-labelledby="sinav-listesi-baslik" className="mx-auto flex max-w-5xl flex-col gap-6">
      <header className="flex flex-wrap items-center gap-3 rounded-[18px] border border-cizgi bg-yuzey p-4 md:p-5">
        <Link
          to={projeId ? `/projeler/${encodeURIComponent(projeId)}` : '/projeler'}
          aria-label={`${projeBaslik} projesine dön`}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border border-cizgi text-metin no-underline hover:border-baglanti"
        >
          ←
        </Link>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[13px] font-semibold text-ikincil">{projeBaslik}</span>
          <h1 id="sinav-listesi-baslik" className="m-0 text-[22px] font-bold text-metin sm:text-[26px]">
            Sınavlar
          </h1>
        </div>
        <Dugme type="button" onClick={() => setDiyalogAcik(true)}>
          Yeni deneme sınavı
        </Dugme>
      </header>

      {hazirlamaTakibi.suruyor ? (
        <Kart
          role="status"
          aria-live="polite"
          className="flex items-center gap-4 border-[var(--renk-pembe-kart-cizgi)] bg-[var(--renk-pembe-kart-zemin)]"
        >
          <Maskot boyut={72} hal="dusunceli" dekoratif />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-[15px] font-bold text-metin">Sınav hazırlanıyor…</span>
            <span className="text-[13.5px] text-ikincil">
              {hazirlamaTakibi.kayit?.ilerleme_metni ||
                'Ders notlarına ve kaynaklarına göre sorular hazırlanıyor.'}
            </span>
          </div>
        </Kart>
      ) : null}

      {hazirlamaTakibi.hata ? (
        <Kart className="flex flex-wrap items-center justify-between gap-3 border-hata/30 bg-hata-zemin">
          <p role="alert" className="m-0 text-[14px] font-semibold text-hata">
            {hazirlamaTakibi.hata}
          </p>
          <Dugme type="button" tur="sade" onClick={() => setHazirlamaIsId(null)}>
            Kapat
          </Dugme>
        </Kart>
      ) : null}

      {hata ? (
        <Kart className="flex flex-wrap items-center justify-between gap-3 border-hata/30 bg-hata-zemin">
          <p role="alert" className="m-0 text-[14px] font-semibold text-hata">
            {hata}
          </p>
          <Dugme type="button" tur="sade" onClick={() => void yukle()}>
            Tekrar dene
          </Dugme>
        </Kart>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.35fr_1fr] lg:items-start">
        <section aria-labelledby="sinavlar-bolum-baslik" className="flex flex-col gap-3">
          <h2 id="sinavlar-bolum-baslik" className="m-0 text-[18px] font-bold text-metin">
            Deneme ve çıkmış sınavlar
          </h2>

          {sinavlar.length === 0 ? (
            <Kart className="flex flex-col items-start gap-3">
              <p className="m-0 text-[15px] font-semibold text-metin">
                Bu derste henüz sınav yok
              </p>
              <p className="m-0 text-[14px] leading-relaxed text-ikincil">
                “Yeni deneme sınavı” düğmesiyle ders notlarına göre kendi vize veya final provanı hazırlayabilirsin.
              </p>
              <Dugme type="button" onClick={() => setDiyalogAcik(true)}>
                Yeni deneme sınavı
              </Dugme>
            </Kart>
          ) : (
            <div className="flex flex-col gap-3">
              {sinavlar.map((sinav) => {
                const durum = sinavDurumEtiketi(sinav);
                const tarih = sinavTarihiBicimle(sinav.tarih);
                const bicim = sinavBicimiEtiketi(sinav.bicim);
                const altBilgiler = [
                  tarih,
                  bicim,
                  `${sinav.soru_sayisi} soru`,
                  sinav.sure_dakika ? `${sinav.sure_dakika} dk` : null,
                ].filter(Boolean);

                return (
                  <Link
                    key={sinav.dosya}
                    to={`/projeler/${encodeURIComponent(sinav.proje_id)}/sinav/${encodeURIComponent(sinav.dosya)}`}
                    className="flex min-h-[72px] flex-col gap-2 rounded-[18px] border border-cizgi bg-yuzey p-4 text-metin no-underline transition-colors hover:border-baglanti sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[16px] font-bold text-metin">
                          {sinavBasligi(sinav)}
                        </span>
                        <Cip ton={sinav.sinav_turu === 'cikmis' ? 'seftali' : 'sade'}>
                          {sinav.sinav_turu === 'cikmis' ? 'Çıkmış' : 'Deneme'}
                        </Cip>
                      </div>
                      <span className="text-[13.5px] text-ikincil">
                        {altBilgiler.join(' · ')}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <Cip ton={durum.ton}>{durum.etiket}</Cip>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        <ZayifKonularKutusu
          konular={zayifKonular}
          yukleniyor={zayifYukleniyor}
          hata={zayifHata}
          projeId={projeId}
          onDenemeBasladi={(isId) => {
            setHazirlamaIsId(isId);
            void listeyiYenile();
          }}
        />
      </div>

      {projeId ? (
        <YeniDenemeDiyalogu
          acik={diyalogAcik}
          projeId={projeId}
          onKapat={() => setDiyalogAcik(false)}
          onBasladi={(yeniIsId) => {
            setDiyalogAcik(false);
            setHazirlamaIsId(yeniIsId);
          }}
        />
      ) : null}
    </section>
  );
}

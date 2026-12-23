import { useEffect, useState } from 'react';
import { Cip, Dugme, Kart } from '../../bilesenler';
import { KurallarDiyalogu } from './KurallarDiyalogu';
import {
  hepsiniIndir,
  kurallariGetir,
  yedekDurumunuGetir,
  type KurallarYaniti,
  type YedekDurumu,
} from './api';

function sadeZaman(iso: string): string {
  const tarih = new Date(iso);
  if (Number.isNaN(tarih.getTime())) return '';

  const simdi = new Date();
  const bugunBas = new Date(simdi.getFullYear(), simdi.getMonth(), simdi.getDate()).getTime();
  const hedefBas = new Date(tarih.getFullYear(), tarih.getMonth(), tarih.getDate()).getTime();
  const gunFarki = Math.round((bugunBas - hedefBas) / 86_400_000);

  const saat = new Intl.DateTimeFormat('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(tarih);

  if (gunFarki === 0) return `bugün ${saat}`;
  if (gunFarki === 1) return `dün ${saat}`;

  const gunAy = new Intl.DateTimeFormat('tr-TR', {
    day: 'numeric',
    month: 'long',
  }).format(tarih);
  return `${gunAy} ${saat}`;
}

function kurallarOzeti(maddeler: string[]): string {
  if (maddeler.length === 0) {
    return 'Henüz kalıcı kural eklenmedi';
  }
  if (maddeler.length === 1) {
    return `“${maddeler[0]}”`;
  }
  return `“${maddeler[0]}” ve ${maddeler.length - 1} kural daha`;
}

/**
 * Ayarlar ekranındaki gece yedeği, toplu indirme ve kalıcı kurallar kartı.
 */
export function YedeklerVeKurallarKarti() {
  const [yedekDurumu, setYedekDurumu] = useState<YedekDurumu | null>(null);
  const [yedekYukleniyor, setYedekYukleniyor] = useState(true);
  const [yedekHata, setYedekHata] = useState<string | null>(null);

  const [maddeler, setMaddeler] = useState<string[]>([]);
  const [kurallarYukleniyor, setKurallarYukleniyor] = useState(true);
  const [kurallarHata, setKurallarHata] = useState<string | null>(null);

  const [indirmeHata, setIndirmeHata] = useState<string | null>(null);

  const [diyalogAcik, setDiyalogAcik] = useState(false);

  useEffect(() => {
    const denetleyici = new AbortController();

    async function yukle() {
      const [yedekSonuc, kurallarSonuc] = await Promise.allSettled([
        yedekDurumunuGetir(denetleyici.signal),
        kurallariGetir(denetleyici.signal),
      ]);

      if (denetleyici.signal.aborted) return;

      if (yedekSonuc.status === 'fulfilled') {
        setYedekDurumu(yedekSonuc.value);
        setYedekHata(null);
      } else {
        setYedekDurumu({ durum: 'bilinmiyor' });
        setYedekHata('Yedek durumu şu an okunamadı.');
      }
      setYedekYukleniyor(false);

      if (kurallarSonuc.status === 'fulfilled') {
        setMaddeler(kurallarSonuc.value.maddeler);
        setKurallarHata(null);
      } else {
        setKurallarHata('Kurallar şu an okunamadı.');
      }
      setKurallarYukleniyor(false);
    }

    void yukle();
    return () => denetleyici.abort();
  }, []);

  function indirTiklandi() {
    setIndirmeHata(null);
    try {
      hepsiniIndir();
    } catch {
      setIndirmeHata('İndirme başlatılamadı. Lütfen tekrar dene.');
    }
  }

  function kurallarKaydedildi(yanit: KurallarYaniti) {
    setMaddeler(yanit.maddeler);
    setKurallarHata(null);
    setDiyalogAcik(false);
  }

  function yedekAciklamasi(): string {
    if (yedekYukleniyor) return 'Yedek durumu kontrol ediliyor…';
    if (yedekHata) return yedekHata;
    if (!yedekDurumu || yedekDurumu.durum === 'bilinmiyor') {
      return 'Tüm notların her gece yedeklenir · henüz yedek kaydı yok';
    }
    const sonBasarili = yedekDurumu.son_basarili ? sadeZaman(yedekDurumu.son_basarili) : '';
    if (yedekDurumu.durum === 'basarili') {
      return sonBasarili
        ? `Tüm notların her gece yedeklenir · son: ${sonBasarili}`
        : 'Tüm notların her gece yedeklenir';
    }
    return sonBasarili
      ? `Son yedek denemesi tamamlanamadı · son başarılı: ${sonBasarili}`
      : 'Son yedek denemesi tamamlanamadı';
  }

  const uzakYedekYok =
    !yedekYukleniyor &&
    !yedekHata &&
    yedekDurumu !== null &&
    yedekDurumu.durum !== 'bilinmiyor' &&
    yedekDurumu.uzak_hedef === false;

  return (
    <>
      <Kart aria-labelledby="yedekler-baslik" className="flex flex-col gap-3">
        <h2 id="yedekler-baslik" className="m-0 text-[18px] font-extrabold text-metin">
          Yedekler ve kurallar
        </h2>

        {/* Gece yedeği */}
        <div className="flex flex-col gap-2 border-t border-ince-cizgi pt-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[15px] font-semibold text-metin">Gece yedeği</span>
              <span className="text-[13px] text-ikincil">{yedekAciklamasi()}</span>
            </div>
            {!yedekYukleniyor && !yedekHata && yedekDurumu ? (
              yedekDurumu.durum === 'basarili' ? (
                <Cip ton="yesil">Güncel</Cip>
              ) : yedekDurumu.durum === 'hata' ? (
                <Cip ton="hata">Sorun var</Cip>
              ) : (
                <Cip ton="sade">Bekleniyor</Cip>
              )
            ) : null}
          </div>
          {uzakYedekYok ? (
            <div>
              <Cip ton="seftali">Yalnızca sunucuda tutuluyor</Cip>
            </div>
          ) : null}
        </div>

        {/* Hepsini indir */}
        <div className="flex flex-col gap-2 border-t border-ince-cizgi pt-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[15px] font-semibold text-metin">Hepsini indir</span>
              <span className="text-[13px] text-ikincil">
                Notlar, kaynaklar ve ansiklopedi tek dosyada
              </span>
            </div>
            <Dugme
              type="button"
              tur="sade"
              onClick={indirTiklandi}
            >
              İndir
            </Dugme>
          </div>
          {indirmeHata ? (
            <p role="alert" className="m-0 text-[13px] font-medium text-hata">
              {indirmeHata}
            </p>
          ) : null}
        </div>

        {/* Kalıcı kurallarım */}
        <div className="flex flex-col gap-2 border-t border-ince-cizgi pt-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[15px] font-semibold text-metin">Kalıcı kurallarım</span>
              <span className="text-[13px] text-ikincil">
                {kurallarYukleniyor
                  ? 'Kurallar yükleniyor…'
                  : kurallarHata ?? kurallarOzeti(maddeler)}
              </span>
            </div>
            <Dugme
              type="button"
              tur="sade"
              onClick={() => setDiyalogAcik(true)}
              disabled={kurallarYukleniyor}
            >
              Düzenle
            </Dugme>
          </div>
        </div>
      </Kart>

      <KurallarDiyalogu
        acik={diyalogAcik}
        baslangicMaddeler={maddeler}
        onKapat={() => setDiyalogAcik(false)}
        onKaydedildi={kurallarKaydedildi}
      />
    </>
  );
}

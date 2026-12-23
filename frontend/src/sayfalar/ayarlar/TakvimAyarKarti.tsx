import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiHatasi } from '../../api/istemci';
import { takvimAyarlariniGetir, takvimAyarlariniKaydet } from '../../api/takvim';
import type { TakvimAyarlari } from '../../api/tipler';
import { Anahtar, Dugme, Kart } from '../../bilesenler';
import {
  BILDIRIM_SESI_YOLU,
  bildirimSesiAcikMi,
  bildirimSesiCal,
  bildirimSesiniAyarla,
} from '../../kabuk/bildirimSesi';
import { TakvimIkonu } from '../takvim/takvimIkonlari';
import { gecerliSaat } from '../takvim/tarih';

const HATIRLATMA_SECENEKLERI: Array<[string, string]> = [
  ['', 'Kapalı'],
  ['5', '5 dk önce'],
  ['10', '10 dk önce'],
  ['15', '15 dk önce'],
  ['30', '30 dk önce'],
  ['60', '60 dk önce'],
];

const GIRDI_SINIFI =
  'min-h-[44px] rounded-[12px] border border-cizgi bg-yuzey px-2.5 text-[15px] text-metin disabled:opacity-55';

function ayarMi(v: unknown): v is TakvimAyarlari {
  return !!v && typeof v === 'object' && 'gunluk_sinir_dk' in v && 'sabah_saati' in v;
}

interface SaatAlaniOzellikleri {
  etiket: string;
  deger: string;
  disabled: boolean;
  /** Başarıyla kaydedildiyse true döner. */
  onKaydet: (yeni: string) => Promise<boolean>;
}

/** Saat alanı: değişiklik yazılırken yerelde durur, alandan çıkınca kaydedilir. */
function SaatAlani({ etiket, deger, disabled, onKaydet }: SaatAlaniOzellikleri) {
  const [metin, setMetinDurumu] = useState(deger);
  // Alandan çıkış, yazmanın hemen ardından gelirse son değeri kaçırmamak için.
  const sonMetin = useRef(deger);
  const setMetin = (yeni: string) => {
    sonMetin.current = yeni;
    setMetinDurumu(yeni);
  };
  useEffect(() => {
    sonMetin.current = deger;
    setMetinDurumu(deger);
  }, [deger]);

  async function cik() {
    const yeni = sonMetin.current;
    if (yeni === deger) return;
    const tamam = await onKaydet(yeni);
    if (!tamam) setMetin(deger);
  }

  return (
    <input
      type="time"
      aria-label={etiket}
      value={metin}
      disabled={disabled}
      onChange={(olay) => setMetin(olay.target.value)}
      onBlur={() => void cik()}
      className={GIRDI_SINIFI}
    />
  );
}

function Satir({ etiket, children, aciklama }: { etiket: string; aciklama?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-[44px] flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[15px] font-semibold text-metin">{etiket}</span>
        {aciklama ? <span className="text-[13px] text-ikincil">{aciklama}</span> : null}
      </div>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}

/** Takvim bildirimleri ve çalışma sınırı ayarları; her değişiklik hemen kaydedilir. */
export function TakvimAyarKarti() {
  const [ayar, setAyar] = useState<TakvimAyarlari | null>(null);
  const [yuklemeHatasi, setYuklemeHatasi] = useState(false);
  const [deneme, setDeneme] = useState(0);
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [mesaj, setMesaj] = useState('');
  const [hata, setHata] = useState('');
  const [saat, setSaat] = useState('1');
  const [dakika, setDakika] = useState('0');
  const [sesAcik, setSesAcik] = useState(() => bildirimSesiAcikMi());

  const sinirAlaninaYaz = (dk: number) => {
    setSaat(String(Math.floor(dk / 60)));
    setDakika(String(dk % 60));
  };

  useEffect(() => {
    const denetleyici = new AbortController();
    setYuklemeHatasi(false);
    takvimAyarlariniGetir()
      .then((yanit) => {
        if (denetleyici.signal.aborted) return;
        if (ayarMi(yanit)) {
          setAyar(yanit);
          sinirAlaninaYaz(yanit.gunluk_sinir_dk);
        } else {
          setYuklemeHatasi(true);
        }
      })
      .catch(() => {
        if (!denetleyici.signal.aborted) setYuklemeHatasi(true);
      });
    return () => denetleyici.abort();
  }, [deneme]);

  const kaydet = useCallback(async (yeni: TakvimAyarlari): Promise<boolean> => {
    setKaydediliyor(true);
    setHata('');
    setMesaj('');
    try {
      const kaydedilen = await takvimAyarlariniKaydet(yeni);
      const son = ayarMi(kaydedilen) ? kaydedilen : yeni;
      setAyar(son);
      sinirAlaninaYaz(son.gunluk_sinir_dk);
      setMesaj('Kaydedildi');
      return true;
    } catch (err) {
      setHata(err instanceof ApiHatasi ? err.mesaj : 'Ayarlar kaydedilemedi.');
      return false;
    } finally {
      setKaydediliyor(false);
    }
  }, []);

  if (!ayar) {
    return (
      <Kart aria-labelledby="takvim-ayar-baslik" className="flex flex-col gap-3">
        <h2 id="takvim-ayar-baslik" className="m-0 text-[18px] font-extrabold text-metin">Takvim</h2>
        {yuklemeHatasi ? (
          <div className="flex flex-wrap items-center gap-2 text-sm text-ikincil">
            <span>Takvim ayarları yüklenemedi.</span>
            <Dugme tur="sade" onClick={() => setDeneme(deneme + 1)}>Tekrar dene</Dugme>
          </div>
        ) : (
          <p role="status" className="m-0 text-sm text-ikincil">Yükleniyor…</p>
        )}
      </Kart>
    );
  }

  const saatKaydet = (
    alan:
      | 'sabah_saati'
      | 'aksam_saati'
      | 'sessiz_baslangic'
      | 'sessiz_bitis'
      | 'haftalik_davet_saati'
      | 'calisma_baslangic'
      | 'calisma_bitis',
  ) =>
    async (yeni: string) => {
      if (!gecerliSaat(yeni)) {
        setMesaj('');
        setHata('Saat SS:DD biçiminde olmalı, örneğin 08:30.');
        return false;
      }
      if (alan === 'calisma_baslangic' && yeni >= ayar.calisma_bitis) {
        setMesaj('');
        setHata('Çalışma saatlerinde başlangıç bitişten önce olmalı.');
        return false;
      }
      if (alan === 'calisma_bitis' && ayar.calisma_baslangic >= yeni) {
        setMesaj('');
        setHata('Çalışma saatlerinde başlangıç bitişten önce olmalı.');
        return false;
      }
      return kaydet({ ...ayar, [alan]: yeni });
    };

  async function sinirKaydet() {
    if (!ayar) return;
    const s = Number(saat);
    const d = Number(dakika);
    const gecerli =
      saat.trim() !== '' && dakika.trim() !== '' && Number.isInteger(s) && Number.isInteger(d)
      && d >= 0 && d <= 59 && s * 60 + d >= 60 && s * 60 + d <= 960;
    if (!gecerli) {
      setMesaj('');
      setHata('Günlük çalışma sınırı 1 ile 16 saat arasında olmalı.');
      sinirAlaninaYaz(ayar.gunluk_sinir_dk);
      return;
    }
    if (s * 60 + d === ayar.gunluk_sinir_dk) return;
    if (!(await kaydet({ ...ayar, gunluk_sinir_dk: s * 60 + d }))) sinirAlaninaYaz(ayar.gunluk_sinir_dk);
  }

  const anahtar = (alan: 'sabah_ozeti' | 'aksam_notu' | 'haftalik_davet' | 'aylik_davet' | 'sinav_daveti') =>
    (acik: boolean) => void kaydet({ ...ayar, [alan]: acik });

  return (
    <Kart aria-labelledby="takvim-ayar-baslik" className="flex flex-col gap-3">
      <h2 id="takvim-ayar-baslik" className="m-0 text-[18px] font-extrabold text-metin">Takvim</h2>
      <p className="m-0 text-sm text-ikincil">
        Bildirimlerin telefona gelmesi için Bildirimler kartından bu cihaza izin vermen gerekir.
      </p>

      <Satir etiket="Günlük çalışma sınırı" aciklama="Bir günde planlayacağın en fazla süre (1–16 saat)">
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={16}
          aria-label="Günlük sınır, saat"
          value={saat}
          disabled={kaydediliyor}
          onChange={(olay) => setSaat(olay.target.value)}
          onBlur={() => void sinirKaydet()}
          className={`${GIRDI_SINIFI} w-16`}
        />
        <span className="text-sm text-ikincil">sa</span>
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={59}
          aria-label="Günlük sınır, dakika"
          value={dakika}
          disabled={kaydediliyor}
          onChange={(olay) => setDakika(olay.target.value)}
          onBlur={() => void sinirKaydet()}
          className={`${GIRDI_SINIFI} w-16`}
        />
        <span className="text-sm text-ikincil">dk</span>
      </Satir>

      <Satir etiket="Çalışma saatleri" aciklama="Boşluklara yerleştirme bu saatleri kullanır.">
        <SaatAlani
          etiket="Çalışma saatleri başlangıcı"
          deger={ayar.calisma_baslangic}
          disabled={kaydediliyor}
          onKaydet={saatKaydet('calisma_baslangic')}
        />
        <span aria-hidden="true" className="text-ikincil">–</span>
        <SaatAlani
          etiket="Çalışma saatleri bitişi"
          deger={ayar.calisma_bitis}
          disabled={kaydediliyor}
          onKaydet={saatKaydet('calisma_bitis')}
        />
      </Satir>

      <div className="grid gap-1 border-t border-cizgi pt-3">
        <Anahtar
          id="takvim-sabah-ozeti"
          etiket="Sabah özeti"
          aciklama="Günün etkinlik, görev ve kart özeti"
          acik={ayar.sabah_ozeti}
          disabled={kaydediliyor}
          onDegis={anahtar('sabah_ozeti')}
        />
        <Satir etiket="Sabah özeti saati">
          <SaatAlani
            etiket="Sabah özeti saati"
            deger={ayar.sabah_saati}
            disabled={kaydediliyor}
            onKaydet={saatKaydet('sabah_saati')}
          />
        </Satir>
        <Anahtar
          id="takvim-aksam-notu"
          etiket="Akşam notu"
          aciklama="Bugün bitmeyen görevler için hatırlatma"
          acik={ayar.aksam_notu}
          disabled={kaydediliyor}
          onDegis={anahtar('aksam_notu')}
        />
        <Satir etiket="Akşam notu saati">
          <SaatAlani
            etiket="Akşam notu saati"
            deger={ayar.aksam_saati}
            disabled={kaydediliyor}
            onKaydet={saatKaydet('aksam_saati')}
          />
        </Satir>
      </div>

      <div className="grid gap-1 border-t border-cizgi pt-3">
        <Satir etiket="Saatli işler için hatırlatma" aciklama="Görev ve etkinliklerde ayrıca değiştirilebilir.">
          <select
            aria-label="Saatli işler için hatırlatma"
            value={ayar.etkinlik_hatirlat_dk === null ? '' : String(ayar.etkinlik_hatirlat_dk)}
            disabled={kaydediliyor}
            onChange={(olay) =>
              void kaydet({
                ...ayar,
                etkinlik_hatirlat_dk: olay.target.value === '' ? null : Number(olay.target.value),
              })
            }
            className={GIRDI_SINIFI}
          >
            {HATIRLATMA_SECENEKLERI.map(([deger, etiket]) => (
              <option key={deger} value={deger}>{etiket}</option>
            ))}
          </select>
        </Satir>
        <Satir etiket="Sessiz saatler" aciklama="Bu aralıkta bildirim gönderilmez">
          <SaatAlani
            etiket="Sessiz saatler başlangıcı"
            deger={ayar.sessiz_baslangic}
            disabled={kaydediliyor}
            onKaydet={saatKaydet('sessiz_baslangic')}
          />
          <span aria-hidden="true" className="text-ikincil">–</span>
          <SaatAlani
            etiket="Sessiz saatler bitişi"
            deger={ayar.sessiz_bitis}
            disabled={kaydediliyor}
            onKaydet={saatKaydet('sessiz_bitis')}
          />
        </Satir>
      </div>

      <div className="grid gap-1 border-t border-cizgi pt-3">
        <Anahtar
          id="takvim-haftalik-davet"
          etiket="Haftalık plan daveti"
          aciklama="Her Pazar haftayı birlikte planlamayı önerir"
          acik={ayar.haftalik_davet}
          disabled={kaydediliyor}
          onDegis={anahtar('haftalik_davet')}
        />
        <Satir etiket="Haftalık davet saati (Pazar)">
          <SaatAlani
            etiket="Haftalık davet saati"
            deger={ayar.haftalik_davet_saati}
            disabled={kaydediliyor}
            onKaydet={saatKaydet('haftalik_davet_saati')}
          />
        </Satir>
        <Anahtar
          id="takvim-aylik-davet"
          etiket="Aylık hedef daveti"
          aciklama="Ayın 1’inde hedefleri belirlemeyi önerir"
          acik={ayar.aylik_davet}
          disabled={kaydediliyor}
          onDegis={anahtar('aylik_davet')}
        />
        <Anahtar
          id="takvim-sinav-daveti"
          etiket="Sınav daveti"
          aciklama="Yaklaşan sınav için çalışma planı önerir"
          acik={ayar.sinav_daveti}
          disabled={kaydediliyor}
          onDegis={anahtar('sinav_daveti')}
        />
      </div>

      <div className="grid gap-2 border-t border-cizgi pt-3">
        <Anahtar
          id="takvim-bildirim-sesi"
          etiket="Bildirim sesi"
          aciklama="Uygulama kapalıyken telefonun bildirim sesi çalar. Bu sesi kullanmak için dosyayı indir, sonra Android Ayarlar → Uygulamalar → İkinci Beyin → Bildirimler → Takvim'den sesi seç."
          acik={sesAcik}
          onDegis={(acik) => {
            bildirimSesiniAyarla(acik);
            setSesAcik(acik);
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Dugme tur="sade" onClick={() => bildirimSesiCal()}>
            <TakvimIkonu ad="volume-2" boyut={16} />
            <span>Dinle</span>
          </Dugme>
          <a
            href={BILDIRIM_SESI_YOLU}
            download="ikinci-beyin-hatirlatma.ogg"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-cizgi px-3 text-[14px] font-bold text-metin no-underline hover:bg-yuzey"
          >
            <TakvimIkonu ad="download" boyut={16} />
            <span>Sesi indir</span>
          </a>
        </div>
      </div>

      {hata ? <p role="alert" className="m-0 text-sm text-hata">{hata}</p> : null}
      {mesaj ? <p role="status" className="m-0 text-sm text-ikincil">{mesaj}</p> : null}
    </Kart>
  );
}

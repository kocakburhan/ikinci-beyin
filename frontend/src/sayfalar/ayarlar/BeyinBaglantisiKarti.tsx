import { useEffect, useState } from 'react';
import { beyinAyarlariniGetir, beyinAyarlariniKaydet, beyinDurumunuGetir } from '../../api';
import type { BeyinAyarlari, BeyinDurumu, KotaPenceresi } from '../../api/tipler';
import { Anahtar, Cip, Kart } from '../../bilesenler';
import { kotaCubukRengi, yenilenmeMetni, yuzdeSinirla } from './beyinYardimcilari';

type BaglantiBilgisi = Pick<BeyinDurumu, 'bagli' | 'kota'>;

function Pencere({ etiket, pencere, simdi }: { etiket: string; pencere: KotaPenceresi; simdi?: Date }) {
  const yuzde = yuzdeSinirla(pencere.kalan_yuzde);
  const yenilenme = yenilenmeMetni(pencere.sifirlanma_zamani, simdi);
  const cubukRengi = kotaCubukRengi(yuzde);
  return (
    <div className="flex flex-col gap-1.5 border-t border-ince-cizgi py-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[15px] font-semibold text-metin">{etiket}</span>
        <span className="text-[13px] font-semibold text-metin">%{yuzde} kaldı</span>
      </div>
      <div
        role="progressbar"
        aria-label={`${etiket} kalan kullanım`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={yuzde}
        className="h-2 w-full overflow-hidden rounded-full bg-toz-pembe"
      >
        <div className={`h-full rounded-full transition-all ${cubukRengi}`} style={{ width: `${yuzde}%` }} />
      </div>
      {yenilenme && <span className="text-[13px] text-ikincil">{yenilenme}</span>}
    </div>
  );
}

function BaglantiBolumu({
  id,
  baslik,
  baglanti,
  simdi,
  bosMesaj,
}: {
  id: string;
  baslik: string;
  baglanti: BaglantiBilgisi;
  simdi?: Date;
  bosMesaj?: string;
}) {
  return (
    <section aria-labelledby={`${id}-baslik`} className="flex flex-col gap-2 border-t border-ince-cizgi pt-2.5">
      <div className="flex items-center gap-2.5">
        <h3 id={`${id}-baslik`} className="m-0 grow text-[15px] font-semibold text-metin">
          {baslik}
        </h3>
        <Cip ton={baglanti.bagli ? 'yesil' : 'sade'}>{baglanti.bagli ? 'Bağlı' : 'Bağlı değil'}</Cip>
      </div>
      {!baglanti.bagli && bosMesaj && (
        <p className="m-0 text-[14px] leading-relaxed text-ikincil">{bosMesaj}</p>
      )}
      {baglanti.bagli && (
        <div className="flex flex-col">
          {baglanti.kota.bes_saatlik && (
            <Pencere etiket="5 saatlik kullanım" pencere={baglanti.kota.bes_saatlik} simdi={simdi} />
          )}
          {baglanti.kota.haftalik && (
            <Pencere etiket="Haftalık kullanım" pencere={baglanti.kota.haftalik} simdi={simdi} />
          )}
          {!baglanti.kota.bes_saatlik && !baglanti.kota.haftalik && (
            <p className="m-0 text-[14px] text-ikincil">Kullanım bilgisi şu an alınamıyor.</p>
          )}
        </div>
      )}
    </section>
  );
}

export function BeyinBaglantisiKarti({ simdi }: { simdi?: Date }) {
  const [durum, setDurum] = useState<BeyinDurumu | null>(null);
  const [hata, setHata] = useState(false);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [arkaPlan, setArkaPlan] = useState<BeyinAyarlari['arka_plan']>('codex');
  const [ayarYukleniyor, setAyarYukleniyor] = useState(true);
  const [kaydediyor, setKaydediyor] = useState(false);
  const [ayarHatasi, setAyarHatasi] = useState<string | null>(null);

  useEffect(() => {
    let iptal = false;
    beyinDurumunuGetir()
      .then((d) => {
        if (iptal || !d) return;
        setDurum(d);
        if (!d.yedek) {
          setAyarYukleniyor(false);
          return;
        }
        beyinAyarlariniGetir()
          .then((ayar) => {
            if (!iptal && ayar?.arka_plan) {
              setArkaPlan(ayar.arka_plan);
            }
          })
          .catch(() => {
            if (!iptal) setAyarHatasi('Arka plan ayarı alınamadı.');
          })
          .finally(() => {
            if (!iptal) setAyarYukleniyor(false);
          });
      })
      .catch(() => {
        if (!iptal) setHata(true);
      })
      .finally(() => {
        if (!iptal) setYukleniyor(false);
      });
    return () => {
      iptal = true;
    };
  }, []);

  async function arkaPlanDegistir(yeniAcik: boolean) {
    if (kaydediyor) return;
    const onceki = arkaPlan;
    const yeni: BeyinAyarlari['arka_plan'] = yeniAcik ? 'opencode' : 'codex';
    setAyarHatasi(null);
    setArkaPlan(yeni);
    setKaydediyor(true);
    try {
      const yanit = await beyinAyarlariniKaydet({ arka_plan: yeni });
      if (yanit?.arka_plan) setArkaPlan(yanit.arka_plan);
    } catch {
      setArkaPlan(onceki);
      setAyarHatasi('Ayar kaydedilemedi. Tekrar dene.');
    } finally {
      setKaydediyor(false);
    }
  }

  const yedek = durum?.yedek;
  const opencodeAcik = arkaPlan === 'opencode';
  const anahtarPasif = kaydediyor || ayarYukleniyor || (!!yedek && !yedek.bagli && !opencodeAcik);

  return (
    <Kart aria-labelledby="beyin-baglantisi-baslik" className="flex flex-col gap-2">
      <h2 id="beyin-baglantisi-baslik" className="m-0 text-[18px] font-extrabold text-metin">
        Beyin bağlantısı
      </h2>

      {yukleniyor && (
        <p role="status" className="m-0 text-[14px] text-ikincil">
          Bağlantı durumu yükleniyor…
        </p>
      )}
      {hata && (
        <p role="alert" className="m-0 text-[14px] font-medium text-hata">
          Bağlantı durumu alınamadı. Biraz sonra yeniden dene.
        </p>
      )}
      {durum && (
        <>
          <BaglantiBolumu
            id="chatgpt-baglanti"
            baslik="ChatGPT"
            baglanti={durum}
            simdi={simdi}
            bosMesaj="Bağlantı kurulmamış. Kurulum yöneticin tarafından yapılır."
          />
          {yedek && (
            <>
              <BaglantiBolumu
                id="opencode-baglanti"
                baslik="OpenCode"
                baglanti={yedek}
                simdi={simdi}
                bosMesaj="OpenCode şu an bağlı değil."
              />
              <div className="flex flex-col gap-1.5 border-t border-ince-cizgi pt-2.5">
                <Anahtar
                  id="arka-plan-opencode"
                  etiket="Arka plan işlerini OpenCode ile yap"
                  aciklama="Yüklenen kaynakların işlenmesi, kart üretimi ve ansiklopedi bakımı ChatGPT kotası yerine OpenCode'u kullanır. ChatGPT kotası dolduğunda açıp yenilenince kapatabilirsin. Slayt, el yazısı ve fotoğraf okuma her zaman ChatGPT ile yapılır."
                  acik={opencodeAcik}
                  disabled={anahtarPasif}
                  onDegis={(yeniDeger) => void arkaPlanDegistir(yeniDeger)}
                />
                {ayarHatasi && (
                  <p role="alert" className="m-0 text-[13px] font-medium text-hata">
                    {ayarHatasi}
                  </p>
                )}
              </div>
            </>
          )}
        </>
      )}
    </Kart>
  );
}

import { useEffect, useState } from 'react';
import { ApiHatasi } from '../../api/istemci';
import { Anahtar, Dugme, Kart } from '../../bilesenler';
import { useCevrimdisi } from '../../cevrimdisi/useCevrimdisi';
import {
  bildirimTercihleriniGetir,
  bildirimTercihleriniKaydet,
  cihazBildiriminiAc,
  cihazBildiriminiKapat,
  type BildirimDurumu,
} from './bildirimApi';

const OLAYLAR = [
  ['degisiklik', 'Onay bekleyen değişiklik'],
  ['kaynak', 'Kaynak işlendi'],
  ['tekrar', 'Tekrar hatırlatmaları'],
  ['sinav', 'Sınav değerlendirildi'],
  ['atlas', 'Atlas için sana sorulan sorular'],
  ['bilgi', 'Senden beklenen bilgiler'],
] as const;

const ISRAR_SECENEKLERI = [
  ['sakin', 'Sakin'],
  ['israrli', 'Israrlı'],
] as const;

function platformuBul() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const kurulu = window.matchMedia?.('(display-mode: standalone)')?.matches
    || (navigator as Navigator & { standalone?: boolean }).standalone;
  return { ios, kurulumGerekli: ios && !kurulu };
}

export function BildirimAyarlari() {
  const cevrimdisi = useCevrimdisi();
  const [durum, setDurum] = useState<BildirimDurumu>();
  const [islem, setIslem] = useState(false);
  const [mesaj, setMesaj] = useState('');
  const [yuklemeHatasi, setYuklemeHatasi] = useState(false);
  const [deneme, setDeneme] = useState(0);
  const [kayit, setKayit] = useState<ServiceWorkerRegistration>();
  const destekli = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const { ios, kurulumGerekli } = platformuBul();

  useEffect(() => {
    if (!destekli || kurulumGerekli) return;
    let etkin = true;
    void navigator.serviceWorker.ready.then((hazir) => {
      if (etkin) setKayit(hazir);
    });
    return () => { etkin = false; };
  }, [destekli, kurulumGerekli]);

  useEffect(() => {
    if (cevrimdisi) return;
    const denetleyici = new AbortController();
    void bildirimTercihleriniGetir(denetleyici.signal)
      .then((veri) => {
        if (!denetleyici.signal.aborted) {
          setYuklemeHatasi(!veri);
          setDurum(veri);
        }
      })
      .catch(() => {
        if (!denetleyici.signal.aborted) setYuklemeHatasi(true);
      });
    return () => denetleyici.abort();
  }, [cevrimdisi, deneme]);

  async function cihaziAyarla(ac: boolean) {
    if (!durum || cevrimdisi || islem) return;
    setIslem(true);
    setMesaj('');
    try {
      if (ac) {
        if (!kayit || !durum.vapid_acik_anahtar) return;
        const acildi = await cihazBildiriminiAc(durum.vapid_acik_anahtar);
        if (!acildi) {
          setMesaj(Notification.permission === 'denied'
            ? 'Bildirimlere izin vermek için cihazının veya tarayıcının ayarlarını aç.'
            : 'Bildirimleri açmak için izin ver.');
          return;
        }
      } else {
        await cihazBildiriminiKapat();
      }
      setDurum({ ...durum, cihaz_abone: ac });
      setMesaj(ac ? 'Bu cihazda bildirimler açıldı.' : 'Bu cihazda bildirimler kapatıldı.');
    } catch (hata) {
      setMesaj(hata instanceof ApiHatasi ? hata.mesaj : 'Bildirim ayarı değiştirilemedi. Tekrar dene.');
    } finally {
      setIslem(false);
    }
  }

  async function tercihiKaydet() {
    if (!durum || cevrimdisi || islem) return;
    setIslem(true);
    setMesaj('');
    try {
      const { degisiklik, kaynak, tekrar, sinav, bilgi, israr, tekrar_saati } = durum;
      const veri = await bildirimTercihleriniKaydet({
        degisiklik, kaynak, tekrar, sinav,
        bilgi: bilgi ?? true,
        israr: israr ?? 'israrli',
        tekrar_saati,
      });
      setDurum(veri);
      setMesaj('Bildirim tercihleri kaydedildi.');
    } catch (hata) {
      setMesaj(hata instanceof ApiHatasi ? hata.mesaj : 'Tercihler kaydedilemedi. Tekrar dene.');
    } finally {
      setIslem(false);
    }
  }

  const yazi = kurulumGerekli
    ? 'iPhone ve iPad’de Paylaş menüsünden Ana Ekrana Ekle’yi seç, sonra uygulamayı ana ekrandan aç.'
    : !destekli
      ? 'Bu tarayıcı bu cihazda bildirimleri desteklemiyor.'
      : ios
        ? 'Bildirim iznini cihazının ayarlarından değiştirebilirsin.'
        : 'Android’de tarayıcın izin istediğinde Bildirimlere izin ver’i seç.';
  const devreDisi = cevrimdisi || islem;
  const acmaEngeli = !durum?.cihaz_abone && (!kayit || !durum?.vapid_acik_anahtar);

  return (
    <Kart aria-labelledby="bildirim-baslik" className="flex flex-col gap-3">
      <h2 id="bildirim-baslik" className="m-0 text-[18px] font-extrabold text-metin">Bildirimler</h2>
      <p className="m-0 text-sm text-ikincil">{yazi}</p>
      {cevrimdisi && <p className="m-0 text-sm text-ikincil">Bildirimleri ayarlamak için internete bağlan.</p>}
      {yuklemeHatasi && !cevrimdisi && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-ikincil">
          <span>Bildirim tercihleri yüklenemedi.</span>
          <Dugme tur="sade" onClick={() => { setYuklemeHatasi(false); setDeneme(deneme + 1); }}>
            Tekrar dene
          </Dugme>
        </div>
      )}
      {durum && (
        <>
          {!durum.vapid_acik_anahtar && <p className="m-0 text-sm text-ikincil">Bildirimler henüz kullanıma hazır değil.</p>}
          {destekli && !kurulumGerekli && !kayit && durum.vapid_acik_anahtar && (
            <p className="m-0 text-sm text-ikincil">Bildirimler hazırlanıyor. Düğme açılmazsa sayfayı yenile.</p>
          )}
          <Anahtar
            id="cihaz-bildirimleri"
            etiket="Bu cihazda bildirimler"
            acik={durum.cihaz_abone}
            disabled={devreDisi || acmaEngeli}
            onDegis={(acik) => void cihaziAyarla(acik)}
          />
          <fieldset aria-label="Tüm cihazlar için bildirim tercihleri" disabled={devreDisi} className="m-0 grid gap-1 border-0 border-t border-cizgi p-0 pt-3">
            <legend className="pr-2 text-sm font-semibold">Tüm cihazlar için tercihler</legend>
            {OLAYLAR.map(([alan, etiket]) => (
              <Anahtar
                key={alan}
                id={`bildirim-${alan}`}
                etiket={etiket}
                acik={durum[alan] ?? true}
                disabled={devreDisi}
                onDegis={(acik) => setDurum({ ...durum, [alan]: acik })}
              />
            ))}
            <label className="flex min-h-11 items-center justify-between gap-2 text-sm">
              Tekrar saati (Türkiye saati)
              <input
                type="time"
                value={durum.tekrar_saati}
                disabled={devreDisi || !durum.tekrar}
                onChange={(olay) => setDurum({ ...durum, tekrar_saati: olay.target.value })}
                className="min-h-10 rounded-lg border border-cizgi bg-yuzey px-2 text-metin disabled:opacity-55"
              />
            </label>
            <div className="flex min-h-11 flex-wrap items-center gap-2 text-sm">
              <span className="font-semibold">Hatırlatma sıklığı</span>
              <div className="flex flex-wrap gap-2">
                {ISRAR_SECENEKLERI.map(([deger, etiket]) => {
                  const secili = (durum.israr ?? 'israrli') === deger;
                  return (
                    <label
                      key={deger}
                      className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full px-4 text-[14px] transition-colors ${
                        secili
                          ? 'border-2 border-bordo bg-toz-pembe font-bold text-metin'
                          : 'border border-cizgi bg-yuzey font-semibold text-metin'
                      }`}
                    >
                      <input
                        type="radio"
                        name="hatirlatma-sikligi"
                        value={deger}
                        checked={secili}
                        disabled={devreDisi}
                        onChange={() => setDurum({ ...durum, israr: deger })}
                      />
                      {etiket}
                    </label>
                  );
                })}
              </div>
            </div>
            <Dugme
              tur="sade"
              disabled={devreDisi || !durum.tekrar_saati}
              onClick={() => void tercihiKaydet()}
              className="mt-2 justify-self-start"
            >
              Bildirim tercihlerini kaydet
            </Dugme>
          </fieldset>
        </>
      )}
      {mesaj && <p role="status" className="m-0 text-sm text-ikincil">{mesaj}</p>}
    </Kart>
  );
}

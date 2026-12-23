import { useEffect, useState, type FormEvent } from 'react';
import { startRegistration } from '@simplewebauthn/browser';
import { ApiHatasi, passkeyKayitBaslat, passkeyKayitBitir } from '../../api';
import { Dugme } from '../../bilesenler';
import {
  girisAnahtariniAdlandir,
  girisAnahtariniSil,
  girisAnahtarlariniGetir,
  type GirisAnahtari,
} from './api';
import { GuvenlikDiyalogu } from './GuvenlikDiyalogu';
import { zamaniBicimle } from './zamaniBicimle';

export function GirisAnahtarlari() {
  const [anahtarlar, setAnahtarlar] = useState<GirisAnahtari[]>([]);
  const [yukleme, setYukleme] = useState(0);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [yuklemeHatasi, setYuklemeHatasi] = useState<string | null>(null);
  const [mesaj, setMesaj] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [bekliyor, setBekliyor] = useState(false);
  const [secim, setSecim] = useState<{ anahtar: GirisAnahtari; islem: 'adlandir' | 'sil' } | null>(null);
  const [ad, setAd] = useState('');

  useEffect(() => {
    const denetleyici = new AbortController();
    setYukleniyor(true);
    setYuklemeHatasi(null);
    girisAnahtarlariniGetir(denetleyici.signal)
      .then((liste) => {
        if (!denetleyici.signal.aborted) setAnahtarlar(liste);
      })
      .catch((err: unknown) => {
        if (!denetleyici.signal.aborted) {
          setYuklemeHatasi(err instanceof ApiHatasi ? err.mesaj : 'Giriş anahtarları alınamadı.');
        }
      })
      .finally(() => {
        if (!denetleyici.signal.aborted) setYukleniyor(false);
      });
    return () => denetleyici.abort();
  }, [yukleme]);

  async function ekle() {
    setBekliyor(true);
    setHata(null);
    setMesaj(null);
    try {
      const secenekler = await passkeyKayitBaslat();
      const yanit = await startRegistration({ optionsJSON: secenekler });
      await passkeyKayitBitir(yanit);
      setMesaj('Yeni giriş anahtarı eklendi.');
      setYukleme((onceki) => onceki + 1);
    } catch (err) {
      if (err instanceof ApiHatasi) {
        setHata(err.mesaj);
      } else if (err instanceof Error && err.name === 'NotAllowedError') {
        setHata('Giriş anahtarı oluşturma iptal edildi.');
      } else {
        setHata('Giriş anahtarı eklenemedi. Lütfen tekrar dene.');
      }
    } finally {
      setBekliyor(false);
    }
  }

  function islemSec(anahtar: GirisAnahtari, islem: 'adlandir' | 'sil') {
    setHata(null);
    setMesaj(null);
    setAd(anahtar.ad);
    setSecim({ anahtar, islem });
  }

  function kapat() {
    setHata(null);
    setSecim(null);
  }

  async function kaydet(olay: FormEvent) {
    olay.preventDefault();
    if (!secim || bekliyor) return;
    setBekliyor(true);
    setHata(null);
    try {
      if (secim.islem === 'sil') {
        await girisAnahtariniSil(secim.anahtar.id);
        setMesaj('Giriş anahtarı silindi.');
      } else {
        await girisAnahtariniAdlandir(secim.anahtar.id, ad.trim());
        setMesaj('Giriş anahtarının adı güncellendi.');
      }
      setSecim(null);
      setYukleme((onceki) => onceki + 1);
    } catch (err) {
      setHata(err instanceof ApiHatasi ? err.mesaj : 'İşlem tamamlanamadı. Lütfen tekrar dene.');
    } finally {
      setBekliyor(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 border-t border-ince-cizgi pt-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-[15px] font-semibold text-metin">Giriş anahtarları</span>
          <span className="text-[13px] text-ikincil">Parmak izi ya da ekran kilidiyle hızlı giriş</span>
        </div>
        <Dugme type="button" tur="sade" onClick={ekle} disabled={bekliyor}>
          {bekliyor && !secim ? 'Ekleniyor…' : 'Yeni anahtar ekle'}
        </Dugme>
      </div>

      {yuklemeHatasi ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="m-0 text-[13px] text-hata">{yuklemeHatasi}</p>
          <Dugme type="button" tur="sade" onClick={() => setYukleme((onceki) => onceki + 1)}>
            Tekrar dene
          </Dugme>
        </div>
      ) : yukleniyor ? (
        <p className="m-0 text-[14px] text-ikincil">Giriş anahtarları yükleniyor…</p>
      ) : anahtarlar.length === 0 ? (
        <p className="m-0 text-[14px] text-ikincil">Kayıtlı giriş anahtarı yok.</p>
      ) : (
        <ul aria-label="Kayıtlı giriş anahtarları" className="m-0 flex list-none flex-col gap-2 p-0">
          {anahtarlar.map((anahtar) => (
            <li
              key={anahtar.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-ince-cizgi bg-zemin px-3.5 py-2.5"
            >
              <div className="flex min-w-0 flex-col gap-0.5 break-words">
                <span className="text-[15px] font-semibold text-metin">{anahtar.ad}</span>
                <span className="text-[12px] text-ikincil">Oluşturulma: {zamaniBicimle(anahtar.olusturuldu)}</span>
                {anahtar.son_kullanim !== null && (
                  <span className="text-[12px] text-ikincil">Son kullanım: {zamaniBicimle(anahtar.son_kullanim)}</span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Dugme type="button" tur="sade" disabled={bekliyor} onClick={() => islemSec(anahtar, 'adlandir')}>
                  Yeniden adlandır
                </Dugme>
                <Dugme type="button" tur="sade" disabled={bekliyor} onClick={() => islemSec(anahtar, 'sil')}>
                  Sil
                </Dugme>
              </div>
            </li>
          ))}
        </ul>
      )}

      {mesaj && <p role="status" className="m-0 text-[13px] text-yesil-metin">{mesaj}</p>}
      {hata && !secim && <p role="alert" className="m-0 text-[13px] text-hata">{hata}</p>}

      {secim && (
        <GuvenlikDiyalogu
          baslik={secim.islem === 'sil' ? 'Giriş anahtarını sil' : 'Giriş anahtarını yeniden adlandır'}
          bekliyor={bekliyor}
          onKapat={kapat}
        >
          <form onSubmit={kaydet} className="flex flex-col gap-3">
            {secim.islem === 'sil' ? (
              <p className="m-0 break-words text-[14px] text-ikincil">
                “{secim.anahtar.ad}” adlı giriş anahtarı silinecek ve artık girişte kullanılamayacak.
                Şu anki oturumun açık kalır.
              </p>
            ) : (
              <label className="flex flex-col gap-1 text-[14px] font-semibold">
                Anahtar adı
                <input
                  value={ad}
                  onChange={(olay) => setAd(olay.target.value)}
                  required
                  maxLength={120}
                  disabled={bekliyor}
                  className="min-h-[44px] rounded-[12px] border border-cizgi bg-zemin px-3 font-normal"
                />
              </label>
            )}
            {hata && <p role="alert" className="m-0 text-[13px] text-hata">{hata}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <Dugme type="button" tur="sade" disabled={bekliyor} onClick={kapat}>Vazgeç</Dugme>
              <Dugme type="submit" disabled={bekliyor || (secim.islem === 'adlandir' && !ad.trim())}>
                {secim.islem === 'sil' ? 'Anahtarı sil' : 'Adı kaydet'}
              </Dugme>
            </div>
          </form>
        </GuvenlikDiyalogu>
      )}
    </div>
  );
}

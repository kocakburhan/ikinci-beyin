import { useEffect, useState, type FormEvent } from 'react';
import { startAuthentication } from '@simplewebauthn/browser';
import {
  ApiHatasi,
  passkeyGirisBaslat,
  passkeyGirisBitir,
  sifreyleGir,
} from '../api';
import { Dugme, Kart, Maskot } from '../bilesenler';
import {
  kalanSureyiBicimle,
  kayitliCihazAdiniOku,
  varsayilanCihazAdi,
} from './cihaz';
import { useOturum } from './oturum';

/**
 * Oturum yokken gösterilen karşılama ve giriş ekranı.
 */
export function GirisEkrani() {
  const { girisTamamlandi } = useOturum();
  const [kayitliCihaz] = useState<string | null>(() => kayitliCihazAdiniOku());
  const [cihazAdi, setCihazAdi] = useState<string>(
    () => kayitliCihaz ?? varsayilanCihazAdi(),
  );
  const [sifreAlaniAcik, setSifreAlaniAcik] = useState(false);
  const [sifre, setSifre] = useState('');
  const [yukleniyor, setYukleniyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [kilitSaniye, setKilitSaniye] = useState<number | null>(null);

  useEffect(() => {
    if (kilitSaniye === null || kilitSaniye <= 0) return;
    const zamanlayici = window.setInterval(() => {
      setKilitSaniye((onceki) => {
        if (onceki === null || onceki <= 1) return null;
        return onceki - 1;
      });
    }, 1000);
    return () => window.clearInterval(zamanlayici);
  }, [kilitSaniye]);

  function hatayiIsle(err: unknown, varsayilanMesaj: string) {
    if (err instanceof ApiHatasi) {
      if (err.durum === 429) {
        const saniye = err.beklemeSaniyesi ?? 60;
        setKilitSaniye(saniye);
        setHata(
          `Çok fazla deneme yapıldı. ${kalanSureyiBicimle(saniye)} sonra tekrar deneyebilirsin.`,
        );
        return;
      }
      setHata(err.mesaj);
      return;
    }
    if (err instanceof Error && err.name === 'NotAllowedError') {
      setHata('Giriş anahtarı işlemi iptal edildi veya tamamlanamadı.');
      return;
    }
    setHata(varsayilanMesaj);
  }

  async function anahtarlaGir() {
    const ad = cihazAdi.trim() || varsayilanCihazAdi();
    setYukleniyor(true);
    setHata(null);
    try {
      const secenekler = await passkeyGirisBaslat();
      const yanit = await startAuthentication({ optionsJSON: secenekler });
      const giris = await passkeyGirisBitir(yanit, ad);
      await girisTamamlandi(giris);
    } catch (err) {
      hatayiIsle(err, 'Giriş anahtarı doğrulanamadı. Lütfen tekrar dene.');
    } finally {
      setYukleniyor(false);
    }
  }

  async function sifreFormuGonder(olay: FormEvent) {
    olay.preventDefault();
    if (!sifre) {
      setHata('Lütfen şifreni yaz.');
      return;
    }
    const ad = cihazAdi.trim() || varsayilanCihazAdi();
    setYukleniyor(true);
    setHata(null);
    try {
      const giris = await sifreyleGir(sifre, ad);
      await girisTamamlandi(giris);
    } catch (err) {
      hatayiIsle(err, 'Şifre doğrulanamadı. Lütfen tekrar dene.');
    } finally {
      setYukleniyor(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-zemin px-4 py-8 text-metin">
      <div className="flex w-full max-w-md flex-col items-center gap-6">
        <Maskot
          boyut="buyuk"
          hal={hata || kilitSaniye ? 'sasirmis' : yukleniyor ? 'dusunceli' : 'standart'}
        />

        <div className="flex flex-col items-center gap-2 text-center">
          <h1 className="m-0 text-[28px] font-bold tracking-[-0.01em] text-metin">
            Tekrar hoş geldin
          </h1>
          <p className="m-0 text-[15px] leading-relaxed text-ikincil">
            Notların, derslerin ve çalışma alanın seni bekliyor.
          </p>
        </div>

        <Kart className="flex w-full flex-col gap-4">
          {!kayitliCihaz ? (
            <label className="flex flex-col gap-1.5 text-[14px] font-semibold text-metin">
              Bu cihazın adı
              <input
                type="text"
                value={cihazAdi}
                onChange={(e) => setCihazAdi(e.target.value)}
                maxLength={120}
                placeholder="Örn. Tablet, Telefon"
                className="min-h-[44px] rounded-[12px] border border-cizgi bg-zemin px-3.5 text-[15px] font-normal text-metin"
              />
            </label>
          ) : null}

          <Dugme
            type="button"
            onClick={anahtarlaGir}
            disabled={yukleniyor || kilitSaniye !== null}
            className="min-h-[52px] w-full text-[16px]"
          >
            {yukleniyor && !sifreAlaniAcik
              ? 'Doğrulanıyor…'
              : 'Parmak izi ya da ekran kilidiyle gir'}
          </Dugme>

          {kilitSaniye !== null ? (
            <div
              role="alert"
              className="rounded-[12px] bg-hata-zemin px-3.5 py-2.5 text-[14px] font-medium text-hata"
            >
              Çok fazla deneme yapıldı. Kalan süre:{' '}
              <strong>{kalanSureyiBicimle(kilitSaniye)}</strong>
            </div>
          ) : hata ? (
            <div
              role="alert"
              className="rounded-[12px] bg-hata-zemin px-3.5 py-2.5 text-[14px] font-medium text-hata"
            >
              {hata}
            </div>
          ) : null}

          <div className="flex flex-col items-center border-t border-ince-cizgi pt-3">
            <button
              type="button"
              onClick={() => {
                setSifreAlaniAcik((onceki) => !onceki);
                setHata(null);
              }}
              className="min-h-[44px] cursor-pointer bg-transparent px-3 text-[14px] font-semibold text-baglanti hover:text-baglanti-hover"
            >
              {sifreAlaniAcik ? 'Şifre girişini gizle' : 'Şifreyle gir'}
            </button>

            {sifreAlaniAcik ? (
              <form onSubmit={sifreFormuGonder} className="mt-2 flex w-full flex-col gap-3">
                <label className="flex flex-col gap-1.5 text-[14px] font-semibold text-metin">
                  Yedek şifre
                  <input
                    type="password"
                    value={sifre}
                    onChange={(e) => setSifre(e.target.value)}
                    autoComplete="current-password"
                    placeholder="Yedek şifreni yaz"
                    className="min-h-[44px] rounded-[12px] border border-cizgi bg-zemin px-3.5 text-[15px] font-normal text-metin"
                  />
                </label>
                <Dugme
                  type="submit"
                  tur="sade"
                  disabled={yukleniyor || kilitSaniye !== null}
                  className="w-full"
                >
                  {yukleniyor ? 'Giriş yapılıyor…' : 'Giriş yap'}
                </Dugme>
              </form>
            ) : null}
          </div>
        </Kart>
      </div>
    </div>
  );
}

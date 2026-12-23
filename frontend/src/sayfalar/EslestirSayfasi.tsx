import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { startRegistration } from '@simplewebauthn/browser';
import {
  ApiHatasi,
  eslestir,
  passkeyKayitBaslat,
  passkeyKayitBitir,
} from '../api';
import { Dugme, Kart, Maskot } from '../bilesenler';
import {
  kalanSureyiBicimle,
  useOturum,
  varsayilanCihazAdi,
} from '../oturum';

type Adim = 'cihaz' | 'anahtar';

export default function EslestirSayfasi() {
  const konum = useLocation();
  const yonlendir = useNavigate();
  const { girisTamamlandi } = useOturum();

  const kod = konum.hash.replace(/^#/, '').trim();

  const [adim, setAdim] = useState<Adim>('cihaz');
  const [cihazAdi, setCihazAdi] = useState<string>(() => varsayilanCihazAdi());
  const [yukleniyor, setYukleniyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  async function eslestirmeyiGonder(olay: FormEvent) {
    olay.preventDefault();
    if (!kod) return;

    const ad = cihazAdi.trim() || varsayilanCihazAdi();
    setYukleniyor(true);
    setHata(null);
    try {
      const yanit = await eslestir(kod, ad);
      await girisTamamlandi(yanit);
      setAdim('anahtar');
    } catch (err) {
      if (err instanceof ApiHatasi) {
        if (err.durum === 429) {
          const saniye = err.beklemeSaniyesi ?? 60;
          setHata(
            `Çok fazla deneme yapıldı. ${kalanSureyiBicimle(saniye)} sonra tekrar deneyebilirsin.`,
          );
        } else if (err.durum === 401 || err.kod === 'giris_basarisiz') {
          setHata('Bu bağlantı geçersiz veya süresi dolmuş. Yöneticiden yeni bağlantı iste.');
        } else {
          setHata(err.mesaj);
        }
      } else {
        setHata('Cihaz bağlanamadı. Lütfen tekrar dene.');
      }
    } finally {
      setYukleniyor(false);
    }
  }

  async function anahtarEkle() {
    setYukleniyor(true);
    setHata(null);
    try {
      const secenekler = await passkeyKayitBaslat();
      const yanit = await startRegistration({ optionsJSON: secenekler });
      await passkeyKayitBitir(yanit);
      yonlendir('/', { replace: true });
    } catch (err) {
      if (err instanceof ApiHatasi) {
        setHata(err.mesaj);
      } else if (err instanceof Error && err.name === 'NotAllowedError') {
        setHata('Giriş anahtarı oluşturma iptal edildi. İstersen daha sonra Ayarlar üzerinden ekleyebilirsin.');
      } else {
        setHata('Giriş anahtarı eklenemedi. İstersen şimdi atlayıp Ayarlar’dan ekleyebilirsin.');
      }
    } finally {
      setYukleniyor(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-zemin px-4 py-8 text-metin">
      <div className="flex w-full max-w-md flex-col items-center gap-6">
        <Maskot
          boyut="buyuk"
          hal={
            hata
              ? 'sasirmis'
              : yukleniyor
                ? 'dusunceli'
                : adim === 'anahtar'
                  ? 'mutlu'
                  : 'standart'
          }
        />

        {!kod && adim === 'cihaz' ? (
          <Kart className="flex w-full flex-col gap-3 text-center">
            <h1 className="m-0 text-[24px] font-bold text-metin">Bağlantı eksik</h1>
            <p className="m-0 text-[15px] leading-relaxed text-ikincil">
              Bu sayfada eşleştirme kodu görünmüyor. Yöneticiden yeni bağlantı iste.
            </p>
          </Kart>
        ) : adim === 'cihaz' ? (
          <Kart className="flex w-full flex-col gap-4">
            <div className="flex flex-col gap-1">
              <h1 className="m-0 text-[24px] font-bold text-metin">Cihazını bağla</h1>
              <p className="m-0 text-[15px] leading-relaxed text-ikincil">
                Bu cihaza bir ad ver; açık oturumlar listesinde bu adla görünecek.
              </p>
            </div>

            <form onSubmit={eslestirmeyiGonder} className="flex flex-col gap-4">
              <label className="flex flex-col gap-1.5 text-[14px] font-semibold text-metin">
                Cihaz adı
                <input
                  type="text"
                  value={cihazAdi}
                  onChange={(e) => setCihazAdi(e.target.value)}
                  maxLength={120}
                  required
                  placeholder="Örn. Tablet, Telefon"
                  className="min-h-[44px] rounded-[12px] border border-cizgi bg-zemin px-3.5 text-[15px] font-normal text-metin"
                />
              </label>

              {hata ? (
                <div
                  role="alert"
                  className="rounded-[12px] bg-hata-zemin px-3.5 py-2.5 text-[14px] font-medium text-hata"
                >
                  {hata}
                </div>
              ) : null}

              <Dugme type="submit" disabled={yukleniyor} className="w-full">
                {yukleniyor ? 'Bağlanıyor…' : 'Cihazı bağla'}
              </Dugme>
            </form>
          </Kart>
        ) : (
          <Kart className="flex w-full flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <h1 className="m-0 text-[24px] font-bold text-metin">
                Parmak izi ya da ekran kilidiyle giriş ekleyelim mi?
              </h1>
              <p className="m-0 text-[15px] leading-relaxed text-ikincil">
                Sonraki girişlerinde tek dokunuşla açabilirsin. İstersen bunu daha sonra Ayarlar’dan da yapabilirsin.
              </p>
            </div>

            {hata ? (
              <div
                role="alert"
                className="rounded-[12px] bg-hata-zemin px-3.5 py-2.5 text-[14px] font-medium text-hata"
              >
                {hata}
              </div>
            ) : null}

            <div className="flex flex-col gap-2.5">
              <Dugme type="button" onClick={anahtarEkle} disabled={yukleniyor} className="w-full">
                {yukleniyor ? 'Hazırlanıyor…' : 'Giriş anahtarı ekle'}
              </Dugme>
              <Dugme
                type="button"
                tur="sade"
                onClick={() => yonlendir('/', { replace: true })}
                disabled={yukleniyor}
                className="w-full"
              >
                Şimdi değil
              </Dugme>
            </div>
          </Kart>
        )}
      </div>
    </div>
  );
}

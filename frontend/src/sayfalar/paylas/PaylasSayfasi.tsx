import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { ApiHatasi, projeleriGetir, type Proje } from '../../api';
import { kaynakBaglantisiEkle } from '../../api/kaynaklar';
import { Cip, Dugme, Kart, Maskot } from '../../bilesenler';
import { useYuklemeDeposu } from '../../bilesenler/yukleme';
import { BAGLANTI_GEREKLI, useCevrimdisi } from '../../cevrimdisi/useCevrimdisi';
import { useOturum } from '../../oturum';
import { paylasimiOku, paylasimiSil, type PaylasimKaydi } from './paylasDeposu';
import {
  baglantiCikar,
  boyutBicimle,
  desteklenenPaylasimDosyasiMi,
  hataMesajiniSadelestir,
} from './paylasYardimcilari';

type YuklemeDurumu = 'yukleniyor' | 'hazir' | 'bulunamadi' | 'hata';

/** Paylaşılan dosyalar yüklenirken izlenen yer (Gelen › Yüklemeler sekmesi). */
export const YUKLEMELER_YOLU = '/gelen?sekme=yuklemeler';

export function PaylasSayfasi() {
  const [aramaParametreleri] = useSearchParams();
  const navigate = useNavigate();
  const { durum: oturumDurumu } = useOturum();
  const cevrimdisi = useCevrimdisi();
  const { depo } = useYuklemeDeposu();

  const gelenKimlik = aramaParametreleri.get('gelen')?.trim() ?? '';
  const paylasimHatasi = aramaParametreleri.get('hata') === '1';

  const [sayfaDurumu, setSayfaDurumu] = useState<YuklemeDurumu>(() => {
    if (paylasimHatasi) return 'hata';
    if (!gelenKimlik) return 'bulunamadi';
    return 'yukleniyor';
  });
  const [kayit, setKayit] = useState<PaylasimKaydi | null>(null);
  const [dosyalar, setDosyalar] = useState<File[]>([]);
  const [projeler, setProjeler] = useState<Proje[]>([]);
  const [projeId, setProjeId] = useState('');
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  useEffect(() => {
    let iptal = false;
    if (paylasimHatasi) {
      setSayfaDurumu('hata');
      setKayit(null);
      setDosyalar([]);
      return;
    }
    if (!gelenKimlik) {
      setSayfaDurumu('bulunamadi');
      setKayit(null);
      setDosyalar([]);
      return;
    }

    setSayfaDurumu('yukleniyor');
    setHata(null);
    paylasimiOku(gelenKimlik).then((okunan) => {
      if (iptal) return;
      if (!okunan) {
        setKayit(null);
        setDosyalar([]);
        setSayfaDurumu('bulunamadi');
        return;
      }
      setKayit(okunan);
      setDosyalar(okunan.dosyalar);
      setSayfaDurumu('hazir');
    });

    return () => {
      iptal = true;
    };
  }, [gelenKimlik, paylasimHatasi]);

  useEffect(() => {
    if (oturumDurumu !== 'acik') return;
    let iptal = false;
    projeleriGetir()
      .then((liste) => {
        if (!iptal) setProjeler(liste);
      })
      .catch(() => {
        // Proje listesi alınamazsa kullanıcı yine de projesiz ekleyebilir.
      });
    return () => {
      iptal = true;
    };
  }, [oturumDurumu]);

  const etkinProjeler = useMemo(
    () => projeler.filter((proje) => !proje.arsivli),
    [projeler],
  );

  const desteklenenDosyalar = useMemo(
    () => dosyalar.filter((dosya) => desteklenenPaylasimDosyasiMi(dosya)),
    [dosyalar],
  );

  const desteklenmeyenDosyalar = useMemo(
    () => dosyalar.filter((dosya) => !desteklenenPaylasimDosyasiMi(dosya)),
    [dosyalar],
  );

  const baglanti = useMemo(() => {
    if (!kayit) return null;
    return baglantiCikar(kayit.url, kayit.metin);
  }, [kayit]);

  const dosyaModu = dosyalar.length > 0;
  const eklenebilirMi = dosyaModu ? desteklenenDosyalar.length > 0 : Boolean(baglanti);

  function dosyaCikar(indeks: number) {
    setDosyalar((onceki) => onceki.filter((_, i) => i !== indeks));
    setHata(null);
  }

  async function vazgec() {
    if (kayit) {
      await paylasimiSil(kayit.kimlik, kayit.dosyaAnahtarlari);
    } else if (gelenKimlik) {
      await paylasimiSil(gelenKimlik);
    }
    navigate('/kutuphane', { replace: true });
  }

  async function kutuphaneyeEkle(olay: FormEvent) {
    olay.preventDefault();
    if (!kayit || !eklenebilirMi || gonderiliyor) return;

    setGonderiliyor(true);
    setHata(null);

    if (dosyaModu) {
      // Yükleme uygulama genelindeki depoda sürer; bu ekrandan ayrılınca kaybolmaz.
      const { kimlik, dosyaAnahtarlari } = kayit;
      void depo
        .yukle(desteklenenDosyalar, {
          baglam: 'paylas',
          projeId: projeId || null,
          hedefYol: YUKLEMELER_YOLU,
          hedef: 'kutuphane',
        })
        .then((sonuc) => {
          if (sonuc) void paylasimiSil(kimlik, dosyaAnahtarlari);
        });
      navigate(YUKLEMELER_YOLU, { replace: true });
      return;
    }

    try {
      if (baglanti) {
        await kaynakBaglantisiEkle(baglanti, projeId || null);
      }

      await paylasimiSil(kayit.kimlik, kayit.dosyaAnahtarlari);
      navigate('/kutuphane', { replace: true });
    } catch (err) {
      if (err instanceof ApiHatasi) {
        if (err.durum === 413) {
          setHata(
            'Dosya boyutu sınırı aşıldı. Daha küçük bir dosya paylaşabilir veya dosyaları tek tek gönderebilirsin.',
          );
        } else if (err.durum === 415) {
          setHata(
            'Bu dosya türü desteklenmiyor. PDF, PPTX, DOCX, EPUB, HTML veya fotoğraf paylaşabilirsin.',
          );
        } else {
          setHata(hataMesajiniSadelestir(err.mesaj));
        }
      } else {
        setHata('Kaynak kütüphaneye eklenemedi. Lütfen tekrar dene.');
      }
    } finally {
      setGonderiliyor(false);
    }
  }

  const maskotHali =
    hata || sayfaDurumu === 'hata' || (sayfaDurumu === 'hazir' && !eklenebilirMi)
      ? 'sasirmis'
      : gonderiliyor
        ? 'dusunceli'
        : 'standart';

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
      <header className="flex items-center gap-3">
        <Maskot hal={maskotHali} boyut={56} dekoratif />
        <div className="flex flex-col gap-0.5">
          <h1 className="m-0 text-[24px] font-bold tracking-[-0.01em] text-metin">
            Paylaşılanı ekle
          </h1>
          <p className="m-0 text-[14px] text-ikincil">
            Başka bir uygulamadan gönderdiğin içeriği kütüphanene kaydedebilirsin.
          </p>
        </div>
      </header>

      {sayfaDurumu === 'yukleniyor' ? (
        <Kart>
          <p role="status" aria-live="polite" className="m-0 text-[15px] text-ikincil">
            Paylaşılan içerik hazırlanıyor…
          </p>
        </Kart>
      ) : sayfaDurumu === 'hata' || sayfaDurumu === 'bulunamadi' || !kayit ? (
        <Kart className="flex flex-col gap-4">
          <p role="alert" className="m-0 text-[15px] text-metin">
            {sayfaDurumu === 'hata'
              ? 'Paylaşılan içerik alınamadı. Lütfen başka bir uygulamadan tekrar paylaşmayı dene.'
              : 'Paylaşılan içerik bulunamadı veya süresi doldu.'}
          </p>
          <div className="flex justify-end">
            <Dugme type="button" onClick={() => navigate('/kutuphane', { replace: true })}>
              Kütüphaneye git
            </Dugme>
          </div>
        </Kart>
      ) : (
        <Kart>
          <form onSubmit={kutuphaneyeEkle} className="flex flex-col gap-4">
            {kayit.baslik ? (
              <div className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold uppercase tracking-wide text-ikincil">
                  Başlık
                </span>
                <p className="m-0 text-[15px] font-semibold text-metin">{kayit.baslik}</p>
              </div>
            ) : null}

            {dosyaModu ? (
              <div className="flex flex-col gap-2">
                <span className="text-[12px] font-semibold uppercase tracking-wide text-ikincil">
                  Paylaşılan dosyalar
                </span>
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {dosyalar.map((dosya, indeks) => {
                    const destekli = desteklenenPaylasimDosyasiMi(dosya);
                    const boyutMetni = boyutBicimle(dosya.size);
                    return (
                      <li
                        key={`${dosya.name}-${dosya.size}-${indeks}`}
                        className="flex items-center justify-between gap-2 rounded-[12px] border border-cizgi bg-zemin px-3.5 py-2.5 text-[14px]"
                      >
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="truncate font-medium text-metin">{dosya.name}</span>
                          {boyutMetni ? (
                            <span className="text-[12px] text-ikincil">{boyutMetni}</span>
                          ) : null}
                        </div>
                        {!destekli ? <Cip ton="hata">Desteklenmiyor</Cip> : null}
                        {dosyalar.length > 1 ? (
                          <button
                            type="button"
                            onClick={() => dosyaCikar(indeks)}
                            disabled={gonderiliyor}
                            aria-label={`${dosya.name} dosyasını çıkar`}
                            className="flex min-h-[44px] min-w-[36px] cursor-pointer items-center justify-center rounded-[8px] border-none bg-transparent text-[18px] text-ikincil hover:text-metin"
                          >
                            ×
                          </button>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : baglanti ? (
              <div className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold uppercase tracking-wide text-ikincil">
                  Paylaşılan bağlantı
                </span>
                <div className="break-all rounded-[12px] border border-cizgi bg-zemin px-3.5 py-2.5 text-[14px] font-medium text-metin">
                  {baglanti}
                </div>
              </div>
            ) : (
              <div
                role="alert"
                className="rounded-[12px] bg-hata-zemin px-3.5 py-3 text-[14px] font-medium text-hata"
              >
                Bu paylaşım desteklenen bir dosya veya web bağlantısı içermiyor. PDF, PPTX, DOCX,
                EPUB, HTML, fotoğraf veya bir web sayfası bağlantısı paylaşabilirsin.
              </div>
            )}

            {desteklenmeyenDosyalar.length > 0 ? (
              <div
                role="alert"
                className="rounded-[12px] bg-hata-zemin px-3.5 py-2.5 text-[14px] font-medium text-hata"
              >
                {desteklenenDosyalar.length > 0
                  ? `Desteklenmeyen dosya eklenmeyecek: ${desteklenmeyenDosyalar.map((d) => d.name).join(', ')}. PDF, PPTX, DOCX, EPUB, HTML veya fotoğraf desteklenir.`
                  : 'Bu dosya türü desteklenmiyor. PDF, PPTX, DOCX, EPUB, HTML veya fotoğraf paylaşabilirsin.'}
              </div>
            ) : null}

            {eklenebilirMi ? (
              <label className="flex flex-col gap-1.5 text-[14px] font-semibold text-metin">
                Proje (isteğe bağlı)
                <select
                  value={projeId}
                  onChange={(e) => setProjeId(e.target.value)}
                  disabled={gonderiliyor}
                  className="min-h-[44px] rounded-[12px] border border-cizgi bg-zemin px-3.5 text-[15px] font-normal text-metin"
                >
                  <option value="">Proje seçme</option>
                  {etkinProjeler.map((proje) => (
                    <option key={proje.id} value={proje.id}>
                      {proje.ad}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            {hata ? (
              <div
                role="alert"
                className="rounded-[12px] bg-hata-zemin px-3.5 py-2.5 text-[14px] font-medium text-hata"
              >
                {hata}
              </div>
            ) : null}

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <Dugme type="button" tur="sade" onClick={vazgec} disabled={gonderiliyor}>
                Vazgeç
              </Dugme>
              {eklenebilirMi ? (
                <Dugme
                  type="submit"
                  disabled={cevrimdisi || gonderiliyor}
                  title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
                >
                  {gonderiliyor ? 'Ekleniyor…' : 'Kütüphaneye ekle'}
                </Dugme>
              ) : null}
            </div>
          </form>
        </Kart>
      )}
    </div>
  );
}

export default PaylasSayfasi;

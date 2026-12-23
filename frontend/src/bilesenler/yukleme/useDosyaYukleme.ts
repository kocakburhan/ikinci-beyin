import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { AlimGorunumu } from '../../api/kaynaklar';
import {
  useAlimTakibi,
  type AlimTakipKaydi,
} from '../../sayfalar/kutuphane/useAlimTakibi';
import { useOrtakYuklemeDeposu } from './YuklemeYoneticisi';
import {
  EN_FAZLA_YUKLEME_DOSYASI,
  YuklemeDeposu,
  alimKayitlariniHazirla,
  baglamYuklemeOzetiHesapla,
  dosyaListesiniBirlestir,
  dosyalariDogrula,
  dosyalariPartile,
  tekrarDenebilirHataMi,
  yuklemeHataMesaji,
} from './yuklemeDeposu';

export {
  EN_FAZLA_YUKLEME_DOSYASI,
  alimKayitlariniHazirla,
  dosyaListesiniBirlestir,
  dosyalariDogrula,
  dosyalariPartile,
  tekrarDenebilirHataMi,
  yuklemeHataMesaji,
};

export interface UseDosyaYuklemeSecenekleri {
  projeId?: string | null;
  /** Yükleme durumunun hangi ekrana/bağlama ait olduğunu ayıran anahtar. */
  baglam?: string;
  /** Genel göstergede dokunulunca gidilecek adres. */
  hedefYol?: string;
  /** Varsayılan true: aktif alımları depo içinde tutar ve yoklar. */
  takipEt?: boolean;
  onYuklendi?: (yeniTakipler: AlimTakipKaydi[]) => void;
  onAlimGuncellendi?: (alimId: number, yeniAlim: AlimGorunumu) => void;
  onAlimTamamlandi?: (alim: AlimGorunumu) => void;
}

export function useDosyaYukleme({
  projeId = null,
  baglam,
  hedefYol,
  takipEt = true,
  onYuklendi,
  onAlimGuncellendi,
  onAlimTamamlandi,
}: UseDosyaYuklemeSecenekleri = {}) {
  const ortakDepo = useOrtakYuklemeDeposu();
  const [yerelDepo] = useState(() => new YuklemeDeposu());
  const depo = ortakDepo ?? yerelDepo;

  const etkinBaglam = baglam ?? (projeId ? `proje:${projeId}` : 'kutuphane');
  const etkinHedefYol =
    hedefYol ??
    (projeId ? `/projeler/${encodeURIComponent(projeId)}` : '/kutuphane?ekle=1');

  const [dogrulamaHatasi, setDogrulamaHatasi] = useState<string | null>(null);

  const onYuklendiRef = useRef(onYuklendi);
  const onAlimGuncellendiRef = useRef(onAlimGuncellendi);
  const onAlimTamamlandiRef = useRef(onAlimTamamlandi);
  onYuklendiRef.current = onYuklendi;
  onAlimGuncellendiRef.current = onAlimGuncellendi;
  onAlimTamamlandiRef.current = onAlimTamamlandi;

  const durum = useSyncExternalStore(depo.aboneOl, depo.durumuAl, depo.durumuAl);
  const ozet = useMemo(
    () => baglamYuklemeOzetiHesapla(durum, etkinBaglam),
    [durum, etkinBaglam],
  );

  // Bağlam değişince yerel doğrulama hatasını sıfırla
  useEffect(() => {
    setDogrulamaHatasi(null);
  }, [etkinBaglam]);

  // Bu bağlama ait depo olaylarını geri çağırılara aktar
  useEffect(() => {
    return depo.olayAboneOl((olay) => {
      if (olay.baglam !== etkinBaglam) return;
      if (olay.tur === 'yuklendi') {
        onYuklendiRef.current?.(olay.takipler);
      } else if (olay.tur === 'alimGuncellendi') {
        onAlimGuncellendiRef.current?.(olay.alimId, olay.alim);
      } else if (olay.tur === 'alimTamamlandi') {
        onAlimTamamlandiRef.current?.(olay.alim);
      }
    });
  }, [depo, etkinBaglam]);

  // Sağlayıcı dışında (ör. tekil birim testlerinde) yerel alım yoklaması çalıştır
  const yerelAlimGuncelle = useCallback(
    (alimId: number, yeniAlim: AlimGorunumu) => {
      depo.alimGuncelle(alimId, yeniAlim);
    },
    [depo],
  );
  const yerelAlimTamamlandi = useCallback(
    (alim: AlimGorunumu) => {
      depo.alimTamamlandiBildir(alim);
    },
    [depo],
  );
  useAlimTakibi(
    !ortakDepo && takipEt ? ozet.takipler : [],
    yerelAlimGuncelle,
    yerelAlimTamamlandi,
  );

  const setHata = useCallback(
    (yeniHata: string | null) => {
      setDogrulamaHatasi(yeniHata);
      if (yeniHata === null) {
        depo.hatalariTemizle(etkinBaglam);
      }
    },
    [depo, etkinBaglam],
  );

  const dosyalariYukle = useCallback(
    async (
      dosyalar: File[],
      ozelProjeId?: string | null,
    ): Promise<AlimTakipKaydi[] | null> => {
      const { gecerli, hata: yeniDogrulamaHatasi } = dosyalariDogrula(dosyalar);
      if (yeniDogrulamaHatasi) {
        setDogrulamaHatasi(yeniDogrulamaHatasi);
        return null;
      }

      setDogrulamaHatasi(null);
      const hedefProjeId = ozelProjeId !== undefined ? ozelProjeId : projeId;
      return depo.yukle(gecerli, {
        baglam: etkinBaglam,
        projeId: hedefProjeId || null,
        hedefYol: etkinHedefYol,
        takipEt,
      });
    },
    [depo, etkinBaglam, etkinHedefYol, projeId, takipEt],
  );

  const tekrarDene = useCallback(() => {
    setDogrulamaHatasi(null);
    depo.tekrarDene(etkinBaglam);
  }, [depo, etkinBaglam]);

  const takipCikar = useCallback(
    (alimId: number) => {
      depo.takipCikar(etkinBaglam, alimId);
    },
    [depo, etkinBaglam],
  );

  const takipleriTemizle = useCallback(() => {
    depo.takipleriTemizle(etkinBaglam);
  }, [depo, etkinBaglam]);

  return {
    yukleniyor: ozet.yukleniyor,
    ilerleme: ozet.ilerleme,
    aktifDosyaSayisi: ozet.aktifDosyaSayisi,
    aktifDosyaAdlari: ozet.aktifDosyaAdlari,
    hata: dogrulamaHatasi ?? ozet.hata,
    tekrarDenebilir: dogrulamaHatasi ? false : ozet.tekrarDenebilir,
    setHata,
    takipler: ozet.takipler,
    dosyalariYukle,
    tekrarDene,
    takipCikar,
    takipleriTemizle,
  };
}

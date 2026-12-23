import { useCallback, useMemo } from 'react';
import { alimDurumOzeti } from '../../sayfalar/kutuphane/kutuphaneYardimcilari';
import type { MesajEki } from '../../sayfalar/sohbet/sohbetYardimcilari';
import { useDosyaYukleme } from './useDosyaYukleme';
import { sohbetGorseliMi, useSohbetGorselleri } from './useSohbetGorselleri';

export interface SohbetEki {
  id: string;
  ad: string;
  citekey: string | null;
  durum: 'yukleniyor' | 'isleniyor' | 'hazir' | 'hata';
  durumMetni: string;
}

export function useSohbetEkleri(
  projeId: string | null,
  sohbetId?: number | null,
) {
  const baglam =
    sohbetId != null
      ? `sohbet:${sohbetId}`
      : projeId
        ? `sohbet-proje:${projeId}`
        : 'sohbet-genel';
  const hedefYol =
    sohbetId != null
      ? `/sohbet/${sohbetId}`
      : projeId
        ? `/projeler/${encodeURIComponent(projeId)}`
        : '/kutuphane';

  const {
    yukleniyor,
    ilerleme,
    aktifDosyaAdlari,
    hata,
    tekrarDenebilir,
    setHata,
    takipler,
    dosyalariYukle,
    tekrarDene,
    takipCikar,
    takipleriTemizle,
  } = useDosyaYukleme({ projeId, baglam, hedefYol, takipEt: true });

  const {
    gorselEkleri,
    hazirGorseller,
    gorselIdleri,
    gorselYukleniyor,
    gorselHata,
    gorselleriEkle,
    gorselKaldir,
    gorselleriTemizle,
  } = useSohbetGorselleri(sohbetId);

  const dosyalariEkle = useCallback(
    async (dosyalar: File[]) => {
      const gorselDosyalari = dosyalar.filter(sohbetGorseliMi);
      const digerDosyalar = dosyalar.filter((dosya) => !sohbetGorseliMi(dosya));

      const isler: Array<Promise<unknown>> = [];
      if (gorselDosyalari.length > 0) {
        isler.push(gorselleriEkle(gorselDosyalari));
      }
      if (digerDosyalar.length > 0) {
        isler.push(dosyalariYukle(digerDosyalar, projeId));
      }
      await Promise.all(isler);
    },
    [dosyalariYukle, gorselleriEkle, projeId],
  );

  const ekler = useMemo<SohbetEki[]>(() => {
    const yuzde = ilerleme?.yuzde ?? 0;
    const yuklenenDurum = yuzde > 0 ? `Yükleniyor · %${yuzde}` : 'Yükleniyor…';

    const takipEkleri: SohbetEki[] = takipler.map((kayit) => {
      const ozet = alimDurumOzeti(kayit.alim);
      if (ozet.hatali) {
        return {
          id: `alim-${kayit.alimId}`,
          ad: kayit.ad,
          citekey: kayit.alim.citekey,
          durum: 'hata',
          durumMetni: ozet.metin,
        };
      }
      if (ozet.bitti) {
        return {
          id: `alim-${kayit.alimId}`,
          ad: kayit.ad,
          citekey: kayit.alim.citekey,
          durum: 'hazir',
          durumMetni: 'Hazır',
        };
      }
      return {
        id: `alim-${kayit.alimId}`,
        ad: kayit.ad,
        citekey: kayit.alim.citekey,
        durum: 'isleniyor',
        durumMetni: 'Hazırlanıyor',
      };
    });

    const yuklenenEkler: SohbetEki[] = aktifDosyaAdlari.map((ad, indeks) => ({
      id: `yuklenen-${indeks}-${ad}`,
      ad,
      citekey: null,
      durum: 'yukleniyor',
      durumMetni: yuklenenDurum,
    }));

    return [...takipEkleri, ...yuklenenEkler];
  }, [aktifDosyaAdlari, ilerleme?.yuzde, takipler]);

  const mesajEkleri = useMemo<MesajEki[]>(
    () =>
      takipler
        .filter((kayit) => !alimDurumOzeti(kayit.alim).hatali)
        .map((kayit) => ({
          baslik: kayit.ad,
          citekey: kayit.alim.citekey,
        })),
    [takipler],
  );

  const ekKaldir = useCallback(
    (ekId: string) => {
      if (ekId.startsWith('gorsel-')) {
        gorselKaldir(ekId);
        return;
      }
      if (ekId.startsWith('alim-')) {
        const alimId = Number.parseInt(ekId.slice(5), 10);
        if (!Number.isNaN(alimId)) {
          takipCikar(alimId);
        }
      }
    },
    [gorselKaldir, takipCikar],
  );

  const ekleriTemizle = useCallback(() => {
    takipleriTemizle();
    gorselleriTemizle();
    setHata(null);
  }, [gorselleriTemizle, setHata, takipleriTemizle]);

  return {
    ekler,
    mesajEkleri,
    gorselEkleri,
    hazirGorseller,
    gorselIdleri,
    ekYukleniyor: yukleniyor || gorselYukleniyor,
    ekHata: hata ?? gorselHata,
    ekTekrarDenebilir: hata ? tekrarDenebilir : false,
    ekTekrarDene: tekrarDene,
    dosyalariEkle,
    ekKaldir,
    gorselKaldir,
    ekleriTemizle,
  };
}

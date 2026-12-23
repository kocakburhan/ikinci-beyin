import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type { AlimGorunumu } from '../../api/kaynaklar';
import {
  useAlimTakibi,
  type AlimTakipKaydi,
} from '../../sayfalar/kutuphane/useAlimTakibi';
import {
  YuklemeDeposu,
  genelYuklemeOzetiHesapla,
  type GenelYuklemeOzeti,
  type YuklemeDepoDurumu,
} from './yuklemeDeposu';

const YuklemeDepoBaglami = createContext<YuklemeDeposu | null>(null);

/**
 * Uygulama kökünde tek bir dosya yükleme deposu sağlar.
 * - Ekran değişince yüklemeler kesilmez.
 * - Aktif yükleme varken tarayıcı kapanma uyarısı (beforeunload) gösterir.
 * - Sunucuya ulaşmış dosyaların alım durumunu arka planda yoklar.
 */
export function YuklemeSaglayici({
  depo: hariciDepo,
  children,
}: {
  depo?: YuklemeDeposu;
  children: ReactNode;
}) {
  const [yerelDepo] = useState(() => new YuklemeDeposu({ kalici: true }));
  const depo = hariciDepo ?? yerelDepo;

  const durum = useSyncExternalStore(depo.aboneOl, depo.durumuAl, depo.durumuAl);
  const ozet = useMemo(() => genelYuklemeOzetiHesapla(durum), [durum]);

  // Tüm bağlamlardaki alım takiplerini tek yerde yokla (ekran değişse bile güncellenir).
  const tumTakipler = useMemo<AlimTakipKaydi[]>(() => {
    const gorulen = new Set<number>();
    const liste: AlimTakipKaydi[] = [];
    for (const kayitlar of Object.values(durum.takipler)) {
      for (const kayit of kayitlar) {
        if (!gorulen.has(kayit.alimId)) {
          gorulen.add(kayit.alimId);
          liste.push(kayit);
        }
      }
    }
    return liste;
  }, [durum.takipler]);

  const alimGuncelle = useCallback(
    (alimId: number, yeniAlim: AlimGorunumu) => {
      depo.alimGuncelle(alimId, yeniAlim);
    },
    [depo],
  );

  const alimTamamlandi = useCallback(
    (alim: AlimGorunumu) => {
      depo.alimTamamlandiBildir(alim);
    },
    [depo],
  );

  useAlimTakibi(tumTakipler, alimGuncelle, alimTamamlandi);

  // Aktif yükleme varken sayfa/sekme kapatılmaya çalışılırsa uyar.
  const aktifYuklemeVar = ozet.aktifDosyaSayisi > 0;
  useEffect(() => {
    if (!aktifYuklemeVar) return undefined;
    const ayrilmaUyarisi = (olay: BeforeUnloadEvent) => {
      olay.preventDefault();
      olay.returnValue = '';
    };
    window.addEventListener('beforeunload', ayrilmaUyarisi);
    return () => {
      window.removeEventListener('beforeunload', ayrilmaUyarisi);
    };
  }, [aktifYuklemeVar]);

  return (
    <YuklemeDepoBaglami.Provider value={depo}>
      {children}
    </YuklemeDepoBaglami.Provider>
  );
}

/** Sağlayıcı içindeyse ortak depoyu, dışındaysa null döndürür. */
export function useOrtakYuklemeDeposu(): YuklemeDeposu | null {
  return useContext(YuklemeDepoBaglami);
}

/**
 * Ortak depoyu (yoksa bileşene özel yedek depoyu) ve anlık durumunu döndürür.
 */
export function useYuklemeDeposu(): { depo: YuklemeDeposu; durum: YuklemeDepoDurumu } {
  const ortak = useContext(YuklemeDepoBaglami);
  const [yedekDepo] = useState(() => new YuklemeDeposu());
  const depo = ortak ?? yedekDepo;
  const durum = useSyncExternalStore(depo.aboneOl, depo.durumuAl, depo.durumuAl);
  return { depo, durum };
}

/**
 * Uygulama genelindeki aktif/hatalı yükleme özetini ve kontrol işlevlerini döndürür.
 */
export function useGenelYuklemeOzeti(): {
  ozet: GenelYuklemeOzeti;
  tekrarDene: (baglam?: string) => void;
  hatalariTemizle: (baglam?: string) => void;
} {
  const depo = useContext(YuklemeDepoBaglami);
  const [yedekDepo] = useState(() => new YuklemeDeposu());
  const etkinDepo = depo ?? yedekDepo;

  const durum: YuklemeDepoDurumu = useSyncExternalStore(
    etkinDepo.aboneOl,
    etkinDepo.durumuAl,
    etkinDepo.durumuAl,
  );

  const ozet = useMemo(() => genelYuklemeOzetiHesapla(durum), [durum]);

  const tekrarDene = useCallback(
    (baglam?: string) => {
      etkinDepo.tekrarDene(baglam);
    },
    [etkinDepo],
  );

  const hatalariTemizle = useCallback(
    (baglam?: string) => {
      etkinDepo.hatalariTemizle(baglam);
    },
    [etkinDepo],
  );

  return { ozet, tekrarDene, hatalariTemizle };
}

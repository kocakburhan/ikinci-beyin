import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { maskotAdiniGetir, maskotAdiniKaydet } from '../../api/maskot';

export interface MaskotAdiBaglami {
  ad: string | null;
  /** Ad sunucudan okundu mu (davet gibi şeyler yüklenmeden görünmesin). */
  yuklendi: boolean;
  kaydet: (ad: string | null) => Promise<void>;
}

const VARSAYILAN_BAGLAM: MaskotAdiBaglami = {
  ad: null,
  yuklendi: false,
  kaydet: async () => {},
};

const MaskotAdiContext = createContext<MaskotAdiBaglami>(VARSAYILAN_BAGLAM);

export interface MaskotAdiSaglayiciOzellikleri {
  children: ReactNode;
  /** Oturum açıldığında bir kez yükleme yapmak için; varsayılan true. */
  etkin?: boolean;
}

/**
 * Maskot adını oturum boyunca tutar ve güncellendiğinde tüm ekranlara yansıtır.
 */
export function MaskotAdiSaglayici({
  children,
  etkin = true,
}: MaskotAdiSaglayiciOzellikleri) {
  const [ad, setAd] = useState<string | null>(null);
  const [yuklendi, setYuklendi] = useState(false);
  const yuklendiRef = useRef(false);

  useEffect(() => {
    if (!etkin || yuklendiRef.current) return;
    const denetleyici = new AbortController();
    void maskotAdiniGetir(denetleyici.signal)
      .then((gelen) => {
        if (!denetleyici.signal.aborted) {
          yuklendiRef.current = true;
          setAd(gelen);
          setYuklendi(true);
        }
      })
      .catch(() => {
        // Maskot adı alınamazsa varsayılan "Civciv" ile devam edilir.
      });
    return () => denetleyici.abort();
  }, [etkin]);

  const kaydet = useCallback(async (yeniAd: string | null) => {
    const guncel = await maskotAdiniKaydet(yeniAd);
    yuklendiRef.current = true;
    setAd(guncel);
    setYuklendi(true);
  }, []);

  const deger = useMemo(() => ({ ad, yuklendi, kaydet }), [ad, yuklendi, kaydet]);

  return <MaskotAdiContext.Provider value={deger}>{children}</MaskotAdiContext.Provider>;
}

/**
 * Maskot adını ve kaydetme işlevini döner. Sağlayıcı yoksa güvenli varsayılan döner.
 */
export function useMaskotAdi(): MaskotAdiBaglami {
  return useContext(MaskotAdiContext);
}

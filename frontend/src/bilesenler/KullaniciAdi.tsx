import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { kullaniciAdiniGetir, kullaniciAdiniKaydet } from '../api/profil';

export interface KullaniciAdiBaglami {
  ad: string | null;
  kaydet: (ad: string) => Promise<void>;
}

const KullaniciAdiContext = createContext<KullaniciAdiBaglami>({
  ad: null,
  kaydet: async () => {},
});

/** Kullanıcının adını oturum boyunca tutar (selamlama ve sohbet ekranları için). */
export function KullaniciAdiSaglayici({
  children,
  etkin = true,
}: {
  children: ReactNode;
  etkin?: boolean;
}) {
  const [ad, setAd] = useState<string | null>(null);

  useEffect(() => {
    if (!etkin) return;
    const denetleyici = new AbortController();
    void kullaniciAdiniGetir(denetleyici.signal)
      .then((gelen) => {
        if (!denetleyici.signal.aborted) setAd(gelen);
      })
      .catch(() => {
        // Ad alınamazsa adsız selamlama kullanılır.
      });
    return () => denetleyici.abort();
  }, [etkin]);

  const kaydet = useCallback(async (yeni: string) => {
    setAd(await kullaniciAdiniKaydet(yeni));
  }, []);

  const deger = useMemo(() => ({ ad, kaydet }), [ad, kaydet]);
  return <KullaniciAdiContext.Provider value={deger}>{children}</KullaniciAdiContext.Provider>;
}

export function useKullaniciAdi(): KullaniciAdiBaglami {
  return useContext(KullaniciAdiContext);
}

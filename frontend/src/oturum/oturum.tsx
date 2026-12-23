import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  ApiHatasi,
  cikisYap as apiCikisYap,
  oturumuGetir,
  yetkisizDinleyicisiAyarla,
  type GirisYaniti,
  type OturumCihazi,
} from '../api';
import { cihazAdiniKaydet } from './cihaz';
import { yuklemeGecmisiniSil } from '../bilesenler/yukleme/yuklemeDeposu';

export type OturumDurumu = 'yukleniyor' | 'acik' | 'kapali';

interface OturumBaglamiDegeri {
  durum: OturumDurumu;
  oturum: OturumCihazi | null;
  oturumuYenile: () => Promise<void>;
  girisTamamlandi: (yanit: GirisYaniti) => Promise<void>;
  cikisYap: () => Promise<void>;
}

const OturumBaglami = createContext<OturumBaglamiDegeri | null>(null);

export function OturumSaglayici({ children }: { children: ReactNode }) {
  const [durum, setDurum] = useState<OturumDurumu>('yukleniyor');
  const [oturum, setOturum] = useState<OturumCihazi | null>(null);

  const oturumuYenile = useCallback(async () => {
    try {
      const veri = await oturumuGetir();
      setOturum(veri);
      setDurum('acik');
      cihazAdiniKaydet(veri.ad);
    } catch (err) {
      if (err instanceof ApiHatasi && err.durum === 401) {
        setOturum(null);
        setDurum('kapali');
        return;
      }
      setOturum(null);
      setDurum('kapali');
    }
  }, []);

  useEffect(() => {
    const denetleyici = new AbortController();
    oturumuGetir(denetleyici.signal)
      .then((veri) => {
        setOturum(veri);
        setDurum('acik');
        cihazAdiniKaydet(veri.ad);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (err instanceof ApiHatasi && err.durum === 401) {
          setOturum(null);
          setDurum('kapali');
        }
      });

    return () => {
      denetleyici.abort();
    };
  }, []);

  useEffect(() => {
    yetkisizDinleyicisiAyarla(() => {
      setOturum(null);
      setDurum('kapali');
    });
    return () => {
      yetkisizDinleyicisiAyarla(null);
    };
  }, []);

  const girisTamamlandi = useCallback(
    async (yanit: GirisYaniti) => {
      cihazAdiniKaydet(yanit.ad);
      await oturumuYenile();
    },
    [oturumuYenile],
  );

  const cikisYap = useCallback(async () => {
    try {
      await apiCikisYap();
    } finally {
      yuklemeGecmisiniSil();
      setOturum(null);
      setDurum('kapali');
    }
  }, []);

  const deger = useMemo(
    () => ({ durum, oturum, oturumuYenile, girisTamamlandi, cikisYap }),
    [durum, oturum, oturumuYenile, girisTamamlandi, cikisYap],
  );

  return <OturumBaglami.Provider value={deger}>{children}</OturumBaglami.Provider>;
}

export function useOturum(): OturumBaglamiDegeri {
  const baglam = useContext(OturumBaglami);
  if (!baglam) {
    throw new Error('useOturum yalnızca OturumSaglayici içinde kullanılabilir.');
  }
  return baglam;
}

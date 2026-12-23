import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type TemaSecimi = 'acik' | 'koyu' | 'cihaza-uy';
export type CozulenTema = 'acik' | 'koyu';

export const TEMA_DEPOLAMA_ANAHTARI = 'ikinci-beyin-tema';

export function gecerliTemaSecimiMi(deger: string | null): deger is TemaSecimi {
  return deger === 'acik' || deger === 'koyu' || deger === 'cihaza-uy';
}

export function kayitliTemaSeciminiOku(): TemaSecimi {
  try {
    const kayitli = localStorage.getItem(TEMA_DEPOLAMA_ANAHTARI);
    return gecerliTemaSecimiMi(kayitli) ? kayitli : 'cihaza-uy';
  } catch {
    return 'cihaza-uy';
  }
}

export function sistemKoyuMu(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function temayiCoz(secim: TemaSecimi, koyuSistem: boolean): CozulenTema {
  if (secim === 'cihaza-uy') {
    return koyuSistem ? 'koyu' : 'acik';
  }
  return secim;
}

export function belgeTemasiniUygula(secim: TemaSecimi, cozulen: CozulenTema): void {
  const kok = document.documentElement;
  kok.dataset.tema = cozulen;
  kok.dataset.temaSecimi = secim;
}

interface TemaBaglamiDegeri {
  secim: TemaSecimi;
  cozulenTema: CozulenTema;
  secimiAyarla: (yeniSecim: TemaSecimi) => void;
}

const TemaBaglami = createContext<TemaBaglamiDegeri | null>(null);

export function TemaSaglayici({ children }: { children: ReactNode }) {
  const [secim, setSecim] = useState<TemaSecimi>(() => kayitliTemaSeciminiOku());
  const [koyuSistem, setKoyuSistem] = useState<boolean>(() => sistemKoyuMu());

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const sorgu = window.matchMedia('(prefers-color-scheme: dark)');
    setKoyuSistem(sorgu.matches);

    const dinle = (olay: MediaQueryListEvent) => {
      setKoyuSistem(olay.matches);
    };

    sorgu.addEventListener('change', dinle);
    return () => {
      sorgu.removeEventListener('change', dinle);
    };
  }, []);

  const cozulenTema = useMemo(() => temayiCoz(secim, koyuSistem), [secim, koyuSistem]);

  useEffect(() => {
    belgeTemasiniUygula(secim, cozulenTema);
  }, [secim, cozulenTema]);

  const secimiAyarla = useCallback((yeniSecim: TemaSecimi) => {
    setSecim(yeniSecim);
    try {
      localStorage.setItem(TEMA_DEPOLAMA_ANAHTARI, yeniSecim);
    } catch {
      // Depolama erişimi kısıtlıysa yalnızca bellekte tut.
    }
  }, []);

  const deger = useMemo(
    () => ({ secim, cozulenTema, secimiAyarla }),
    [secim, cozulenTema, secimiAyarla],
  );

  return <TemaBaglami.Provider value={deger}>{children}</TemaBaglami.Provider>;
}

export function useTema(): TemaBaglamiDegeri {
  const baglam = useContext(TemaBaglami);
  if (!baglam) {
    throw new Error('useTema yalnızca TemaSaglayici içinde kullanılabilir.');
  }
  return baglam;
}

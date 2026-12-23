import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ApiHatasi,
  genelSohbetOlustur,
  genelSohbetleriGetir,
  sohbetleriGetir,
  type Sohbet,
} from '../../../api';
import type { ListeKapsami } from './SohbetDuzeniBaglami';

export interface SohbetListesiVerisi {
  kapsam: ListeKapsami | null;
  sohbetler: Sohbet[];
  yukleniyor: boolean;
  hata: string | null;
  yukle: () => Promise<void>;
  /** Görünümü bozmadan sessizce yeniler (ör. yeni mesajdan sonra sıra değişir). */
  sessizYenile: () => void;
  guncelle: (sohbet: Sohbet) => void;
  cikar: (id: number) => void;
  yeniAciliyor: boolean;
  yeniHata: string | null;
  /** Genel kapsamda yeni sohbet açar; başarılıysa yeni sohbeti döndürür. Proje kapsamında
   * mevcut `YeniSohbetDiyalogu` kullanılır (ad sorulur), bu fonksiyon null döner. */
  yeniSohbetAc: () => Promise<Sohbet | null>;
}

function kapsamAnahtari(kapsam: ListeKapsami | null): string {
  if (!kapsam) return '';
  return kapsam.tur === 'genel' ? 'genel' : `proje:${kapsam.projeId}`;
}

/** Genel ya da proje sohbetlerinin listesi; mevcut uçları kullanır. */
export function useSohbetListesiVerisi(kapsam: ListeKapsami | null): SohbetListesiVerisi {
  const [sohbetler, setSohbetler] = useState<Sohbet[]>([]);
  const [yukleniyor, setYukleniyor] = useState(kapsam !== null);
  const [hata, setHata] = useState<string | null>(null);
  const [yeniAciliyor, setYeniAciliyor] = useState(false);
  const [yeniHata, setYeniHata] = useState<string | null>(null);
  const anahtar = kapsamAnahtari(kapsam);
  const kapsamRef = useRef(kapsam);
  kapsamRef.current = kapsam;
  const siraRef = useRef(0);

  const getir = useCallback(async (sessiz: boolean) => {
    const k = kapsamRef.current;
    if (!k) return;
    const sira = ++siraRef.current;
    if (!sessiz) {
      setYukleniyor(true);
      setHata(null);
    }
    try {
      const liste = k.tur === 'genel' ? await genelSohbetleriGetir() : await sohbetleriGetir(k.projeId);
      if (siraRef.current !== sira) return;
      setSohbetler(liste);
      setHata(null);
    } catch (err) {
      if (siraRef.current !== sira || sessiz) return;
      setHata(err instanceof ApiHatasi ? err.mesaj : 'Sohbetler yüklenemedi.');
    } finally {
      if (siraRef.current === sira && !sessiz) setYukleniyor(false);
    }
  }, []);

  useEffect(() => {
    if (!anahtar) return;
    setSohbetler([]);
    setYeniHata(null);
    void getir(false);
  }, [anahtar, getir]);

  const yukle = useCallback(() => getir(false), [getir]);
  const sessizYenile = useCallback(() => void getir(true), [getir]);

  const guncelle = useCallback((guncel: Sohbet) => {
    setSohbetler((onceki) => onceki.map((s) => (s.id === guncel.id ? { ...s, ...guncel } : s)));
  }, []);

  const cikar = useCallback((id: number) => {
    setSohbetler((onceki) => onceki.filter((s) => s.id !== id));
  }, []);

  const yeniAciliyorRef = useRef(false);
  const yeniSohbetAc = useCallback(async () => {
    const k = kapsamRef.current;
    if (!k || k.tur !== 'genel' || yeniAciliyorRef.current) return null;
    yeniAciliyorRef.current = true;
    setYeniAciliyor(true);
    setYeniHata(null);
    try {
      const yeni = await genelSohbetOlustur({ ad: 'Yeni sohbet' });
      setSohbetler((onceki) => [yeni, ...onceki.filter((s) => s.id !== yeni.id)]);
      return yeni;
    } catch (err) {
      setYeniHata(err instanceof ApiHatasi ? err.mesaj : 'Sohbet oluşturulamadı.');
      return null;
    } finally {
      yeniAciliyorRef.current = false;
      setYeniAciliyor(false);
    }
  }, []);

  return {
    kapsam,
    sohbetler,
    yukleniyor,
    hata,
    yukle,
    sessizYenile,
    guncelle,
    cikar,
    yeniAciliyor,
    yeniHata,
    yeniSohbetAc,
  };
}

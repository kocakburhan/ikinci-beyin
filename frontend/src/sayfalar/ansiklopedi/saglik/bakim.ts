import { useEffect, useState } from 'react';
import { istek } from '../../../api/istemci';

interface BulguSayfasi {
  yol: string;
  baslik: string;
  baglanti: string | null;
}

interface Bulgu {
  mesaj: string;
  sayfalar: BulguSayfasi[];
}

export interface BakimRaporu {
  tarandi: number;
  sayfa_sayisi: number;
  bulgu_sayilari: Record<string, number>;
  bulgular?: Record<string, Bulgu[]>;
  ajan_raporu?: string | null;
  degisiklik_commit: string | null;
}

type BakimIsi = {
  id: number;
  durum: 'bekliyor' | 'calisiyor' | 'bitti' | 'hata';
  ertelendi: 0 | 1;
  sonraki_deneme: number | null;
};

interface BakimDurumu {
  rapor: BakimRaporu | null;
  is: BakimIsi | null;
}

export function bakimSuruyor(is_: BakimIsi | null | undefined) {
  return is_?.durum === 'bekliyor' || is_?.durum === 'calisiyor';
}

export function bakimiBaslat() {
  return istek<{ is_id: number }>('/api/bakim/calistir', { yontem: 'POST' });
}

export function useBakim(ozet = false) {
  const [veri, setVeri] = useState<BakimDurumu>();
  const [hata, setHata] = useState(false);
  const [yenileme, setYenileme] = useState(0);

  useEffect(() => {
    const denetleyici = new AbortController();
    let zamanlayici: number | undefined;
    let takip = false;
    let aralik = 3000;

    async function guncelle() {
      try {
        const yanit = await istek<BakimDurumu>(ozet ? '/api/bakim/son?ozet=true' : '/api/bakim/son', {
          signal: denetleyici.signal,
        });
        if (denetleyici.signal.aborted) return;
        setVeri(yanit);
        setHata(false);
        takip = bakimSuruyor(yanit.is);
        const devam = yanit.is?.ertelendi === 1 ? yanit.is.sonraki_deneme : null;
        aralik = devam ? Math.min(60_000, Math.max(3000, devam * 1000 - Date.now())) : 3000;
      } catch {
        if (denetleyici.signal.aborted) return;
        setHata(true);
      }
      if (takip) zamanlayici = window.setTimeout(guncelle, aralik);
    }

    void guncelle();
    return () => {
      denetleyici.abort();
      window.clearTimeout(zamanlayici);
    };
  }, [ozet, yenileme]);

  return { veri, hata, yenile: () => setYenileme((deger) => deger + 1) };
}

export function bulguSayisi(rapor: BakimRaporu) {
  return Object.values(rapor.bulgu_sayilari).reduce((toplam, sayi) => toplam + sayi, 0);
}

const tarihBicimi = new Intl.DateTimeFormat('tr-TR', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Istanbul',
});

export function bakimZamani(zaman: number) {
  return tarihBicimi.format(zaman * 1000);
}

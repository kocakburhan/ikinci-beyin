import { useCallback, useEffect, useRef, useState } from 'react';
import { gelenKutusunuGetir } from './api';
import type { Yakalama, YakalamaDurumu } from './tipler';
import { isAktifMi } from './yardimcilar';

const ILK_ARALIK_MS = 2000;
const EN_FAZLA_ARALIK_MS = 10000;
const GIZLI_ARALIK_MS = 30000;

export interface GelenKutusuDurumu {
  kayitlar: Yakalama[];
  yukleniyor: boolean;
  hata: string | null;
  yenile: () => Promise<void>;
}

function hataMetni(hata: unknown): string {
  return hata instanceof Error && hata.message
    ? hata.message
    : 'Gelen kutusu yüklenemedi. Lütfen tekrar dene.';
}

/**
 * Seçili sekmenin kayıtlarını yükler; işlemde olan kayıt varsa artan aralıkla
 * yoklar (sayfa gizliyken yavaş).
 */
export function useGelenKutusu(sekme: YakalamaDurumu): GelenKutusuDurumu {
  const [kayitlar, setKayitlar] = useState<Yakalama[]>([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState<string | null>(null);
  const istekNo = useRef(0);

  const getir = useCallback(
    async (sessiz: boolean) => {
      const no = ++istekNo.current;
      if (!sessiz) {
        setYukleniyor(true);
        setHata(null);
      }
      try {
        const sonuc = await gelenKutusunuGetir(sekme);
        if (no !== istekNo.current) return;
        setKayitlar(sonuc);
        setHata(null);
      } catch (h) {
        if (no !== istekNo.current) return;
        if (!sessiz) {
          setKayitlar([]);
          setHata(hataMetni(h));
        }
      } finally {
        // Daha yeni bir istek (sessiz yenileme dahil) eskisini geçersiz kılarsa yükleniyor durumu onunla kapanır.
        if (no === istekNo.current) setYukleniyor(false);
      }
    },
    [sekme],
  );

  useEffect(() => {
    void getir(false);
    return () => {
      istekNo.current += 1;
    };
  }, [getir]);

  const yenile = useCallback(() => getir(true), [getir]);
  const etkinVar = kayitlar.some(isAktifMi);

  useEffect(() => {
    if (!etkinVar) return;
    let iptal = false;
    let aralik = ILK_ARALIK_MS;
    let zamanlayici: ReturnType<typeof setTimeout> | null = null;

    const planla = () => {
      if (iptal) return;
      const gecikme = document.hidden ? GIZLI_ARALIK_MS : aralik;
      zamanlayici = setTimeout(async () => {
        await getir(true);
        aralik = Math.min(Math.round(aralik * 1.5), EN_FAZLA_ARALIK_MS);
        planla();
      }, gecikme);
    };
    planla();
    return () => {
      iptal = true;
      if (zamanlayici !== null) clearTimeout(zamanlayici);
    };
  }, [etkinVar, getir]);

  return { kayitlar, yukleniyor, hata, yenile };
}

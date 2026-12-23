import { useEffect, useRef } from 'react';
import { kaynakAliminiGetir, type AlimGorunumu } from '../../api/kaynaklar';
import { alimDurumOzeti } from './kutuphaneYardimcilari';

export interface AlimTakipKaydi {
  alimId: number;
  ad: string;
  alim: AlimGorunumu;
  zatenVardi: boolean;
}

const ILK_ARALIK_MS = 1000;
const EN_FAZLA_ARALIK_MS = 5000;
const GIZLI_ARALIK_MS = 15000;

/**
 * Etkin alımları artan aralıkla yoklar; sayfa gizliyken yavaşlar.
 */
export function useAlimTakibi(
  takipler: AlimTakipKaydi[],
  onGuncelle: (alimId: number, yeniAlim: AlimGorunumu) => void,
  onTamamlandi?: (alim: AlimGorunumu) => void,
): void {
  const onGuncelleRef = useRef(onGuncelle);
  const onTamamlandiRef = useRef(onTamamlandi);
  onGuncelleRef.current = onGuncelle;
  onTamamlandiRef.current = onTamamlandi;

  const etkinKimlikler = takipler
    .filter((kayit) => !alimDurumOzeti(kayit.alim).bitti)
    .map((kayit) => kayit.alimId);

  const anahtar = etkinKimlikler.join(',');

  useEffect(() => {
    if (!anahtar) return;

    const kimlikler = anahtar.split(',').map((parca) => Number.parseInt(parca, 10));
    let iptal = false;
    let aralik = ILK_ARALIK_MS;
    let zamanlayici: ReturnType<typeof setTimeout> | null = null;
    let acikDenetleyici: AbortController | null = null;

    const temizle = () => {
      if (zamanlayici !== null) {
        clearTimeout(zamanlayici);
        zamanlayici = null;
      }
      acikDenetleyici?.abort();
      acikDenetleyici = null;
    };

    const planla = (gecikme: number) => {
      if (iptal) return;
      if (zamanlayici !== null) {
        clearTimeout(zamanlayici);
      }
      zamanlayici = setTimeout(() => {
        void yokla();
      }, gecikme);
    };

    const yokla = async () => {
      if (iptal) return;
      acikDenetleyici?.abort();
      const denetleyici = new AbortController();
      acikDenetleyici = denetleyici;

      let halaEtkinVar = false;
      for (const alimId of kimlikler) {
        if (iptal) return;
        try {
          const guncel = await kaynakAliminiGetir(alimId, denetleyici.signal);
          if (iptal) return;
          onGuncelleRef.current(alimId, guncel);
          if (alimDurumOzeti(guncel).bitti) {
            onTamamlandiRef.current?.(guncel);
          } else {
            halaEtkinVar = true;
          }
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            return;
          }
          // Geçici ağ hatasında yoklama artan aralıkla devam eder.
          halaEtkinVar = true;
        }
      }

      if (!iptal && halaEtkinVar) {
        const sonraki = document.hidden
          ? GIZLI_ARALIK_MS
          : Math.min(EN_FAZLA_ARALIK_MS, Math.round(aralik * 1.5));
        aralik = Math.min(EN_FAZLA_ARALIK_MS, Math.round(aralik * 1.5));
        planla(sonraki);
      }
    };

    const gorunurlukDegisti = () => {
      if (iptal) return;
      if (!document.hidden) {
        aralik = ILK_ARALIK_MS;
        planla(100);
      }
    };

    document.addEventListener('visibilitychange', gorunurlukDegisti);
    planla(document.hidden ? GIZLI_ARALIK_MS : aralik);

    return () => {
      iptal = true;
      document.removeEventListener('visibilitychange', gorunurlukDegisti);
      temizle();
    };
  }, [anahtar]);
}

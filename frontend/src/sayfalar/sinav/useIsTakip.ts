import { useEffect, useRef, useState } from 'react';
import { isiGetir } from '../../api/isler';
import type { IsKaydi } from '../../api/tipler';
import { kullaniciDostuHataMesaji } from '../ansiklopedi/yardimcilar';
import { sinavHataMesaji } from './yardimcilar';

export interface IsTakipSonucu {
  kayit: IsKaydi | null;
  suruyor: boolean;
  hata: string | null;
}

const YOKLAMA_ARALIGI_MS = 1500;

/**
 * Arka planda çalışan bir hazırlama/değerlendirme/kart işlemini
 * `/api/isler/{id}` üzerinden yoklar.
 */
export function useIsTakip(
  isId: number | null,
  onBitti?: (kayit: IsKaydi) => void,
  aralikMs = YOKLAMA_ARALIGI_MS,
): IsTakipSonucu {
  const [kayit, setKayit] = useState<IsKaydi | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [suruyor, setSuruyor] = useState(false);

  const onBittiRef = useRef(onBitti);
  onBittiRef.current = onBitti;

  useEffect(() => {
    if (isId === null) {
      setKayit(null);
      setHata(null);
      setSuruyor(false);
      return;
    }

    let aktif = true;
    let zamanlayici: ReturnType<typeof setTimeout> | null = null;
    setSuruyor(true);
    setHata(null);

    const sorgula = async () => {
      try {
        const sonuc = await isiGetir(isId);
        if (!aktif) return;
        setKayit(sonuc);

        if (sonuc.durum === 'bitti') {
          setSuruyor(false);
          onBittiRef.current?.(sonuc);
          return;
        }
        if (sonuc.durum === 'hata') {
          setSuruyor(false);
          setHata(
            kullaniciDostuHataMesaji(
              sonuc.hata_mesaji ?? undefined,
              'İşlem tamamlanamadı. Lütfen tekrar dene.',
            ),
          );
          return;
        }

        zamanlayici = setTimeout(() => {
          void sorgula();
        }, aralikMs);
      } catch (err) {
        if (!aktif) return;
        setSuruyor(false);
        setHata(sinavHataMesaji(err, 'İşlem durumu kontrol edilemedi.'));
      }
    };

    void sorgula();

    return () => {
      aktif = false;
      if (zamanlayici !== null) {
        clearTimeout(zamanlayici);
      }
    };
  }, [isId, aralikMs]);

  return { kayit, suruyor, hata };
}

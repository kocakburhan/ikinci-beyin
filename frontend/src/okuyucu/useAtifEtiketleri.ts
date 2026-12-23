import { useCallback, useEffect, useState } from 'react';
import { kaynaklariGetir, type KaynakGorunumu } from '../api/kaynaklar';
import { yazarSoyadi } from '../sayfalar/ansiklopedi/yardimcilar';

const VARSAYILAN_ATIF_ETIKETI = 'Kaynak';
const MAKS_BASLIK_UZUNLUGU = 36;
/** Yeni eklenen kaynakların etiketi sayfa yenilenmeden de görünsün diye önbellek kısa ömürlüdür. */
const ONBELLEK_OMRU_MS = 30_000;

let onbellekHarita: Map<string, string> | null = null;
let onbellekZamani = 0;
let aktifIstek: Promise<Map<string, string>> | null = null;

function kisaBaslik(baslik: string): string {
  const temiz = baslik.trim();
  if (temiz.length <= MAKS_BASLIK_UZUNLUGU) return temiz;
  const kesik = temiz.slice(0, MAKS_BASLIK_UZUNLUGU);
  const sonBosluk = kesik.lastIndexOf(' ');
  const parca = sonBosluk >= 20 ? kesik.slice(0, sonBosluk) : kesik;
  return `${parca.trimEnd()}…`;
}

/**
 * Bir kaynak kaydından atıf çipi için okunaklı etiket üretir:
 * ilk yazarın soyadı + yıl; yoksa soyadı; yoksa kısa başlık (+ yıl); hiçbiri yoksa "Kaynak".
 * Asla ham citekey döndürmez.
 */
export function kaynaktanAtifEtiketi(kaynak: KaynakGorunumu): string {
  const kunye = kaynak.kunye;
  const ilkYazar = kunye?.yazarlar?.map(yazarSoyadi).find(Boolean) ?? '';
  const yil =
    kunye?.yil !== null && kunye?.yil !== undefined && String(kunye.yil).trim() !== ''
      ? String(kunye.yil).trim()
      : '';

  if (ilkYazar && yil) return `${ilkYazar} ${yil}`;
  if (ilkYazar) return ilkYazar;

  const baslik = typeof kunye?.baslik === 'string' ? kunye.baslik.trim() : '';
  if (baslik) {
    const kisa = kisaBaslik(baslik);
    return yil ? `${kisa} (${yil})` : kisa;
  }

  return VARSAYILAN_ATIF_ETIKETI;
}

function kaynakEtiketleriniYukle(): Promise<Map<string, string>> {
  if (onbellekHarita !== null && Date.now() - onbellekZamani < ONBELLEK_OMRU_MS) {
    return Promise.resolve(onbellekHarita);
  }
  if (aktifIstek !== null) {
    return aktifIstek;
  }

  aktifIstek = kaynaklariGetir()
    .then((kaynaklar) => {
      const harita = new Map<string, string>();
      if (Array.isArray(kaynaklar)) {
        for (const kaynak of kaynaklar) {
          if (kaynak?.citekey) {
            harita.set(kaynak.citekey, kaynaktanAtifEtiketi(kaynak));
          }
        }
      }
      onbellekHarita = harita;
      onbellekZamani = Date.now();
      aktifIstek = null;
      return harita;
    })
    .catch(() => {
      aktifIstek = null;
      return new Map<string, string>();
    });

  return aktifIstek;
}

/**
 * Kütüphanedeki kaynakları bir kez yükleyip önbelleğe alır ve
 * `citekey -> okunaklı etiket` çözücüsü döndürür.
 * `etkin` false iken ağ isteği atılmaz.
 */
export function useAtifEtiketleri(etkin = true): (citekey: string) => string {
  const [harita, setHarita] = useState<Map<string, string> | null>(() => onbellekHarita);

  useEffect(() => {
    if (!etkin) return;
    if (onbellekHarita !== null) {
      setHarita(onbellekHarita);
    }

    let iptal = false;
    void kaynakEtiketleriniYukle().then((yuklenen) => {
      if (!iptal && yuklenen.size > 0) {
        setHarita(yuklenen);
      }
    });

    return () => {
      iptal = true;
    };
  }, [etkin]);

  return useCallback(
    (citekey: string) => harita?.get(citekey) ?? VARSAYILAN_ATIF_ETIKETI,
    [harita],
  );
}

/** Testlerde kaynak etiketi önbelleğini sıfırlamak için yardımcı. */
export function _atifEtiketleriOnbelleginiSifirla(): void {
  onbellekHarita = null;
  aktifIstek = null;
}

// Anlatı metni, yıl biçimleme ve ortak simge yardımcıları (P6c).
// Yıllar astronomik yıl sayısıdır: 0 = MÖ 1, -1 = MÖ 2.

export const ATLAS_MIN_YIL = -3399; // MÖ 3400 (Cliopatria alt sınırı)
export const ATLAS_MAX_YIL = 2024;  // Cliopatria üst sınırı

export const PERDE_MIN = 0.08;
export const PERDE_MAX = 0.92;

/** Ek çizgisel SVG simge yolları (24x24 viewBox, demo simgeler.ts ile uyumlu). */
export const EK_SIMGE_YOLLARI = {
  tut: 'M8 7l-5 5 5 5M16 7l5 5-5 5',
  oynat: 'M6 4.5q0-1.6 1.5-.8l12 7.4q1.5.9 0 1.8l-12 7.4q-1.5.8-1.5-.8Z',
  dur: 'M6 4h3v16H6zM15 4h3v16h-3z',
  sol: 'm15 5-7 7 7 7',
  sag: 'm9 5 7 7-7 7',
  asagi: 'm6 9 6 6 6-6',
  onay: 'm4 12 5 5L20 6',
  soru: 'M9.2 9a3 3 0 0 1 5.6 1.4c0 2-2.8 2.4-2.8 4.2M12 18.2h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
} as const;

export type EkSimgeAdi = keyof typeof EK_SIMGE_YOLLARI;

/**
 * Astronomik yılı kullanıcı dostu Türkçe metne çevirir.
 * 0 -> "MÖ 1", -99 -> "MÖ 100", 1141 -> "1141".
 */
export function yilBicimle(yil: number): string {
  const tam = Math.trunc(yil);
  if (tam <= 0) {
    return `MÖ ${1 - tam}`;
  }
  return String(tam);
}

/**
 * İki astronomik yıl arasındaki aralığı biçimler.
 */
export function yilAraligiBicimle(baslangic: number, bitis: number): string {
  const b = Math.trunc(baslangic);
  const s = Math.trunc(bitis);
  if (b === s) return yilBicimle(b);
  return `${yilBicimle(b)}–${yilBicimle(s)}`;
}

/**
 * Astronomik yılı Cliopatria aralığına (MÖ 3400 – 2024) sınırlar.
 */
export function yilSinirla(yil: number): number {
  const tam = Math.round(yil);
  return Math.max(ATLAS_MIN_YIL, Math.min(ATLAS_MAX_YIL, tam));
}

/**
 * Karşılaştırma perdesi konumunu 0.08–0.92 aralığına sınırlar.
 */
export function perdeSinirla(perde: number): number {
  if (!Number.isFinite(perde)) return 0.5;
  return Math.max(PERDE_MIN, Math.min(PERDE_MAX, perde));
}

/**
 * Kullanıcının girdiği MÖ/MS bilgisi ve pozitif yıl sayısını astronomik yıla çevirir.
 */
export function astronomikYilaCevir(sayi: number, mo: boolean): number | null {
  if (!Number.isFinite(sayi)) return null;
  const tam = Math.trunc(sayi);
  if (tam < 1) return null;
  const astronomik = mo ? 1 - tam : tam;
  return yilSinirla(astronomik);
}

/**
 * Astronomik yılı { mo, sayi } parçalarına ayırır (form düzenleme için).
 */
export function astronomikYildanAyir(yil: number): { mo: boolean; sayi: number } {
  const tam = Math.trunc(yil);
  if (tam <= 0) {
    return { mo: true, sayi: 1 - tam };
  }
  return { mo: false, sayi: tam };
}

export type DurakMetinParcasi =
  | { tur: 'metin'; icerik: string }
  | { tur: 'baglanti'; id: string; etiket: string }
  | { tur: 'atif'; metin: string };

// [[id]] veya [[id|ad]] ya da [@citekey, s. N] eşleşmeleri
const DURAK_DESENI = /\[\[([^[\]|]+?)(?:\|([^[\]]+?))?\]\]|\[@([^\]]+?)\]/g;

/**
 * Anlatı durağı metnindeki `[[id]]`, `[[id|ad]]` bağlantılarını ve
 * `[@citekey, s. N]` atıflarını yapısal parçalara ayırır.
 */
export function durakMetniniAyristir(metin: string): DurakMetinParcasi[] {
  if (!metin) return [];
  const parcalar: DurakMetinParcasi[] = [];
  let sonIndeks = 0;

  for (const eslesme of metin.matchAll(DURAK_DESENI)) {
    const bas = eslesme.index ?? 0;
    if (bas > sonIndeks) {
      parcalar.push({ tur: 'metin', icerik: metin.slice(sonIndeks, bas) });
    }

    const [, hamId, hamAd, hamAtif] = eslesme;
    if (hamId !== undefined) {
      const id = hamId.trim();
      const etiket = hamAd !== undefined && hamAd.trim() ? hamAd.trim() : id;
      if (id) {
        parcalar.push({ tur: 'baglanti', id, etiket });
      }
    } else if (hamAtif !== undefined) {
      const temizAtif = hamAtif.replace(/\s*;\s*@/g, '; ').trim();
      if (temizAtif) {
        parcalar.push({ tur: 'atif', metin: temizAtif });
      }
    }

    sonIndeks = bas + eslesme[0].length;
  }

  if (sonIndeks < metin.length) {
    parcalar.push({ tur: 'metin', icerik: metin.slice(sonIndeks) });
  }

  return parcalar;
}

/**
 * Kullanıcının tarayıcıda azaltılmış hareket tercihini döndürür.
 */
export function azaltilmisHareketTercihi(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

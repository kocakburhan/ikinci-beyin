import alkis from '../../varliklar/maskot/alkis.webp';
import dusunceli from '../../varliklar/maskot/dusunceli.webp';
import mutlu from '../../varliklar/maskot/mutlu.webp';
import okuyor from '../../varliklar/maskot/okuyor.webp';
import sasirmis from '../../varliklar/maskot/sasirmis.webp';
import standart from '../../varliklar/maskot/standart.webp';
import standartBas from '../../varliklar/maskot/standart-bas.webp';
import standartGovde from '../../varliklar/maskot/standart-govde.webp';
import standartTuy from '../../varliklar/maskot/standart-tuy.webp';
import uyuyor from '../../varliklar/maskot/uyuyor.webp';

/**
 * Maskotun hâlleri. İlk yedisi duygu ve duruş; son dördü beyin çalışırken gösterilen sahneler.
 */
export type MaskotHali =
  | 'standart'
  | 'mutlu'
  | 'dusunceli'
  | 'okuyor'
  | 'uyuyor'
  | 'sasirmis'
  | 'alkis'
  | 'yaziyor'
  | 'arastiriyor'
  | 'internette'
  | 'yardimci';

/** Tek parça duruş görselleri (512×512, saydam zemin). */
export const POZ = {
  standart,
  mutlu,
  dusunceli,
  okuyor,
  uyuyor,
  sasirmis,
  alkis,
} as const;

/** Kemikli civcivin katmanları: gövde, baş ve tepe tüyü ayrı oynar. */
export const KATMAN = {
  govde: standartGovde,
  bas: standartBas,
  tuy: standartTuy,
} as const;

/** Kemikli gövdeyi (baş, göz kırpma, tüy) kullanan hâller. */
export const KEMIKLI: ReadonlySet<MaskotHali> = new Set([
  'standart',
  'yaziyor',
  'arastiriyor',
  'internette',
  'yardimci',
]);

/**
 * Yuvarlak yüz görünümünde hangi bölgenin gösterileceği (512'lik çizim alanında).
 * Her duruşta baş farklı yerde durur.
 */
export const YUZ_KADRAJI: Record<MaskotHali, string> = {
  standart: '92 8 340 340',
  yaziyor: '92 8 340 340',
  arastiriyor: '86 20 352 352',
  internette: '96 0 352 352',
  yardimci: '80 30 352 352',
  mutlu: '90 0 340 340',
  dusunceli: '86 -8 372 372',
  okuyor: '92 20 340 340',
  uyuyor: '70 40 350 350',
  sasirmis: '96 4 340 340',
  alkis: '104 2 340 340',
};

const HAL_EYLEMI: Record<MaskotHali, string> = {
  standart: '',
  mutlu: 'seviniyor',
  dusunceli: 'düşünüyor',
  okuyor: 'okuyor',
  uyuyor: 'uyuyor',
  sasirmis: 'şaşırdı',
  alkis: 'alkışlıyor',
  yaziyor: 'yazıyor',
  arastiriyor: 'araştırıyor',
  internette: 'internette arıyor',
  yardimci: 'yardımcılarıyla çalışıyor',
};

/**
 * Maskotun verilen hâl ve ad için erişilebilir etiketini üretir.
 * Ad verilmemişse varsayılan "Civciv" adını kullanır.
 */
export function halEtiketi(hal: MaskotHali, ad?: string | null): string {
  const temizAd = ad?.trim();
  const ozne = temizAd && temizAd.length > 0 ? temizAd : 'Civciv';
  const eylem = HAL_EYLEMI[hal];
  return eylem ? `${ozne} ${eylem}` : ozne;
}

export const HAL_ETIKETI: Record<MaskotHali, string> = Object.fromEntries(
  (Object.keys(HAL_EYLEMI) as MaskotHali[]).map((hal) => [hal, halEtiketi(hal)]),
) as Record<MaskotHali, string>;

let yuklendi = false;

/** Hâl değişince görsel beklemeden açılsın diye hepsini bir kez önceden yükler. */
export function gorselleriOnceYukle() {
  if (yuklendi || typeof Image === 'undefined') return;
  yuklendi = true;
  for (const kaynak of new Set([...Object.values(POZ), ...Object.values(KATMAN)])) {
    const gorsel = new Image();
    gorsel.decoding = 'async';
    gorsel.src = kaynak;
  }
}

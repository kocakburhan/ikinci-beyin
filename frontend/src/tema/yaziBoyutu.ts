/** Uygulama genelinde yazı boyutu (Ayarlar → Görünüm). Bu cihazda saklanır. */
export type YaziBoyutu = 'normal' | 'buyuk' | 'cok-buyuk';

export const YAZI_BOYUTU_ANAHTARI = 'ikinci-beyin-yazi-boyutu';

export const YAZI_BOYUTU_OLCEGI: Record<YaziBoyutu, number> = {
  normal: 1,
  buyuk: 1.1,
  'cok-buyuk': 1.2,
};

export function gecerliYaziBoyutuMu(deger: string | null): deger is YaziBoyutu {
  return deger === 'normal' || deger === 'buyuk' || deger === 'cok-buyuk';
}

export function kayitliYaziBoyutunuOku(): YaziBoyutu {
  try {
    const kayitli = localStorage.getItem(YAZI_BOYUTU_ANAHTARI);
    return gecerliYaziBoyutuMu(kayitli) ? kayitli : 'normal';
  } catch {
    return 'normal';
  }
}

/** Bütün arayüzü orantılı büyütür; düzen ve dokunma hedefleri birlikte ölçeklenir. */
export function yaziBoyutunuUygula(boyut: YaziBoyutu): void {
  const kok = document.documentElement;
  kok.dataset.yaziBoyutu = boyut;
  kok.style.setProperty('zoom', boyut === 'normal' ? '' : String(YAZI_BOYUTU_OLCEGI[boyut]));
}

export function yaziBoyutunuKaydet(boyut: YaziBoyutu): void {
  try {
    localStorage.setItem(YAZI_BOYUTU_ANAHTARI, boyut);
  } catch {
    // Depolama kısıtlıysa yalnızca bu oturumda geçerli olur.
  }
  yaziBoyutunuUygula(boyut);
}

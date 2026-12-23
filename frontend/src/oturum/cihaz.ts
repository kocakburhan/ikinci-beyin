export const CIHAZ_ADI_ANAHTARI = 'ikinci-beyin-cihaz-adi';

/**
 * Ekran genişliğine göre varsayılan cihaz adını tahmin eder.
 */
export function varsayilanCihazAdi(): string {
  if (typeof window !== 'undefined' && window.innerWidth < 768) {
    return 'Telefon';
  }
  return 'Tablet';
}

export function kayitliCihazAdiniOku(): string | null {
  try {
    const deger = localStorage.getItem(CIHAZ_ADI_ANAHTARI)?.trim();
    return deger ? deger : null;
  } catch {
    return null;
  }
}

export function cihazAdiniKaydet(ad: string): void {
  const temiz = ad.trim();
  if (!temiz) return;
  try {
    localStorage.setItem(CIHAZ_ADI_ANAHTARI, temiz);
  } catch {
    // Depolama erişimi kısıtlıysa sessizce devam et.
  }
}

/**
 * Saniye cinsinden bekleme süresini Türkçe okunur metne çevirir.
 */
export function kalanSureyiBicimle(saniye: number): string {
  const toplam = Math.max(1, Math.ceil(saniye));
  const saat = Math.floor(toplam / 3600);
  const dakika = Math.floor((toplam % 3600) / 60);
  const kalanSaniye = toplam % 60;

  if (saat > 0) {
    return dakika > 0 ? `${saat} saat ${dakika} dakika` : `${saat} saat`;
  }
  if (dakika > 0) {
    return kalanSaniye > 0 && dakika < 5
      ? `${dakika} dakika ${kalanSaniye} saniye`
      : `${dakika} dakika`;
  }
  return `${kalanSaniye} saniye`;
}

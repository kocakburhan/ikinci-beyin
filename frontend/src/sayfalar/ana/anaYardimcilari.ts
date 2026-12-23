import type { DegisiklikListeOgesi } from '../degisiklikler/tipler';

/**
 * Ana ekrandaki "Onayını bekliyor" kartı için kısa, anlaşılır özet üretir.
 */
export function onayBekleyenOzeti(degisiklikler: DegisiklikListeOgesi[]): string {
  if (degisiklikler.length === 0) {
    return 'Geçmiş değişiklikleri incele';
  }

  let yeniWikiSayfasi = 0;
  let toplamDosya = 0;
  for (const kart of degisiklikler) {
    for (const dosya of kart.dosyalar ?? []) {
      toplamDosya += 1;
      if (dosya.yeni_sayfa && dosya.yol.startsWith('wiki/')) {
        yeniWikiSayfasi += 1;
      }
    }
  }

  const ilkKaynak = degisiklikler.find((k) => k.kaynak?.baslik?.trim())?.kaynak?.baslik?.trim();

  if (ilkKaynak && yeniWikiSayfasi > 0) {
    return `${ilkKaynak} · ${yeniWikiSayfasi} yeni wiki sayfası`;
  }
  if (ilkKaynak && toplamDosya > 0) {
    return `${ilkKaynak} · ${toplamDosya} değişiklik`;
  }
  if (ilkKaynak) {
    return `${ilkKaynak} kaynağı işlendi`;
  }
  if (yeniWikiSayfasi > 0) {
    return `${yeniWikiSayfasi} yeni wiki sayfası`;
  }
  if (toplamDosya > 0) {
    return `${toplamDosya} sayfa onay bekliyor`;
  }
  return 'İncelemek ve onaylamak için dokun';
}

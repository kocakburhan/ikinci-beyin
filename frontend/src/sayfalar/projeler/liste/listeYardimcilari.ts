import type { Proje, ProjeSohbetOzeti, ProjeTuru } from '../../../api';
import { PROJE_TURLERI, aramaAnahtari } from '../projeYardimcilari';

export type ListeSekmesi = 'aktif' | 'sabit' | 'arsiv';
export type ListeSiralamasi = 'etkinlik' | 'ad' | 'sohbet' | 'yeni';
export type ListeGorunumu = 'kart' | 'liste';
export type TurFiltresi = ProjeTuru | 'tumu';

export const SEKME_ETIKETLERI: Record<ListeSekmesi, string> = {
  aktif: 'Aktif',
  sabit: 'Sabitlenenler',
  arsiv: 'Arşiv',
};

export const SIRALAMA_SECENEKLERI: ReadonlyArray<{ deger: ListeSiralamasi; etiket: string }> = [
  { deger: 'etkinlik', etiket: 'Son etkinlik' },
  { deger: 'ad', etiket: 'Ad · A–Z' },
  { deger: 'sohbet', etiket: 'Sohbet sayısı' },
  { deger: 'yeni', etiket: 'Yeni eklenen' },
];

export const GORUNUM_ANAHTARI = 'ib-projeler-gorunum';
export const KAYDIRMA_ANAHTARI = 'ib-projeler-kaydirma';
export const ONBELLEK_ANAHTARI = 'ib-projeler-onbellek-v1';

/** Projenin tüm sohbetlerini (yeniden eskiye) döndürür. */
export function projeSohbetleri(proje: Proje): ProjeSohbetOzeti[] {
  return proje.sohbetler ?? proje.son_sohbetler ?? [];
}

/** Sohbetin açılacağı adres: zihin haritası sohbetiyse harita ekranı, değilse sohbet ekranı. */
export function sohbetAdresi(
  projeId: string,
  sohbet: { id: number; harita?: string | null },
): string {
  if (sohbet.harita) {
    return `/projeler/${encodeURIComponent(projeId)}/harita/${encodeURIComponent(sohbet.harita)}`;
  }
  return `/sohbet/${sohbet.id}`;
}

/** Projenin bilinen sohbet sayısı. */
export function projeSohbetSayisi(proje: Proje): number {
  return proje.sohbet_sayisi ?? projeSohbetleri(proje).length;
}

/** "Son etkinlik": max(son_sohbet ?? 0, guncellendi). */
export function projeSonEtkinlik(proje: Proje): number {
  return Math.max(proje.son_sohbet ?? 0, proje.guncellendi);
}

/**
 * "Kaldığın yerden" sahnesi için en son sohbet edilen arşivli olmayan proje ve son sohbeti.
 * Hiç sohbet yoksa null döner.
 */
export function enSonSohbetliProje(
  projeler: Proje[],
): { proje: Proje; sohbet: ProjeSohbetOzeti } | null {
  let enIyi: { proje: Proje; sohbet: ProjeSohbetOzeti; zaman: number } | null = null;

  for (const proje of projeler) {
    if (proje.arsivli) continue;
    const sohbetler = projeSohbetleri(proje);
    if (sohbetler.length === 0) continue;
    const sonSohbet = sohbetler[0];
    const zaman = proje.son_sohbet ?? sonSohbet.son_etkinlik;
    if (!enIyi || zaman > enIyi.zaman) {
      enIyi = { proje, sohbet: sonSohbet, zaman };
    }
  }

  return enIyi ? { proje: enIyi.proje, sohbet: enIyi.sohbet } : null;
}

/**
 * Arama varsa eşleşen ilk sohbeti, yoksa en son sohbeti döndürür (demo card() `k`).
 */
export function eslesenSohbet(proje: Proje, arama: string): ProjeSohbetOzeti | null {
  return kartSohbetleri(proje, arama)[0] ?? null;
}

/**
 * Kartta listelenecek sohbetler: yeniden eskiye; arama varsa adı eşleşenler başa alınır
 * (kendi aralarında yine yeniden eskiye).
 */
export function kartSohbetleri(proje: Proje, arama: string): ProjeSohbetOzeti[] {
  const sohbetler = projeSohbetleri(proje);
  const aranan = aramaAnahtari(arama);
  if (!aranan) return sohbetler;
  const eslesen = sohbetler.filter((s) => aramaAnahtari(s.ad).includes(aranan));
  return [...eslesen, ...sohbetler.filter((s) => !eslesen.includes(s))];
}

export interface ListeSuzgeci {
  sekme: ListeSekmesi;
  tur: TurFiltresi;
  siralama: ListeSiralamasi;
  arama: string;
}

/** Projeleri sekme, tür, arama ve sıralamaya göre süzer ve sıralar. */
export function projeleriSuzVeSirala(projeler: Proje[], suzgec: ListeSuzgeci): Proje[] {
  const aranan = aramaAnahtari(suzgec.arama);

  const suzulmus = projeler.filter((proje) => {
    if (suzgec.sekme === 'arsiv') {
      if (!proje.arsivli) return false;
    } else if (suzgec.sekme === 'sabit') {
      if (proje.arsivli || !proje.sabit) return false;
    } else {
      if (proje.arsivli) return false;
    }

    if (suzgec.tur !== 'tumu' && proje.tur !== suzgec.tur) {
      return false;
    }

    if (aranan) {
      const adEslesir = aramaAnahtari(proje.ad).includes(aranan);
      const sohbetEslesir = projeSohbetleri(proje).some((s) =>
        aramaAnahtari(s.ad).includes(aranan),
      );
      if (!adEslesir && !sohbetEslesir) return false;
    }

    return true;
  });

  return [...suzulmus].sort((a, b) => {
    switch (suzgec.siralama) {
      case 'ad':
        return a.ad.localeCompare(b.ad, 'tr');
      case 'sohbet':
        return projeSohbetSayisi(b) - projeSohbetSayisi(a) || projeSonEtkinlik(b) - projeSonEtkinlik(a);
      case 'yeni':
        return b.olusturuldu - a.olusturuldu || projeSonEtkinlik(b) - projeSonEtkinlik(a);
      case 'etkinlik':
      default:
        return projeSonEtkinlik(b) - projeSonEtkinlik(a);
    }
  });
}

export function urlDurumunuOku(params: URLSearchParams): ListeSuzgeci {
  const hamSekme = params.get('sekme');
  const sekme: ListeSekmesi =
    hamSekme === 'sabit' || hamSekme === 'arsiv' ? hamSekme : 'aktif';

  const hamTur = params.get('tur');
  const tur: TurFiltresi =
    hamTur && (PROJE_TURLERI as string[]).includes(hamTur) ? (hamTur as ProjeTuru) : 'tumu';

  const hamSira = params.get('sira');
  const siralama: ListeSiralamasi =
    hamSira === 'ad' || hamSira === 'sohbet' || hamSira === 'yeni' ? hamSira : 'etkinlik';

  const arama = params.get('q') ?? '';
  return { sekme, tur, siralama, arama };
}

export function urlParametreleriOlustur(durum: ListeSuzgeci): URLSearchParams {
  const sonraki = new URLSearchParams();
  if (durum.arama) sonraki.set('q', durum.arama);
  if (durum.sekme !== 'aktif') sonraki.set('sekme', durum.sekme);
  if (durum.tur !== 'tumu') sonraki.set('tur', durum.tur);
  if (durum.siralama !== 'etkinlik') sonraki.set('sira', durum.siralama);
  return sonraki;
}

export function gorunumuOku(): ListeGorunumu {
  try {
    return window.localStorage.getItem(GORUNUM_ANAHTARI) === 'liste' ? 'liste' : 'kart';
  } catch {
    return 'kart';
  }
}

export function gorunumuKaydet(gorunum: ListeGorunumu): void {
  try {
    window.localStorage.setItem(GORUNUM_ANAHTARI, gorunum);
  } catch {
    // Depolama erişilemezse sessizce geç.
  }
}

export function onbellektenProjeleriOku(): Proje[] | null {
  try {
    const ham = window.localStorage.getItem(ONBELLEK_ANAHTARI);
    if (!ham) return null;
    const veri = JSON.parse(ham);
    return Array.isArray(veri) ? (veri as Proje[]) : null;
  } catch {
    return null;
  }
}

export function onbellegeProjeleriYaz(projeler: Proje[]): void {
  try {
    window.localStorage.setItem(ONBELLEK_ANAHTARI, JSON.stringify(projeler));
  } catch {
    // Depolama doluysa veya kapalıysa sessizce geç.
  }
}

import type { TakvimEtkinligi, TakvimGorevi } from '../../api';
import { gunEkle, saatDakika } from './tarih';

export const VARSAYILAN_ETKINLIK_SURESI = 60;
export const VARSAYILAN_GOREV_SURESI = 30;
export const GUN_DAKIKA = 1440;

/** Çakışma yerleşimine giren temel saatli öğe. */
export interface SaatliOge {
  id: string;
  baslangicDk: number;
  sureDk: number;
}

/** Çakışma sütunları hesaplanmış öğe. */
export interface YerlesmisOge<T extends SaatliOge = SaatliOge> {
  oge: T;
  baslangicDk: number;
  bitisDk: number;
  sureDk: number;
  /** 0 tabanlı sütun indeksi. */
  sutun: number;
  /** Aynı çakışma kümesindeki toplam sütun sayısı. */
  sutunSayisi: number;
}

/** Hafta ızgarasındaki saatli blok türleri. */
export type HaftaSaatliBlok =
  | {
      tur: 'etkinlik';
      id: string;
      etkinlik: TakvimEtkinligi;
      gun: string;
      baslangicDk: number;
      sureDk: number;
      /** Ertesi güne taşan etkinliğin devam parçası mı. */
      devamMi: boolean;
    }
  | {
      tur: 'gorev';
      id: string;
      gorev: TakvimGorevi;
      gun: string;
      baslangicDk: number;
      sureDk: number;
    }
  | {
      tur: 'tasima-onerisi';
      id: string;
      gorev: TakvimGorevi;
      gun: string;
      baslangicDk: number;
      sureDk: number;
    };

/**
 * Bir günün saatli öğelerini çakışma sütunlarına yerleştirir.
 * Birbirine değen/çakışan öğeler aynı kümede toplanır ve çakışmayan en soldaki sütuna konur.
 */
export function gunYerlesimi<T extends SaatliOge>(ogeler: readonly T[]): YerlesmisOge<T>[] {
  if (ogeler.length === 0) return [];

  interface HazirOge {
    oge: T;
    baslangicDk: number;
    bitisDk: number;
    sureDk: number;
  }

  const hazir: HazirOge[] = ogeler
    .map((oge) => {
      const bas = Math.max(0, Math.min(GUN_DAKIKA - 1, Math.round(oge.baslangicDk)));
      const sure = Math.max(1, Math.round(oge.sureDk));
      const bitis = Math.min(GUN_DAKIKA, bas + sure);
      return {
        oge,
        baslangicDk: bas,
        bitisDk: bitis,
        sureDk: bitis - bas,
      };
    })
    .filter((x) => x.sureDk > 0)
    .sort((a, b) => {
      if (a.baslangicDk !== b.baslangicDk) return a.baslangicDk - b.baslangicDk;
      if (a.bitisDk !== b.bitisDk) return b.bitisDk - a.bitisDk;
      return a.oge.id.localeCompare(b.oge.id);
    });

  const sonuclar: YerlesmisOge<T>[] = [];
  let kume: HazirOge[] = [];
  let kumeBitis = -1;

  const kumeyiYerlestir = (grup: HazirOge[]) => {
    const sutunBitisleri: number[] = [];
    const atamalar: Array<{ item: HazirOge; sutun: number }> = [];

    for (const item of grup) {
      let hedefSutun = -1;
      for (let i = 0; i < sutunBitisleri.length; i++) {
        if (sutunBitisleri[i] <= item.baslangicDk) {
          hedefSutun = i;
          break;
        }
      }
      if (hedefSutun === -1) {
        hedefSutun = sutunBitisleri.length;
        sutunBitisleri.push(item.bitisDk);
      } else {
        sutunBitisleri[hedefSutun] = item.bitisDk;
      }
      atamalar.push({ item, sutun: hedefSutun });
    }

    const sutunSayisi = Math.max(1, sutunBitisleri.length);
    for (const { item, sutun } of atamalar) {
      sonuclar.push({
        oge: item.oge,
        baslangicDk: item.baslangicDk,
        bitisDk: item.bitisDk,
        sureDk: item.sureDk,
        sutun,
        sutunSayisi,
      });
    }
  };

  for (const item of hazir) {
    if (kume.length === 0) {
      kume.push(item);
      kumeBitis = item.bitisDk;
    } else if (item.baslangicDk < kumeBitis) {
      kume.push(item);
      if (item.bitisDk > kumeBitis) kumeBitis = item.bitisDk;
    } else {
      kumeyiYerlestir(kume);
      kume = [item];
      kumeBitis = item.bitisDk;
    }
  }
  if (kume.length > 0) {
    kumeyiYerlestir(kume);
  }

  return sonuclar;
}

/**
 * Bir gün için saatli etkinlikleri, saatli görevleri ve (isteğe bağlı) saatli taşıma önerilerini
 * blok listesine dönüştürür. Gece yarısını geçen etkinlikler günün sonunda kesilir ve ertesi gün
 * 00:00'dan itibaren devam parçası üretir.
 */
export function gunSaatliBloklari(
  gun: string,
  etkinlikler: readonly TakvimEtkinligi[],
  gorevler: readonly TakvimGorevi[],
): HaftaSaatliBlok[] {
  const bloklar: HaftaSaatliBlok[] = [];
  const oncekiGun = gunEkle(gun, -1);

  for (const etk of etkinlikler) {
    if (!etk.baslangic) continue;
    const basDk = saatDakika(etk.baslangic);
    let hamBitisDk: number;
    if (!etk.bitis) {
      hamBitisDk = basDk + VARSAYILAN_ETKINLIK_SURESI;
    } else {
      const bitDk = saatDakika(etk.bitis);
      if (bitDk < basDk) {
        hamBitisDk = GUN_DAKIKA + bitDk;
      } else if (bitDk === basDk) {
        hamBitisDk = basDk + VARSAYILAN_ETKINLIK_SURESI;
      } else {
        hamBitisDk = bitDk;
      }
    }

    if (etk.tekrar_gunu === gun) {
      const gunSonu = Math.min(GUN_DAKIKA, hamBitisDk);
      const sureDk = gunSonu - basDk;
      if (sureDk > 0) {
        bloklar.push({
          tur: 'etkinlik',
          id: `etk:${etk.id}:${etk.tekrar_gunu}`,
          etkinlik: etk,
          gun,
          baslangicDk: basDk,
          sureDk,
          devamMi: false,
        });
      }
    } else if (etk.tekrar_gunu === oncekiGun && hamBitisDk > GUN_DAKIKA) {
      const devamSure = Math.min(GUN_DAKIKA, hamBitisDk - GUN_DAKIKA);
      if (devamSure > 0) {
        bloklar.push({
          tur: 'etkinlik',
          id: `etk:${etk.id}:${etk.tekrar_gunu}:devam`,
          etkinlik: etk,
          gun,
          baslangicDk: 0,
          sureDk: devamSure,
          devamMi: true,
        });
      }
    }
  }

  for (const gorev of gorevler) {
    if (gorev.durum === 'iptal') continue;
    const sureDk = Math.max(1, gorev.sure ?? VARSAYILAN_GOREV_SURESI);

    if (gorev.gun === gun && gorev.saat) {
      const basDk = saatDakika(gorev.saat);
      const kesilmisSure = Math.min(GUN_DAKIKA - basDk, sureDk);
      if (kesilmisSure > 0) {
        bloklar.push({
          tur: 'gorev',
          id: `gor:${gorev.id}`,
          gorev,
          gun,
          baslangicDk: basDk,
          sureDk: kesilmisSure,
        });
      }
    }

    // Taşıma önerisi (yeni yerinde hayalet blok)
    if (gorev.oneri_gun || gorev.oneri_saat) {
      const hedefGun = gorev.oneri_gun ?? gorev.gun;
      const hedefSaat = gorev.oneri_saat ?? gorev.saat;
      if (hedefGun === gun && hedefSaat) {
        const basDk = saatDakika(hedefSaat);
        const kesilmisSure = Math.min(GUN_DAKIKA - basDk, sureDk);
        if (kesilmisSure > 0) {
          bloklar.push({
            tur: 'tasima-onerisi',
            id: `tasima:${gorev.id}`,
            gorev,
            gun,
            baslangicDk: basDk,
            sureDk: kesilmisSure,
          });
        }
      }
    }
  }

  return bloklar;
}

import type { Sohbet } from '../../../api';
import { turkceIceriyor } from '../ortak/turkceArama';

export type GunGrubuAnahtari = 'bugun' | 'dun' | 'bu-hafta' | 'daha-eski';

export interface SohbetGrubu {
  anahtar: GunGrubuAnahtari;
  baslik: string;
  sohbetler: Sohbet[];
}

const GRUP_SIRASI: ReadonlyArray<{ anahtar: GunGrubuAnahtari; baslik: string }> = [
  { anahtar: 'bugun', baslik: 'Bugün' },
  { anahtar: 'dun', baslik: 'Dün' },
  { anahtar: 'bu-hafta', baslik: 'Bu hafta' },
  { anahtar: 'daha-eski', baslik: 'Daha eski' },
];

const GUN_MS = 86_400_000;

function yerelGunDamgasi(tarih: Date): number {
  return Date.UTC(tarih.getFullYear(), tarih.getMonth(), tarih.getDate());
}

/**
 * Unix saniye cinsinden son etkinlik zamanını kullanıcının yerel takvim gününe göre gruplar.
 * "bu-hafta": son 7 gün içinde (bugün ve dün hariç, yani 2–6 gün önce).
 */
export function gunGrubu(
  sonEtkinlikSn: number,
  simdi: Date = new Date(),
): GunGrubuAnahtari {
  if (!Number.isFinite(sonEtkinlikSn)) return 'daha-eski';
  const etkinlik = new Date(sonEtkinlikSn * 1000);
  const gunFarki = Math.round(
    (yerelGunDamgasi(simdi) - yerelGunDamgasi(etkinlik)) / GUN_MS,
  );
  if (gunFarki <= 0) return 'bugun';
  if (gunFarki === 1) return 'dun';
  if (gunFarki < 7) return 'bu-hafta';
  return 'daha-eski';
}

/**
 * Sohbetleri yerel güne göre gruplar; boş grupları döndürmez, grup içi sırayı korur.
 */
export function sohbetleriGrupla(
  sohbetler: Sohbet[],
  simdi: Date = new Date(),
): SohbetGrubu[] {
  const kovalar: Record<GunGrubuAnahtari, Sohbet[]> = {
    bugun: [],
    dun: [],
    'bu-hafta': [],
    'daha-eski': [],
  };

  for (const sohbet of sohbetler) {
    kovalar[gunGrubu(sohbet.son_etkinlik, simdi)].push(sohbet);
  }

  const gruplar: SohbetGrubu[] = [];
  for (const { anahtar, baslik } of GRUP_SIRASI) {
    if (kovalar[anahtar].length > 0) {
      gruplar.push({ anahtar, baslik, sohbetler: kovalar[anahtar] });
    }
  }
  return gruplar;
}

/**
 * Sohbetleri Türkçe harf katlama kurallarıyla yalnız adına göre süzer.
 */
export function sohbetleriSuz(sohbetler: Sohbet[], sorgu: string): Sohbet[] {
  if (!sorgu.trim()) return sohbetler;
  return sohbetler.filter((sohbet) => turkceIceriyor(sohbet.ad, sorgu));
}

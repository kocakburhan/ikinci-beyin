import type { TakvimGorevi } from '../../../api';
import { AY_ADLARI, gunEkle, kisaTarih } from '../../takvim/tarih';

/** Görevin takvimdeki günü: gün, yoksa son gün; ikisi de yoksa tarihsiz. */
export function gorevTarihi(gorev: TakvimGorevi): string | null {
  return gorev.gun ?? gorev.son_gun;
}

export interface GorevTarihCipi {
  metin: string;
  /** Bugün ve gecikmiş açık görevlerde vurgulu (demo: .urgent). */
  vurgulu: boolean;
}

/** Demo todo() tarih çipi: Bugün, Yarın, 18 Ara, Tarihsiz, Gecikti, Bitti. */
export function gorevTarihCipi(gorev: TakvimGorevi, bugunGun: string): GorevTarihCipi {
  if (gorev.durum === 'tamam') {
    return { metin: 'Bitti', vurgulu: false };
  }
  const gun = gorevTarihi(gorev);
  if (!gun) {
    return { metin: 'Tarihsiz', vurgulu: false };
  }
  if (gorev.durum === 'acik' && gun < bugunGun) {
    return { metin: 'Gecikti', vurgulu: true };
  }
  if (gun === bugunGun) {
    return { metin: 'Bugün', vurgulu: true };
  }
  if (gun === gunEkle(bugunGun, 1)) {
    return { metin: 'Yarın', vurgulu: false };
  }
  const ay = AY_ADLARI[Number(gun.slice(5, 7)) - 1] ?? '';
  return {
    metin: `${Number(gun.slice(8, 10))} ${ay.slice(0, 3)}`,
    vurgulu: false,
  };
}

/** "15–21 Aralık" ya da ay/yıl değişiyorsa "28 Aralık – 3 Ocak". */
export function haftaAraligi(gunler: readonly string[], bugunGun: string): string {
  if (gunler.length === 0) return '';
  const bas = gunler[0];
  const son = gunler[gunler.length - 1];
  const ayniYil = bas.slice(0, 4) === son.slice(0, 4);
  const ayniAy = ayniYil && bas.slice(5, 7) === son.slice(5, 7);
  if (ayniAy) {
    const basGun = Number(bas.slice(8, 10));
    const sonGun = Number(son.slice(8, 10));
    const ayAdi = AY_ADLARI[Number(bas.slice(5, 7)) - 1];
    const yilEk = bas.slice(0, 4) !== bugunGun.slice(0, 4) ? ` ${bas.slice(0, 4)}` : '';
    return `${basGun}–${sonGun} ${ayAdi}${yilEk}`;
  }
  return `${kisaTarih(bas, bugunGun)} – ${kisaTarih(son, bugunGun)}`;
}

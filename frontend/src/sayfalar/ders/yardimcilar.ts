import type { CipTonu } from '../../bilesenler';
import { sinavBicimiEtiketi, sinavCesidiEtiketi, sinavTarihiBicimle } from '../sinav/yardimcilar';
import type { DersHaftasi, DersHaftasiGirdisi, KonuDurumu } from './tipler';

export function konuDurumuBilgisi(durum: KonuDurumu | string): { etiket: string; ton: CipTonu } {
  switch (durum) {
    case 'iyi':
      return { etiket: 'İyi', ton: 'yesil' };
    case 'orta':
      return { etiket: 'Orta', ton: 'seftali' };
    case 'zayif':
      return { etiket: 'Zayıf', ton: 'hata' };
    default:
      return { etiket: 'Bilinmiyor', ton: 'sade' };
  }
}

export function sinavSatiri(sinav: {
  tur: string | null;
  tarih: string | null;
  bicim: string | null;
  kapsam: string | null;
}): string {
  const parcalar = [
    (sinav.tur && (sinavCesidiEtiketi(sinav.tur) ?? sinav.tur)) || 'Sınav',
    sinav.tarih ? sinavTarihiBicimle(sinav.tarih) : 'tarihi belli değil',
    sinavBicimiEtiketi(sinav.bicim),
  ].filter(Boolean);
  return parcalar.join(' · ');
}

export function haftadanGirdiye(hafta: DersHaftasi): DersHaftasiGirdisi {
  return {
    hafta: hafta.hafta,
    konu: hafta.konu,
    kaynaklar: hafta.kaynaklar.map((k) => k.citekey),
    konular: hafta.konular.map((k) => k.id),
  };
}

/**
 * Hızlı giriş: her satır bir haftadır. Satır başında "3." ya da
 * "Hafta 3:" gibi bir numara varsa hafta numarası olarak alınır,
 * konu metninden ayrılır; yoksa satırlar sırayla numaralanır.
 */
export function hizliGirisHaftalari(metin: string): DersHaftasiGirdisi[] {
  const satirlar = metin
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  return satirlar.map((satir, i) => {
    const numarali = /^(?:hafta\s+)?(\d+)\s*[.)\-–:]\s*(.+)$/i.exec(satir);
    if (numarali) {
      return {
        hafta: Number.parseInt(numarali[1], 10),
        konu: numarali[2].trim(),
        kaynaklar: [],
        konular: [],
      };
    }
    return { hafta: i + 1, konu: satir, kaynaklar: [], konular: [] };
  });
}

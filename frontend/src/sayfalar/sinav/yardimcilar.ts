import type { MaskotHali } from '../../bilesenler';
import { ApiHatasi } from '../../api/istemci';
import type { CipTonu } from '../../bilesenler';
import {
  atifAdresiniOlustur,
  guncellemeTarihiBicimle,
  kullaniciDostuHataMesaji,
  wikiYolundanAdrese,
} from '../ansiklopedi/yardimcilar';
import type { SinavCesidi, SinavDurumu, SinavOzeti } from './tipler';

export { atifAdresiniOlustur, wikiYolundanAdrese };

export const SINAV_CESITLERI: readonly { deger: SinavCesidi; etiket: string }[] = [
  { deger: 'vize', etiket: 'Vize' },
  { deger: 'final', etiket: 'Final' },
  { deger: 'quiz', etiket: 'Quiz' },
  { deger: 'butunleme', etiket: 'Bütünleme' },
] as const;

const SINAV_CESIDI_ETIKETLERI: Record<string, string> = {
  vize: 'Vize',
  final: 'Final',
  quiz: 'Quiz',
  butunleme: 'Bütünleme',
};

const SINAV_BICIMI_ETIKETLERI: Record<string, string> = {
  klasik: 'Klasik',
  test: 'Test',
  karma: 'Karma',
};

export function sinavCesidiEtiketi(sinav: string | null | undefined): string | null {
  if (!sinav) return null;
  const kucuk = sinav.trim().toLowerCase();
  return SINAV_CESIDI_ETIKETLERI[kucuk] ?? sinav;
}

export function sinavBicimiEtiketi(bicim: string | null | undefined): string | null {
  if (!bicim) return null;
  const kucuk = bicim.trim().toLowerCase();
  return SINAV_BICIMI_ETIKETLERI[kucuk] ?? bicim;
}

export function sinavBasligi(sinav: Pick<SinavOzeti, 'sinav_turu' | 'sinav' | 'dosya'>): string {
  const turEtiketi = sinav.sinav_turu === 'cikmis' ? 'Çıkmış sınav' : 'Deneme sınavı';
  const cesit = sinavCesidiEtiketi(sinav.sinav);
  if (cesit) {
    return `${turEtiketi} · ${cesit}`;
  }
  return turEtiketi;
}

export function sinavDurumEtiketi(
  sinav: Pick<SinavOzeti, 'durum' | 'alinan_puan' | 'toplam_puan'>,
): { etiket: string; ton: CipTonu } {
  switch (sinav.durum) {
    case 'hazir':
      return { etiket: 'Hazır', ton: 'sade' };
    case 'cevaplaniyor':
      return { etiket: 'Devam ediyor', ton: 'seftali' };
    case 'degerlendiriliyor':
      return { etiket: 'Değerlendiriliyor', ton: 'pembe' };
    case 'degerlendirildi': {
      if (sinav.alinan_puan !== null && sinav.toplam_puan !== null) {
        return {
          etiket: `Değerlendirildi · ${sinav.alinan_puan}/${sinav.toplam_puan}`,
          ton: 'yesil',
        };
      }
      return { etiket: 'Değerlendirildi', ton: 'yesil' };
    }
    case 'cikmis':
      return { etiket: 'Çıkmış sınav', ton: 'pembe' };
    default:
      return { etiket: 'Hazır', ton: 'sade' };
  }
}

export function sinavTarihiBicimle(tarih: string | null | undefined): string | null {
  return guncellemeTarihiBicimle(tarih);
}

/**
 * Saniyeyi MM:SS biçiminde gösterir (ör. 2052 → "34:12", 0 → "00:00").
 */
export function sureyiBicimle(saniye: number): string {
  const guvenli = Math.max(0, Math.floor(saniye));
  const dk = Math.floor(guvenli / 60);
  const sn = guvenli % 60;
  return `${String(dk).padStart(2, '0')}:${String(sn).padStart(2, '0')}`;
}

export function kelimeSayisi(metin: string): number {
  const temiz = metin.trim();
  if (!temiz) return 0;
  return temiz.split(/\s+/).length;
}

export function yuzdeBicimle(oran: number): number {
  if (!Number.isFinite(oran)) return 0;
  return Math.max(0, Math.min(100, Math.round(oran * 100)));
}

export function oranCubuguRengi(oran: number): string {
  if (oran >= 0.75) return 'bg-fistik';
  if (oran >= 0.5) return 'bg-bordo';
  return 'bg-[#E4A266]';
}

const EK_TEKNIK_DESEN = /\b(dosya|api|endpoint|http|status|kod|veritabanı)\b/i;

const HATA_KODU_MESAJLARI: Record<string, string> = {
  sinav_hazirlaniyor: 'Bu ders için zaten bir deneme sınavı hazırlanıyor. Lütfen bitmesini bekle.',
  sinav_kilitli: 'Sınav değerlendirmeye alındığı için cevaplar artık değiştirilemez.',
  sinav_degerlendirilmis: 'Bu sınav zaten değerlendirildi.',
  sinav_degerlendiriliyor: 'Bu sınavın değerlendirmesi zaten sürüyor.',
  sinav_degerlendirilmedi: 'Kart oluşturmak için sınavın önce değerlendirilmesi gerekir.',
  proje_bulunamadi: 'Bu ders bulunamadı.',
  sinav_bulunamadi: 'Aradığın sınav bulunamadı.',
};

export function sinavHataMesaji(err: unknown, varsayilan: string): string {
  if (err instanceof ApiHatasi) {
    if (err.kod && err.kod in HATA_KODU_MESAJLARI) {
      return HATA_KODU_MESAJLARI[err.kod];
    }
    if (err.durum === 409) {
      const temiz = kullaniciDostuHataMesaji(err.mesaj, '');
      if (temiz && !EK_TEKNIK_DESEN.test(temiz)) {
        return temiz;
      }
      return 'Bu işlem şu an gerçekleştirilemiyor. Sayfayı yenileyip tekrar dene.';
    }
    const temiz = kullaniciDostuHataMesaji(err.mesaj, varsayilan);
    return EK_TEKNIK_DESEN.test(temiz) ? varsayilan : temiz;
  }
  return varsayilan;
}

export function durumOkunurMu(durum: SinavDurumu): boolean {
  return durum === 'cikmis' || durum === 'degerlendirildi';
}

/** Puana göre maskot: yüksekte alkışlar, ortada sevinir, düşükte birlikte düşünür. */
export function puanHali(puan: number | null, tamPuan: number | null): MaskotHali {
  if (puan === null || tamPuan === null || tamPuan <= 0) return 'standart';
  const oran = puan / tamPuan;
  if (oran >= 0.85) return 'alkis';
  if (oran >= 0.6) return 'mutlu';
  return 'dusunceli';
}

import type { IsKaydi } from '../../api/tipler';
import type { Yakalama } from './tipler';

export const TUR_ETIKETLERI: Record<string, string> = {
  link: 'Bağlantı',
  pdf: 'PDF',
  foto: 'Fotoğraf',
  metin: 'Metin',
  ses: 'Ses',
  pptx: 'Sunum',
  belge: 'Belge',
};

export function turEtiketi(tur: string): string {
  return TUR_ETIKETLERI[tur] ?? 'Dosya';
}

/** "2026-12-07T14:32" biçimindeki yakalanma zamanını "2 saat önce" gibi yazar. */
export function goreliZaman(yakalandi: string, simdi: number = Date.now()): string {
  const zaman = new Date(yakalandi).getTime();
  if (!Number.isFinite(zaman)) return '';
  const fark = Math.floor((simdi - zaman) / 1000);
  if (fark < 60) return 'az önce';
  const dakika = Math.floor(fark / 60);
  if (dakika < 60) return `${dakika} dakika önce`;
  const saat = Math.floor(dakika / 60);
  if (saat < 24) return `${saat} saat önce`;
  const gun = Math.floor(saat / 24);
  if (gun < 7) return `${gun} gün önce`;
  if (gun < 30) return `${Math.floor(gun / 7)} hafta önce`;
  return new Date(zaman).toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function baslikOlustur(kayit: Yakalama): string {
  if (kayit.url) return kayit.url;
  if (kayit.dosya_adi) return kayit.dosya_adi;
  const onizleme = kayit.onizleme?.trim();
  if (onizleme) {
    const tek = onizleme.replace(/\s+/g, ' ');
    return tek.length > 90 ? `${tek.slice(0, 90)}…` : tek;
  }
  return 'Adsız yakalama';
}

function aktifIs(kayit: Yakalama): IsKaydi | null {
  return kayit.alim?.is ?? kayit.is ?? null;
}

export function isAktifMi(kayit: Yakalama): boolean {
  const is = aktifIs(kayit);
  return is !== null && (is.durum === 'bekliyor' || is.durum === 'calisiyor');
}

export interface IlerlemeOzeti {
  metin: string;
  ton: 'bilgi' | 'hata' | 'tamam';
  yuzde?: number;
}

/** İş ilerlemesi varsa sade Türkçe özet döner: "Hazırlanıyor · %40". */
export function ilerlemeOzeti(kayit: Yakalama): IlerlemeOzeti | null {
  const is = aktifIs(kayit);
  if (is && is.durum === 'hata') {
    return { metin: 'İşlem tamamlanamadı', ton: 'hata' };
  }
  if (is && (is.durum === 'bekliyor' || is.durum === 'calisiyor')) {
    const ham = Number.isFinite(is.ilerleme) ? is.ilerleme : 0;
    const yuzde = Math.max(0, Math.min(100, Math.round(ham)));
    return { metin: `Hazırlanıyor · %${yuzde}`, ton: 'bilgi', yuzde };
  }
  if (kayit.alim?.durum === 'hazir') {
    return { metin: 'Kaynak hazır', ton: 'tamam' };
  }
  return null;
}

const URL_DESENI = /^https?:\/\/\S+$/i;

/** Yapıştırılan metin tek bir web adresiyse bağlantı, değilse metin sayılır. */
export function girdiyiAyir(girdi: string): { url?: string; metin?: string } {
  const kirpik = girdi.trim();
  if (!kirpik) return {};
  return URL_DESENI.test(kirpik) ? { url: kirpik } : { metin: kirpik };
}

export function guvenliBaglantiMi(url: string): boolean {
  try {
    const adres = new URL(url);
    return adres.protocol === 'http:' || adres.protocol === 'https:';
  } catch {
    return false;
  }
}

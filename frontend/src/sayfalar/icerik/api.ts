import { istek } from '../../api/istemci';
import type { IsKaydi } from '../../api/tipler';

export const PLATFORMLAR = {
  instagram: 'Instagram', x: 'X', youtube: 'YouTube', tiktok: 'TikTok', blog: 'Blog', linkedin: 'LinkedIn',
};

export const YAYIN_DURUMLARI = {
  taslak: 'Taslak', hazir: 'Hazır', yayinlandi: 'Yayınlandı',
};

export const BICIMLER = {
  gonderi: 'Gönderi', flood: 'Gönderi dizisi', karusel: 'Karusel', 'video-metni': 'Video metni', makale: 'Makale',
};

export type Platform = keyof typeof PLATFORMLAR;
export type YayinDurumu = keyof typeof YAYIN_DURUMLARI;
export type IsOzeti = Pick<IsKaydi, 'id' | 'durum' | 'ilerleme' | 'ilerleme_metni' | 'hata_mesaji'>;

export interface Taslak {
  id: string;
  baslik: string;
  platform: Platform | null;
  bicim: keyof typeof BICIMLER | null;
  dogrulama: 'bekliyor' | 'eksik' | 'tamam';
  yayin_durumu: YayinDurumu;
  yayin_tarihi: string | null;
  is: IsOzeti | null;
}

export interface TaslakAyrinti extends Taslak {
  govde: string;
  kaynaklar: string;
  dogrulama_notlari: string;
}

export interface Seri {
  ad: string;
  alan: string | null;
  uslup: string | null;
  kararlar: string | null;
}

export interface TaslakListesi {
  taslaklar: Taslak[];
  okunamayan: number;
}

function seriYolu(id: string) {
  return `/api/projeler/${encodeURIComponent(id)}/icerik`;
}

function taslakYolu(id: string, taslak: string) {
  return `${seriYolu(id)}/taslaklar/${encodeURIComponent(taslak)}`;
}

export function seriyiGetir(id: string, signal: AbortSignal) {
  return istek<Seri>(seriYolu(id), { signal });
}

export function taslaklariGetir(id: string, platform: Platform | '', durum: YayinDurumu | '', signal: AbortSignal) {
  const sorgu = new URLSearchParams();
  if (platform) sorgu.set('platform', platform);
  if (durum) sorgu.set('durum', durum);
  return istek<TaslakListesi>(`${seriYolu(id)}/taslaklar?${sorgu}`, { signal });
}

export function takvimiGetir(id: string, signal: AbortSignal) {
  return istek<Taslak[]>(`${seriYolu(id)}/takvim`, { signal });
}

export function taslagiGetir(id: string, taslak: string, signal: AbortSignal) {
  return istek<TaslakAyrinti>(taslakYolu(id, taslak), { signal });
}

export function yayiniGuncelle(
  id: string,
  taslak: string,
  yayin: Partial<Pick<Taslak, 'yayin_durumu' | 'yayin_tarihi'>>,
) {
  return istek<TaslakAyrinti>(taslakYolu(id, taslak), { yontem: 'PATCH', govde: yayin });
}

export function dogrulamaIste(id: string, taslak: string) {
  return istek<{ is_id: number }>(`${taslakYolu(id, taslak)}/dogrula`, { yontem: 'POST' });
}

export function dogrulamaIsiniGetir(id: number, signal: AbortSignal) {
  return istek<IsOzeti>(`/api/isler/${id}`, { signal });
}

export function isSuruyor(is: IsOzeti | null) {
  return is?.durum === 'bekliyor' || is?.durum === 'calisiyor';
}

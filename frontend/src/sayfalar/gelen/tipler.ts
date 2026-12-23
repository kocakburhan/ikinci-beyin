import type { IsKaydi } from '../../api/tipler';

export type YakalamaDurumu = 'bekliyor' | 'islendi' | 'reddedildi';

/** Backend'in `yakalama_turu` değerleri (vault şeması §6). */
export type YakalamaTuru = 'link' | 'pdf' | 'foto' | 'metin' | 'ses' | 'pptx' | 'belge' | string;

export interface YakalamaAlimi {
  alim_id: number;
  citekey: string | null;
  durum: string;
  is_id: number | null;
  is: IsKaydi | null;
  hata: string | null;
}

export interface Yakalama {
  id: string;
  tip: string | null;
  yakalama_turu: YakalamaTuru;
  url: string | null;
  yakalandi: string;
  alan: string | null;
  guvenilmez: boolean;
  durum: YakalamaDurumu;
  dosya_adi: string | null;
  onizleme: string | null;
  alim: YakalamaAlimi | null;
  is: IsKaydi | null;
}

export interface YakalamaSonucu {
  id: string;
  durum: string;
  is_id: number | null;
}

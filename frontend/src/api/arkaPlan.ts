import { istek } from './istemci';

export type ArkaPlanBaglanti = 'opencode' | 'codex' | (string & {});

export type ArkaPlanIsDurumu = 'bekliyor' | 'calisiyor' | 'bitti' | 'hata';

export interface ArkaPlanCalistiran {
  baglanti: ArkaPlanBaglanti;
  baglanti_adi: string;
  model: string | null;
  model_adi: string | null;
  effort: string | null;
}

export interface ArkaPlanSayilar {
  suren: number;
  siradaki: number;
  son_24_saat_biten: number;
  son_24_saat_hata: number;
}

export interface ArkaPlanIsKarti {
  id: number;
  tur: string;
  ad: string;
  konu: string | null;
  ayrinti: string | null;
  durum: ArkaPlanIsDurumu;
  yapay_zeka: boolean;
  ilerleme: number;
  ilerleme_metni: string | null;
  hata_mesaji: string | null;
  deneme: number;
  en_fazla_deneme: number;
  olusturuldu: number;
  basladi: number | null;
  bitti: number | null;
  sonraki_deneme: number | null;
  kota_bekliyor: boolean;
  ertelendi: boolean;
  calistiran: ArkaPlanCalistiran | null;
}

export interface ArkaPlanIsleriYaniti {
  simdi: number;
  arka_plan: ArkaPlanCalistiran;
  sayilar: ArkaPlanSayilar;
  suren: ArkaPlanIsKarti[];
  siradaki: ArkaPlanIsKarti[];
  biten: ArkaPlanIsKarti[];
}

export function arkaPlanIsleriniGetir(signal?: AbortSignal): Promise<ArkaPlanIsleriYaniti> {
  return istek<ArkaPlanIsleriYaniti>('/api/isler/arka-plan', { signal });
}

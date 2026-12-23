import type { DegisiklikDosyasi, DegisiklikDurumu } from '../../api';

export interface DegisiklikKaynakBilgisi {
  citekey: string;
  baslik: string | null;
}

export interface DegisiklikListeOgesi {
  commit: string;
  durum: DegisiklikDurumu;
  mesaj_id: number | null;
  olusturuldu: number;
  islem_commit: string | null;
  kaynak: DegisiklikKaynakBilgisi | null;
  is_id?: number | null;
  is_turu?: string | null;
  sohbet_id?: number | null;
  sohbet_adi?: string | null;
  dosyalar?: DegisiklikDosyasi[];
  diff?: string;
}

export interface DegisikliklerYaniti {
  adet: number;
  degisiklikler: DegisiklikListeOgesi[];
}

export type GorusYonu = 'karsi' | 'destek' | 'yeni';
export type GorusDurumu = 'bekliyor' | 'onaylandi' | 'reddedildi';

export interface KaynakTartismaBilgisi {
  id: string;
  baslik: string;
  yol: string | null;
}

export interface KaynakGorusu {
  id: string;
  citekey: string;
  kaynak_basligi: string | null;
  tartisma: KaynakTartismaBilgisi | null;
  yon: GorusYonu;
  baslik: string;
  metin: string;
  durum: GorusDurumu;
}

export interface KaynakGorusleriYaniti {
  gorusler: KaynakGorusu[];
}

export type KonuDurumu = 'zayif' | 'orta' | 'iyi' | 'bilinmiyor';

export interface DersSinavBilgisi {
  tur: string | null;
  tarih: string | null;
  bicim: string | null;
  kapsam: string | null;
}

export interface HaftaKaynakBilgisi {
  citekey: string;
  baslik: string | null;
}

export interface HaftaKonuBilgisi {
  id: string;
  baslik: string | null;
  yol: string | null;
  durum: KonuDurumu;
}

export interface HaftaKartBilgisi {
  toplam: number;
  calisilan: number;
}

export interface DersHaftasi {
  hafta: number;
  konu: string;
  kaynaklar: HaftaKaynakBilgisi[];
  konular: HaftaKonuBilgisi[];
  kart: HaftaKartBilgisi;
  durum: KonuDurumu;
}

export interface DersHaftalariYaniti {
  /** Ders dosyası henüz yoksa null. */
  surum: string | null;
  sinavlar: DersSinavBilgisi[];
  bu_hafta: number | null;
  haftalar: DersHaftasi[];
}

/** Düzenlemede kullanılan satır: kaynaklar citekey, konular wiki kimliği listesi. */
export interface DersHaftasiGirdisi {
  hafta: number;
  konu: string;
  kaynaklar: string[];
  konular: string[];
}

export interface DersHaftalariGuncelleme {
  surum: string | null;
  haftalar: DersHaftasiGirdisi[];
  sinavlar?: DersSinavBilgisi[];
}

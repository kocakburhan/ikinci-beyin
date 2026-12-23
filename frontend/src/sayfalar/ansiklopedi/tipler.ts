export type WikiTipi =
  | 'kisi'
  | 'olay'
  | 'yer'
  | 'kurum'
  | 'kavram'
  | 'donem'
  | 'tartisma';

export type WikiKlasoru =
  | 'kisiler'
  | 'olaylar'
  | 'yerler'
  | 'kurumlar'
  | 'kavramlar'
  | 'donemler'
  | 'tartismalar';

export type WikiDurumu = 'taslak' | 'onayli' | 'eskimis';

export type WikiGorunum = 'harita' | 'kart' | 'liste';

export type WikiSiralama = 'baslik' | 'guncelleme' | 'kaynak';

export interface WikiSayfaOzeti {
  id: string;
  tip: WikiTipi;
  yol: string;
  baslik: string;
  ozet: string;
  esanlamlar: string[];
  durum: WikiDurumu | null;
  guncellendi: string | null;
  kaynak_sayisi: number;
}

export interface WikiHaritaDonemi {
  id: string;
  baslik: string;
  baslangic: number | null;
  bitis: number | null;
  ust_donem: string | null;
}

export interface WikiHaritaSayfasi extends WikiSayfaOzeti {
  baglantilar: string[];
  harf: string;
  donemler?: string[];
}

export interface WikiHaritaYaniti {
  sayfalar: WikiHaritaSayfasi[];
  donem_listesi?: WikiHaritaDonemi[];
}

export interface WikiHaritaSorgusu {
  tip?: WikiTipi;
  q?: string;
  harf?: string;
  proje_id?: string;
  durum?: WikiDurumu;
}

export interface WikiListeSayfasi {
  sayfalar: WikiSayfaOzeti[];
  sonraki_once: string | null;
}

export interface WikiBaglantiOzeti {
  id: string;
  baslik: string;
  tip: WikiTipi;
  yol: string;
}

export interface WikiKaynakOzeti {
  citekey: string;
  baslik: string | null;
  yazarlar: string[];
  yil: number | string | null;
}

export interface WikiZamanOlayi {
  id: string;
  tip: WikiTipi;
  yol: string;
  baslik: string;
  ozet: string;
  tarih: string;
  tarih_baslangic: string;
  tarih_bitis: string | null;
  yaklasik: boolean;
  belirsiz: boolean;
  tarih_ozgun: string | null;
  gosterim: string;
  baslangic_sayi: number;
  bitis_sayi: number;
  serit: WikiTipi;
}

export interface WikiSayfaDetayi extends WikiSayfaOzeti {
  frontmatter: Record<string, unknown>;
  govde: string;
  geri_baglantilar: WikiBaglantiOzeti[];
  baglantilar: WikiBaglantiOzeti[];
  kaynaklar: WikiKaynakOzeti[];
  zaman_olaylari: WikiZamanOlayi[];
}

export interface WikiVarYaniti {
  sayfalar: Record<string, string | null>;
}

export interface WikiListeSorgusu {
  tip?: WikiTipi;
  q?: string;
  harf?: string;
  proje_id?: string;
  durum?: WikiDurumu;
  limit?: number;
  once?: string;
}

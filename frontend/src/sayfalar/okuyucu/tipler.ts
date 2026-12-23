export interface KaynakKunye {
  id?: string;
  tip?: string;
  citekey?: string;
  baslik?: string;
  tur?: string;
  birincil?: boolean;
  yazarlar?: string[];
  yil?: number | null;
  dil?: string;
  alanlar?: string[];
  dosya?: string | null;
  isleme?: string | null;
  [anahtar: string]: unknown;
}

export interface KaynakIcindekilerOgesi {
  baslik: string;
  sayfa: string | null;
  duzey?: number;
}

export interface KaynakDetay {
  citekey: string;
  durum: string;
  tur: string;
  kunye: KaynakKunye;
  isleme?: string | null;
  alanlar: string[];
  icindekiler?: KaynakIcindekilerOgesi[];
  is?: unknown | null;
}

export type BackendSayfaTuru = 's' | 'pdf' | 'slayt' | 'zaman';

export interface KaynakSayfaDiziniOgesi {
  sira: number;
  tur: BackendSayfaTuru;
  deger: string;
  pdf_sayfa: number | null;
}

export interface KaynakMetinAralikYanit {
  citekey: string;
  uretim: string;
  metin: string;
}

export type SayfaIsaretiTuru = 'basili' | 'pdf' | 'slayt' | 'zaman' | 'duz';

export interface KaynakSayfasi {
  indeks: number;
  sira?: number;
  hamIsaret: string | null;
  tur: SayfaIsaretiTuru;
  etiket: string;
  kisaEtiket: string;
  pdfSayfasi?: number;
  metin?: string;
}

export type OkumaGorunumu = 'metin' | 'ozgun';

export type VurguRengi = 'pembe' | 'fistik' | 'seftali' | 'sari';

export interface KaynakVurgusu {
  id: string;
  sayfa: string | null;
  renk: VurguRengi;
  tarih: string;
  alinti: string;
  not_metni: string | null;
  onek: string | null;
  sonek: string | null;
}

export interface VurguEkleIstegi {
  alinti: string;
  sayfa?: string | null;
  renk?: VurguRengi;
  not_metni?: string | null;
  onek?: string | null;
  sonek?: string | null;
}

export interface VurguGuncelleIstegi {
  renk?: VurguRengi;
  not_metni?: string | null;
}

/** `GET /vurgular` öğesi (sözleşme §6). */
export interface GenelVurgu {
  citekey: string;
  kaynak_basligi: string | null;
  id: string;
  sayfa: string | null;
  renk: VurguRengi;
  tarih: string;
  alinti: string;
  not_metni: string | null;
}

export interface VurguAramaSorgusu {
  q?: string | null;
  renk?: VurguRengi | null;
  projeId?: string | null;
  limit?: number;
}

export interface OkumaKonumu {
  sayfa: string | null;
}

export interface KanitEkleIstegi {
  citekey: string;
  vurgu_id: string;
  aciklama?: string;
}

export interface KanitEkleYaniti {
  zaten_var?: boolean;
}

export interface KartOlusturIstegi {
  soru: string;
  cevap: string;
  konu_id?: string | null;
  kaynak?: string | null;
}

export interface DersKonuSecenegi {
  id: string;
  baslik: string;
}

/** `GET /dersler/{id}/haftalar` içinden konu seçimi için gereken kısım. */
export interface DersHaftalarYaniti {
  haftalar?: Array<{ konular?: DersKonuSecenegi[] | null } | null> | null;
}

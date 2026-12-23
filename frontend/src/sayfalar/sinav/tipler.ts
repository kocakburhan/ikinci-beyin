export type SinavDurumu =
  | 'hazir'
  | 'cevaplaniyor'
  | 'degerlendiriliyor'
  | 'degerlendirildi'
  | 'cikmis';

export type SinavTuru = 'deneme' | 'cikmis';

export type SinavCesidi = 'vize' | 'final' | 'quiz' | 'butunleme';

export interface SinavOzeti {
  proje_id: string;
  dosya: string;
  sinav_turu: SinavTuru | string;
  sinav: SinavCesidi | string | null;
  tarih: string | null;
  bicim: string | null;
  sure_dakika: number | null;
  toplam_puan: number | null;
  alinan_puan: number | null;
  soru_sayisi: number;
  durum: SinavDurumu;
  is_id: number | null;
}

export interface HazirlaniyorIsi {
  is_id: number;
}

export interface SinavListesiYaniti {
  sinavlar: SinavOzeti[];
  hazirlaniyor?: HazirlaniyorIsi[];
}

export interface SinavSikki {
  harf: string;
  metin: string;
}

export interface SinavKonusu {
  id: string;
  baslik: string | null;
  yol: string | null;
}

export interface DegerlendirmeOlcutu {
  ad: string;
  puan: number;
  tam: number;
}

export interface SoruDegerlendirmesi {
  puan: number | null;
  tam_puan: number | null;
  olcutler: DegerlendirmeOlcutu[] | null;
  dogru_sik: string | null;
  guclu: string | null;
  eksik: string | null;
  yanlis: string | null;
}

export interface SinavSorusu {
  no: number;
  puan: number | null;
  metin: string;
  siklar: SinavSikki[] | null;
  konular: SinavKonusu[];
  cevap: string | null;
  degerlendirme: SoruDegerlendirmesi | null;
  ornek_cevap: string | null;
}

export interface KonuSonucu {
  konu: string;
  baslik: string | null;
  yol: string | null;
  oran: number;
}

export interface SinavOturumu {
  baslangic: string | null;
  kalan_saniye: number | null;
}

export interface SinavDetayi extends SinavOzeti {
  sorular: SinavSorusu[];
  konu_sonuclari: KonuSonucu[];
  oturum: SinavOturumu | null;
}

export interface YeniDenemeIstegi {
  proje_id: string;
  sinav: SinavCesidi | null;
  soru_sayisi: number | null;
  sure_dakika: number | null;
  not: string | null;
  konular?: string[] | null;
}

export interface IsBaslatYaniti {
  is_id: number;
}

export interface SinavBaslatYaniti {
  oturum: SinavOturumu;
}

export interface CevapKaydetYaniti {
  kaydedildi: string;
}

export interface ZayifKonuKartBilgisi {
  toplam: number;
  calisilan: number;
  oran: number | null;
}

export interface ZayifKonuTestBilgisi {
  dogru: number;
  toplam: number;
}

export interface ZayifKonu {
  konu: string;
  baslik: string | null;
  yol: string | null;
  oran: number;
  son_tarih: string | null;
  sinav_sayisi: number;
  /** Sözleşme §2: kart ve kendini-test kaynaklarının kısa dökümü. Eski yanıtlarda olmayabilir. */
  kart?: ZayifKonuKartBilgisi | null;
  test?: ZayifKonuTestBilgisi | null;
  /** Konu durumu birleşik sonucunda gelir; deneme isteğinde ders kimliği için yedek. */
  projeler?: string[];
}

export interface ZayifKonularYaniti {
  konular: ZayifKonu[];
}

// Sözleşme: docs/TEKRAR-SOZLESME.md. Alanlar sunucu yanıtıyla birebir.
export type KartDurumu = 'yeni' | 'ogreniyor' | 'tekrar';
export type Derece = 1 | 2 | 3 | 4;

export interface KartKonusu {
  id: string;
  baslik: string | null;
  yol: string | null;
}

export type KartSebebi = 'sinav' | 'zayif' | 'unutulmak_uzere' | 'yeni' | 'tekrar';

export interface Flashcard {
  proje_id: string;
  kart_id: string;
  soru: string;
  cevap: string;
  konu: KartKonusu | null;
  kaynak: string | null;
  durum: KartDurumu;
  /** Eski istemciler için korunur; yeni arayüz bunu göstermez. */
  araliklar: Record<string, number>;
  /** Kartın son planlı değerlendirmesi (unix sn) ya da hiç yoksa null. */
  son_tekrar: number | null;
  kayitli: boolean;
  /** Dinamik sırada bu kartın neden geldiği; eski uçlarda bulunmayabilir. */
  sebep?: KartSebebi;
  /** Ekranda gösterilecek soru; çeşitlerde asıl sorudan farklı olabilir. */
  gosterilen_soru?: string;
  /** 0 = asıl soru, üstü = soru çeşidi. */
  cesit?: number;
  /** Vadesi gelmemiş alıştırma kartı; değerlendirme gönderilmez. */
  alistirma?: boolean;
}

export interface YaklasanSinav {
  proje_id: string;
  ders: string;
  tur: string;
  tarih: string;
  kalan_gun: number;
}

export interface InatciKart extends Flashcard {
  unutma_gunu: number;
  son_derece: Derece;
}

export interface InatciYaniti {
  kartlar: InatciKart[];
}

export interface HaftaOgesi {
  hafta: number;
  konu: string;
  [alan: string]: unknown;
}

export interface DersHaftalariYaniti {
  haftalar: HaftaOgesi[];
  [alan: string]: unknown;
}

export interface DersOzeti {
  proje_id: string;
  baslik: string;
  vade: number;
  /** Bu derste gösterilebilecek yeni kart (ortak günlük kota sınırıyla). Toplanmaz. */
  yeni: number;
  /** Kota uygulanmadan bu dersteki yeni kart sayısı. */
  yeni_ham: number;
  toplam: number;
  gecersiz: number;
  /** Bu dersteki en yakın gelecek vade (unix sn) ya da yoksa null. */
  sonraki_vade: number | null;
}

export interface KartOzeti {
  vade: number;
  /** Bütün dersler için gösterilebilecek yeni kart; ortak kota uygulanmış. */
  yeni: number;
  kalan_gunluk_yeni: number;
  sonraki_vade: number | null;
  dersler: DersOzeti[];
}

export interface SiraYaniti {
  kartlar: Flashcard[];
  kalan_vade: number;
  kalan_yeni: number;
  yaklasan_sinav?: YaklasanSinav | null;
  dinlenen?: number;
  tahmini_dk?: number;
}

export interface TekrarYaniti {
  sonraki: string;
  aralik_saniye: number;
  durum: KartDurumu;
  kayit_id: number;
  /** Sonraki vadenin İstanbul yerel tarihi (YYYY-AA-GG). */
  sonraki_gun: string;
  /** Aynı istek daha önce işlendiyse true; yeni kayıt oluşmadı. */
  yinelenen: boolean;
}

export interface GeriAlYaniti {
  /** Kart vault'ta artık yoksa null; değerlendirme yine de geri alınmıştır. */
  kart: Flashcard | null;
  kayit_id: number;
  proje_id: string;
  kart_id: string;
}

export interface KartGecmisi {
  zaman: number;
  gun: string;
  derece: Derece;
}

export interface SonDegerlendirme {
  kayit_id: number;
  proje_id: string;
  kart_id: string;
  ders: string;
  /** Kart vault'tan silinmişse null. */
  soru: string | null;
  derece: Derece;
  zaman: number;
  sonraki: string;
  sonraki_gun: string;
  /** Bu kartın geçerli planlı geçmişi, eskiden yeniye (en fazla 10). */
  gecmis: KartGecmisi[];
  /** Geri alınabilir mi (kartın son planlı kaydı ve durum değişmemiş). */
  geri_alinabilir: boolean;
}

export interface SonYaniti {
  son: SonDegerlendirme | null;
}

export interface KayitliKart {
  proje_id: string;
  kart_id: string;
  ders: string;
  olusturuldu: number;
  /** Kart vault'tan silinmişse null. */
  kart: Flashcard | null;
}

export interface KayitliYaniti {
  kartlar: KayitliKart[];
}

export interface EgriNoktasi {
  tur: number;
  pay: number;
  payda: number;
  /** Bu turu tamamlaması beklenen bütün kartlar gözlem verdiyse true. */
  tamam: boolean;
  /** Bu turdaki gözlemlerin önceki planlı değerlendirmeden ortanca gecikmesi (gün). */
  ortanca_gun: number;
}

export interface OgrenmeEgrisi {
  noktalar: EgriNoktasi[];
  /** Kapsamda en az bir planlı değerlendirmesi olan kart sayısı. */
  kart_sayisi: number;
  /** Gecikmeli gözlem sayısı (bütün turlar). */
  gozlem_sayisi: number;
}

export interface GunOzeti {
  gun: string;
  /** O gün planlı değerlendirilen farklı kart sayısı. */
  kart: number;
  /** O günkü planlı değerlendirme sayısı. */
  degerlendirme: number;
}

export interface DersIlerlemesi {
  proje_id: string;
  baslik: string;
  bugun: number;
  kalan: number;
  toplam: number;
}

export interface ZorKart {
  proje_id: string;
  kart_id: string;
  ders: string;
  soru: string;
  son_derece: Derece;
  /** Farklı günlerde gecikmeli gözlemde "Unuttum" verilen gün sayısı. */
  unutma_gunu: number;
  tekrarlanan: boolean;
  konu: KartKonusu | null;
  kaynak: string | null;
}

export interface KonuSecenegi {
  id: string;
  baslik: string | null;
  kart_sayisi: number;
}

export interface ModelDurumu {
  kisisel: boolean;
  etkinlesti: number | null;
  /** Son değerlendirmede kullanılan gecikmeli gözlem sayısı. */
  gozlem_sayisi: number | null;
}

export interface Istatistik {
  kapsam: { proje_id: string | null; konu_id: string | null };
  bugun: string;
  egri: OgrenmeEgrisi;
  son7: GunOzeti[];
  seri: { gun: number; bugun_calisildi: boolean };
  bugun_dereceler: Record<'1' | '2' | '3' | '4', number>;
  dersler: DersIlerlemesi[];
  zorlanilan: ZorKart[];
  konular: KonuSecenegi[];
  model: ModelDurumu;
}

export interface GunKaydi {
  kayit_id: number;
  zaman: number;
  proje_id: string;
  kart_id: string;
  ders: string;
  soru: string | null;
  derece: Derece;
}

export interface GunYaniti {
  gun: string;
  kayitlar: GunKaydi[];
}

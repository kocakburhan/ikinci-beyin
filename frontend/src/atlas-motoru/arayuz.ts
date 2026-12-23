// Atlas motoru sözleşmesi (P0). Motor saf TypeScript'tir (React'e bağlı değildir);
// ekran (P6), okuyucu bloğu (P9) ve mini harita (P8) yalnızca bu arayüzü kullanır.
// Uygulama: P5 (motor + stil), P7 (etkiler). Bu dosyanın imzaları P0 dışında değişmez;
// değişiklik gerekirse müdüre (Claude) raporlanır.
import type { AtlasKaydi, Koordinat, SinirVerisiDizini } from '../api/atlas';

export type Tema = 'acik' | 'koyu';
export type Kip = 'tam' | 'onizleme' | 'okuyucu';   // onizleme: etkileşimsiz mini harita

export interface Kadraj {
  merkez: Koordinat;
  yakinlik: number;          // 2 (dünya) – 10 (şehir); MapLibre zoom'una motor çevirir
  egim?: number;
  yon?: number;
}

export interface KatmanGorunurlugu {
  siyasi: boolean;
  kabartma: boolean;
  sehirler: boolean;
  baglantilar: boolean;      // kesik ilişki yayları
  guzergahlar: boolean;
  olay: boolean;
  kisi: boolean;
  kurum: boolean;
  yer: boolean;
}

export interface Secim {
  kayit: string | null;
  vurgulananDonem: string | null;   // dönem kaydı id
}

export interface OkuyucuNoktasi {
  ad: string;
  koordinat: Koordinat;
  vurgu?: boolean;
  sayfa?: string;
}

export interface OkuyucuRotasi {
  ad: string;
  noktalar: Koordinat[];
}

export interface MotorSecenekleri {
  kap: HTMLElement;
  dizin: SinirVerisiDizini;
  tema: Tema;
  kip: Kip;
  azaltilmisHareket: boolean;
  baslangic: { yil: number; kadraj: Kadraj };
}

export type MotorOlayi =
  | { tur: 'kayit-secildi'; kayit: string }
  | { tur: 'bos-alan'; koordinat: Koordinat }
  | { tur: 'kadraj-degisti'; kadraj: Kadraj }
  | { tur: 'sinir-bildir-istegi'; koordinat: Koordinat; yil: number }   // uzun basış menüsünden
  | { tur: 'hazir' }
  | { tur: 'hata'; mesaj: string };

export interface AtlasMotoru {
  /** Görünen kayıtları değiştirir (proje süzgeci, arama sonucu vb. ekranda uygulanır). */
  kayitlariAyarla(kayitlar: AtlasKaydi[]): void;
  /** Yıl değişimi: siyasi sınırlar, konumlar ve güzergâhlar bu yıla göre süzülür. Suluboya geçişi burada. */
  yilAyarla(yil: number, secenek?: { animasyon?: boolean }): void;
  secimAyarla(secim: Secim): void;
  /**
   * `acilis`: Atlas ilk açılırken önce uzaktan dünya küresi gösterilir, harita yüklenince
   * hedefe doğru yakınlaşılır (azaltılmış harekette doğrudan hedefe atlanır).
   */
  kadrajaGit(kadraj: Kadraj, secenek?: { ucus?: boolean; acilis?: boolean }): void;
  /** Bir kaydın tüm konumlarını kadraja sığdırır. `bosluk`: haritanın panelle örtülen sol/alt kısmı (px). */
  kaydaOdaklan(kayit: string, secenek?: { bosluk?: { sol?: number; alt?: number } }): void;
  katmanlariAyarla(gorunurluk: Partial<KatmanGorunurlugu>): void;
  temaAyarla(tema: Tema): void;
  /** Karşılaştır: iki yıl aynı kamerada; perde konumu 0–1. null kapatır. */
  karsilastir(ayar: { solYil: number; sagYil: number; perde: number } | null): void;
  /** İz sür: belgeli güzergâhta ışıklı iz; durak listesi verilmezse kapanır. */
  izSur(ayar: { kayit: string; ilerleme: number } | null): void;
  /** Zaman merceği: ekrandaki nokta ve yıl farkı (varsayılan 100). null kapatır. */
  mercek(ayar: { ekranNoktasi: [number, number]; yilFarki: number } | null): void;
  /** Okuyucu bloğu (:::harita) için sabit noktalar ve rotalar. */
  okuyucuVerisi(veri: { noktalar: OkuyucuNoktasi[]; rotalar: OkuyucuRotasi[]; donem?: number }): void;
  dinle(dinleyici: (olay: MotorOlayi) => void): () => void;
  yokEt(): void;
}

export type MotorOlusturucu = (secenekler: MotorSecenekleri) => AtlasMotoru;

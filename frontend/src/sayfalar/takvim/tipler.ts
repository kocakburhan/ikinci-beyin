import type { ReactNode } from 'react';

/**
 * Takvim ekranının parçaları arasındaki ortak sözleşme (docs/TAKVIM.md §7).
 * Bu dosyayı işçiler değiştirmez.
 */
import type {
  EtkinlikDegisikligi, EtkinlikGirdisi, EtkinlikKapsami, GorevDegisikligi, GorevGirdisi, HedefDegisikligi,
  HedefGirdisi, OneriOgesi, PlanOnerisi, PlanOnerisiIstegi, PlanOnerisiOgesi, Proje, TakvimAyarlari, TakvimBugun,
  TakvimDaveti, TakvimGorunumu, TakvimOgeTuru,
} from '../../api';

export type TakvimGorunumAdi = 'bugun' | 'hafta' | 'ay' | 'gorevler' | 'hedefler';

/** Düzenleyicide açılacak öğe. Tekrarlı etkinlikte tıklanan örneğin günü tekrarGunu'dür. */
export interface OgeSecimi {
  tur: TakvimOgeTuru;
  id: string;
  tekrarGunu?: string;
}

/** Yeni öğe için ön değerler (boş alana dokunma, hızlı ekleme). */
export interface YeniOgeVarsayilani {
  tur?: TakvimOgeTuru;
  gun?: string;
  saat?: string;
  proje?: string;
}

/**
 * Sayfanın bütün görünümlere verdiği eylemler. Hepsi API çağrısını yapar,
 * başarıdan sonra veriyi yeniler ve hatayı kullanıcıya bildirir; görünümler yalnızca çağırır.
 */
export interface TakvimEylemleri {
  ogeAc: (secim: OgeSecimi) => void;
  yeniOge: (varsayilan?: YeniOgeVarsayilani) => void;
  gorevGuncelle: (id: string, degisiklik: GorevDegisikligi) => Promise<void>;
  /** tamam true: 'tamam', false: 'acik'. */
  gorevTamamla: (id: string, tamam: boolean) => Promise<void>;
  hedefGuncelle: (id: string, degisiklik: HedefDegisikligi) => Promise<void>;
  calismaBaslat: (gorevId: string) => Promise<void>;
  oneriOnayla: (ogeler: OneriOgesi[]) => Promise<void>;
  oneriReddet: (ogeler: OneriOgesi[]) => Promise<void>;
  /** Başka güne/görünüme geç. */
  tarihSec: (gun: string, gorunum?: TakvimGorunumAdi) => void;
  /**
   * Görevi taşır, takvimden çıkarır (gun: null) ya da süresini değiştirir. Arayüz hemen
   * güncellenir; kayıt başarısız olursa eski hâline döner ve anlaşılır uyarı gösterilir.
   * Başarıda kısa bir "Geri al" bildirimi çıkar; geri alma gerçek kaydı da düzeltir.
   * Çakışma denetimi çağıranın işidir (bkz. cakismaBul). Başarıda true döner.
   */
  gorevTasi: (id: string, hedef: TasimaHedefi, mesaj?: string) => Promise<boolean>;
  /** Boşluklara yerleştirme önerisi alır; hiçbir şeyi değiştirmez. Hata olursa null. */
  planOnerisiAl: (istek?: PlanOnerisiIstegi) => Promise<PlanOnerisi | null>;
  /** Seçilen önerileri tek kayıtta uygular; "Geri al" hepsini birlikte geri alır. */
  planUygula: (oneriler: PlanOnerisiOgesi[]) => Promise<boolean>;
  /**
   * Saat seçme modunu başlatır: sayfa Hafta görünümüne geçer, kullanıcı boş bir saate
   * dokununca görev oraya taşınır (sürüklemenin alternatifi).
   */
  yerlestirmeBaslat: (gorevId: string) => void;
}

/** gorevTasi hedefi. sure verilmezse değişmez. */
export interface TasimaHedefi {
  gun: string | null;
  saat: string | null;
  sure?: number | null;
}

/** Geri alınabilir son değişiklik (sayfa alttaki bildirimde gösterir). */
export interface GeriAlinabilirDegisiklik {
  mesaj: string;
  /** Artan sayı; aynı mesaj tekrar gelse de bildirim yeniden gösterilsin diye. */
  sira: number;
}

/** Hafta, Ay, Görevler, Hedefler görünümlerinin ortak özellikleri. */
export interface TakvimGorunumOzellikleri {
  veri: TakvimGorunumu;
  eylemler: TakvimEylemleri;
  projeler: Proje[];
  ayarlar: TakvimAyarlari;
  /** Görüntülenen tarih (haftanın/ayın herhangi bir günü). */
  tarih: string;
  /** Saat seçme modundaki görev (Planlanacaklar'dan "Saat seç"). Yoksa null. */
  yerlestirilecekGorevId?: string | null;
  /** Saat seçme modu bitti ya da iptal edildi. */
  onYerlestirmeBitti?: () => void;
  /** Hafta: sıkı saat aralığı (bütün gün ekrana sığar). */
  sikiGorunum?: boolean;
}

export interface BugunGorunumuOzellikleri {
  veri: TakvimBugun;
  eylemler: TakvimEylemleri;
  projeler: Proje[];
  ayarlar: TakvimAyarlari;
  onDavetPlanla: (davet: TakvimDaveti) => void;
  onDavetKapat: (davet: TakvimDaveti) => void;
  /** Gün görünümünde gösterilen gün (bugün olmayabilir). Verilmezse veri.bugun. */
  tarih?: string;
  /** Dar ekranda tarih şeridinin altında gösterilecek "Sıradaki görev" kartı (sayfa verir). */
  siradakiKart?: ReactNode;
  /** Gün görünümünün gösterdiği güne ait aralık verisi (bugün dışı günler için). */
  aralikVeri?: TakvimGorunumu | null;
}

/** Düzenleyicinin kaydetme/silme çağrıları (sayfa API'yi çağırır). */
export interface OgeDuzenleyiciOzellikleri {
  /** Var olan öğe ya da yeni öğe. */
  secim: OgeSecimi | { yeni: YeniOgeVarsayilani };
  /** Öğeyi bulmak için (etkinlik, görev ve hedef listeleri). */
  veri: TakvimGorunumu;
  projeler: Proje[];
  onGorevKaydet: (id: string | null, girdi: GorevGirdisi | GorevDegisikligi) => Promise<void>;
  onEtkinlikKaydet: (
    id: string | null, girdi: EtkinlikGirdisi | EtkinlikDegisikligi, kapsam?: EtkinlikKapsami,
  ) => Promise<void>;
  onHedefKaydet: (id: string | null, girdi: HedefGirdisi | HedefDegisikligi) => Promise<void>;
  onSil: (tur: TakvimOgeTuru, id: string, kapsam?: EtkinlikKapsami) => Promise<void>;
  onCalismaBaslat: (gorevId: string) => Promise<void>;
  onKapat: () => void;
}

/** Hızlı ekleme ayrıştırıcısının sonucu. */
export interface HizliEkleSonucu {
  tur: TakvimOgeTuru;
  /** Anlaşılan parçalar çıkarılmış başlık. */
  baslik: string;
  gun: string | null;
  saat: string | null;
  bitisSaati: string | null;
  /** Dakika. */
  sure: number | null;
  tekrar: 'gunluk' | 'haftalik' | 'iki-haftalik' | 'aylik' | null;
  /** '#etiket' ile eşleşen proje kimliği. */
  proje: string | null;
  /** Arayüzde çip olarak gösterilecek anlaşılan parçalar (sırasıyla). */
  parcalar: Array<{ tur: 'gun' | 'saat' | 'sure' | 'tekrar' | 'proje'; metin: string }>;
}

export interface HizliEkleOzellikleri {
  acik: boolean;
  varsayilan?: YeniOgeVarsayilani;
  projeler: Proje[];
  bugun: string;
  onGorevEkle: (girdi: GorevGirdisi) => Promise<void>;
  onEtkinlikEkle: (girdi: EtkinlikGirdisi) => Promise<void>;
  onHedefEkle: (girdi: HedefGirdisi) => Promise<void>;
  /** "Ayrıntılı düzenle": düzenleyiciyi bu değerlerle aç. */
  onAyrintili: (varsayilan: YeniOgeVarsayilani & { baslik?: string }) => void;
  onKapat: () => void;
}

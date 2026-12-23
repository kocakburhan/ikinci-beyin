/**
 * Zihin haritası ekranının parçaları arasındaki ortak sözleşme.
 * Sözleşme belgesi: docs/ZIHIN-HARITASI.md §5. Bu dosyayı işçiler değiştirmez.
 */
import type { HaritaDugumu, HaritaOku } from '../../api';

/** Haritanın düzenlenebilir içeriği (sürüm ve üst bilgi hariç). */
export interface HaritaVerisi {
  dugumler: HaritaDugumu[];
  oklar: HaritaOku[];
}

/** Kutu düzenleyicinin değiştirebildiği alanlar. */
export type DugumDegisikligi = Partial<
  Pick<HaritaDugumu, 'baslik' | 'aciklama' | 'renk' | 'ansiklopedi' | 'kaynaklar'>
>;

/** Seçili kutunun yanındaki araç çubuğu eylemleri. */
export type KutuEylemi = 'alt-dal' | 'duzenle' | 'renk' | 'ok' | 'katla' | 'sil';

/**
 * duzenle: normal kullanım.
 * sina: "Kendini sına" kipi (öneriler gizli, düzenleme kapalı).
 * kilitli: yapay zekâ turu sürerken; görüntülenir, düzenlenemez.
 */
export type TuvalKipi = 'duzenle' | 'sina' | 'kilitli';

export interface HaritaTuvaliOzellikleri {
  veri: HaritaVerisi;
  kip: TuvalKipi;
  seciliId: string | null;
  /** Alt dalları gizlenmiş kutular (cihazda saklanır, sayfa yönetir). */
  katlananlar: ReadonlySet<string>;
  /** sina kipinde içi açılmış kutular. */
  acilanlar: ReadonlySet<string>;
  /** "Ok çiz" seçildiyse okun başlayacağı kutu; hedef seçilmeyi bekler. */
  okKaynagi: string | null;
  onSec: (id: string | null) => void;
  onEylem: (eylem: KutuEylemi, id: string) => void;
  onOneriOnayla: (id: string) => void;
  onOneriReddet: (id: string) => void;
  /** Uzun basıp başka kutuya bırakınca. Geçersiz hedefi tuval zaten reddeder. */
  onTasi: (id: string, yeniUst: string) => void;
  /** okKaynagi doluyken bir kutuya dokunulunca. */
  onOkHedefi: (hedefId: string) => void;
  onOkSec: (okId: string) => void;
  onOkOneriOnayla: (okId: string) => void;
  onOkOneriReddet: (okId: string) => void;
  /** sina kipinde gizli kutuya dokunulunca. */
  onSinaAc: (id: string) => void;
  /** Kutu üzerindeki ansiklopedi / kaynak çiplerine dokunulunca. */
  onAnsiklopediAc: (sayfaId: string) => void;
  onKaynakAc: (atif: string) => void;
}

/** Tuvalin sayfaya verdiği komutlar (React 19 `ref` ile). */
export interface HaritaTuvaliTutamaci {
  /** Kökü ortaya alır, ölçeği haritayı sığdıracak şekilde ayarlar. */
  ortala: () => void;
  /** Kutuyu görünür alana kaydırır. */
  odakla: (id: string) => void;
  yakinlastir: (oran: number) => void;
  /** Haritanın tamamını (öneriler hariç) 2x ölçekte PNG olarak üretir. */
  pngOlustur: () => Promise<Blob>;
}

export interface HaritaDuzenleyiciOzellikleri {
  dugum: HaritaDugumu;
  projeId: string;
  /** Renk seçilmemişse kutunun aldığı dal rengi. */
  dalRengi: string;
  /** Açılışta renk bölümüne odaklanılsın mı ("Renk" eylemi). */
  renkOdakli?: boolean;
  ilkKardes: boolean;
  sonKardes: boolean;
  onDegistir: (degisiklik: DugumDegisikligi) => void;
  onSiraDegistir: (yon: -1 | 1) => void;
  onKapat: () => void;
}

export interface HaritaSohbetPaneliOzellikleri {
  sohbetId: number;
  projeTuru: string;
  /** Yapay zekâ turu başladı / bitti (tuval kilidi ve yeniden yükleme için). */
  onTurDurumu: (suruyor: boolean) => void;
}

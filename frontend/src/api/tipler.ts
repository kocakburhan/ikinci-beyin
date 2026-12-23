export type ProjeTuru = 'ders' | 'arastirma' | 'yazim' | 'icerik' | 'genel';

export type Harness = 'codex' | 'claude' | 'opencode';

export type MesajRolu = 'kullanici' | 'asistan' | 'sistem';

export type IsDurumu = 'bekliyor' | 'calisiyor' | 'bitti' | 'hata';

export interface OturumCihazi {
  id: number;
  ad: string;
  olusturuldu: number;
  son_kullanim: number;
  bitis: number;
}

export interface AktifOturum extends OturumCihazi {
  bu_cihaz: boolean;
}

export interface GirisYaniti {
  id: number;
  ad: string;
}

export interface ProjeSohbetOzeti {
  id: number;
  ad: string;
  son_etkinlik: number;
  /** Zihin haritası sohbetiyse haritanın kimliği, değilse null. */
  harita?: string | null;
}

export interface Proje {
  id: string;
  ad: string;
  tur: ProjeTuru;
  arsivli: boolean;
  olusturuldu: number;
  guncellendi: number;
  /** Yalnızca proje listesinde gelir: sohbet sayısı, en son sohbet zamanı ve en yeni birkaç sohbet. */
  sohbet_sayisi?: number;
  son_sohbet?: number | null;
  son_sohbetler?: ProjeSohbetOzeti[];
  /** Sabitlenmiş proje (docs/PROJELER.md). Sunucu her zaman gönderir; eski test verilerinde olmayabilir. */
  sabit?: boolean;
  /** Yalnızca proje listesinde: projenin bütün sohbetleri (yeniden eskiye), arama için. */
  sohbetler?: ProjeSohbetOzeti[];
  /** Yalnızca proje listesinde: detaydaki "Dosyalar" bölümünün proje dosyası sayısı. */
  dosya_sayisi?: number;
}

/** Proje hafızası: proje kartının üst bilgi dışındaki gövdesi. */
export interface ProjeHafizasi {
  metin: string;
  /** Kartın şu anki içeriğinin özeti; kaydederken geri gönderilir (çakışma denetimi). */
  surum: string;
}

export interface Sohbet {
  id: number;
  /** null: proje dışı genel sohbet. */
  proje_id: string | null;
  ad: string;
  harness: Harness;
  harness_thread_id: string | null;
  son_etkinlik: number;
  /** null: varsayılan model / effort. */
  model: string | null;
  effort: string | null;
  /** Sohbet bağlamının doluluk yüzdesi; bilinmiyorsa null. */
  baglam_yuzde: number | null;
  /** Zihin haritası sohbetiyse haritanın kimliği, değilse null. */
  harita: string | null;
  /** Özel sohbet: 'takvim' ya da null. */
  ozel: 'takvim' | null;
}

export interface ModelBilgisi {
  id: string;
  ad: string;
  aile: 'luna' | 'sol' | 'astra';
  effortlar: string[];
  aciklama: string;
}

/** OpenCode modeli; `effortlar` OpenCode'un kendi seviye adlarıdır, boş olabilir. */
export interface OpenCodeModeli {
  id: string;
  ad: string;
  effortlar: string[];
}

export interface OpenCodeModelListesi {
  bagli: boolean;
  modeller: OpenCodeModeli[];
  varsayilan: { model: string; effort: string | null };
}

export interface ModelListesi {
  modeller: ModelBilgisi[];
  varsayilan: { model: string; effort: string };
  /** OpenCode ayarlı değilse `null`. */
  opencode: OpenCodeModelListesi | null;
}

export interface ModelSecimi {
  harness?: 'codex' | 'opencode';
  model?: string | null;
  effort?: string | null;
}

/** Arka plan işlerinin hangi bağlantıyla çalışacağı. */
export interface BeyinAyarlari {
  arka_plan: 'codex' | 'opencode';
}

export type SohbetGorselKutuphaneDurumu = 'eklendi' | 'hayir' | null;

export interface SohbetGorseli {
  id: number;
  ad: string;
  kutuphane: SohbetGorselKutuphaneDurumu;
  alim_id: number | null;
  adres: string;
}

export interface Mesaj {
  id: number;
  sohbet_id: number;
  rol: MesajRolu;
  icerik: string;
  ek_veriler: Record<string, unknown>;
  zaman: number;
  gorseller?: SohbetGorseli[];
}

export interface MesajSayfasi {
  mesajlar: Mesaj[];
  sonraki_once: number | null;
}

export interface IsKaydi {
  id: number;
  tur: string;
  yuk: string;
  durum: IsDurumu;
  deneme: number;
  en_fazla_deneme: number;
  sonraki_deneme: number | null;
  hata_mesaji: string | null;
  olusturuldu: number;
  guncellendi: number;
  basladi: number | null;
  bitti: number | null;
  kira_bitis: number | null;
  ilerleme: number;
  ilerleme_metni: string | null;
}

export interface SaglikDurumu {
  veritabani: 'hazir' | 'hata';
  vault: 'hazir' | 'hata';
}

export type SohbetTurDurumu = 'sirada' | 'suruyor' | 'tamamlandi' | 'kesildi' | 'hata';

export interface KotaPenceresi {
  kalan_yuzde: number;
  sifirlanma_zamani: number | null;
}

export interface KotaBilgisi {
  bes_saatlik: KotaPenceresi | null;
  haftalik: KotaPenceresi | null;
}

interface BeyinBaglantiDurumu {
  harness: Harness;
  bagli: boolean;
  kota: KotaBilgisi;
}

export interface BeyinDurumu extends BeyinBaglantiDurumu {
  yedek?: BeyinBaglantiDurumu | null;
}

export interface MesajGonderYaniti {
  mesaj_id: number;
  tur_id: number;
}

export type DegisiklikDurumu = 'bekliyor' | 'onaylandi' | 'geri_alindi';

export interface DegisiklikDosyasi {
  yol: string;
  ekleme: number | null;
  silme: number | null;
  yeni: boolean;
  yeni_sayfa: boolean;
  /** Sayfanın kendi başlığı (varsa); dosya adından daha okunaklıdır. */
  baslik?: string | null;
}

export interface DegisiklikKartiVerisi {
  commit: string;
  dosyalar: DegisiklikDosyasi[];
  diff: string;
  durum: DegisiklikDurumu;
}

export interface DegisiklikKaydi {
  commit: string;
  durum: DegisiklikDurumu;
  mesaj_id: number;
  olusturuldu: number;
  islem_commit: string | null;
}

export interface DegisiklikListesi {
  adet: number;
  degisiklikler: DegisiklikKaydi[];
}

export interface DegisiklikIslemYaniti {
  commit: string;
  durum: DegisiklikDurumu;
  islem_commit?: string | null;
  /** Kasa meşgulken karar sıraya alındıysa true; karar kasa boşalınca uygulanır. */
  sirada?: boolean;
  istenen?: DegisiklikDurumu;
}

export type SohbetAkisOlayi =
  | {
      tur: 'tur_durumu';
      tur_id: number;
      durum: SohbetTurDurumu;
      mesaj_id: number | null;
      metin?: string;
      adimlar?: string[];
      hata?: string | null;
    }
  | {
      tur: 'sirada';
      tur_id: number;
      metin: string;
    }
  | {
      tur: 'tur_basladi';
      tur_id: number;
      durum: 'suruyor';
    }
  | {
      tur: 'metin_parcasi';
      tur_id: number;
      metin: string | null;
    }
  | {
      tur: 'arac_adimi';
      tur_id: number;
      metin: string | null;
    }
  | {
      tur: 'kota';
      tur_id: number;
      kota: KotaBilgisi;
      metin: string | null;
    }
  | {
      tur: 'kota_doldu';
      tur_id: number;
      harness: 'codex' | 'opencode';
      /** Unix saniye; bilinmiyorsa `null`. */
      yenilenme: number | null;
    }
  | {
      tur: 'hata';
      tur_id: number;
      metin: string | null;
    }
  | {
      tur: 'tur_bitti';
      tur_id: number;
      durum: 'tamamlandi' | 'kesildi' | 'hata';
      metin: string;
      mesaj_id?: number | null;
      degisiklik?: DegisiklikKartiVerisi | null;
    };

// Zihin haritası (sözleşme: docs/ZIHIN-HARITASI.md)

export type Koken = 'kullanici' | 'ai' | 'karma';

export interface HaritaDugumu {
  /** 'kok' ya da 6 haneli onaltılık sayı. */
  id: string;
  /** Kökte null. */
  ust: string | null;
  baslik: string;
  /** Markdown; boş olabilir. */
  aciklama: string;
  /** '#RRGGBB' ya da null (dal rengi). */
  renk: string | null;
  yazan: Koken;
  oneri: boolean;
  /** Ansiklopedi sayfa kimlikleri. */
  ansiklopedi: string[];
  /** '[@citekey, s. 12]' biçiminde atıflar. */
  kaynaklar: string[];
}

export interface HaritaOku {
  id: string;
  kaynak: string;
  hedef: string;
  etiket: string;
  yazan: Koken;
  oneri: boolean;
}

export interface ZihinHaritasi {
  id: string;
  proje_id: string;
  baslik: string;
  /** İyimser kilit için dosya sürümü. */
  surum: string;
  /** Dosya sırası; kök ilk. */
  dugumler: HaritaDugumu[];
  oklar: HaritaOku[];
  uyarilar: string[];
  sohbet_id: number | null;
  /** Unix saniye. */
  guncellendi: number;
}

export interface HaritaOzeti {
  id: string;
  baslik: string;
  dugum_sayisi: number;
  oneri_sayisi: number;
  guncellendi: number;
}

/** PUT gövdesindeki kutu: yazan gönderilmez, arka uç hesaplar. */
export type HaritaDugumGirdisi = Omit<HaritaDugumu, 'yazan'>;
export type HaritaOkGirdisi = Omit<HaritaOku, 'yazan'>;

export interface HaritaKaydi {
  surum: string;
  dugumler: HaritaDugumGirdisi[];
  oklar: HaritaOkGirdisi[];
}

// Takvim (sözleşme: docs/TAKVIM.md)

export type TekrarTuru = 'gunluk' | 'haftalik' | 'iki-haftalik' | 'aylik';
export type GorevDurumu = 'acik' | 'tamam' | 'iptal';
export type HedefDonemi = 'hafta' | 'ay' | 'serbest';
export type HedefOlcusu = 'gorev' | 'kelime' | 'kart' | 'sure' | 'elle';
export type TakvimOgeTuru = 'etkinlik' | 'gorev' | 'hedef';

/** Tekrarları açılmış etkinlik örneği. */
export interface TakvimEtkinligi {
  id: string;
  /** Bu örneğin günü (YYYY-AA-GG). */
  tekrar_gunu: string;
  baslik: string;
  aciklama: string;
  tarih: string;
  /** 'SS:DD'; ikisi de null ise tüm gün. */
  baslangic: string | null;
  bitis: string | null;
  tekrar: TekrarTuru | null;
  son: string | null;
  istisna: string[];
  proje: string | null;
  /** Bu etkinliğin hatırlatması: dakika (0: başlangıçta), 'kapali' ya da null (ayardaki varsayılan). */
  hatirlat?: Hatirlatma;
  yazan: Koken;
  oneri: boolean;
}

/**
 * Bir işin hatırlatması. null: takvim ayarındaki varsayılan (etkinlik_hatirlat_dk),
 * 'kapali': hiç hatırlatma yok, sayı: başlangıçtan kaç dakika önce (0–1440; 0 başlangıçta).
 */
export type Hatirlatma = number | 'kapali' | null;

export interface GorevAdimi {
  metin: string;
  tamam: boolean;
}

export interface TakvimGorevi {
  id: string;
  baslik: string;
  /** Adımlar hariç açıklama. */
  aciklama: string;
  adimlar: GorevAdimi[];
  durum: GorevDurumu;
  gun: string | null;
  saat: string | null;
  /** Dakika. */
  sure: number | null;
  son_gun: string | null;
  tamamlandi: string | null;
  proje: string | null;
  hedef: string | null;
  yazan: Koken;
  oneri: boolean;
  oneri_gun: string | null;
  oneri_saat: string | null;
  /** Bu işin hatırlatması: dakika (0: başlangıçta), 'kapali' ya da null (ayardaki varsayılan). */
  hatirlat?: Hatirlatma;
  calisilan_dk: number;
}

export interface TakvimHedefi {
  id: string;
  baslik: string;
  aciklama: string;
  donem: HedefDonemi;
  baslangic: string;
  bitis: string;
  olcu: HedefOlcusu;
  hedef_deger: number | null;
  /** Hesaplanmış güncel değer. */
  ilerleme: number;
  /** 0..1 */
  oran: number;
  proje: string | null;
  durum: 'acik' | 'birakildi';
  yazan: Koken;
  oneri: boolean;
}

export interface KendiligindenOge {
  tur: 'sinav' | 'teslim' | 'yayin';
  tarih: string;
  baslik: string;
  proje: string | null;
  /** Arayüzde gidilecek yol. */
  adres: string;
}

export interface GunOzeti {
  gun: string;
  /** Tahmin; geçmiş günlerde null. */
  tekrar_karti: number | null;
  planlanan_dk: number;
  calisilan_dk: number;
}

export interface TakvimGorunumu {
  baslangic: string;
  bitis: string;
  bugun: string;
  etkinlikler: TakvimEtkinligi[];
  gorevler: TakvimGorevi[];
  hedefler: TakvimHedefi[];
  kendiliginden: KendiligindenOge[];
  gunler: GunOzeti[];
  oneri_sayisi: number;
  uyarilar: string[];
}

export interface CalismaOturumu {
  id: number;
  /** Unix saniye. */
  baslangic: number;
  bitis: number | null;
  gorev_id: string | null;
  proje_id: string | null;
  gorev_basligi: string | null;
  /** Duraklatıldıysa duraklatılma anı (unix sn), sürüyorsa null. */
  duraklatildi_an?: number | null;
  /** Şimdiye dek duraklatılmış toplam süre (sn). */
  duraklama_saniye?: number;
}

export interface TakvimDaveti {
  id: number;
  tur: 'haftalik' | 'aylik' | 'sinav';
  baslik: string;
  metin: string;
  /** "Planla" deyince takvim sohbetine gönderilecek metin. */
  hedef_mesaj: string;
  olusturuldu: number;
}

export interface TakvimBugun {
  bugun: string;
  etkinlikler: TakvimEtkinligi[];
  /** Bugüne planlı ve gecikmiş açık görevler. */
  gorevler: TakvimGorevi[];
  hedefler: TakvimHedefi[];
  /** Bugün ve 7 gün içindekiler. */
  kendiliginden: KendiligindenOge[];
  gun: GunOzeti;
  aktif_oturum: CalismaOturumu | null;
  davetler: TakvimDaveti[];
}

export interface HaftaOzeti {
  baslangic: string;
  bitis: string;
  planlanan_dk: number;
  calisilan_dk: number;
  gunler: GunOzeti[];
  tamamlanan_gorev: number;
  acik_gorev: number;
  gecikmis_gorev: number;
  projeye_gore: Array<{ proje: string | null; calisilan_dk: number }>;
}

export interface TakvimAyarlari {
  gunluk_sinir_dk: number;
  sabah_ozeti: boolean;
  sabah_saati: string;
  aksam_notu: boolean;
  aksam_saati: string;
  /** Saatli görev ve etkinlikler için varsayılan hatırlatma (dk). null: kapalı. */
  etkinlik_hatirlat_dk: number | null;
  sessiz_baslangic: string;
  sessiz_bitis: string;
  haftalik_davet: boolean;
  haftalik_davet_saati: string;
  aylik_davet: boolean;
  sinav_daveti: boolean;
  /** Akıllı planlamanın kullandığı çalışma saatleri ('SS:DD', başlangıç < bitiş). */
  calisma_baslangic: string;
  calisma_bitis: string;
}

export interface GorevGirdisi {
  baslik: string;
  aciklama?: string;
  adimlar?: GorevAdimi[];
  gun?: string | null;
  saat?: string | null;
  sure?: number | null;
  son_gun?: string | null;
  proje?: string | null;
  hedef?: string | null;
  hatirlat?: Hatirlatma;
}
export type GorevDegisikligi = Partial<GorevGirdisi> & { durum?: GorevDurumu };

export interface EtkinlikGirdisi {
  baslik: string;
  aciklama?: string;
  tarih: string;
  baslangic?: string | null;
  bitis?: string | null;
  tekrar?: TekrarTuru | null;
  son?: string | null;
  proje?: string | null;
  hatirlat?: Hatirlatma;
}
export type EtkinlikDegisikligi = Partial<EtkinlikGirdisi>;
/** Tekrarlı etkinlikte düzenleme/silme kapsamı. */
export type EtkinlikKapsami = { kapsam: 'tumu' } | { kapsam: 'bu'; gun: string };

export interface HedefGirdisi {
  baslik: string;
  aciklama?: string;
  donem: HedefDonemi;
  baslangic: string;
  bitis: string;
  olcu: HedefOlcusu;
  hedef_deger?: number | null;
  ilerleme?: number;
  proje?: string | null;
}
export type HedefDegisikligi = Partial<HedefGirdisi> & { durum?: 'acik' | 'birakildi' };

export interface OneriOgesi {
  tur: TakvimOgeTuru;
  id: string;
}

/** Toplu görev değişikliğinin bir satırı (tek kayıt, tek geri alma). */
export type TopluGorevDegisikligi = GorevDegisikligi & { id: string };

/** Yaklaşan ya da ertelenmiş bir hatırlatma (zil paneli). */
export interface TakvimHatirlatmasi {
  /** İşin bu örneğinin anahtarı: "gorev:abc123:2026-12-15T14:00". */
  anahtar: string;
  tur: 'gorev' | 'etkinlik';
  id: string;
  baslik: string;
  proje: string | null;
  /** İşin başladığı gün ve saat. */
  gun: string;
  saat: string;
  /** Başlangıçtan kaç dakika önce (ertelenmişte 0 olabilir). */
  dk: number;
  /** Bildirimin gideceği an (unix sn). */
  zaman: number;
  ertelendi: boolean;
  /** Sessiz saatlere denk geldiği için gönderilmeyecek. */
  sessiz: boolean;
}

export interface PlanOnerisiIstegi {
  /** Yerleştirilecek görevler; verilmezse bütün açık, tarihsiz görevler. */
  gorevler?: string[];
  /** İlk gün; verilmezse bugün. Geçmiş gün bugüne çekilir. */
  baslangic?: string;
  /** Kaç gün içinde aransın (1–28, varsayılan 14). */
  gun_sayisi?: number;
  /** Bu günden sonra yerleştirme (dahil son gün). */
  son?: string;
  /** Görevin kayıtlı süresi yerine kullanılacak süre (dk), ör. sürüklerken uzatılmışsa. */
  sureler?: Record<string, number>;
}

export interface PlanOnerisiOgesi {
  id: string;
  baslik: string;
  proje: string | null;
  gun: string;
  saat: string;
  /** Dakika. */
  sure: number;
}

export interface PlanOnerisi {
  oneriler: PlanOnerisiOgesi[];
  yerlesmeyen: Array<{ id: string; baslik: string; neden: string }>;
  /** Önerilerle birlikte günlük yük. */
  gunler: Array<{ gun: string; planlanan_dk: number; sinir_dk: number }>;
}

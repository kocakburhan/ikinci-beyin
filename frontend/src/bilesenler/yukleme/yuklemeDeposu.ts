import { ApiHatasi } from '../../api';
import {
  kaynakDosyalariYukle,
  type AlimGorunumu,
  type YuklemeIlerlemeBilgisi,
} from '../../api/kaynaklar';
import {
  desteklenenDosyaMu,
  teknikTerimleriSadelestir,
} from '../../sayfalar/kutuphane/kutuphaneYardimcilari';
import type { AlimTakipKaydi } from '../../sayfalar/kutuphane/useAlimTakibi';
import { dosyaYakalaIlerlemeli } from '../../sayfalar/gelen/api';

export const EN_FAZLA_YUKLEME_DOSYASI = 20;

export type YuklemePartiDurumu = 'sirada' | 'yukleniyor' | 'tamamlandi' | 'hata';

/** Dosyanın gideceği yer: kütüphane (kaynak) ya da gelen kutusu (yakalama). */
export type YuklemeHedefi = 'kutuphane' | 'gelen';

/** Başarıyla sunucuya ulaşmış bir dosyanın kaydı (Gelen › Yüklemeler sekmesi). */
export interface BasariliYukleme {
  id: string;
  ad: string;
  boyut: number;
  hedef: YuklemeHedefi;
  projeId: string | null;
  /** Bitiş zamanı (ms). */
  tarih: number;
}

export const YUKLEME_GECMISI_ANAHTARI = 'beyin-yukleme-gecmisi-v1';
export const YUKLEME_GECMISI_SILINDI_OLAYI = 'beyin-yukleme-gecmisi-silindi';
const EN_FAZLA_GECMIS = 200;

function gecmisiOku(): BasariliYukleme[] {
  try {
    const ham = globalThis.localStorage?.getItem(YUKLEME_GECMISI_ANAHTARI);
    if (!ham) return [];
    const veri = JSON.parse(ham) as unknown;
    if (!Array.isArray(veri)) return [];
    return veri
      .filter(
        (k): k is BasariliYukleme =>
          !!k &&
          typeof k === 'object' &&
          typeof (k as BasariliYukleme).id === 'string' &&
          typeof (k as BasariliYukleme).ad === 'string' &&
          typeof (k as BasariliYukleme).tarih === 'number',
      )
      .slice(0, EN_FAZLA_GECMIS);
  } catch {
    return [];
  }
}

function gecmisiYaz(gecmis: BasariliYukleme[]) {
  try {
    globalThis.localStorage?.setItem(YUKLEME_GECMISI_ANAHTARI, JSON.stringify(gecmis));
  } catch {
    // Depolama doluysa ya da kapalıysa geçmiş yalnızca bu oturumda kalır.
  }
}

/** Çıkışta cihazdaki yükleme geçmişini siler; açık depolar da listeyi boşaltır. */
export function yuklemeGecmisiniSil() {
  try {
    globalThis.localStorage?.removeItem(YUKLEME_GECMISI_ANAHTARI);
  } catch {
    // Yoksay.
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(YUKLEME_GECMISI_SILINDI_OLAYI));
  }
}

export interface YuklemePartisi {
  id: string;
  grupId: string;
  baglam: string;
  projeId: string | null;
  hedefYol: string;
  hedef: YuklemeHedefi;
  dosyalar: File[];
  dosyaAdlari: string[];
  durum: YuklemePartiDurumu;
  yuklenen: number;
  toplam: number;
  yuzde: number;
  hata: string | null;
  tekrarDenebilir: boolean;
  takipEt: boolean;
}

export interface YuklemeDepoDurumu {
  partiler: YuklemePartisi[];
  takipler: Record<string, AlimTakipKaydi[]>;
  /** Başarılı yüklemeler, en yenisi başta. */
  gecmis: BasariliYukleme[];
}

export type YuklemeDepoOlayi =
  | { tur: 'yuklendi'; baglam: string; takipler: AlimTakipKaydi[] }
  | { tur: 'alimGuncellendi'; baglam: string; alimId: number; alim: AlimGorunumu }
  | { tur: 'alimTamamlandi'; baglam: string; alim: AlimGorunumu };

export interface YuklemeBaslatSecenekleri {
  baglam: string;
  projeId: string | null;
  hedefYol: string;
  /** Varsayılan: kütüphane. */
  hedef?: YuklemeHedefi;
  takipEt?: boolean;
}

export interface BaglamYuklemeOzeti {
  yukleniyor: boolean;
  ilerleme: YuklemeIlerlemeBilgisi | null;
  aktifDosyaSayisi: number;
  aktifDosyaAdlari: string[];
  hata: string | null;
  tekrarDenebilir: boolean;
  takipler: AlimTakipKaydi[];
}

export interface GenelYuklemeOzeti {
  aktifDosyaSayisi: number;
  yuzde: number;
  hedefYol: string | null;
  hataliDosyaSayisi: number;
  hataliHedefYol: string | null;
  hataliBaglam: string | null;
  hataMesaji: string | null;
  tekrarDenebilir: boolean;
}

export function dosyalariDogrula(dosyalar: File[]): {
  gecerli: File[];
  hata: string | null;
} {
  if (dosyalar.length === 0) {
    return { gecerli: [], hata: 'Lütfen en az bir dosya seç.' };
  }

  const desteklenmeyen = dosyalar.find((dosya) => !desteklenenDosyaMu(dosya));
  if (desteklenmeyen) {
    return {
      gecerli: [],
      hata: `"${desteklenmeyen.name}" desteklenmeyen bir dosya türü. PDF, PPTX, DOCX, EPUB veya fotoğraf seçebilirsin.`,
    };
  }

  return {
    gecerli: [...dosyalar],
    hata: null,
  };
}

export function dosyaListesiniBirlestir(mevcut: File[], gelen: File[]): File[] {
  const birlesik = [...mevcut];
  for (const dosya of gelen) {
    const ayniVar = birlesik.some(
      (kayit) => kayit.name === dosya.name && kayit.size === dosya.size,
    );
    if (!ayniVar) {
      birlesik.push(dosya);
    }
  }
  return birlesik;
}

export function dosyalariPartile(
  dosyalar: File[],
  partiBoyutu = EN_FAZLA_YUKLEME_DOSYASI,
): File[][] {
  if (dosyalar.length === 0) return [];
  const boy = Math.max(1, partiBoyutu);
  const partiler: File[][] = [];
  for (let i = 0; i < dosyalar.length; i += boy) {
    partiler.push(dosyalar.slice(i, i + boy));
  }
  return partiler;
}

export function tekrarDenebilirHataMi(err: unknown): boolean {
  if (err instanceof ApiHatasi) {
    return err.durum === 0 || err.kod === 'baglanti_hatasi' || err.durum >= 500;
  }
  return true;
}

export function yuklemeHataMesaji(err: unknown): string {
  if (err instanceof ApiHatasi) {
    if (err.durum === 0 || err.kod === 'baglanti_hatasi') {
      return 'Yükleme yarıda kaldı. Bağlantını kontrol edip tekrar dene.';
    }
    if (err.durum === 413) {
      return 'Dosya boyutu sınırı aşıldı. Daha küçük bir dosya seçebilir veya dosyaları tek tek yükleyebilirsin.';
    }
    if (err.durum === 415) {
      return 'Bu dosya türü desteklenmiyor. PDF, PPTX, DOCX, EPUB veya fotoğraf seçebilirsin.';
    }
    return teknikTerimleriSadelestir(err.mesaj);
  }
  return 'Dosyalar yüklenemedi. Lütfen tekrar dene.';
}

export function alimKayitlariniHazirla(
  alimlar: AlimGorunumu[],
  adlar: string[],
): AlimTakipKaydi[] {
  return alimlar.map((alim, indeks) => ({
    alimId: alim.alim_id,
    ad: adlar[indeks] ?? 'Kaynak',
    alim,
    zatenVardi: Boolean(alim.mukerrer),
  }));
}

function tahminiToplamBayt(dosyalar: File[]): number {
  const toplam = dosyalar.reduce((acc, d) => acc + Math.max(d.size, 1), 0);
  return Math.max(toplam, 1);
}

interface GrupBekleyici {
  takipler: AlimTakipKaydi[];
  basarisiz: boolean;
  coz: (sonuc: AlimTakipKaydi[] | null) => void;
}

/**
 * Uygulama genelinde dosya yükleme kuyruğunu, ilerlemeyi ve alım takiplerini yönetir.
 * Bileşen yaşam döngüsünden bağımsız çalışır; ekran değişince yükleme kesilmez.
 */
export class YuklemeDeposu {
  private durum: YuklemeDepoDurumu;
  private readonly kalici: boolean;

  private dinleyiciler = new Set<() => void>();
  private olayDinleyicileri = new Set<(olay: YuklemeDepoOlayi) => void>();
  private sayac = 0;
  private isleniyor = false;
  private grupBekleyicileri = new Map<string, GrupBekleyici>();

  /** `kalici`: başarılı yükleme geçmişi cihazda saklanır (uygulama kökündeki depo). */
  constructor(secenekler: { kalici?: boolean } = {}) {
    this.kalici = Boolean(secenekler.kalici);
    this.durum = {
      partiler: [],
      takipler: {},
      gecmis: this.kalici ? gecmisiOku() : [],
    };
    if (this.kalici && typeof window !== 'undefined') {
      window.addEventListener(YUKLEME_GECMISI_SILINDI_OLAYI, () => {
        if (this.durum.gecmis.length > 0) this.guncelle({ ...this.durum, gecmis: [] });
      });
    }
  }

  gecmisiTemizle = (): void => {
    if (this.kalici) gecmisiYaz([]);
    if (this.durum.gecmis.length === 0) return;
    this.guncelle({ ...this.durum, gecmis: [] });
  };

  private gecmiseEkle(parti: YuklemePartisi, dosyalar: File[]) {
    if (dosyalar.length === 0) return;
    const simdi = Date.now();
    const yeni: BasariliYukleme[] = dosyalar.map((dosya, i) => ({
      id: `${simdi.toString(36)}-${(++this.sayac).toString(36)}-${i}`,
      ad: dosya.name,
      boyut: dosya.size,
      hedef: parti.hedef,
      projeId: parti.projeId,
      tarih: simdi,
    }));
    const gecmis = [...yeni, ...this.durum.gecmis].slice(0, EN_FAZLA_GECMIS);
    if (this.kalici) gecmisiYaz(gecmis);
    this.durum = { ...this.durum, gecmis };
  }

  durumuAl = (): YuklemeDepoDurumu => this.durum;

  aboneOl = (dinleyici: () => void): (() => void) => {
    this.dinleyiciler.add(dinleyici);
    return () => {
      this.dinleyiciler.delete(dinleyici);
    };
  };

  olayAboneOl = (dinleyici: (olay: YuklemeDepoOlayi) => void): (() => void) => {
    this.olayDinleyicileri.add(dinleyici);
    return () => {
      this.olayDinleyicileri.delete(dinleyici);
    };
  };

  private bildir() {
    for (const dinleyici of this.dinleyiciler) {
      dinleyici();
    }
  }

  private olayYay(olay: YuklemeDepoOlayi) {
    for (const dinleyici of this.olayDinleyicileri) {
      dinleyici(olay);
    }
  }

  private guncelle(yeni: YuklemeDepoDurumu) {
    this.durum = yeni;
    this.bildir();
  }

  yukle(
    dosyalar: File[],
    secenekler: YuklemeBaslatSecenekleri,
  ): Promise<AlimTakipKaydi[] | null> {
    const parcalar = dosyalariPartile(dosyalar, EN_FAZLA_YUKLEME_DOSYASI);
    if (parcalar.length === 0) {
      return Promise.resolve(null);
    }

    const grupId = `grup-${++this.sayac}`;
    const takipEt = secenekler.takipEt ?? true;
    const yeniPartiler: YuklemePartisi[] = parcalar.map((parca) => ({
      id: `parti-${++this.sayac}`,
      grupId,
      baglam: secenekler.baglam,
      projeId: secenekler.projeId,
      hedefYol: secenekler.hedefYol,
      hedef: secenekler.hedef ?? 'kutuphane',
      dosyalar: parca,
      dosyaAdlari: parca.map((d) => d.name),
      durum: 'sirada',
      yuklenen: 0,
      toplam: tahminiToplamBayt(parca),
      yuzde: 0,
      hata: null,
      tekrarDenebilir: false,
      takipEt,
    }));

    // Aynı bağlamdaki önceki tekrar denenemeyen hataları temizle
    const temizPartiler = this.durum.partiler.filter(
      (p) => !(p.baglam === secenekler.baglam && p.durum === 'hata' && !p.tekrarDenebilir),
    );

    this.guncelle({
      ...this.durum,
      partiler: [...temizPartiler, ...yeniPartiler],
    });

    const soz = new Promise<AlimTakipKaydi[] | null>((resolve) => {
      this.grupBekleyicileri.set(grupId, {
        takipler: [],
        basarisiz: false,
        coz: resolve,
      });
    });

    void this.kuyruguIsle();
    return soz;
  }

  tekrarDene(baglam?: string): void {
    let degisti = false;
    const guncelPartiler = this.durum.partiler.map((p) => {
      if (
        p.durum === 'hata' &&
        p.tekrarDenebilir &&
        (baglam === undefined || p.baglam === baglam)
      ) {
        degisti = true;
        return {
          ...p,
          durum: 'sirada' as const,
          hata: null,
          yuklenen: 0,
          yuzde: 0,
        };
      }
      return p;
    });

    if (!degisti) return;

    this.guncelle({
      ...this.durum,
      partiler: guncelPartiler,
    });
    void this.kuyruguIsle();
  }

  hatalariTemizle(baglam?: string): void {
    const hataliGruplar = new Set(
      this.durum.partiler
        .filter(
          (p) => p.durum === 'hata' && (baglam === undefined || p.baglam === baglam),
        )
        .map((p) => p.grupId),
    );

    if (hataliGruplar.size === 0) return;

    const kalanPartiler = this.durum.partiler.filter(
      (p) =>
        !(
          hataliGruplar.has(p.grupId) &&
          (p.durum === 'hata' || p.durum === 'sirada' || p.durum === 'tamamlandi')
        ),
    );

    this.guncelle({
      ...this.durum,
      partiler: kalanPartiler,
    });
  }

  alimGuncelle(alimId: number, yeniAlim: AlimGorunumu): void {
    let degisti = false;
    const yeniTakipler: Record<string, AlimTakipKaydi[]> = {};
    const etkilenenBaglamlar: string[] = [];

    for (const [baglam, liste] of Object.entries(this.durum.takipler)) {
      let listeDegisti = false;
      const guncelListe = liste.map((kayit) => {
        if (kayit.alimId !== alimId) return kayit;
        listeDegisti = true;
        return {
          ...kayit,
          alim: yeniAlim,
          zatenVardi: kayit.zatenVardi || Boolean(yeniAlim.mukerrer),
        };
      });
      yeniTakipler[baglam] = listeDegisti ? guncelListe : liste;
      if (listeDegisti) {
        degisti = true;
        etkilenenBaglamlar.push(baglam);
      }
    }

    if (degisti) {
      this.guncelle({
        ...this.durum,
        takipler: yeniTakipler,
      });
      for (const baglam of etkilenenBaglamlar) {
        this.olayYay({ tur: 'alimGuncellendi', baglam, alimId, alim: yeniAlim });
      }
    }
  }

  alimTamamlandiBildir(alim: AlimGorunumu): void {
    for (const [baglam, liste] of Object.entries(this.durum.takipler)) {
      if (liste.some((kayit) => kayit.alimId === alim.alim_id)) {
        this.olayYay({ tur: 'alimTamamlandi', baglam, alim });
      }
    }
  }

  takipCikar(baglam: string, alimId: number): void {
    const mevcut = this.durum.takipler[baglam];
    if (!mevcut) return;
    const guncel = mevcut.filter((kayit) => kayit.alimId !== alimId);
    if (guncel.length === mevcut.length) return;
    this.guncelle({
      ...this.durum,
      takipler: {
        ...this.durum.takipler,
        [baglam]: guncel,
      },
    });
  }

  takipleriTemizle(baglam: string): void {
    const mevcut = this.durum.takipler[baglam];
    if (!mevcut || mevcut.length === 0) return;
    const yeniTakipler = { ...this.durum.takipler };
    delete yeniTakipler[baglam];
    this.guncelle({
      ...this.durum,
      takipler: yeniTakipler,
    });
  }

  private sonrakiPartiyiBul(): YuklemePartisi | null {
    const hataliGruplar = new Set(
      this.durum.partiler.filter((p) => p.durum === 'hata').map((p) => p.grupId),
    );
    return (
      this.durum.partiler.find(
        (p) => p.durum === 'sirada' && !hataliGruplar.has(p.grupId),
      ) ?? null
    );
  }

  private async kuyruguIsle(): Promise<void> {
    if (this.isleniyor) return;
    this.isleniyor = true;

    try {
      while (true) {
        const parti = this.sonrakiPartiyiBul();
        if (!parti) break;

        this.partiyiGuncelle(parti.id, {
          durum: 'yukleniyor',
          hata: null,
        });

        try {
          let yeniTakipler: AlimTakipKaydi[] = [];
          if (parti.hedef === 'gelen') {
            await this.geleneYukle(parti);
          } else {
            const alimlar = await kaynakDosyalariYukle(parti.dosyalar, {
              projeId: parti.projeId || null,
              onIlerleme: (bilgi) => {
                this.partiyiGuncelle(parti.id, {
                  yuklenen: bilgi.yuklenen,
                  toplam: Math.max(bilgi.toplam, 1),
                  yuzde: bilgi.yuzde,
                });
              },
            });
            yeniTakipler = alimKayitlariniHazirla(alimlar, parti.dosyaAdlari);
            this.gecmiseEkle(parti, parti.dosyalar);
          }

          // Tamamlanan partinin File referanslarını serbest bırak
          const guncelPartiler = this.durum.partiler.map((p) =>
            p.id === parti.id
              ? {
                  ...p,
                  dosyalar: [],
                  durum: 'tamamlandi' as const,
                  yuklenen: p.toplam,
                  yuzde: 100,
                  hata: null,
                  tekrarDenebilir: false,
                }
              : p,
          );

          // Grubun tüm partileri tamamlandıysa temizle
          const gruptaKalanVar = guncelPartiler.some(
            (p) => p.grupId === parti.grupId && p.durum !== 'tamamlandi',
          );
          const sonPartiler = gruptaKalanVar
            ? guncelPartiler
            : guncelPartiler.filter((p) => p.grupId !== parti.grupId);

          const mevcutTakipler = this.durum.takipler[parti.baglam] ?? [];
          const yeniKimlikler = new Set(yeniTakipler.map((k) => k.alimId));
          const birlesikTakipler = [
            ...yeniTakipler,
            ...mevcutTakipler.filter((k) => !yeniKimlikler.has(k.alimId)),
          ];

          this.guncelle({
            ...this.durum,
            partiler: sonPartiler,
            takipler: parti.takipEt
              ? { ...this.durum.takipler, [parti.baglam]: birlesikTakipler }
              : this.durum.takipler,
          });

          this.olayYay({
            tur: 'yuklendi',
            baglam: parti.baglam,
            takipler: yeniTakipler,
          });

          const bekleyici = this.grupBekleyicileri.get(parti.grupId);
          if (bekleyici) {
            bekleyici.takipler.push(...yeniTakipler);
            if (!gruptaKalanVar) {
              this.grupBekleyicileri.delete(parti.grupId);
              bekleyici.coz(bekleyici.takipler);
            }
          }
        } catch (err) {
          const tekrarDenebilir = tekrarDenebilirHataMi(err);
          const mesaj =
            tekrarDenebilir && !(err instanceof ApiHatasi)
              ? 'Yükleme yarıda kaldı. Tekrar dene.'
              : yuklemeHataMesaji(err);

          // Gelen kutusuna tek tek gönderilenlerden ulaşmış olanlar partiden çıkarılmış olabilir.
          const guncelParti = this.durum.partiler.find((p) => p.id === parti.id) ?? parti;
          this.partiyiGuncelle(parti.id, {
            durum: 'hata',
            hata: mesaj,
            tekrarDenebilir,
            yuklenen: 0,
            yuzde: 0,
            dosyalar: tekrarDenebilir ? guncelParti.dosyalar : [],
          });

          const bekleyici = this.grupBekleyicileri.get(parti.grupId);
          if (bekleyici) {
            bekleyici.basarisiz = true;
            this.grupBekleyicileri.delete(parti.grupId);
            bekleyici.coz(null);
          }
        }
      }
    } finally {
      this.isleniyor = false;
    }
  }

  /** Gelen kutusu dosyaları tek tek gider; ulaşan her dosya geçmişe yazılır ve partiden çıkar. */
  private async geleneYukle(parti: YuklemePartisi): Promise<void> {
    const kalan = [...parti.dosyalar];
    const toplam = tahminiToplamBayt(kalan);
    let biten = 0;
    while (kalan.length > 0) {
      const dosya = kalan[0];
      await dosyaYakalaIlerlemeli(dosya, {
        projeId: parti.projeId || null,
        onIlerleme: (bilgi) => {
          const yuklenen = biten + Math.round((bilgi.yuzde / 100) * Math.max(dosya.size, 1));
          this.partiyiGuncelle(parti.id, {
            yuklenen,
            toplam,
            yuzde: Math.min(100, Math.round((yuklenen / toplam) * 100)),
          });
        },
      });
      biten += Math.max(dosya.size, 1);
      kalan.shift();
      this.gecmiseEkle(parti, [dosya]);
      this.partiyiGuncelle(parti.id, {
        dosyalar: [...kalan],
        dosyaAdlari: kalan.length > 0 ? kalan.map((d) => d.name) : parti.dosyaAdlari,
        yuklenen: biten,
        toplam,
        yuzde: Math.min(100, Math.round((biten / toplam) * 100)),
      });
    }
  }

  private partiyiGuncelle(partiId: string, degisiklik: Partial<YuklemePartisi>) {
    let bulundu = false;
    const partiler = this.durum.partiler.map((p) => {
      if (p.id !== partiId) return p;
      bulundu = true;
      return { ...p, ...degisiklik };
    });
    if (!bulundu) return;
    this.guncelle({
      ...this.durum,
      partiler,
    });
  }
}

export function baglamYuklemeOzetiHesapla(
  durum: YuklemeDepoDurumu,
  baglam: string,
): BaglamYuklemeOzeti {
  const baglamPartileri = durum.partiler.filter((p) => p.baglam === baglam);
  const hataliGruplar = new Set(
    baglamPartileri.filter((p) => p.durum === 'hata').map((p) => p.grupId),
  );
  const aktifPartiler = baglamPartileri.filter(
    (p) =>
      p.durum === 'yukleniyor' ||
      (p.durum === 'sirada' && !hataliGruplar.has(p.grupId)),
  );
  const aktifGruplar = new Set(aktifPartiler.map((p) => p.grupId));

  let ilerleme: YuklemeIlerlemeBilgisi | null = null;
  if (aktifPartiler.length > 0) {
    const grupPartileri = baglamPartileri.filter((p) => aktifGruplar.has(p.grupId));
    const yuklenen = grupPartileri.reduce(
      (acc, p) => acc + (p.durum === 'tamamlandi' ? p.toplam : p.yuklenen),
      0,
    );
    const toplam = grupPartileri.reduce((acc, p) => acc + p.toplam, 0);
    const yuzde =
      toplam > 0 ? Math.min(100, Math.round((yuklenen / toplam) * 100)) : 0;
    ilerleme = { yuklenen, toplam, yuzde };
  }

  const aktifDosyaAdlari = aktifPartiler.flatMap((p) => p.dosyaAdlari);
  const hataliPartiler = baglamPartileri.filter((p) => p.durum === 'hata');
  const sonHata = hataliPartiler[hataliPartiler.length - 1] ?? null;

  return {
    yukleniyor: aktifPartiler.length > 0,
    ilerleme,
    aktifDosyaSayisi: aktifDosyaAdlari.length,
    aktifDosyaAdlari,
    hata: sonHata?.hata ?? null,
    tekrarDenebilir: hataliPartiler.some((p) => p.tekrarDenebilir),
    takipler: durum.takipler[baglam] ?? [],
  };
}

export function genelYuklemeOzetiHesapla(
  durum: YuklemeDepoDurumu,
): GenelYuklemeOzeti {
  const hataliGruplar = new Set(
    durum.partiler.filter((p) => p.durum === 'hata').map((p) => p.grupId),
  );
  const aktifPartiler = durum.partiler.filter(
    (p) =>
      p.durum === 'yukleniyor' ||
      (p.durum === 'sirada' && !hataliGruplar.has(p.grupId)),
  );
  const aktifGruplar = new Set(aktifPartiler.map((p) => p.grupId));

  const aktifDosyaSayisi = aktifPartiler.reduce(
    (acc, p) => acc + p.dosyaAdlari.length,
    0,
  );

  let yuzde = 0;
  if (aktifPartiler.length > 0) {
    const grupPartileri = durum.partiler.filter((p) => aktifGruplar.has(p.grupId));
    const yuklenen = grupPartileri.reduce(
      (acc, p) => acc + (p.durum === 'tamamlandi' ? p.toplam : p.yuklenen),
      0,
    );
    const toplam = grupPartileri.reduce((acc, p) => acc + p.toplam, 0);
    yuzde = toplam > 0 ? Math.min(100, Math.round((yuklenen / toplam) * 100)) : 0;
  }

  const suAnYuklenen =
    aktifPartiler.find((p) => p.durum === 'yukleniyor') ?? aktifPartiler[0] ?? null;

  const hataliPartiler = durum.partiler.filter((p) => p.durum === 'hata');
  const tekrarDenebilirHatali = hataliPartiler.filter((p) => p.tekrarDenebilir);
  const ilkHatali = tekrarDenebilirHatali[0] ?? null;

  const hataliDosyaSayisi = tekrarDenebilirHatali.reduce((acc, p) => {
    const bekleyenKardesler = durum.partiler.filter(
      (k) => k.grupId === p.grupId && k.durum === 'sirada',
    );
    const kardesDosya = bekleyenKardesler.reduce(
      (t, k) => t + k.dosyaAdlari.length,
      0,
    );
    return acc + p.dosyaAdlari.length + kardesDosya;
  }, 0);

  return {
    aktifDosyaSayisi,
    yuzde,
    hedefYol: suAnYuklenen?.hedefYol ?? null,
    hataliDosyaSayisi,
    hataliHedefYol: ilkHatali?.hedefYol ?? null,
    hataliBaglam: ilkHatali?.baglam ?? null,
    hataMesaji: ilkHatali?.hata ?? null,
    tekrarDenebilir: tekrarDenebilirHatali.length > 0,
  };
}

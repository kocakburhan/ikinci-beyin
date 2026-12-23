import type { MaskotHali } from '../../bilesenler';
import type {
  BeyinDurumu,
  DegisiklikDosyasi,
  DegisiklikDurumu,
  DegisiklikKartiVerisi,
  Harness,
  KotaBilgisi,
  Mesaj,
  ModelListesi,
  Sohbet,
  SohbetGorseli,
} from '../../api';

export function sohbetKimliginiCoz(hamId: string | undefined): number | null {
  if (!hamId || !/^\d+$/.test(hamId)) return null;
  const sayi = Number(hamId);
  if (!Number.isSafeInteger(sayi) || sayi < 1) return null;
  return sayi;
}

export function kotaYuzdesi(kota: KotaBilgisi | null | undefined): number | null {
  if (!kota) return null;
  const degerler: number[] = [];
  if (kota.bes_saatlik && typeof kota.bes_saatlik.kalan_yuzde === 'number') {
    degerler.push(kota.bes_saatlik.kalan_yuzde);
  }
  if (kota.haftalik && typeof kota.haftalik.kalan_yuzde === 'number') {
    degerler.push(kota.haftalik.kalan_yuzde);
  }
  if (degerler.length === 0) return null;
  return Math.max(0, Math.min(100, Math.round(Math.min(...degerler))));
}

function gecerliDurumMu(deger: unknown): deger is DegisiklikDurumu {
  return deger === 'bekliyor' || deger === 'onaylandi' || deger === 'geri_alindi';
}

function gecerliDosyaMi(deger: unknown): deger is DegisiklikDosyasi {
  if (!deger || typeof deger !== 'object') return false;
  const d = deger as Record<string, unknown>;
  return (
    typeof d.yol === 'string' &&
    (typeof d.ekleme === 'number' || d.ekleme === null) &&
    (typeof d.silme === 'number' || d.silme === null) &&
    typeof d.yeni === 'boolean' &&
    typeof d.yeni_sayfa === 'boolean'
  );
}

export function mesajDegisiklikKarti(
  ekVeriler: Record<string, unknown> | null | undefined,
): DegisiklikKartiVerisi | null {
  if (!ekVeriler || typeof ekVeriler !== 'object') return null;
  const ham = ekVeriler.degisiklik;
  if (!ham || typeof ham !== 'object') return null;
  const k = ham as Record<string, unknown>;
  if (
    typeof k.commit !== 'string' ||
    !Array.isArray(k.dosyalar) ||
    !k.dosyalar.every(gecerliDosyaMi) ||
    typeof k.diff !== 'string' ||
    !gecerliDurumMu(k.durum)
  ) {
    return null;
  }
  return {
    commit: k.commit,
    dosyalar: k.dosyalar,
    diff: k.diff,
    durum: k.durum,
  };
}

export function mesajHataMetni(
  ekVeriler: Record<string, unknown> | null | undefined,
): string | null {
  if (!ekVeriler || typeof ekVeriler !== 'object') return null;
  return typeof ekVeriler.hata === 'string' && ekVeriler.hata.trim()
    ? ekVeriler.hata
    : null;
}

export const EN_FAZLA_ADIM = 50;

export function adimEkle(
  mevcut: string[],
  yeniAdim: string | null | undefined,
): string[] {
  const temiz = yeniAdim?.trim();
  if (!temiz || mevcut.length >= EN_FAZLA_ADIM) return mevcut;
  if (mevcut[mevcut.length - 1] === temiz) return mevcut;
  return [...mevcut, temiz];
}

export function adimlariTemizle(ham: unknown): string[] {
  if (!Array.isArray(ham)) return [];
  let sonuc: string[] = [];
  for (const oge of ham) {
    if (typeof oge === 'string') {
      sonuc = adimEkle(sonuc, oge);
    }
  }
  return sonuc;
}

export function mesajCalismaAdimlari(
  ekVeriler: Record<string, unknown> | null | undefined,
): string[] {
  if (!ekVeriler || typeof ekVeriler !== 'object') return [];
  return adimlariTemizle(ekVeriler.adimlar);
}

const BOLUM_ETIKETLERI: Record<string, string> = {
  wiki: 'Ansiklopedi',
  dersler: 'Ders',
  arastirmalar: 'Araştırma',
  yazim: 'Yazım',
  icerik: 'İçerik',
  projeler: 'Proje',
  kaynaklar: 'Kaynak',
  takvim: 'Takvim',
  profil: 'Profil',
  gunluk: 'Günlük',
  site: 'Site',
  'gelen-kutusu': 'Gelen',
};

/** Başlığı olmayan bilinen dosyaların Türkçe adları. */
const BILINEN_DOSYALAR: Record<string, string> = {
  'takvim/gorevler.md': 'Görevler',
  'takvim/etkinlikler.md': 'Etkinlikler',
  'takvim/hedefler.md': 'Hedefler',
  'profil/ben.md': 'Hakkımda',
  'profil/calisma-tarzi.md': 'Çalışma tarzım',
  'profil/kurallar.md': 'Kalıcı kurallarım',
  'profil/geri-bildirim.md': 'Geri bildirimlerim',
  'profil/zayif-konular.md': 'Zayıf konular',
};

export function dosyaAdiniBicimle(
  yol: string,
  baslik?: string | null,
): { ad: string; bolum: string | null } {
  const parcalar = yol.split('/').filter(Boolean);
  const dosya = parcalar[parcalar.length - 1] ?? yol;
  const uzantisiz = dosya.replace(/\.md$/i, '').replace(/^\d+-/, '');
  const temiz =
    uzantisiz === '_alan'
      ? 'Proje kartı'
      : uzantisiz.replace(/[-_]+/g, ' ').trim() || dosya;
  const bilinen = BILINEN_DOSYALAR[parcalar.join('/').toLocaleLowerCase('tr-TR')];
  const kaynak = baslik?.trim() || bilinen || temiz;
  const ad = kaynak.charAt(0).toLocaleUpperCase('tr-TR') + kaynak.slice(1);
  const kok = parcalar[0]?.toLocaleLowerCase('tr-TR') ?? '';
  const bolum = BOLUM_ETIKETLERI[kok] ?? null;
  return { ad, bolum };
}

export function mesajlariBirlestir(mevcut: Mesaj[], gelen: Mesaj[]): Mesaj[] {
  const harita = new Map<number, Mesaj>();
  for (const m of mevcut) {
    harita.set(m.id, m);
  }
  for (const m of gelen) {
    harita.set(m.id, m);
  }
  return Array.from(harita.values()).sort((a, b) => a.id - b.id);
}

/**
 * Ajan turu sürerken maskotun hâli: sırada bekliyorsa uyukluyor, arayıp okuyorsa okuyor,
 * henüz yazmaya başlamadıysa düşünüyor, yanıtı yazarken sakin duruyor.
 */
export function turMaskotHali(tur: {
  durum: 'sirada' | 'suruyor';
  metin: string;
  aracAdimi: string | null;
}): MaskotHali {
  if (tur.durum === 'sirada') return 'uyuyor';
  const adim = tur.aracAdimi ?? '';
  if (/^Yardımcı/i.test(adim)) return 'yardimci';
  if (/İnternette/i.test(adim)) return 'internette';
  if (/^Yazıyor|güncelliyor/i.test(adim)) return 'yaziyor';
  if (/arıyor|bakıyor|inceliyor/i.test(adim)) return 'arastiriyor';
  if (!tur.metin.trim()) return 'dusunceli';
  return 'yaziyor';
}

function ilkHarfiBuyut(metin: string): string {
  if (!metin) return metin;
  return metin.charAt(0).toLocaleUpperCase('tr-TR') + metin.slice(1);
}

/**
 * Unix saniyesini Türkçe yenilenme zamanına çevirir:
 * Bugün ise "bugün 14:30", değilse "12 Aralık Cuma 14:30".
 */
export function yenilenmeZamaniniBicimle(unixSaniye: number, simdi: Date = new Date()): string {
  const tarih = new Date(unixSaniye * 1000);
  const saat = new Intl.DateTimeFormat('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(tarih);

  const ayniGun =
    tarih.getFullYear() === simdi.getFullYear() &&
    tarih.getMonth() === simdi.getMonth() &&
    tarih.getDate() === simdi.getDate();

  if (ayniGun) {
    return `bugün ${saat}`;
  }

  const gun = tarih.getDate();
  const ay = ilkHarfiBuyut(
    new Intl.DateTimeFormat('tr-TR', { month: 'long' }).format(tarih),
  );
  const haftaninGunu = ilkHarfiBuyut(
    new Intl.DateTimeFormat('tr-TR', { weekday: 'long' }).format(tarih),
  );
  return `${gun} ${ay} ${haftaninGunu} ${saat}`;
}

export function besSaatlikKotaYuzdesi(kota: KotaBilgisi | null | undefined): number | null {
  if (!kota) return null;
  const pencere = kota.bes_saatlik ?? kota.haftalik;
  if (!pencere || typeof pencere.kalan_yuzde !== 'number') return null;
  return Math.max(0, Math.min(100, Math.round(pencere.kalan_yuzde)));
}

export type SeciciBaglanti = 'codex' | 'opencode';

export function sohbetBaglantisi(harness: Harness | null | undefined): SeciciBaglanti {
  return harness === 'opencode' ? 'opencode' : 'codex';
}

export function baglantiKotasi(
  durum: BeyinDurumu | null | undefined,
  harness: SeciciBaglanti,
): KotaBilgisi | null {
  if (!durum) return null;
  if (harness === 'opencode') {
    return durum.yedek?.kota ?? null;
  }
  return durum.kota ?? null;
}

function saatBulunmaEki(tarih: Date): string {
  const dakika = tarih.getMinutes();
  const sayi = dakika === 0 ? tarih.getHours() : dakika;
  const birler = sayi % 10;
  if (birler !== 0) {
    if (birler === 3 || birler === 4 || birler === 5) return "'te";
    if (birler === 6 || birler === 9) return "'da";
    return "'de";
  }
  if (sayi === 40) return "'ta";
  if (sayi === 20 || sayi === 50) return "'de";
  return "'da";
}

export function kotaDolduMetni(
  harness: SeciciBaglanti,
  yenilenme: number | null,
  simdi: Date = new Date(),
): string {
  const baglantiAdi = harness === 'opencode' ? 'OpenCode' : 'ChatGPT';
  if (yenilenme === null) {
    return `${baglantiAdi} kotası doldu.`;
  }
  const zaman = ilkHarfiBuyut(yenilenmeZamaniniBicimle(yenilenme, simdi));
  const ek = saatBulunmaEki(new Date(yenilenme * 1000));
  return `${baglantiAdi} kotası doldu. ${zaman}${ek} yenilenecek.`;
}

export function uyumluEffortSec(
  yeniModel: { effortlar: string[] },
  mevcutEffort: string | null,
  varsayilanEffort: string | null,
): string | null {
  if (yeniModel.effortlar.length === 0) {
    return null;
  }
  if (mevcutEffort && yeniModel.effortlar.includes(mevcutEffort)) {
    return mevcutEffort;
  }
  if (varsayilanEffort && yeniModel.effortlar.includes(varsayilanEffort)) {
    return varsayilanEffort;
  }
  // En düşük düzey yerine orta düzey tercih edilir.
  const orta = ['medium', 'high'].find((effort) => yeniModel.effortlar.includes(effort));
  return orta ?? yeniModel.effortlar[0] ?? null;
}

export function etkinModelBilgisi(
  sohbet: Pick<Sohbet, 'harness' | 'model' | 'effort'>,
  modelListesi: ModelListesi | null,
): {
  harness: SeciciBaglanti;
  modelId: string | null;
  modelAdi: string | null;
  effort: string | null;
  effortlar: string[];
} {
  const harness = sohbetBaglantisi(sohbet.harness);
  if (harness === 'opencode') {
    const oc = modelListesi?.opencode ?? null;
    const modelId = sohbet.model ?? oc?.varsayilan.model ?? null;
    const seciliModel = oc?.modeller.find((m) => m.id === modelId) ?? null;
    const modelAdi = seciliModel?.ad ?? modelId;
    const effortlar = seciliModel?.effortlar ?? [];
    const effort =
      seciliModel && effortlar.length === 0
        ? null
        : (sohbet.effort ?? oc?.varsayilan.effort ?? effortlar[0] ?? null);
    return { harness, modelId, modelAdi, effort, effortlar };
  }

  const modelId = sohbet.model ?? modelListesi?.varsayilan.model ?? null;
  const seciliModel = modelListesi?.modeller.find((m) => m.id === modelId) ?? null;
  const modelAdi = seciliModel?.ad ?? modelId;
  const effortlar = seciliModel?.effortlar ?? [];
  const effort =
    seciliModel && effortlar.length === 0
      ? null
      : (sohbet.effort ?? modelListesi?.varsayilan.effort ?? effortlar[0] ?? null);
  return { harness, modelId, modelAdi, effort, effortlar };
}

export interface MesajEki {
  baslik: string;
  citekey: string | null;
}

const EK_SATIR_DESENI = /^Ek:\s+(.+?)(?:\s+\(kaynak:\s+([a-zA-Z0-9._-]+)\))?\s*$/;

/**
 * Gönderilecek mesaj metnine ek satırlarını ekler:
 * `Ek: <başlık> (kaynak: <citekey>)` veya kaynak kaydı henüz oluşmadıysa `Ek: <başlık>`.
 */
export function mesajaEkleriBirlestir(metin: string, ekler: readonly MesajEki[]): string {
  const temizMetin = metin.trim();
  const satirlar = ekler
    .map((ek) => {
      const ad = ek.baslik.replace(/\s+/g, ' ').trim();
      if (!ad) return null;
      return ek.citekey ? `Ek: ${ad} (kaynak: ${ek.citekey})` : `Ek: ${ad}`;
    })
    .filter((satir): satir is string => satir !== null);

  if (satirlar.length === 0) return temizMetin;
  if (!temizMetin) return satirlar.join('\n');
  return `${temizMetin}\n\n${satirlar.join('\n')}`;
}

/**
 * Kullanıcı mesajının sonundaki `Ek: <başlık> (kaynak: <citekey>)` satırlarını metinden ayırır.
 */
export function mesajEkleriniAyir(icerik: string): {
  metin: string;
  ekler: MesajEki[];
} {
  const satirlar = icerik.split('\n');
  const ekler: MesajEki[] = [];
  let sonMetinIndeksi = satirlar.length - 1;

  while (sonMetinIndeksi >= 0 && satirlar[sonMetinIndeksi].trim() === '') {
    sonMetinIndeksi -= 1;
  }

  while (sonMetinIndeksi >= 0) {
    const eslesme = EK_SATIR_DESENI.exec(satirlar[sonMetinIndeksi]);
    if (!eslesme) break;
    ekler.unshift({
      baslik: eslesme[1].trim(),
      citekey: eslesme[2] ?? null,
    });
    sonMetinIndeksi -= 1;
  }

  if (ekler.length === 0) {
    return { metin: icerik, ekler: [] };
  }

  while (sonMetinIndeksi >= 0 && satirlar[sonMetinIndeksi].trim() === '') {
    sonMetinIndeksi -= 1;
  }

  const metin = sonMetinIndeksi >= 0 ? satirlar.slice(0, sonMetinIndeksi + 1).join('\n') : '';
  return { metin, ekler };
}

/**
 * Mesaj listesindeki ilgili görselin sunucudan dönen güncel durumunu (kütüphane kararı dahil) işler.
 */
export function mesajdaGorselGuncelle(
  mesajlar: Mesaj[],
  guncelGorsel: SohbetGorseli,
): Mesaj[] {
  return mesajlar.map((mesaj) => {
    if (!mesaj.gorseller || mesaj.gorseller.length === 0) return mesaj;
    const varMi = mesaj.gorseller.some((g) => g.id === guncelGorsel.id);
    if (!varMi) return mesaj;
    return {
      ...mesaj,
      gorseller: mesaj.gorseller.map((g) =>
        g.id === guncelGorsel.id ? guncelGorsel : g,
      ),
    };
  });
}

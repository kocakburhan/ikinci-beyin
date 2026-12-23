import type {
  AlimGorunumu,
  KaynakDili,
  KaynakGorunumu,
  KaynakKunye,
  KaynakTuru,
} from '../../api/kaynaklar';
import type { CipTonu } from '../../bilesenler';

export const KAYNAK_TURU_ETIKETLERI: Record<KaynakTuru, string> = {
  kitap: 'Kitap',
  makale: 'Makale',
  bolum: 'Bölüm',
  tez: 'Tez',
  slayt: 'Slayt',
  'ders-notu': 'Ders notu',
  web: 'Web',
  video: 'Video',
  ses: 'Ses',
  gorsel: 'Görsel',
};

export const KAYNAK_TURU_KISA_ROZET: Record<KaynakTuru, string> = {
  kitap: 'KİTAP',
  makale: 'MAKALE',
  bolum: 'BÖLÜM',
  tez: 'TEZ',
  slayt: 'SLAYT',
  'ders-notu': 'NOT',
  web: 'WEB',
  video: 'VİDEO',
  ses: 'SES',
  gorsel: 'FOTO',
};

export const KAYNAK_TURU_CIP_TONU: Record<KaynakTuru, CipTonu> = {
  kitap: 'pembe',
  makale: 'seftali',
  bolum: 'seftali',
  tez: 'pembe',
  slayt: 'pembe',
  'ders-notu': 'yesil',
  web: 'sade',
  video: 'sade',
  ses: 'sade',
  gorsel: 'seftali',
};

export const KAYNAK_TURU_KAPAK_SINIFI: Record<KaynakTuru, string> = {
  kitap: 'bg-toz-pembe text-toz-pembe-metin',
  makale: 'bg-seftali text-seftali-metin',
  bolum: 'bg-seftali text-seftali-metin',
  tez: 'bg-toz-pembe text-toz-pembe-metin',
  slayt: 'bg-toz-pembe text-toz-pembe-metin',
  'ders-notu': 'bg-[var(--renk-yesil-kart-zemin)] text-yesil-metin',
  web: 'bg-zemin text-ikincil border border-cizgi',
  video: 'bg-zemin text-ikincil border border-cizgi',
  ses: 'bg-zemin text-ikincil border border-cizgi',
  gorsel: 'bg-seftali text-seftali-metin',
};

export const KAYNAK_DILI_ETIKETLERI: Record<KaynakDili, string> = {
  tr: 'Türkçe',
  en: 'İngilizce',
};

export const DESTEKLENEN_UZANTILAR = [
  '.pdf',
  '.pptx',
  '.docx',
  '.epub',
  '.html',
  '.htm',
  '.png',
  '.jpg',
  '.jpeg',
  '.tif',
  '.tiff',
  '.webp',
] as const;

export const DOSYA_SECICI_KABUL =
  '.pdf,.pptx,.docx,.epub,.html,.htm,.png,.jpg,.jpeg,.tif,.tiff,.webp,application/pdf,image/*';

/**
 * Desteklenen dosya uzantısı ön kontrolü.
 */
export function desteklenenDosyaMu(dosya: File): boolean {
  const ad = dosya.name.toLowerCase();
  return DESTEKLENEN_UZANTILAR.some((uzanti) => ad.endsWith(uzanti));
}

/**
 * Backend metinlerinde olası teknik ifadeleri kullanıcı dostu Türkçeye çevirir.
 */
export function teknikTerimleriSadelestir(metin: string): string {
  return metin
    .replace(/\bocr\b/gi, 'taranmış sayfalar okunuyor')
    .replace(/\bfts\b/gi, 'arama dizini')
    .replace(/\bjson\b/gi, 'veri')
    .replace(/\bsha256\b/gi, 'dosya özeti')
    .replace(/\bcitekey\b/gi, 'kaynak kaydı');
}

/** Ajanın kaynağı işlemeyi bitirdiği durumlar (şema: tamamlandi | kismi). */
export function islemeBittiMi(isleme: string | null | undefined): boolean {
  return isleme === 'tamamlandi' || isleme === 'kismi';
}

export interface KaynakDurumOzeti {
  etiket: string;
  ton: CipTonu;
  yuzde?: number;
  aciklama?: string;
}

/**
 * Kaynağın işleme ve hazırlık durumunu sade Türkçe etikete çevirir.
 */
export function kaynakDurumOzeti(kaynak: KaynakGorunumu): KaynakDurumOzeti {
  if (kaynak.is?.durum === 'hata') {
    return {
      etiket: 'İşlem başarısız',
      ton: 'hata',
      aciklama: kaynak.is.hata_mesaji
        ? teknikTerimleriSadelestir(kaynak.is.hata_mesaji)
        : 'Kaynak işlenirken bir sorun oluştu.',
    };
  }

  const hazirlaniyorMu =
    kaynak.durum !== 'hazir' ||
    kaynak.isleme === 'ozet' ||
    (kaynak.is !== null &&
      (kaynak.is.durum === 'calisiyor' || kaynak.is.durum === 'bekliyor') &&
      !islemeBittiMi(kaynak.isleme));

  if (hazirlaniyorMu) {
    const hamYuzde = kaynak.is?.ilerleme ?? 0;
    const yuzde = Number.isFinite(hamYuzde) ? Math.max(0, Math.min(100, Math.round(hamYuzde))) : 0;
    const aciklama = kaynak.is?.ilerleme_metni
      ? teknikTerimleriSadelestir(kaynak.is.ilerleme_metni)
      : undefined;
    return {
      etiket: yuzde > 0 ? `Hazırlanıyor · %${yuzde}` : 'Hazırlanıyor',
      ton: 'seftali',
      yuzde,
      aciklama,
    };
  }

  if (kaynak.isleme === 'tamamlandi') {
    return {
      etiket: "Ansiklopediye işlendi",
      ton: 'yesil',
    };
  }

  if (kaynak.isleme === 'kismi') {
    return {
      etiket: 'Kısmen işlendi',
      ton: 'yesil',
    };
  }

  const dosyaYok = !kaynak.kunye.dosya?.trim() && !kaynak.kunye.url?.trim();
  if (dosyaYok && kaynak.isleme === null) {
    return {
      etiket: 'Atıf için eklendi',
      ton: 'sade',
    };
  }

  return {
    etiket: 'Okundu',
    ton: 'yesil',
  };
}

export interface AlimDurumOzeti {
  metin: string;
  yuzde: number;
  bitti: boolean;
  hatali: boolean;
}

const ALIM_ASAMA_METINLERI: Record<string, { metin: string; varsayilanYuzde: number }> = {
  donustur: { metin: 'Sayfalar okunuyor', varsayilanYuzde: 25 },
  kunye: { metin: 'Künye bilgileri aranıyor', varsayilanYuzde: 60 },
  kaydet: { metin: 'Kütüphaneye kaydediliyor', varsayilanYuzde: 80 },
  indeksle: { metin: 'Arama için hazırlanıyor', varsayilanYuzde: 92 },
  hazir: { metin: 'Kütüphaneye eklendi', varsayilanYuzde: 100 },
  hata: { metin: 'Kaynak işlenemedi.', varsayilanYuzde: 100 },
};

export function alimDurumOzeti(alim: AlimGorunumu): AlimDurumOzeti {
  if (alim.durum === 'hata' || alim.is?.durum === 'hata') {
    const hataMetni =
      alim.hata || alim.is?.hata_mesaji || 'Kaynak işlenirken bir sorun oluştu.';
    return {
      metin: teknikTerimleriSadelestir(hataMetni),
      yuzde: 100,
      bitti: true,
      hatali: true,
    };
  }

  if (alim.durum === 'hazir') {
    return {
      metin: 'Kütüphaneye eklendi',
      yuzde: 100,
      bitti: true,
      hatali: false,
    };
  }

  const asama = ALIM_ASAMA_METINLERI[alim.durum] ?? {
    metin: 'Hazırlanıyor',
    varsayilanYuzde: 20,
  };
  const isYuzdesi = alim.is?.ilerleme ?? 0;
  const yuzde =
    Number.isFinite(isYuzdesi) && isYuzdesi > 0
      ? Math.min(99, Math.round(isYuzdesi))
      : asama.varsayilanYuzde;
  const metin = alim.is?.ilerleme_metni
    ? teknikTerimleriSadelestir(alim.is.ilerleme_metni)
    : asama.metin;

  return {
    metin,
    yuzde,
    bitti: false,
    hatali: false,
  };
}

export interface AlintiParcasi {
  metin: string;
  vurgulu: boolean;
}

function htmlVarliklariniCoz(metin: string): string {
  return metin
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&#x2F;/g, '/')
    .replace(/&amp;/g, '&');
}

/**
 * Backend'in `<mark>...</mark>` ile işaretlediği arama alıntısını HTML enjekte etmeden
 * güvenli metin parçalarına ayırır.
 */
export function guvenliAlintiParcala(alinti: string): AlintiParcasi[] {
  if (!alinti) return [];
  const parcalar: AlintiParcasi[] = [];
  const desen = /<mark>([\s\S]*?)<\/mark>/gi;
  let sonIndeks = 0;
  let eslesme = desen.exec(alinti);

  while (eslesme !== null) {
    if (eslesme.index > sonIndeks) {
      parcalar.push({
        metin: htmlVarliklariniCoz(alinti.slice(sonIndeks, eslesme.index)),
        vurgulu: false,
      });
    }
    if (eslesme[1]) {
      parcalar.push({
        metin: htmlVarliklariniCoz(eslesme[1]),
        vurgulu: true,
      });
    }
    sonIndeks = eslesme.index + eslesme[0].length;
    eslesme = desen.exec(alinti);
  }

  if (sonIndeks < alinti.length) {
    parcalar.push({
      metin: htmlVarliklariniCoz(alinti.slice(sonIndeks)),
      vurgulu: false,
    });
  }

  return parcalar;
}

export function yazarlarMetni(yazarlar?: string[]): string {
  if (!yazarlar || yazarlar.length === 0) return '';
  return yazarlar.join(', ');
}

export function cslMetinAlani(
  csl: Record<string, unknown> | undefined,
  anahtar: string,
): string {
  if (!csl) return '';
  const deger = csl[anahtar];
  return typeof deger === 'string' ? deger.trim() : '';
}

/**
 * Ayrıntı paneli için okunaklı bibliyografik özet satırı oluşturur.
 */
export function kunyeOzetiOlustur(kunye: KaynakKunye): string {
  const bolumler: string[] = [];
  const yazarlar = yazarlarMetni(kunye.yazarlar);
  if (yazarlar) bolumler.push(`${yazarlar}.`);
  if (kunye.baslik) bolumler.push(`${kunye.baslik}.`);

  const yayinYeri = cslMetinAlani(kunye.csl, 'publisher-place');
  const yayinevi = cslMetinAlani(kunye.csl, 'publisher');
  const dergi = cslMetinAlani(kunye.csl, 'container-title');

  if (dergi) {
    bolumler.push(`${dergi}.`);
  }
  const yayinParcasi = [yayinYeri, yayinevi].filter(Boolean).join(': ');
  if (yayinParcasi && kunye.yil) {
    bolumler.push(`${yayinParcasi}, ${kunye.yil}.`);
  } else if (yayinParcasi) {
    bolumler.push(`${yayinParcasi}.`);
  } else if (kunye.yil) {
    bolumler.push(`${kunye.yil}.`);
  }

  return bolumler.join(' ');
}

/**
 * "Kısmen işlendi" bir kaynağın nedenini ve kalanların nasıl işletileceğini sade dille anlatır.
 * Beyin `kismi_nedeni` yazdıysa onu, yazmadıysa işlenen bölümlerden bir açıklama kullanır.
 */
export function kismiIslemeAciklamasi(kunye: {
  baslik?: string;
  isleme?: string | null;
  islenen_bolumler?: unknown;
  kismi_nedeni?: unknown;
}): { neden: string; oneri: string } | null {
  if (kunye.isleme !== 'kismi') return null;
  const bolumler = Array.isArray(kunye.islenen_bolumler)
    ? kunye.islenen_bolumler.filter((b): b is string | number => typeof b === 'string' || typeof b === 'number')
        .map((b) => String(b).trim()).filter(Boolean)
    : [];
  const nedenMetni = typeof kunye.kismi_nedeni === 'string' ? kunye.kismi_nedeni.trim() : '';
  let neden: string;
  if (nedenMetni) {
    neden = nedenMetni;
  } else if (bolumler.length > 0) {
    neden = `Kaynak uzun olduğu için beyin her şeyi bir kerede okumadı; çalışmana en uygun bölümleri seçip işledi. İşlenen kısım: ${bolumler.join(', ')}.`;
  } else {
    neden = 'Kaynak uzun olduğu için beyin her şeyi bir kerede okumadı; yalnızca bir kısmını özetleyip ansiklopediye aktardı.';
  }
  const ad = kunye.baslik?.trim() ? kunye.baslik.trim() : 'Bu';
  const oneri = `Kaynağın tam metni yine de aranabilir ve okunabilir. Kalan bölümleri de işletmek için sohbette “${ad} kaynağının kalan bölümlerini de işle” yazabilirsin.`;
  return { neden, oneri };
}

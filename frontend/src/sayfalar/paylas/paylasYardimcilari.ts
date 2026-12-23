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

const MIME_UZANTI_HARITASI: Record<string, string> = {
  'application/pdf': '.pdf',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/epub+zip': '.epub',
  'text/html': '.html',
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/tiff': '.tiff',
  'image/webp': '.webp',
};

function temelMimeTuru(tur: string): string {
  return tur.split(';')[0]?.trim().toLowerCase() ?? '';
}

export function desteklenenUzantiMi(dosyaAdi: string): boolean {
  const kucuk = dosyaAdi.trim().toLowerCase();
  return DESTEKLENEN_UZANTILAR.some((uzanti) => kucuk.endsWith(uzanti));
}

/**
 * Bazı Android uygulamaları paylaşılan dosyalara uzantısız ad verir (örn. "image").
 * Desteklenen bir MIME türü varsa uygun uzantıyı ekler.
 */
export function dosyaAdiniDuzenle(ad: string, tur: string): string {
  const temizAd = ad.trim() || 'dosya';
  if (desteklenenUzantiMi(temizAd)) {
    return temizAd;
  }
  const uzanti = MIME_UZANTI_HARITASI[temelMimeTuru(tur)];
  if (!uzanti) {
    return temizAd;
  }
  const sonNokta = temizAd.lastIndexOf('.');
  if (sonNokta > 0 && sonNokta < temizAd.length - 1) {
    return temizAd;
  }
  return `${temizAd}${uzanti}`;
}

export function desteklenenPaylasimDosyasiMi(dosya: Pick<File, 'name' | 'type'>): boolean {
  return desteklenenUzantiMi(dosya.name);
}

function gecerliWebAdresiMi(aday: string): string | null {
  const temiz = aday.trim().replace(/[.,;:!?)>\]]+$/, '');
  if (!temiz) return null;
  try {
    const adres = new URL(temiz);
    if (adres.protocol === 'http:' || adres.protocol === 'https:') {
      return adres.href;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Paylaşım parametrelerinden geçerli bir web bağlantısı çıkarır.
 * Bazı uygulamalar bağlantıyı `url` yerine `text` içinde gönderir.
 */
export function baglantiCikar(url: string, metin: string): string | null {
  const dogrudan = gecerliWebAdresiMi(url);
  if (dogrudan) return dogrudan;

  const eslesmeler = metin.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/gi);
  if (!eslesmeler) return null;
  for (const aday of eslesmeler) {
    const gecerli = gecerliWebAdresiMi(aday);
    if (gecerli) return gecerli;
  }
  return null;
}

export function boyutBicimle(bayt: number): string {
  if (!Number.isFinite(bayt) || bayt <= 0) return '';
  if (bayt < 1024) return `${bayt} B`;
  const kb = bayt / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1).replace('.', ',')} MB`;
}

export function hataMesajiniSadelestir(mesaj: string): string {
  return mesaj
    .replace(/\bocr\b/gi, 'taranmış sayfalar okunuyor')
    .replace(/\bfts\b/gi, 'arama dizini')
    .replace(/\bjson\b/gi, 'veri')
    .replace(/\bsha256\b/gi, 'dosya özeti')
    .replace(/\bcitekey\b/gi, 'kaynak kaydı');
}

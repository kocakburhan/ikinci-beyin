import { dosyaAdiniDuzenle } from './paylasYardimcilari';

export const PAYLAS_ONBELLEK_ADI = 'beyin-paylas-v1';

interface PaylasimDosyaMeta {
  anahtar: string;
  ad: string;
  tur?: string;
  boyut?: number;
}

interface PaylasimMeta {
  kimlik: string;
  olusturuldu: number;
  baslik?: string;
  metin?: string;
  url?: string;
  dosyalar?: PaylasimDosyaMeta[];
}

export interface PaylasimKaydi {
  kimlik: string;
  olusturuldu: number;
  baslik: string;
  metin: string;
  url: string;
  dosyalar: File[];
  dosyaAnahtarlari: string[];
}

function metaAnahtari(kimlik: string): string {
  return `/__paylas/${kimlik}/meta`;
}

/**
 * Service worker tarafından geçici olarak saklanan paylaşım verisini okur.
 */
export async function paylasimiOku(kimlik: string): Promise<PaylasimKaydi | null> {
  if (!kimlik || typeof caches === 'undefined') return null;

  try {
    const depo = await caches.open(PAYLAS_ONBELLEK_ADI);
    const metaYanit = await depo.match(metaAnahtari(kimlik));
    if (!metaYanit) return null;

    const meta = (await metaYanit.json()) as Partial<PaylasimMeta>;
    const metaDosyalar = Array.isArray(meta.dosyalar) ? meta.dosyalar : [];
    const dosyalar: File[] = [];
    const dosyaAnahtarlari: string[] = [];

    for (const oge of metaDosyalar) {
      if (!oge || typeof oge.anahtar !== 'string') continue;
      dosyaAnahtarlari.push(oge.anahtar);
      const dosyaYanit = await depo.match(oge.anahtar);
      if (!dosyaYanit) continue;
      const icerik = await dosyaYanit.blob();
      const tur = oge.tur || icerik.type || '';
      const ad = dosyaAdiniDuzenle(oge.ad || 'dosya', tur);
      dosyalar.push(new File([icerik], ad, { type: tur }));
    }

    return {
      kimlik: typeof meta.kimlik === 'string' ? meta.kimlik : kimlik,
      olusturuldu: typeof meta.olusturuldu === 'number' ? meta.olusturuldu : 0,
      baslik: typeof meta.baslik === 'string' ? meta.baslik : '',
      metin: typeof meta.metin === 'string' ? meta.metin : '',
      url: typeof meta.url === 'string' ? meta.url : '',
      dosyalar,
      dosyaAnahtarlari,
    };
  } catch {
    return null;
  }
}

/**
 * İşlenen veya vazgeçilen paylaşımın geçici verilerini önbellekten siler.
 */
export async function paylasimiSil(
  kimlik: string,
  dosyaAnahtarlari?: string[],
): Promise<void> {
  if (!kimlik || typeof caches === 'undefined') return;

  try {
    const depo = await caches.open(PAYLAS_ONBELLEK_ADI);
    const silinecekler = new Set<string>([metaAnahtari(kimlik)]);

    if (dosyaAnahtarlari && dosyaAnahtarlari.length > 0) {
      for (const anahtar of dosyaAnahtarlari) {
        silinecekler.add(anahtar);
      }
    } else {
      const metaYanit = await depo.match(metaAnahtari(kimlik));
      if (metaYanit) {
        const meta = (await metaYanit.json().catch(() => null)) as Partial<PaylasimMeta> | null;
        if (Array.isArray(meta?.dosyalar)) {
          for (const oge of meta.dosyalar) {
            if (typeof oge?.anahtar === 'string') {
              silinecekler.add(oge.anahtar);
            }
          }
        }
      }
    }

    await Promise.all([...silinecekler].map((anahtar) => depo.delete(anahtar)));
  } catch {
    // Temizleme başarısız olsa da kullanıcı akışı engellenmez.
  }
}

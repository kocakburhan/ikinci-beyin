import { ApiHatasi, istek } from './istemci';
import type { IsKaydi } from './tipler';

export const KAYNAK_TURLERI = [
  'kitap',
  'makale',
  'bolum',
  'tez',
  'slayt',
  'ders-notu',
  'web',
  'video',
  'ses',
  'gorsel',
] as const;

export type KaynakTuru = (typeof KAYNAK_TURLERI)[number];

export type KaynakDili = 'tr' | 'en';

export type AlimDurumu = 'donustur' | 'kunye' | 'kaydet' | 'indeksle' | 'hazir' | 'hata';

export interface KaynakKunye {
  id?: string;
  tip?: string;
  citekey?: string;
  baslik: string;
  tur: KaynakTuru;
  birincil?: boolean | null;
  yazarlar?: string[];
  yil?: number | null;
  dil?: KaynakDili | null;
  alanlar?: string[];
  isleme?: string | null;
  islenen_bolumler?: string[];
  /** Kısmi işlemede beynin yazdığı sade neden. */
  kismi_nedeni?: string | null;
  csl?: Record<string, unknown>;
  dosya?: string | null;
  url?: string | null;
  kunye_eksik?: boolean;
  olasi_mukerrer?: string | null;
}

export interface KaynakIcindekilerOgesi {
  baslik: string;
  sayfa: string | null;
  duzey?: number;
}

export interface KaynakGorunumu {
  citekey: string;
  durum: string;
  tur: KaynakTuru;
  kunye: KaynakKunye;
  isleme: string | null;
  alanlar: string[];
  icindekiler?: KaynakIcindekilerOgesi[];
  is: IsKaydi | null;
}

export interface AlimGorunumu {
  alim_id: number;
  citekey: string | null;
  durum: AlimDurumu | string;
  mukerrer: boolean;
  is_id: number | null;
  is: IsKaydi | null;
  hata: string | null;
}

export interface KunyeGuncelleme {
  baslik?: string;
  yazarlar?: string[];
  yil?: number | null;
  tur?: KaynakTuru;
  dil?: KaynakDili | null;
  birincil?: boolean | null;
  csl?: Record<string, unknown>;
  kunye_eksik?: boolean;
  alanlar?: string[];
}

export interface AramaSonucu {
  tur: 'kaynak' | 'wiki' | 'not';
  yol: string;
  citekey: string | null;
  baslik: string;
  sayfa: string | null;
  alinti: string;
  proje_id?: string | null;
}

export interface KaynakListeSorgusu {
  tur?: KaynakTuru | null;
  projeId?: string | null;
  q?: string | null;
}

export interface YuklemeIlerlemeBilgisi {
  yuklenen: number;
  toplam: number;
  yuzde: number;
}

export interface KaynakKatki {
  id: string;
  baslik: string;
  yol: string;
}

export interface KaynakBilgisiVerisi {
  ozet: string;
  notlar: string;
  katkilar: KaynakKatki[];
}

export interface KaynakNotGuncelleme {
  notlar: string;
  onceki: string;
}

function kaynakBilgisiniDuzelt(ham: unknown): KaynakBilgisiVerisi {
  if (!ham || typeof ham !== 'object' || Array.isArray(ham)) {
    return { ozet: '', notlar: '', katkilar: [] };
  }
  const kayit = ham as Record<string, unknown>;
  const ozet = typeof kayit.ozet === 'string' ? kayit.ozet : '';
  const notlar = typeof kayit.notlar === 'string' ? kayit.notlar : '';
  const katkilar: KaynakKatki[] = [];

  if (Array.isArray(kayit.katkilar)) {
    for (const oge of kayit.katkilar) {
      if (!oge || typeof oge !== 'object' || Array.isArray(oge)) continue;
      const nesne = oge as Record<string, unknown>;
      const id = typeof nesne.id === 'string' ? nesne.id.trim() : '';
      const yol = typeof nesne.yol === 'string' ? nesne.yol.trim() : '';
      const baslik = typeof nesne.baslik === 'string' ? nesne.baslik.trim() : '';
      if (!id && !yol && !baslik) continue;
      katkilar.push({
        id: id || yol || baslik,
        baslik: baslik || id || yol,
        yol,
      });
    }
  }

  return { ozet, notlar, katkilar };
}

export function kaynakDosyaAdresi(kaynakKimligi: string): string {
  return `/api/kaynaklar/${encodeURIComponent(kaynakKimligi)}/dosya`;
}

export function kaynaklariGetir(
  sorgu: KaynakListeSorgusu = {},
  signal?: AbortSignal,
): Promise<KaynakGorunumu[]> {
  const params = new URLSearchParams();
  if (sorgu.tur) {
    params.set('tur', sorgu.tur);
  }
  if (sorgu.projeId) {
    params.set('proje_id', sorgu.projeId);
  }
  if (sorgu.q && sorgu.q.trim()) {
    params.set('q', sorgu.q.trim());
  }
  const ek = params.toString();
  return istek<KaynakGorunumu[]>(`/api/kaynaklar${ek ? `?${ek}` : ''}`, { signal });
}

export function kaynagiGetir(
  kaynakKimligi: string,
  signal?: AbortSignal,
): Promise<KaynakGorunumu> {
  return istek<KaynakGorunumu>(
    `/api/kaynaklar/${encodeURIComponent(kaynakKimligi)}`,
    { signal },
  );
}

/** Kaynağı beyne yeniden işletir; yeni işin kimliğini döndürür. */
export function kaynagiYenidenIsle(kaynakKimligi: string): Promise<{ is_id: number }> {
  return istek<{ is_id: number }>(
    `/api/kaynaklar/${encodeURIComponent(kaynakKimligi)}/isle`,
    { yontem: 'POST' },
  );
}

export function kaynagiGuncelle(
  kaynakKimligi: string,
  veri: KunyeGuncelleme,
): Promise<KaynakGorunumu> {
  return istek<KaynakGorunumu>(
    `/api/kaynaklar/${encodeURIComponent(kaynakKimligi)}`,
    {
      yontem: 'PATCH',
      govde: veri,
    },
  );
}

export function kaynakBaglantisiEkle(
  url: string,
  projeId?: string | null,
): Promise<AlimGorunumu> {
  const govde: { url: string; proje_id?: string | null } = { url: url.trim() };
  if (projeId) {
    govde.proje_id = projeId;
  }
  return istek<AlimGorunumu>('/api/kaynaklar/baglanti', {
    yontem: 'POST',
    govde,
  });
}

export interface EtkinAlim extends AlimGorunumu {
  ad: string | null;
}

/** Henüz bitmemiş alımlar; ekrandan çıkıp dönünce yükleme durumunu geri getirir. */
export function etkinAlimlariGetir(signal?: AbortSignal): Promise<EtkinAlim[]> {
  return istek<EtkinAlim[]>('/api/kaynaklar/alimlar', { signal });
}

export function kaynakAliminiGetir(
  alimId: number,
  signal?: AbortSignal,
): Promise<AlimGorunumu> {
  return istek<AlimGorunumu>(`/api/kaynaklar/alim/${alimId}`, { signal });
}

function icerikAra(
  tur: 'kaynak' | 'not',
  q: string,
  projeId?: string | null,
  signal?: AbortSignal,
): Promise<AramaSonucu[]> {
  const params = new URLSearchParams();
  params.set('q', q.trim());
  params.set('tur', tur);
  if (projeId) {
    params.set('proje_id', projeId);
  }
  return istek<AramaSonucu[]>(`/api/ara?${params.toString()}`, { signal });
}

export function kaynakIcerigindeAra(
  q: string,
  projeId?: string | null,
  signal?: AbortSignal,
): Promise<AramaSonucu[]> {
  return icerikAra('kaynak', q, projeId, signal);
}

export function notlardaAra(
  q: string,
  projeId?: string | null,
  signal?: AbortSignal,
): Promise<AramaSonucu[]> {
  return icerikAra('not', q, projeId, signal);
}

export function yuklemeHatasiCoz(durum: number, yanitMetni: string): ApiHatasi {
  let kod = 'yukleme_basarisiz';
  let mesaj = 'Dosya yüklenemedi. Lütfen tekrar dene.';

  if (durum === 413) {
    kod = 'yukleme_siniri';
    mesaj = 'Seçilen dosya veya dosyalar yükleme boyutu sınırını aşıyor.';
  } else if (durum === 415) {
    kod = 'desteklenmeyen_dosya';
    mesaj = 'Bu dosya türü desteklenmiyor. PDF, PPTX, DOCX, EPUB veya fotoğraf seçebilirsin.';
  } else if (durum === 401) {
    kod = 'oturum_gerekli';
    mesaj = 'Oturumun sona ermiş görünüyor. Lütfen yeniden giriş yap.';
  }

  if (yanitMetni) {
    try {
      const veri = JSON.parse(yanitMetni) as { hata?: unknown; mesaj?: unknown };
      if (typeof veri.hata === 'string' && veri.hata) {
        kod = veri.hata;
      }
      if (typeof veri.mesaj === 'string' && veri.mesaj) {
        mesaj = veri.mesaj;
      }
    } catch {
      // Metin ayrıştırılamazsa varsayılan sade Türkçe mesaj kullanılır.
    }
  }

  return new ApiHatasi(durum, kod, mesaj);
}

/**
 * Bir veya birden fazla kaynak dosyasını yükleme ilerlemesi bildirerek gönderir.
 */
export function kaynakDosyalariYukle(
  dosyalar: File[],
  secenekler: {
    projeId?: string | null;
    onIlerleme?: (bilgi: YuklemeIlerlemeBilgisi) => void;
    signal?: AbortSignal;
  } = {},
): Promise<AlimGorunumu[]> {
  return new Promise<AlimGorunumu[]>((resolve, reject) => {
    const form = new FormData();
    for (const dosya of dosyalar) {
      form.append('dosyalar', dosya);
    }
    if (secenekler.projeId) {
      form.append('proje_id', secenekler.projeId);
    }

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/kaynaklar/yukle', true);
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-Beyin', '1');

    const iptalDinleyicisi = () => {
      xhr.abort();
    };

    if (secenekler.signal) {
      if (secenekler.signal.aborted) {
        reject(new DOMException('İstek iptal edildi.', 'AbortError'));
        return;
      }
      secenekler.signal.addEventListener('abort', iptalDinleyicisi, { once: true });
    }

    const temizle = () => {
      secenekler.signal?.removeEventListener('abort', iptalDinleyicisi);
    };

    xhr.upload.onprogress = (olay: ProgressEvent<EventTarget>) => {
      if (!secenekler.onIlerleme) return;
      if (olay.lengthComputable && olay.total > 0) {
        const yuzde = Math.min(100, Math.round((olay.loaded / olay.total) * 100));
        secenekler.onIlerleme({
          yuklenen: olay.loaded,
          toplam: olay.total,
          yuzde,
        });
      }
    };

    xhr.onload = () => {
      temizle();
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const veri = JSON.parse(xhr.responseText) as AlimGorunumu[];
          resolve(veri);
        } catch {
          reject(new ApiHatasi(xhr.status, 'gecersiz_yanit', 'Sunucu yanıtı okunamadı.'));
        }
        return;
      }
      reject(yuklemeHatasiCoz(xhr.status, xhr.responseText));
    };

    xhr.onerror = () => {
      temizle();
      reject(
        new ApiHatasi(0, 'baglanti_hatasi', 'Sunucuya bağlanılamadı. Lütfen tekrar dene.'),
      );
    };

    xhr.ontimeout = () => {
      temizle();
      reject(
        new ApiHatasi(0, 'baglanti_hatasi', 'Yükleme yarıda kaldı. Lütfen tekrar dene.'),
      );
    };

    xhr.onabort = () => {
      temizle();
      reject(new DOMException('İstek iptal edildi.', 'AbortError'));
    };

    xhr.send(form);
  });
}

/** Künyede başlık yoksa kullanıcıya teknik kimlik yerine sade bir ad gösterilir. */
export function kaynakBasligi(baslik: string | null | undefined): string {
  return typeof baslik === 'string' && baslik.trim() ? baslik : 'Başlıksız kaynak';
}

export function kaynakAtifSayisiniGetir(citekey: string, signal?: AbortSignal): Promise<{ belge_sayisi: number }> {
  return istek(`/api/kaynaklar/${encodeURIComponent(citekey)}/atif-sayisi`, { signal });
}

export async function kaynakBilgisiniGetir(
  citekey: string,
  signal?: AbortSignal,
): Promise<KaynakBilgisiVerisi> {
  const ham = await istek<unknown>(
    `/api/kaynaklar/${encodeURIComponent(citekey)}/bilgi`,
    { signal },
  );
  return kaynakBilgisiniDuzelt(ham);
}

export async function kaynakNotlariniKaydet(
  citekey: string,
  veri: KaynakNotGuncelleme,
  signal?: AbortSignal,
): Promise<KaynakBilgisiVerisi> {
  const ham = await istek<unknown>(
    `/api/kaynaklar/${encodeURIComponent(citekey)}/notlar`,
    {
      yontem: 'PUT',
      govde: {
        notlar: veri.notlar,
        onceki: veri.onceki,
      },
      signal,
    },
  );
  return kaynakBilgisiniDuzelt(ham);
}

export function kaynagiSil(citekey: string): Promise<void> {
  return istek<void>(`/api/kaynaklar/${encodeURIComponent(citekey)}`, { yontem: 'DELETE' });
}

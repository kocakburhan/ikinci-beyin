import { ApiHatasi, istek } from '../../api/istemci';
import { yuklemeHatasiCoz, type YuklemeIlerlemeBilgisi } from '../../api/kaynaklar';
import type { YakalamaAlimi, Yakalama, YakalamaDurumu, YakalamaSonucu } from './tipler';

/** Gelen kutusu değişince menüdeki bekleyen rozeti yenilensin diye yayılan olay. */
export const GELEN_DEGISTI_OLAYI = 'gelen-degisti';

function gelenDegisti<T>(sonuc: T): T {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(GELEN_DEGISTI_OLAYI));
  return sonuc;
}

export function gelenKutusunuGetir(
  durum: YakalamaDurumu,
  signal?: AbortSignal,
): Promise<Yakalama[]> {
  return istek<Yakalama[]>(`/api/gelen-kutusu?durum=${encodeURIComponent(durum)}`, { signal });
}

/** `alan` verilmezse proje bağı değişmez; `null` bağı kaldırır. */
export function yakalamayiGuncelle(
  id: string,
  veri: { durum: 'bekliyor' | 'reddedildi'; alan?: string | null },
): Promise<Yakalama> {
  return istek<Yakalama>(`/api/gelen-kutusu/${encodeURIComponent(id)}`, {
    yontem: 'PATCH',
    govde: veri,
  }).then(gelenDegisti);
}

export function yakalamayiKaynagaDonustur(
  id: string,
  projeId: string | null,
): Promise<YakalamaAlimi> {
  return istek<YakalamaAlimi>(`/api/gelen-kutusu/${encodeURIComponent(id)}/kaynaga-donustur`, {
    yontem: 'POST',
    govde: projeId ? { proje_id: projeId } : {},
  }).then(gelenDegisti);
}

export function metinYakala(veri: {
  url?: string;
  metin?: string;
  projeId?: string | null;
}): Promise<YakalamaSonucu> {
  const govde: Record<string, string> = {};
  if (veri.url) govde.url = veri.url;
  if (veri.metin) govde.metin = veri.metin;
  if (veri.projeId) govde.proje_id = veri.projeId;
  return istek<YakalamaSonucu>('/api/gelen-kutusu', { yontem: 'POST', govde }).then(gelenDegisti);
}

/**
 * Dosyayı gelen kutusuna ilerleme bildirerek gönderir (uygulama geneli yükleme deposu kullanır).
 */
export function dosyaYakalaIlerlemeli(
  dosya: File,
  secenekler: {
    projeId?: string | null;
    onIlerleme?: (bilgi: YuklemeIlerlemeBilgisi) => void;
  } = {},
): Promise<YakalamaSonucu> {
  return new Promise<YakalamaSonucu>((resolve, reject) => {
    const form = new FormData();
    form.append('dosya', dosya);
    if (secenekler.projeId) form.append('proje_id', secenekler.projeId);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/gelen-kutusu', true);
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-Beyin', '1');
    xhr.upload.onprogress = (olay: ProgressEvent<EventTarget>) => {
      if (!secenekler.onIlerleme || !olay.lengthComputable || olay.total <= 0) return;
      secenekler.onIlerleme({
        yuklenen: olay.loaded,
        toplam: olay.total,
        yuzde: Math.min(100, Math.round((olay.loaded / olay.total) * 100)),
      });
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(gelenDegisti(JSON.parse(xhr.responseText) as YakalamaSonucu));
        } catch {
          reject(new ApiHatasi(xhr.status, 'gecersiz_yanit', 'Sunucu yanıtı okunamadı.'));
        }
        return;
      }
      reject(yuklemeHatasiCoz(xhr.status, xhr.responseText));
    };
    const kopma = () =>
      reject(new ApiHatasi(0, 'baglanti_hatasi', 'Yükleme yarıda kaldı. Lütfen tekrar dene.'));
    xhr.onerror = kopma;
    xhr.ontimeout = kopma;
    xhr.onabort = kopma;
    xhr.send(form);
  });
}

export function yakalamayiSil(id: string): Promise<void> {
  return istek<void>(`/api/gelen-kutusu/${encodeURIComponent(id)}`, { yontem: 'DELETE' }).then(gelenDegisti);
}

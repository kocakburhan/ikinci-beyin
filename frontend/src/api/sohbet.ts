import { ApiHatasi, istek } from './istemci';
import type { YuklemeIlerlemeBilgisi } from './kaynaklar';
import type {
  BeyinDurumu,
  DegisiklikDurumu,
  DegisiklikIslemYaniti,
  DegisiklikListesi,
  MesajGonderYaniti,
  Sohbet,
  SohbetGorseli,
} from './tipler';

export function sohbetiGetir(id: number): Promise<Sohbet> {
  return istek<Sohbet>(`/api/sohbetler/${id}`);
}

export function mesajGonder(
  sohbetId: number,
  icerik: string,
  gorseller?: number[],
): Promise<MesajGonderYaniti> {
  const govde: { icerik: string; gorseller?: number[] } = { icerik };
  if (gorseller && gorseller.length > 0) {
    govde.gorseller = gorseller;
  }
  return istek<MesajGonderYaniti>(`/api/sohbetler/${sohbetId}/mesajlar`, {
    yontem: 'POST',
    govde,
  });
}

function gorselYuklemeHatasiCoz(durum: number, yanitMetni: string): ApiHatasi {
  let kod = 'yukleme_basarisiz';
  let mesaj = 'Görsel yüklenemedi. Lütfen tekrar dene.';

  if (durum === 413) {
    kod = 'yukleme_siniri';
    mesaj = 'Seçilen görsel çok büyük.';
  } else if (durum === 415) {
    kod = 'desteklenmeyen_dosya';
    mesaj = 'Bu dosya görsel olarak açılamadı.';
  } else if (durum === 404) {
    kod = 'sohbet_bulunamadi';
    mesaj = 'Sohbet bulunamadı.';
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
 * Tek bir görseli sohbete yükler; ilerleme bildirimi destekler.
 */
export function sohbetGorseliYukle(
  sohbetId: number,
  dosya: File,
  secenekler: {
    onIlerleme?: (bilgi: YuklemeIlerlemeBilgisi) => void;
    signal?: AbortSignal;
  } = {},
): Promise<SohbetGorseli> {
  return new Promise<SohbetGorseli>((resolve, reject) => {
    const form = new FormData();
    form.append('dosya', dosya);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/sohbetler/${sohbetId}/gorseller`, true);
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
          const veri = JSON.parse(xhr.responseText) as SohbetGorseli;
          resolve(veri);
        } catch {
          reject(new ApiHatasi(xhr.status, 'gecersiz_yanit', 'Sunucu yanıtı okunamadı.'));
        }
        return;
      }
      reject(gorselYuklemeHatasiCoz(xhr.status, xhr.responseText));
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

export function sohbetGorseliKutuphaneKarari(
  gorselId: number,
  ekle: boolean,
): Promise<SohbetGorseli> {
  return istek<SohbetGorseli>(`/api/sohbet-gorselleri/${gorselId}/kutuphane`, {
    yontem: 'POST',
    govde: { ekle },
  });
}

export function sohbetiDurdur(sohbetId: number): Promise<void> {
  return istek<void>(`/api/sohbetler/${sohbetId}/durdur`, {
    yontem: 'POST',
  });
}

export function beyinDurumunuGetir(): Promise<BeyinDurumu> {
  return istek<BeyinDurumu>('/api/beyin/durum');
}

export function degisiklikleriGetir(
  durum: DegisiklikDurumu = 'bekliyor',
): Promise<DegisiklikListesi> {
  return istek<DegisiklikListesi>(`/api/degisiklikler?durum=${encodeURIComponent(durum)}`);
}

export function degisikligiOnayla(kimlik: string): Promise<DegisiklikIslemYaniti> {
  return istek<DegisiklikIslemYaniti>(
    `/api/degisiklikler/${encodeURIComponent(kimlik)}/onayla`,
    { yontem: 'POST' },
  );
}

/**
 * Sıraya alınan kararın uygulanmasını bekler. Kart istenen duruma geçince o durumu döndürür;
 * başka bir karar uygulandıysa (ör. başka cihazdan) yeni durumu döndürür.
 */
export async function karariBekle(
  kimlik: string,
  istenen: DegisiklikDurumu,
  aralikMs = 2000,
  enFazlaMs = 15 * 60 * 1000,
): Promise<DegisiklikDurumu> {
  const son = Date.now() + enFazlaMs;
  while (Date.now() < son) {
    await new Promise((coz) => setTimeout(coz, aralikMs));
    try {
      const bekleyenler = await degisiklikleriGetir('bekliyor');
      if (bekleyenler.degisiklikler.some((kart) => kart.commit === kimlik)) continue;
      const uygulananlar = await degisiklikleriGetir(istenen);
      return uygulananlar.degisiklikler.some((kart) => kart.commit === kimlik)
        ? istenen
        : istenen === 'onaylandi' ? 'geri_alindi' : 'onaylandi';
    } catch {
      // Geçici bağlantı sorunu: bir sonraki turda yeniden sor.
    }
  }
  throw new Error('karar_zaman_asimi');
}

export function degisikligiGeriAl(kimlik: string): Promise<DegisiklikIslemYaniti> {
  return istek<DegisiklikIslemYaniti>(
    `/api/degisiklikler/${encodeURIComponent(kimlik)}/geri-al`,
    { yontem: 'POST' },
  );
}

export function sohbetAkisAdresi(sohbetId: number): string {
  const protokol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protokol}//${window.location.host}/api/sohbetler/${sohbetId}/akis`;
}

import { istek } from './istemci';

export interface MaskotAdiYaniti {
  ad: string | null;
}

function maskotAdiniAyikla(veri: MaskotAdiYaniti | undefined): string | null {
  if (!veri || typeof veri !== 'object' || typeof veri.ad !== 'string') {
    return null;
  }
  const temiz = veri.ad.trim();
  return temiz.length > 0 ? temiz : null;
}

/**
 * Kayıtlı maskot adını getirir; ad verilmemişse null döner.
 */
export async function maskotAdiniGetir(signal?: AbortSignal): Promise<string | null> {
  const veri = await istek<MaskotAdiYaniti | undefined>('/api/maskot', { signal });
  return maskotAdiniAyikla(veri);
}

/**
 * Maskot adını kaydeder; boş metin veya null gönderildiğinde adı siler.
 */
export async function maskotAdiniKaydet(ad: string | null): Promise<string | null> {
  const veri = await istek<MaskotAdiYaniti | undefined>('/api/maskot', {
    yontem: 'PUT',
    govde: { ad },
  });
  return maskotAdiniAyikla(veri);
}

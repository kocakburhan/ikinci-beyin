import { istek } from './istemci';

interface ProfilYaniti {
  ad: string | null;
}

function adiAyikla(veri: ProfilYaniti | undefined): string | null {
  if (!veri || typeof veri.ad !== 'string') return null;
  const temiz = veri.ad.trim();
  return temiz.length > 0 ? temiz : null;
}

/** Kullanıcının adını (notlardaki profil dosyasından) getirir. */
export async function kullaniciAdiniGetir(signal?: AbortSignal): Promise<string | null> {
  return adiAyikla(await istek<ProfilYaniti | undefined>('/api/profil', { signal }));
}

/** Kullanıcının adını kaydeder; beyin de bu adla hitap eder. */
export async function kullaniciAdiniKaydet(ad: string): Promise<string | null> {
  return adiAyikla(
    await istek<ProfilYaniti | undefined>('/api/profil', { yontem: 'PUT', govde: { ad } }),
  );
}

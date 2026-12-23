import { istek } from './istemci';
import type { HaritaKaydi, HaritaOzeti, Sohbet, ZihinHaritasi } from './tipler';

function haritaYolu(projeId: string, haritaId?: string): string {
  const kok = `/api/projeler/${encodeURIComponent(projeId)}/haritalar`;
  return haritaId === undefined ? kok : `${kok}/${encodeURIComponent(haritaId)}`;
}

export function haritalariGetir(projeId: string): Promise<HaritaOzeti[]> {
  return istek<HaritaOzeti[]>(haritaYolu(projeId));
}

export function haritaOlustur(projeId: string, baslik: string): Promise<ZihinHaritasi> {
  return istek<ZihinHaritasi>(haritaYolu(projeId), { yontem: 'POST', govde: { baslik } });
}

export function haritayiGetir(projeId: string, haritaId: string, signal?: AbortSignal): Promise<ZihinHaritasi> {
  return istek<ZihinHaritasi>(haritaYolu(projeId, haritaId), { signal });
}

/** 409 'harita_degismis' gelirse arayüz son hâli yeniden yükler. */
export function haritayiKaydet(projeId: string, haritaId: string, kayit: HaritaKaydi): Promise<ZihinHaritasi> {
  return istek<ZihinHaritasi>(haritaYolu(projeId, haritaId), { yontem: 'PUT', govde: kayit });
}

export function haritayiSil(projeId: string, haritaId: string, surum: string): Promise<void> {
  return istek<void>(`${haritaYolu(projeId, haritaId)}?surum=${encodeURIComponent(surum)}`, { yontem: 'DELETE' });
}

/** Haritanın sohbetini döner; yoksa oluşturur. */
export function haritaSohbetiniAc(projeId: string, haritaId: string): Promise<Sohbet> {
  return istek<Sohbet>(`${haritaYolu(projeId, haritaId)}/sohbet`, { yontem: 'POST' });
}

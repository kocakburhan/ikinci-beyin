import { istek } from '../../api/istemci';
import type { DersHaftalariGuncelleme, DersHaftalariYaniti } from './tipler';

export function dersHaftalariniGetir(
  projeId: string,
  signal?: AbortSignal,
): Promise<DersHaftalariYaniti> {
  return istek<DersHaftalariYaniti>(
    `/api/dersler/${encodeURIComponent(projeId)}/haftalar`,
    { signal },
  );
}

export function dersHaftalariniKaydet(
  projeId: string,
  govde: DersHaftalariGuncelleme,
): Promise<unknown> {
  return istek<unknown>(`/api/dersler/${encodeURIComponent(projeId)}/haftalar`, {
    yontem: 'PUT',
    govde,
  });
}

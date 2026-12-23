import { istek } from './istemci';
import type { IsDurumu, IsKaydi, SaglikDurumu } from './tipler';

export function saglikGetir(): Promise<SaglikDurumu> {
  return istek<SaglikDurumu>('/api/saglik');
}

export function isleriGetir(durum?: IsDurumu): Promise<IsKaydi[]> {
  const sorgu = durum ? `?durum=${encodeURIComponent(durum)}` : '';
  return istek<IsKaydi[]>(`/api/isler${sorgu}`);
}

export function isiGetir(id: number): Promise<IsKaydi> {
  return istek<IsKaydi>(`/api/isler/${id}`);
}

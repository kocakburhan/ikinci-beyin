import { istek, type DegisiklikDurumu } from '../../api';
import type { DegisikliklerYaniti, KaynakGorusleriYaniti } from './tipler';

export function degisiklikListesiniGetir(
  durum: DegisiklikDurumu = 'bekliyor',
  signal?: AbortSignal,
): Promise<DegisikliklerYaniti> {
  return istek<DegisikliklerYaniti>(
    `/api/degisiklikler?durum=${encodeURIComponent(durum)}`,
    { signal },
  );
}

export function kaynakGorusleriniGetir(signal?: AbortSignal): Promise<KaynakGorusleriYaniti> {
  return istek<KaynakGorusleriYaniti>('/api/gorusler?durum=bekliyor', { signal });
}

export function gorusunTartismayaEkle(citekey: string, gorusId: string | number) {
  return istek<unknown>(
    `/api/kaynaklar/${encodeURIComponent(citekey)}/karsilastirma/${encodeURIComponent(String(gorusId))}/onayla`,
    { yontem: 'POST' },
  );
}

export function gorusunGec(citekey: string, gorusId: string | number) {
  return istek<unknown>(
    `/api/kaynaklar/${encodeURIComponent(citekey)}/karsilastirma/${encodeURIComponent(String(gorusId))}/reddet`,
    { yontem: 'POST' },
  );
}

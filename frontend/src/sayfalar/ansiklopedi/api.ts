import { istek } from '../../api/istemci';
import type {
  WikiHaritaSorgusu,
  WikiHaritaYaniti,
  WikiListeSayfasi,
  WikiListeSorgusu,
  WikiSayfaDetayi,
  WikiVarYaniti,
} from './tipler';

const VAR_PARCA_BOYUTU = 500;

function wikiSorguParametreleri(sorgu: WikiHaritaSorgusu): URLSearchParams {
  const params = new URLSearchParams();
  if (sorgu.tip) params.set('tip', sorgu.tip);
  if (sorgu.q && sorgu.q.trim()) params.set('q', sorgu.q.trim());
  if (sorgu.harf) params.set('harf', sorgu.harf);
  if (sorgu.proje_id) params.set('proje_id', sorgu.proje_id);
  if (sorgu.durum) params.set('durum', sorgu.durum);
  return params;
}

export function wikiListesiGetir(
  sorgu: WikiListeSorgusu = {},
  signal?: AbortSignal,
): Promise<WikiListeSayfasi> {
  const params = wikiSorguParametreleri(sorgu);
  if (sorgu.limit !== undefined) params.set('limit', String(sorgu.limit));
  if (sorgu.once) params.set('once', sorgu.once);

  const ek = params.toString();
  return istek<WikiListeSayfasi>(`/api/wiki${ek ? `?${ek}` : ''}`, { signal });
}

export function wikiHaritasiGetir(
  sorgu: WikiHaritaSorgusu = {},
  signal?: AbortSignal,
): Promise<WikiHaritaYaniti> {
  const params = wikiSorguParametreleri(sorgu);
  const ek = params.toString();
  return istek<WikiHaritaYaniti>(`/api/wiki/harita${ek ? `?${ek}` : ''}`, { signal });
}

export function wikiSayfaGetir(
  yol: string,
  signal?: AbortSignal,
): Promise<WikiSayfaDetayi> {
  const params = new URLSearchParams({ yol });
  return istek<WikiSayfaDetayi>(`/api/wiki/sayfa?${params.toString()}`, { signal });
}

export async function wikiVarSorgula(
  idler: string[],
  signal?: AbortSignal,
): Promise<Record<string, string | null>> {
  const tekil = Array.from(new Set(idler.map((id) => id.trim()).filter(Boolean)));
  if (tekil.length === 0) {
    return {};
  }

  const birlesik: Record<string, string | null> = {};
  for (let i = 0; i < tekil.length; i += VAR_PARCA_BOYUTU) {
    const parca = tekil.slice(i, i + VAR_PARCA_BOYUTU);
    const yanit = await istek<WikiVarYaniti>('/api/wiki/var', {
      yontem: 'POST',
      govde: { idler: parca },
      signal,
    });
    Object.assign(birlesik, yanit.sayfalar);
  }
  return birlesik;
}

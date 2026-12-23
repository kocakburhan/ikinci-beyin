import type { APIRequestContext, APIResponse } from '@playwright/test';
import { kontrol } from './kontrol';
import type { Proje, ProjeTuru } from '../../src/api/tipler';

const yazmaBasliklari = { 'X-Beyin': '1' };

export async function apiJson<T>(yanit: APIResponse): Promise<T> {
  if (!yanit.ok()) {
    throw new Error(`API isteği başarısız: ${new URL(yanit.url()).pathname} (${yanit.status()})`);
  }
  return yanit.json();
}

export function projeOlustur(
  api: APIRequestContext, id: string, ad: string, tur: ProjeTuru = 'genel',
) {
  return api.post('/api/projeler', {
    data: { id, ad, tur }, headers: yazmaBasliklari,
  }).then(apiJson<Proje>);
}

export async function kaynakEkle(
  api: APIRequestContext, dosya: { name: string; mimeType: string; buffer: Buffer }, projeId?: string,
) {
  const [{ alim_id }] = await api.post('/api/kaynaklar/yukle', {
    headers: yazmaBasliklari,
    multipart: { dosya, ...(projeId ? { proje_id: projeId } : {}) },
  }).then(apiJson<{ alim_id: number }[]>);
  await kontrol('isleri-calistir');
  const alim = await api.get(`/api/kaynaklar/alim/${alim_id}`).then(
    apiJson<{ durum: string; citekey: string | null }>,
  );
  if (alim.durum !== 'hazir' || !alim.citekey) {
    throw new Error(`Test kaynağı hazır olmadı (${alim.durum}).`);
  }
  return alim.citekey;
}

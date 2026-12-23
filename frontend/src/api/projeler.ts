import { istek } from './istemci';
import type { BeyinAyarlari, Harness, MesajSayfasi, ModelListesi, ModelSecimi, Proje, ProjeHafizasi, ProjeTuru, Sohbet } from './tipler';

export function projeleriGetir(): Promise<Proje[]> {
  return istek<Proje[]>('/api/projeler');
}

export function projeyiGetir(id: string): Promise<Proje> {
  return istek<Proje>(`/api/projeler/${encodeURIComponent(id)}`);
}

export function projeOlustur(veri: {
  id: string;
  ad: string;
  tur: ProjeTuru;
}): Promise<Proje> {
  return istek<Proje>('/api/projeler', {
    yontem: 'POST',
    govde: veri,
  });
}

export function projeyiGuncelle(
  id: string,
  veri: { ad?: string; arsivli?: boolean; sabit?: boolean },
): Promise<Proje> {
  return istek<Proje>(`/api/projeler/${encodeURIComponent(id)}`, {
    yontem: 'PATCH',
    govde: veri,
  });
}

export function sohbetleriGetir(projeId: string): Promise<Sohbet[]> {
  return istek<Sohbet[]>(`/api/projeler/${encodeURIComponent(projeId)}/sohbetler`);
}

export function sohbetOlustur(
  projeId: string,
  veri: { ad: string; harness: Harness } & Omit<ModelSecimi, 'harness'>,
): Promise<Sohbet> {
  return istek<Sohbet>(`/api/projeler/${encodeURIComponent(projeId)}/sohbetler`, {
    yontem: 'POST',
    govde: veri,
  });
}

export function sohbetiGuncelle(
  id: number,
  degisiklik: string | ({ ad?: string } & ModelSecimi),
): Promise<Sohbet> {
  return istek<Sohbet>(`/api/sohbetler/${id}`, {
    yontem: 'PATCH',
    govde: typeof degisiklik === 'string' ? { ad: degisiklik } : degisiklik,
  });
}

/** Proje dışı genel sohbetler, en son etkinlik önce. */
export function genelSohbetleriGetir(): Promise<Sohbet[]> {
  return istek<Sohbet[]>('/api/sohbetler?tur=genel');
}

export function genelSohbetOlustur(veri: { ad: string } & ModelSecimi): Promise<Sohbet> {
  return istek<Sohbet>('/api/sohbetler', { yontem: 'POST', govde: veri });
}

export function modelleriGetir(): Promise<ModelListesi> {
  return istek<ModelListesi>('/api/beyin/modeller');
}

export function beyinAyarlariniGetir(): Promise<BeyinAyarlari> {
  return istek<BeyinAyarlari>('/api/beyin/ayarlar');
}

export function beyinAyarlariniKaydet(ayarlar: BeyinAyarlari): Promise<BeyinAyarlari> {
  return istek<BeyinAyarlari>('/api/beyin/ayarlar', { yontem: 'PUT', govde: ayarlar });
}

export function mesajlariGetir(
  sohbetId: number,
  secenekler: { once?: number; limit?: number } = {},
): Promise<MesajSayfasi> {
  const params = new URLSearchParams();
  if (secenekler.once !== undefined) {
    params.set('once', String(secenekler.once));
  }
  if (secenekler.limit !== undefined) {
    params.set('limit', String(secenekler.limit));
  }
  const sorgu = params.toString();
  return istek<MesajSayfasi>(
    `/api/sohbetler/${sohbetId}/mesajlar${sorgu ? `?${sorgu}` : ''}`,
  );
}

export function projeyiSil(id: string, ad: string): Promise<void> {
  return istek<void>(`/api/projeler/${encodeURIComponent(id)}`, { yontem: 'DELETE', govde: { ad } });
}

export function sohbetiSil(id: number): Promise<void> {
  return istek<void>(`/api/sohbetler/${id}`, { yontem: 'DELETE' });
}

export function projeHafizasiniGetir(id: string): Promise<ProjeHafizasi> {
  return istek<ProjeHafizasi>(`/api/projeler/${encodeURIComponent(id)}/hafiza`);
}

export function projeHafizasiniKaydet(id: string, veri: ProjeHafizasi): Promise<ProjeHafizasi> {
  return istek<ProjeHafizasi>(`/api/projeler/${encodeURIComponent(id)}/hafiza`, {
    yontem: 'PUT',
    govde: veri,
  });
}

import { istek } from '../../api/istemci';
import type {
  DersHaftalarYaniti,
  GenelVurgu,
  KanitEkleIstegi,
  KanitEkleYaniti,
  KartOlusturIstegi,
  KaynakDetay,
  KaynakMetinAralikYanit,
  KaynakSayfaDiziniOgesi,
  KaynakVurgusu,
  OkumaKonumu,
  VurguAramaSorgusu,
  VurguEkleIstegi,
  VurguGuncelleIstegi,
} from './tipler';

export function kaynakGetir(citekey: string, signal?: AbortSignal): Promise<KaynakDetay> {
  return istek<KaynakDetay>(`/api/kaynaklar/${encodeURIComponent(citekey)}`, { signal });
}

export function kaynakSayfalariGetir(
  citekey: string,
  signal?: AbortSignal,
): Promise<KaynakSayfaDiziniOgesi[]> {
  return istek<KaynakSayfaDiziniOgesi[]>(
    `/api/kaynaklar/${encodeURIComponent(citekey)}/sayfalar`,
    { signal },
  );
}

export function kaynakMetinAraligiGetir(
  citekey: string,
  bas: number,
  son: number,
  signal?: AbortSignal,
): Promise<KaynakMetinAralikYanit> {
  const params = new URLSearchParams({
    bas: String(bas),
    son: String(son),
  });
  return istek<KaynakMetinAralikYanit>(
    `/api/kaynaklar/${encodeURIComponent(citekey)}/metin?${params.toString()}`,
    { signal },
  );
}

/** Sayfa işareti olmayan (ör. web) kaynaklarda metnin tamamı; bu metinler küçüktür. */
export function kaynakTumMetniGetir(
  citekey: string,
  signal?: AbortSignal,
): Promise<KaynakMetinAralikYanit> {
  return istek<KaynakMetinAralikYanit>(
    `/api/kaynaklar/${encodeURIComponent(citekey)}/metin`,
    { signal },
  );
}

export function kaynakDosyaAdresi(citekey: string): string {
  return `/api/kaynaklar/${encodeURIComponent(citekey)}/dosya`;
}

export function kaynakVurgulariGetir(
  citekey: string,
  signal?: AbortSignal,
): Promise<KaynakVurgusu[]> {
  return istek<KaynakVurgusu[]>(
    `/api/kaynaklar/${encodeURIComponent(citekey)}/vurgular`,
    { signal },
  );
}

export function kaynakVurguEkle(
  citekey: string,
  veri: VurguEkleIstegi,
): Promise<KaynakVurgusu> {
  return istek<KaynakVurgusu>(
    `/api/kaynaklar/${encodeURIComponent(citekey)}/vurgular`,
    { yontem: 'POST', govde: veri },
  );
}

export function kaynakVurguGuncelle(
  citekey: string,
  vurguId: string,
  veri: VurguGuncelleIstegi,
): Promise<KaynakVurgusu> {
  return istek<KaynakVurgusu>(
    `/api/kaynaklar/${encodeURIComponent(citekey)}/vurgular/${encodeURIComponent(vurguId)}`,
    { yontem: 'PATCH', govde: veri },
  );
}

export function kaynakVurguSil(citekey: string, vurguId: string): Promise<void> {
  return istek<void>(
    `/api/kaynaklar/${encodeURIComponent(citekey)}/vurgular/${encodeURIComponent(vurguId)}`,
    { yontem: 'DELETE' },
  );
}

/** Bütün kaynaklardaki vurguları arar (sözleşme §6). */
export async function vurgulariAra(
  sorgu: VurguAramaSorgusu = {},
  signal?: AbortSignal,
): Promise<GenelVurgu[]> {
  const params = new URLSearchParams();
  if (sorgu.q?.trim()) params.set('q', sorgu.q.trim());
  if (sorgu.renk) params.set('renk', sorgu.renk);
  if (sorgu.projeId) params.set('proje_id', sorgu.projeId);
  if (sorgu.limit) params.set('limit', String(sorgu.limit));
  const ek = params.toString();
  const yanit = await istek<{ vurgular: GenelVurgu[] }>(`/api/vurgular${ek ? `?${ek}` : ''}`, {
    signal,
  });
  return Array.isArray(yanit?.vurgular) ? yanit.vurgular : [];
}

export function okumaKonumunuGetir(
  citekey: string,
  signal?: AbortSignal,
): Promise<OkumaKonumu> {
  return istek<OkumaKonumu>(
    `/api/kaynaklar/${encodeURIComponent(citekey)}/okuma-konumu`,
    { signal },
  );
}

export function okumaKonumunuKaydet(
  citekey: string,
  sayfa: string | null,
): Promise<OkumaKonumu> {
  return istek<OkumaKonumu>(
    `/api/kaynaklar/${encodeURIComponent(citekey)}/okuma-konumu`,
    { yontem: 'PUT', govde: { sayfa } },
  );
}

/** Yeni tekrar kartı oluşturur (sözleşme §3). */
export function kartOlustur(projeId: string, veri: KartOlusturIstegi): Promise<unknown> {
  const govde: KartOlusturIstegi = { soru: veri.soru, cevap: veri.cevap };
  if (veri.konu_id) govde.konu_id = veri.konu_id;
  if (veri.kaynak) govde.kaynak = veri.kaynak;
  return istek<unknown>(`/api/kartlar/${encodeURIComponent(projeId)}`, {
    yontem: 'POST',
    govde,
  });
}

/**
 * Vurguyu yazım projesinin kanıtlarına ekler (sözleşme §6).
 * Yazım yönlendiricisinin gerçek öneki `/projeler/{id}/yazim` altındadır.
 */
export function kanitEkle(projeId: string, veri: KanitEkleIstegi): Promise<KanitEkleYaniti> {
  const govde: KanitEkleIstegi = { citekey: veri.citekey, vurgu_id: veri.vurgu_id };
  if (veri.aciklama?.trim()) govde.aciklama = veri.aciklama.trim();
  return istek<KanitEkleYaniti>(
    `/api/projeler/${encodeURIComponent(projeId)}/yazim/kanitlar`,
    { yontem: 'POST', govde },
  );
}

/** Dersin haftalarındaki konuları konu seçimi için getirir (sözleşme §1). */
export function dersHaftalariniGetir(
  projeId: string,
  signal?: AbortSignal,
): Promise<DersHaftalarYaniti> {
  return istek<DersHaftalarYaniti>(`/api/dersler/${encodeURIComponent(projeId)}/haftalar`, {
    signal,
  });
}

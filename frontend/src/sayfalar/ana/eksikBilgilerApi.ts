import { istek } from '../../api/istemci';

export type EksikBilgiSecenegi = string | { deger: string; etiket?: string };

export interface EksikBilgiAlan {
  ad: string;
  etiket: string;
  tur: 'tarih' | 'metin' | 'uzun_metin' | 'secim';
  secenekler?: EksikBilgiSecenegi[];
  zorunlu: boolean;
}

export interface EksikBilgiOge {
  anahtar: string;
  onem: 1 | 2 | 3;
  baslik: string;
  neden: string;
  sure: string;
  proje_id: string | null;
  proje_adi: string | null;
  alanlar: EksikBilgiAlan[];
  adres: string | null;
}

export interface EksikBilgiListesi {
  toplam: number;
  onemli: number;
  ogeler: EksikBilgiOge[];
}

/** Eksik bilgiler değişince menüdeki rozet yenilensin diye yayılan olay. */
export const EKSIK_BILGI_DEGISTI_OLAYI = 'eksik-bilgi-degisti';

function eksikBilgiDegisti<T>(sonuc: T): T {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EKSIK_BILGI_DEGISTI_OLAYI));
  return sonuc;
}

export function eksikBilgileriGetir(signal?: AbortSignal) {
  return istek<EksikBilgiListesi>('/api/eksik-bilgiler', { signal });
}

export function eksikBilgiKaydet(anahtar: string, degerler: Record<string, string>) {
  return istek<EksikBilgiListesi>(`/api/eksik-bilgiler/${encodeURIComponent(anahtar)}`, {
    yontem: 'POST',
    govde: { degerler },
  }).then(eksikBilgiDegisti);
}

export function eksikBilgiErtele(anahtar: string) {
  return istek<EksikBilgiListesi>(`/api/eksik-bilgiler/${encodeURIComponent(anahtar)}/ertele`, {
    yontem: 'POST',
  }).then(eksikBilgiDegisti);
}

export function eksikBilgiBilmiyorum(anahtar: string) {
  return istek<EksikBilgiListesi>(`/api/eksik-bilgiler/${encodeURIComponent(anahtar)}/bilmiyorum`, {
    yontem: 'POST',
  }).then(eksikBilgiDegisti);
}

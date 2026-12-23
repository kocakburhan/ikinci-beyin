import { istek, type IstekSecenekleri } from '../../api/istemci';

export type Koken = 'ai' | 'kullanici' | 'karma';
export type Stil = 'isnad' | 'chicago' | 'apa';
export type SablonDurumu = 'varsayilan' | 'proje' | 'secim_gerekli';
export type Kaynak = { citekey: string; baslik: string; projede?: boolean };
export type Karar = { baslik: string; metin: string };

export interface Bolum {
  id: string;
  surum: string;
  baslik: string;
  sira: number;
  hedef_kelime: number | null;
  durum: 'taslak' | 'revizyon' | 'tamam' | null;
  metin: string;
  harita: string;
  kelime: number;
  koken: { toplam: number; oranlar: Record<Koken | 'belirsiz', number> };
  paragraflar: { id: string | null; ozet: string; koken: Koken | null }[];
}

export interface YazimProjesi {
  id: string;
  ad: string;
  asama: number;
  atif_stili: Stil | null;
  sablon_durumu: SablonDurumu;
  kelime: number;
  hedef_kelime: number | null;
  arastirma_sorusu: string | null;
  tez_cumlesi: string | null;
  plan: string;
  bolumler: Bolum[];
  kararlar: { metin: string; kayitlar: Karar[] };
  acik_sorular: string;
  matris: { sutunlar: string[]; satirlar: string[][] };
  wiki: { id: string; tip: string; baslik: string }[];
  notlar: { baslik: string; metin: string }[];
  kaynaklar: Kaynak[];
}

export interface Surum {
  commit: string;
  yazar: string;
  zaman: string;
  mesaj: string;
}

export type DenetimTuru = 'kaynak_yok' | 'sayfa_yok' | 'alinti_yok' | 'alinti_baska_sayfada';

export interface DenetimSorunu {
  tur: DenetimTuru;
  atif: string;
  alinti: string | null;
  satir: number;
  mesaj: string;
}

export interface Denetim {
  sorunlar: DenetimSorunu[];
  denetlenen: number;
  denetlenemedi: number;
}

export interface Kanit {
  citekey: string;
  vurgu_id: string | number;
  alinti: string;
  sayfa: string | number | null;
  aciklama: string | null;
}

export function yazimYolu(id: string) {
  return `/api/projeler/${encodeURIComponent(id)}/yazim`;
}

export function yazimIstek<T>(id: string, yol = '', secenekler?: IstekSecenekleri) {
  return istek<T>(yazimYolu(id) + yol, secenekler);
}

export function bolumYolu(id: string) {
  return `/bolumler/${encodeURIComponent(id)}`;
}

export function denetimiGetir(id: string, bolumId: string, signal?: AbortSignal) {
  return yazimIstek<Denetim>(id, `${bolumYolu(bolumId)}/denetim`, { signal });
}

export function kanitlariGetir(id: string, signal?: AbortSignal) {
  return yazimIstek<{ kanitlar: Kanit[] }>(id, '/kanitlar', { signal });
}

export async function sablonYukle(id: string, dosya: File): Promise<{ sablon_durumu: SablonDurumu }> {
  if (!dosya.name.toLowerCase().endsWith('.docx')) throw new Error('Geçerli bir Word şablonu seç.');
  if (dosya.size > 25_000_000) throw new Error('Belge şablonu boyut sınırını aşıyor.');
  let yanit: Response;
  try {
    yanit = await fetch(yazimYolu(id) + '/sablon', {
      method: 'PUT', credentials: 'include', body: dosya,
      headers: {
        'X-Beyin': '1',
        'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      },
    });
  } catch {
    throw new Error('Belge şablonu yüklenemedi. Bağlantını kontrol edip tekrar dene.');
  }
  if (!yanit.ok) {
    const veri = await yanit.json().catch(() => null) as { mesaj?: string } | null;
    throw new Error(veri?.mesaj ?? 'Belge şablonu yüklenemedi.');
  }
  return yanit.json();
}

export function hataMetni(hata: unknown) {
  return hata instanceof Error ? hata.message : 'İşlem tamamlanamadı. Lütfen tekrar deneyin.';
}

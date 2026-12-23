import { istek } from '../../api';
import type {
  Derece,
  DersHaftalariYaniti,
  Flashcard,
  GeriAlYaniti,
  GunYaniti,
  InatciYaniti,
  Istatistik,
  KartOzeti,
  KayitliYaniti,
  SiraYaniti,
  SonYaniti,
  TekrarYaniti,
} from './tipler';

export const SIRA_LIMITI = 50;

export function kartOzetiniGetir(signal?: AbortSignal): Promise<KartOzeti> {
  return istek<KartOzeti>('/api/kartlar/ozet', { signal });
}

export interface SiraSecenekleri {
  konuId?: string | null;
  hafta?: number | null;
  sureDk?: number | null;
  limit?: number;
  signal?: AbortSignal;
}

export function kartSirasiniGetir(projeId: string | null, secenekler: SiraSecenekleri = {}): Promise<SiraYaniti> {
  const sorgu = new URLSearchParams();
  if (projeId) sorgu.set('proje_id', projeId);
  if (secenekler.konuId) sorgu.set('konu_id', secenekler.konuId);
  if (secenekler.hafta != null && Number.isFinite(secenekler.hafta)) sorgu.set('hafta', String(secenekler.hafta));
  if (secenekler.sureDk != null && Number.isFinite(secenekler.sureDk)) sorgu.set('sure_dk', String(secenekler.sureDk));
  sorgu.set('limit', String(secenekler.limit ?? SIRA_LIMITI));
  return istek<SiraYaniti>(`/api/kartlar/sira?${sorgu.toString()}`, { signal: secenekler.signal });
}

export function kartGosteriminiBildir(kartlar: { proje_id: string; kart_id: string }[]): Promise<void> {
  return istek<void>('/api/kartlar/gosterim', {
    yontem: 'POST',
    govde: { kartlar: kartlar.slice(0, 100) },
  });
}

export function inatcilariGetir(projeId: string | null, signal?: AbortSignal): Promise<InatciYaniti> {
  const sorgu = projeId ? `?proje_id=${encodeURIComponent(projeId)}` : '';
  return istek<InatciYaniti>(`/api/kartlar/inatci${sorgu}`, { signal });
}

export function kartOlustur(
  projeId: string,
  govde: { soru: string; cevap: string; konu_id?: string; kaynak?: string },
): Promise<Flashcard> {
  return istek<Flashcard>(`/api/kartlar/${encodeURIComponent(projeId)}`, { yontem: 'POST', govde });
}

export function kartGuncelle(
  projeId: string,
  kartId: string,
  govde: { soru: string; cevap: string; beklenen_soru: string; beklenen_cevap: string },
): Promise<Flashcard> {
  return istek<Flashcard>(`/api/kartlar/${encodeURIComponent(projeId)}/${encodeURIComponent(kartId)}`, {
    yontem: 'PUT',
    govde,
  });
}

export function kartSil(projeId: string, kartId: string): Promise<void> {
  return istek<void>(`/api/kartlar/${encodeURIComponent(projeId)}/${encodeURIComponent(kartId)}`, {
    yontem: 'DELETE',
  });
}

export function dersHaftalariniGetir(projeId: string, signal?: AbortSignal): Promise<DersHaftalariYaniti> {
  return istek<DersHaftalariYaniti>(`/api/dersler/${encodeURIComponent(projeId)}/haftalar`, { signal });
}

export interface TekrarSecenekleri {
  sureMs?: number;
  /** Aynı değerlendirmenin yeniden denemelerinde aynı kalır. */
  istekId: string;
  /** Kart yüklendiğinde görülen son_tekrar; başka cihazdaki değerlendirmeyi yakalar. */
  beklenenSonTekrar: number | null;
}

export function kartTekrarla(
  projeId: string,
  kartId: string,
  derece: Derece,
  secenekler: TekrarSecenekleri,
): Promise<TekrarYaniti> {
  const govde: {
    derece: Derece;
    sure_ms?: number;
    istek_id: string;
    beklenen_son_tekrar: number | null;
  } = { derece, istek_id: secenekler.istekId, beklenen_son_tekrar: secenekler.beklenenSonTekrar };
  if (secenekler.sureMs !== undefined) {
    govde.sure_ms = Math.max(0, Math.min(600000, Math.round(secenekler.sureMs)));
  }
  return istek<TekrarYaniti>(
    `/api/kartlar/${encodeURIComponent(projeId)}/${encodeURIComponent(kartId)}/tekrar`,
    { yontem: 'POST', govde },
  );
}

/** Yalnızca verilen kaydı geri alır; o kaydın kartında daha yeni kayıt varsa 409 döner. */
export function tekrariGeriAl(kayitId: number): Promise<GeriAlYaniti> {
  return istek<GeriAlYaniti>('/api/kartlar/geri-al', { yontem: 'POST', govde: { kayit_id: kayitId } });
}

export function sonDegerlendirmeyiGetir(projeId: string | null, signal?: AbortSignal): Promise<SonYaniti> {
  const sorgu = projeId ? `?proje_id=${encodeURIComponent(projeId)}` : '';
  return istek<SonYaniti>(`/api/kartlar/son${sorgu}`, { signal });
}

export function tekKartiGetir(projeId: string, kartId: string, signal?: AbortSignal): Promise<Flashcard> {
  return istek<Flashcard>(
    `/api/kartlar/${encodeURIComponent(projeId)}/${encodeURIComponent(kartId)}`,
    { signal },
  );
}

export function kayitlilariGetir(signal?: AbortSignal): Promise<KayitliYaniti> {
  return istek<KayitliYaniti>('/api/kartlar/kayitli', { signal });
}

export function kartiKaydet(projeId: string, kartId: string, kayitli: boolean): Promise<void> {
  return istek<void>(
    `/api/kartlar/${encodeURIComponent(projeId)}/${encodeURIComponent(kartId)}/kayit`,
    { yontem: kayitli ? 'PUT' : 'DELETE' },
  );
}

export function istatistikGetir(
  projeId: string | null,
  konuId: string | null,
  signal?: AbortSignal,
): Promise<Istatistik> {
  const sorgu = new URLSearchParams();
  if (projeId) sorgu.set('proje_id', projeId);
  if (konuId) sorgu.set('konu_id', konuId);
  const ek = sorgu.toString();
  return istek<Istatistik>(`/api/kartlar/istatistik${ek ? `?${ek}` : ''}`, { signal });
}

export function gunKayitlariniGetir(gun: string, projeId: string | null, signal?: AbortSignal): Promise<GunYaniti> {
  const sorgu = projeId ? `?proje_id=${encodeURIComponent(projeId)}` : '';
  return istek<GunYaniti>(`/api/kartlar/gun/${encodeURIComponent(gun)}${sorgu}`, { signal });
}

export function ankiBaglantisi(projeId: string): string {
  return `/api/kartlar/anki?proje_id=${encodeURIComponent(projeId)}`;
}

export function yeniIstekId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

import { istek } from './istemci';
import type {
  CalismaOturumu, EtkinlikDegisikligi, EtkinlikGirdisi, EtkinlikKapsami, GorevDegisikligi, GorevGirdisi,
  HaftaOzeti, HedefDegisikligi, HedefGirdisi, OneriOgesi, Sohbet, TakvimAyarlari, TakvimBugun, TakvimDaveti,
  TakvimEtkinligi, TakvimGorevi, TakvimGorunumu, TakvimHedefi, TakvimHatirlatmasi, TopluGorevDegisikligi,
  PlanOnerisi, PlanOnerisiIstegi,
} from './tipler';

const KOK = '/api/takvim';

function kapsamSorgusu(k?: EtkinlikKapsami): string {
  if (!k || k.kapsam === 'tumu') return '';
  return `?kapsam=bu&gun=${encodeURIComponent(k.gun)}`;
}

export function takvimiGetir(baslangic: string, bitis: string, signal?: AbortSignal): Promise<TakvimGorunumu> {
  return istek<TakvimGorunumu>(
    `${KOK}?baslangic=${encodeURIComponent(baslangic)}&bitis=${encodeURIComponent(bitis)}`, { signal },
  );
}

export function takvimBugunuGetir(signal?: AbortSignal): Promise<TakvimBugun> {
  return istek<TakvimBugun>(`${KOK}/bugun`, { signal });
}

/** hafta: haftanın herhangi bir günü (YYYY-AA-GG). */
export function haftaOzetiniGetir(hafta: string): Promise<HaftaOzeti> {
  return istek<HaftaOzeti>(`${KOK}/ozet?hafta=${encodeURIComponent(hafta)}`);
}

export function gorevEkle(girdi: GorevGirdisi): Promise<TakvimGorevi> {
  return istek<TakvimGorevi>(`${KOK}/gorevler`, { yontem: 'POST', govde: girdi });
}
export function gorevGuncelle(id: string, degisiklik: GorevDegisikligi): Promise<TakvimGorevi> {
  return istek<TakvimGorevi>(`${KOK}/gorevler/${encodeURIComponent(id)}`, { yontem: 'PATCH', govde: degisiklik });
}
export function gorevSil(id: string): Promise<void> {
  return istek<void>(`${KOK}/gorevler/${encodeURIComponent(id)}`, { yontem: 'DELETE' });
}

/** Yanıt: oluşturulan etkinliğin ilk örneği. */
export function etkinlikEkle(girdi: EtkinlikGirdisi): Promise<TakvimEtkinligi> {
  return istek<TakvimEtkinligi>(`${KOK}/etkinlikler`, { yontem: 'POST', govde: girdi });
}
export function etkinlikGuncelle(
  id: string, degisiklik: EtkinlikDegisikligi, kapsam?: EtkinlikKapsami,
): Promise<TakvimEtkinligi> {
  return istek<TakvimEtkinligi>(`${KOK}/etkinlikler/${encodeURIComponent(id)}${kapsamSorgusu(kapsam)}`, {
    yontem: 'PATCH', govde: degisiklik,
  });
}
export function etkinlikSil(id: string, kapsam?: EtkinlikKapsami): Promise<void> {
  return istek<void>(`${KOK}/etkinlikler/${encodeURIComponent(id)}${kapsamSorgusu(kapsam)}`, { yontem: 'DELETE' });
}

export function hedefEkle(girdi: HedefGirdisi): Promise<TakvimHedefi> {
  return istek<TakvimHedefi>(`${KOK}/hedefler`, { yontem: 'POST', govde: girdi });
}
export function hedefGuncelle(id: string, degisiklik: HedefDegisikligi): Promise<TakvimHedefi> {
  return istek<TakvimHedefi>(`${KOK}/hedefler/${encodeURIComponent(id)}`, { yontem: 'PATCH', govde: degisiklik });
}
export function hedefSil(id: string): Promise<void> {
  return istek<void>(`${KOK}/hedefler/${encodeURIComponent(id)}`, { yontem: 'DELETE' });
}

/** ogeler boşsa ve tumu true ise bütün bekleyen öneriler. */
export function onerileriOnayla(ogeler: OneriOgesi[], tumu = false): Promise<void> {
  return istek<void>(`${KOK}/oneriler/onayla`, { yontem: 'POST', govde: tumu ? { ogeler: [], tumu: true } : { ogeler } });
}
export function onerileriReddet(ogeler: OneriOgesi[], tumu = false): Promise<void> {
  return istek<void>(`${KOK}/oneriler/reddet`, { yontem: 'POST', govde: tumu ? { ogeler: [], tumu: true } : { ogeler } });
}

export function calismaBaslat(girdi: { gorev_id?: string; proje_id?: string }): Promise<CalismaOturumu> {
  return istek<CalismaOturumu>(`${KOK}/calisma/basla`, { yontem: 'POST', govde: girdi });
}
export function calismaBitir(not?: string): Promise<CalismaOturumu> {
  return istek<CalismaOturumu>(`${KOK}/calisma/bitir`, { yontem: 'POST', govde: not ? { not } : {} });
}
export function calismayiDuraklat(): Promise<CalismaOturumu> {
  return istek<CalismaOturumu>(`${KOK}/calisma/duraklat`, { yontem: 'POST', govde: {} });
}
export function calismayaDevamEt(): Promise<CalismaOturumu> {
  return istek<CalismaOturumu>(`${KOK}/calisma/devam`, { yontem: 'POST', govde: {} });
}
export function aktifCalismayiGetir(): Promise<CalismaOturumu | null> {
  return istek<CalismaOturumu | null>(`${KOK}/calisma/aktif`);
}

export function davetleriGetir(): Promise<TakvimDaveti[]> {
  return istek<TakvimDaveti[]>(`${KOK}/davetler`);
}
export function davetiKapat(id: number): Promise<void> {
  return istek<void>(`${KOK}/davetler/${id}/kapat`, { yontem: 'POST' });
}

export function takvimAyarlariniGetir(): Promise<TakvimAyarlari> {
  return istek<TakvimAyarlari>(`${KOK}/ayarlar`);
}
export function takvimAyarlariniKaydet(ayarlar: TakvimAyarlari): Promise<TakvimAyarlari> {
  return istek<TakvimAyarlari>(`${KOK}/ayarlar`, { yontem: 'PUT', govde: ayarlar });
}

/** Takvim sohbetini döner; yoksa oluşturur. */
export function takvimSohbetiniAc(): Promise<Sohbet> {
  return istek<Sohbet>(`${KOK}/sohbet`, { yontem: 'POST' });
}

/** Odak sayacı başlayınca/bitince yayılan pencere olayı (bant ve sayfalar dinler). */
export const CALISMA_OLAYI = 'beyin:calisma-degisti';
export function calismaDegistiBildir(): void {
  window.dispatchEvent(new Event(CALISMA_OLAYI));
}

/** Birden çok görevi tek kayıtta değiştirir (plan uygulama ve geri alma). */
export function gorevleriTopluGuncelle(degisiklikler: TopluGorevDegisikligi[]): Promise<TakvimGorevi[]> {
  return istek<TakvimGorevi[]>(`${KOK}/gorevler/toplu`, { yontem: 'POST', govde: { degisiklikler } });
}

/** Boşluklara yerleştirme önerisi. Hiçbir şeyi değiştirmez. */
export function planOnerisiAl(girdi: PlanOnerisiIstegi = {}): Promise<PlanOnerisi> {
  return istek<PlanOnerisi>(`${KOK}/oneriler/plan`, { yontem: 'POST', govde: girdi });
}

/** Yaklaşan ve ertelenmiş hatırlatmalar (en çok gun_sayisi gün ileri). */
export function hatirlatmalariGetir(gunSayisi = 7, signal?: AbortSignal): Promise<TakvimHatirlatmasi[]> {
  return istek<TakvimHatirlatmasi[]>(`${KOK}/hatirlatmalar?gun_sayisi=${gunSayisi}`, { signal });
}

export function hatirlatmayiErtele(anahtar: string, dk = 10): Promise<void> {
  return istek<void>(`${KOK}/hatirlatmalar/ertele`, { yontem: 'POST', govde: { anahtar, dk } });
}

/** Ertelenmiş hatırlatmayı iptal eder. */
export function ertelemeyiKaldir(anahtar: string): Promise<void> {
  return istek<void>(`${KOK}/hatirlatmalar/kapat`, { yontem: 'POST', govde: { anahtar } });
}

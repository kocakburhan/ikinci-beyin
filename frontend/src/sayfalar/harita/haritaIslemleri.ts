/**
 * Harita üzerindeki saf işlemler (docs/ZIHIN-HARITASI.md §5.2).
 * Hepsi yeni nesne döner, girdiyi değiştirmez. Geçersiz istekte girdiyi aynen döner.
 * Kardeş sırası `dugumler` dizisindeki sıradır.
 * GÖVDELER YAPILACAK (işçi: agy-duzen). İmzalar sözleşmedir, değiştirme.
 */
import type { HaritaDugumu, HaritaKaydi, HaritaOku } from '../../api';
import { gecerliRenk } from './haritaRenkleri';
import type { DugumDegisikligi, HaritaVerisi } from './tipler';

const HEX_SINIR = 0x1000000;

function tekSatirYap(metin: string): string {
  return metin.replace(/\r?\n|\r/g, ' ');
}

function mevcutKimlikler(v: HaritaVerisi): Set<string> {
  const kume = new Set<string>();
  for (const d of v.dugumler) kume.add(d.id);
  for (const o of v.oklar) kume.add(o.id);
  return kume;
}

/** Mevcutlarla çakışmayan 6 haneli küçük onaltılık kimlik. */
export function yeniKimlik(mevcut: ReadonlySet<string>, rastgele: () => number = Math.random): string {
  let sayi = 0;
  for (let deneme = 0; deneme < 1000; deneme++) {
    const r = Math.min(0.999999999, Math.max(0, rastgele()));
    sayi = Math.floor(r * HEX_SINIR) & 0xffffff;
    const aday = sayi.toString(16).padStart(6, '0');
    if (!mevcut.has(aday)) return aday;
  }
  for (let ofset = 1; ofset < HEX_SINIR; ofset++) {
    const aday = ((sayi + ofset) & 0xffffff).toString(16).padStart(6, '0');
    if (!mevcut.has(aday)) return aday;
  }
  return '000000';
}

/** Boş başlıklı yeni kutu (yazan 'kullanici', oneri false) üstün son çocuğu olur. */
export function altDalEkle(v: HaritaVerisi, ustId: string, kimlik?: string): { veri: HaritaVerisi; id: string } {
  if (!v.dugumler.some((d) => d.id === ustId)) {
    return { veri: v, id: '' };
  }
  const mevcut = mevcutKimlikler(v);
  if (kimlik !== undefined && (kimlik === '' || mevcut.has(kimlik))) {
    return { veri: v, id: '' };
  }
  const id = kimlik ?? yeniKimlik(mevcut);
  const yeniDugum: HaritaDugumu = {
    id,
    ust: ustId,
    baslik: '',
    aciklama: '',
    renk: null,
    yazan: 'kullanici',
    oneri: false,
    ansiklopedi: [],
    kaynaklar: [],
  };
  return {
    veri: {
      ...v,
      dugumler: [...v.dugumler, yeniDugum],
    },
    id,
  };
}

/** Başlık/etiket içindeki yeni satırları boşluğa çevirir. */
export function dugumGuncelle(v: HaritaVerisi, id: string, degisiklik: DugumDegisikligi): HaritaVerisi {
  const indeks = v.dugumler.findIndex((d) => d.id === id);
  if (indeks === -1) return v;

  if (degisiklik.renk !== undefined && degisiklik.renk !== null && !gecerliRenk(degisiklik.renk)) {
    return v;
  }

  const eski = v.dugumler[indeks];
  const guncel: HaritaDugumu = {
    ...eski,
    ...(degisiklik.baslik !== undefined ? { baslik: tekSatirYap(degisiklik.baslik) } : {}),
    ...(degisiklik.aciklama !== undefined ? { aciklama: degisiklik.aciklama } : {}),
    ...(degisiklik.renk !== undefined
      ? { renk: degisiklik.renk === null ? null : degisiklik.renk.toUpperCase() }
      : {}),
    ...(degisiklik.ansiklopedi !== undefined ? { ansiklopedi: [...degisiklik.ansiklopedi] } : {}),
    ...(degisiklik.kaynaklar !== undefined ? { kaynaklar: [...degisiklik.kaynaklar] } : {}),
  };

  const dugumler = [...v.dugumler];
  dugumler[indeks] = guncel;
  return { ...v, dugumler };
}

/** Kutunun bütün alt kutularının kimlikleri (kendisi hariç). */
export function altKutular(v: HaritaVerisi, id: string): string[] {
  if (!v.dugumler.some((d) => d.id === id)) return [];

  const cocuklar = new Map<string, string[]>();
  for (const d of v.dugumler) {
    if (d.ust !== null) {
      const liste = cocuklar.get(d.ust) ?? [];
      liste.push(d.id);
      cocuklar.set(d.ust, liste);
    }
  }

  const sonuc: string[] = [];
  const gorulen = new Set<string>([id]);
  const kuyruk = [...(cocuklar.get(id) ?? [])];
  while (kuyruk.length > 0) {
    const simdiki = kuyruk.shift()!;
    if (gorulen.has(simdiki)) continue;
    gorulen.add(simdiki);
    sonuc.push(simdiki);
    for (const c of cocuklar.get(simdiki) ?? []) {
      if (!gorulen.has(c)) kuyruk.push(c);
    }
  }
  return sonuc;
}

/** Kutuyu alt kutularıyla ve bunlara bağlı oklarla siler. Kök silinmez. */
export function dugumSil(v: HaritaVerisi, id: string): HaritaVerisi {
  const hedef = v.dugumler.find((d) => d.id === id);
  if (!hedef || hedef.id === 'kok' || hedef.ust === null) return v;

  const silinecekler = new Set<string>([id, ...altKutular(v, id)]);
  return {
    dugumler: v.dugumler.filter((d) => !silinecekler.has(d.id)),
    oklar: v.oklar.filter((o) => !silinecekler.has(o.kaynak) && !silinecekler.has(o.hedef)),
  };
}

/** Kök taşınamaz; kendine, kendi alt kutusuna ya da zaten üstü olan kutuya taşınamaz. */
export function tasimaGecerliMi(v: HaritaVerisi, id: string, yeniUst: string): boolean {
  const dugum = v.dugumler.find((d) => d.id === id);
  const hedef = v.dugumler.find((d) => d.id === yeniUst);
  if (!dugum || !hedef) return false;
  if (dugum.id === 'kok' || dugum.ust === null) return false;
  if (id === yeniUst || dugum.ust === yeniUst) return false;
  if (altKutular(v, id).includes(yeniUst)) return false;
  return true;
}

/** Kutu yeni üstün son çocuğu olur. */
export function tasi(v: HaritaVerisi, id: string, yeniUst: string): HaritaVerisi {
  if (!tasimaGecerliMi(v, id, yeniUst)) return v;
  const dugum = v.dugumler.find((d) => d.id === id)!;
  const kalan = v.dugumler.filter((d) => d.id !== id);
  return {
    ...v,
    dugumler: [...kalan, { ...dugum, ust: yeniUst }],
  };
}

export function kardesSirasi(v: HaritaVerisi, id: string): { ilk: boolean; son: boolean } {
  const dugum = v.dugumler.find((d) => d.id === id);
  if (!dugum || dugum.ust === null) return { ilk: true, son: true };
  const kardesler = v.dugumler.filter((d) => d.ust === dugum.ust);
  const idx = kardesler.findIndex((d) => d.id === id);
  return {
    ilk: idx <= 0,
    son: idx === kardesler.length - 1,
  };
}

/** Önceki (-1) ya da sonraki (1) kardeşle yer değiştirir. */
export function kardesSirasiDegistir(v: HaritaVerisi, id: string, yon: -1 | 1): HaritaVerisi {
  const dugum = v.dugumler.find((d) => d.id === id);
  if (!dugum || dugum.ust === null) return v;

  const kardesIndeksleri: number[] = [];
  for (let i = 0; i < v.dugumler.length; i++) {
    if (v.dugumler[i].ust === dugum.ust) kardesIndeksleri.push(i);
  }

  const kendiKonumu = kardesIndeksleri.findIndex((i) => v.dugumler[i].id === id);
  const hedefKonumu = kendiKonumu + yon;
  if (kendiKonumu === -1 || hedefKonumu < 0 || hedefKonumu >= kardesIndeksleri.length) {
    return v;
  }

  const a = kardesIndeksleri[kendiKonumu];
  const b = kardesIndeksleri[hedefKonumu];
  const dugumler = [...v.dugumler];
  [dugumler[a], dugumler[b]] = [dugumler[b], dugumler[a]];
  return { ...v, dugumler };
}

/** Üstü de öneriyse false. */
export function oneriOnaylanabilirMi(v: HaritaVerisi, id: string): boolean {
  const dugum = v.dugumler.find((d) => d.id === id);
  if (!dugum || !dugum.oneri) return false;
  if (dugum.ust === null) return true;
  const ust = v.dugumler.find((d) => d.id === dugum.ust);
  return ust ? !ust.oneri : false;
}

export function oneriOnayla(v: HaritaVerisi, id: string): HaritaVerisi {
  if (!oneriOnaylanabilirMi(v, id)) return v;
  return {
    ...v,
    dugumler: v.dugumler.map((d) => (d.id === id ? { ...d, oneri: false } : d)),
  };
}

/** Öneriyi alt kutularıyla ve bağlı oklarla siler. */
export function oneriReddet(v: HaritaVerisi, id: string): HaritaVerisi {
  const dugum = v.dugumler.find((d) => d.id === id);
  if (!dugum || !dugum.oneri || dugum.id === 'kok' || dugum.ust === null) return v;
  return dugumSil(v, id);
}

/** Kendine ok ve aynı yönde ikinci ok olmaz (id null döner). */
export function okEkle(
  v: HaritaVerisi, kaynak: string, hedef: string, etiket: string, kimlik?: string,
): { veri: HaritaVerisi; id: string | null } {
  if (kaynak === hedef) return { veri: v, id: null };
  if (!v.dugumler.some((d) => d.id === kaynak) || !v.dugumler.some((d) => d.id === hedef)) {
    return { veri: v, id: null };
  }
  if (v.oklar.some((o) => o.kaynak === kaynak && o.hedef === hedef)) {
    return { veri: v, id: null };
  }
  const mevcut = mevcutKimlikler(v);
  if (kimlik !== undefined && (kimlik === '' || mevcut.has(kimlik))) {
    return { veri: v, id: null };
  }

  const id = kimlik ?? yeniKimlik(mevcut);
  const yeniOk: HaritaOku = {
    id,
    kaynak,
    hedef,
    etiket: tekSatirYap(etiket),
    yazan: 'kullanici',
    oneri: false,
  };
  return {
    veri: { ...v, oklar: [...v.oklar, yeniOk] },
    id,
  };
}

export function okGuncelle(v: HaritaVerisi, id: string, etiket: string): HaritaVerisi {
  const indeks = v.oklar.findIndex((o) => o.id === id);
  if (indeks === -1) return v;
  const oklar = [...v.oklar];
  oklar[indeks] = { ...oklar[indeks], etiket: tekSatirYap(etiket) };
  return { ...v, oklar };
}

export function okSil(v: HaritaVerisi, id: string): HaritaVerisi {
  if (!v.oklar.some((o) => o.id === id)) return v;
  return {
    ...v,
    oklar: v.oklar.filter((o) => o.id !== id),
  };
}

export function okOneriOnayla(v: HaritaVerisi, id: string): HaritaVerisi {
  const ok = v.oklar.find((o) => o.id === id);
  if (!ok || !ok.oneri) return v;
  return {
    ...v,
    oklar: v.oklar.map((o) => (o.id === id ? { ...o, oneri: false } : o)),
  };
}

export function okOneriReddet(v: HaritaVerisi, id: string): HaritaVerisi {
  const ok = v.oklar.find((o) => o.id === id);
  if (!ok || !ok.oneri) return v;
  return okSil(v, id);
}

/** Bekleyen öneriler: önce kutular (dosya sırası), sonra oklar. */
export function bekleyenOneriler(v: HaritaVerisi): Array<{ tur: 'dugum' | 'ok'; id: string }> {
  return [
    ...v.dugumler.filter((d) => d.oneri).map((d) => ({ tur: 'dugum' as const, id: d.id })),
    ...v.oklar.filter((o) => o.oneri).map((o) => ({ tur: 'ok' as const, id: o.id })),
  ];
}

/** PUT gövdesi: yazan alanları çıkarılır. */
export function kayitOlustur(v: HaritaVerisi, surum: string): HaritaKaydi {
  return {
    surum,
    dugumler: v.dugumler.map(({ yazan: _yazan, ...kalan }) => ({
      ...kalan,
      ansiklopedi: [...kalan.ansiklopedi],
      kaynaklar: [...kalan.kaynaklar],
    })),
    oklar: v.oklar.map(({ yazan: _yazan, ...kalan }) => ({ ...kalan })),
  };
}

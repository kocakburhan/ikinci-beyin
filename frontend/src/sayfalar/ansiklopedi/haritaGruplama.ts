import {
  MAX_OLCEK,
  MIN_OLCEK,
  type HaritaKamera,
  type HaritaSayfaOzeti,
  type KenarBosluklari,
} from './haritaFizigi';
import type { WikiHaritaDonemi } from './tipler';

export const DONEMLER_USTU_ID = '__donemler_ustu__';
export const DONEMLER_USTU_BASLIK = 'Dönemler üstü';
export const DIGER_KONU_ID = '__diger__';
export const DIGER_KONU_BASLIK = 'Diğer';

export interface GrupBaglantisi {
  kaynak: string;
  hedef: string;
  sayi: number;
}

export interface DonemBalonu {
  id: string;
  baslik: string;
  yilAraligi: string;
  baslangic: number | null;
  bitis: number | null;
  donemlerUstuMu: boolean;
  sayfaIdleri: string[];
  maddeSayisi: number;
  altDonemSayisi: number;
}

export interface DonemGrubuSonucu {
  balonlar: DonemBalonu[];
  baglantilar: GrupBaglantisi[];
  sayfaDonemHaritasi: Map<string, string>;
}

export interface KonuBalonu {
  id: string;
  baslik: string;
  digerMi: boolean;
  sayfaIdleri: string[];
  maddeSayisi: number;
}

export interface KonuGrubuSonucu {
  balonlar: KonuBalonu[];
  baglantilar: GrupBaglantisi[];
  sayfaKonuHaritasi: Map<string, string>;
}

export interface KonumluBalon {
  id: string;
  baslik: string;
  altMetin: string;
  maddeSayisi: number;
  ozelGrupMu: boolean;
  renkIndeksi: number;
  x: number;
  y: number;
  yaricap: number;
}

function yilBicimle(yil: number): string {
  if (yil < 0) return `MÖ ${Math.abs(yil)}`;
  return String(yil);
}

/**
 * Dönem başlangıç/bitiş yıllarını okunaklı aralığa çevirir.
 */
export function donemYilAraligi(baslangic: number | null, bitis: number | null): string {
  if (baslangic !== null && bitis !== null) {
    if (baslangic === bitis) return yilBicimle(baslangic);
    return `${yilBicimle(baslangic)}–${yilBicimle(bitis)}`;
  }
  if (baslangic !== null) return `${yilBicimle(baslangic)}–…`;
  if (bitis !== null) return `…–${yilBicimle(bitis)}`;
  return '';
}

function donemKarsilastir(
  a: WikiHaritaDonemi,
  b: WikiHaritaDonemi,
  siraIndeksi?: ReadonlyMap<string, number>,
): number {
  const aVar = a.baslangic !== null;
  const bVar = b.baslangic !== null;
  if (aVar && bVar && a.baslangic !== b.baslangic) {
    return a.baslangic! - b.baslangic!;
  }
  if (aVar !== bVar) {
    return aVar ? -1 : 1;
  }

  const aBitisVar = a.bitis !== null;
  const bBitisVar = b.bitis !== null;
  if (aBitisVar && bBitisVar && a.bitis !== b.bitis) {
    return a.bitis! - b.bitis!;
  }
  if (aBitisVar !== bBitisVar) {
    return aBitisVar ? -1 : 1;
  }

  if (siraIndeksi) {
    const ai = siraIndeksi.get(a.id) ?? Number.MAX_SAFE_INTEGER;
    const bi = siraIndeksi.get(b.id) ?? Number.MAX_SAFE_INTEGER;
    if (ai !== bi) return ai - bi;
  }

  const baslikFarki = a.baslik.localeCompare(b.baslik, 'tr');
  if (baslikFarki !== 0) return baslikFarki;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Bir dönemin üst dönem zincirini izleyerek kök dönem kimliğini bulur.
 * Döngülere karşı korumalı ve deterministiktir.
 */
export function kokDonemBul(
  donemId: string,
  donemHaritasi: ReadonlyMap<string, WikiHaritaDonemi>,
): WikiHaritaDonemi | null {
  const baslangic = donemHaritasi.get(donemId);
  if (!baslangic) return null;

  const yol: WikiHaritaDonemi[] = [];
  const yolIndeksi = new Map<string, number>();
  let mevcut: WikiHaritaDonemi | undefined = baslangic;

  while (mevcut) {
    const oncekiIdx = yolIndeksi.get(mevcut.id);
    if (oncekiIdx !== undefined) {
      // Döngü bulundu: döngüdeki öğeler arasından deterministik olarak en erken / en küçük kimlikliyi seç
      const dongu = yol.slice(oncekiIdx);
      dongu.sort((a, b) => donemKarsilastir(a, b));
      return dongu[0] ?? baslangic;
    }

    yolIndeksi.set(mevcut.id, yol.length);
    yol.push(mevcut);

    if (!mevcut.ust_donem) {
      return mevcut;
    }

    const ust = donemHaritasi.get(mevcut.ust_donem);
    if (!ust) {
      // Üst dönem listede yoksa mevcut dönem kök kabul edilir
      return mevcut;
    }
    mevcut = ust;
  }

  return baslangic;
}

/**
 * Bir sayfanın atanacağı kök dönem kimliğini belirler.
 * Birden çok dönemi varsa en erken başlayan kök dönem seçilir.
 * Dönemi yoksa DONEMLER_USTU_ID döner.
 */
export function sayfaKokDonemiBul(
  sayfa: HaritaSayfaOzeti,
  donemHaritasi: ReadonlyMap<string, WikiHaritaDonemi>,
  siraIndeksi?: ReadonlyMap<string, number>,
): string {
  const adayKimlikler: string[] = [];
  if (Array.isArray(sayfa.donemler)) {
    for (const id of sayfa.donemler) {
      if (id) adayKimlikler.push(id);
    }
  }
  if (sayfa.tip === 'donem' && donemHaritasi.has(sayfa.id)) {
    adayKimlikler.push(sayfa.id);
  }

  if (adayKimlikler.length === 0) {
    return DONEMLER_USTU_ID;
  }

  const kokler = new Map<string, WikiHaritaDonemi>();
  for (const adayId of adayKimlikler) {
    const kok = kokDonemBul(adayId, donemHaritasi);
    if (kok && !kokler.has(kok.id)) {
      kokler.set(kok.id, kok);
    }
  }

  if (kokler.size === 0) {
    return DONEMLER_USTU_ID;
  }

  const siraliKokler = Array.from(kokler.values()).sort((a, b) =>
    donemKarsilastir(a, b, siraIndeksi),
  );
  return siraliKokler[0].id;
}

function birlesikGrupBaglantilariHesapla(
  sayfalar: readonly HaritaSayfaOzeti[],
  sayfaGrupHaritasi: ReadonlyMap<string, string>,
): GrupBaglantisi[] {
  const tekilSayfaCiftleri = new Set<string>();
  const grupCiftSayilari = new Map<string, { kaynak: string; hedef: string; sayi: number }>();

  for (const sayfa of sayfalar) {
    const gA = sayfaGrupHaritasi.get(sayfa.id);
    if (!gA) continue;
    for (const hedefId of sayfa.baglantilar) {
      if (!hedefId || hedefId === sayfa.id) continue;
      const gB = sayfaGrupHaritasi.get(hedefId);
      if (!gB || gA === gB) continue;

      const sayfaCifti =
        sayfa.id < hedefId ? `${sayfa.id}\u0000${hedefId}` : `${hedefId}\u0000${sayfa.id}`;
      if (tekilSayfaCiftleri.has(sayfaCifti)) continue;
      tekilSayfaCiftleri.add(sayfaCifti);

      const [kaynak, hedef] = gA < gB ? [gA, gB] : [gB, gA];
      const anahtar = `${kaynak}\u0000${hedef}`;
      const mevcut = grupCiftSayilari.get(anahtar);
      if (mevcut) {
        mevcut.sayi += 1;
      } else {
        grupCiftSayilari.set(anahtar, { kaynak, hedef, sayi: 1 });
      }
    }
  }

  return Array.from(grupCiftSayilari.values()).sort((a, b) => {
    if (a.kaynak !== b.kaynak) return a.kaynak < b.kaynak ? -1 : 1;
    return a.hedef < b.hedef ? -1 : a.hedef > b.hedef ? 1 : 0;
  });
}

/**
 * Düzey 0: Sayfaları kök dönemlere ve "Dönemler üstü" balonuna gruplar,
 * dönemler arası birleşik bağlantıları hesaplar.
 */
export function donemGruplariniHesapla(
  sayfalar: readonly HaritaSayfaOzeti[],
  donemListesi: readonly WikiHaritaDonemi[] = [],
): DonemGrubuSonucu {
  const donemHaritasi = new Map<string, WikiHaritaDonemi>();
  const siraIndeksi = new Map<string, number>();

  donemListesi.forEach((d, idx) => {
    if (d && d.id && !donemHaritasi.has(d.id)) {
      donemHaritasi.set(d.id, d);
      siraIndeksi.set(d.id, idx);
    }
  });

  // Her kök dönemin kaç alt dönemi olduğunu say
  const altDonemSayilari = new Map<string, number>();
  for (const d of donemHaritasi.values()) {
    const kok = kokDonemBul(d.id, donemHaritasi);
    if (kok && kok.id !== d.id) {
      altDonemSayilari.set(kok.id, (altDonemSayilari.get(kok.id) ?? 0) + 1);
    }
  }

  const tekilSayfalar: HaritaSayfaOzeti[] = [];
  const gorulenIdler = new Set<string>();
  for (const s of sayfalar) {
    if (!s.id || gorulenIdler.has(s.id)) continue;
    gorulenIdler.add(s.id);
    tekilSayfalar.push(s);
  }

  const sayfaDonemHaritasi = new Map<string, string>();
  const grupSayfalari = new Map<string, string[]>();

  for (const sayfa of tekilSayfalar) {
    const kokId = sayfaKokDonemiBul(sayfa, donemHaritasi, siraIndeksi);
    sayfaDonemHaritasi.set(sayfa.id, kokId);
    const liste = grupSayfalari.get(kokId);
    if (liste) {
      liste.push(sayfa.id);
    } else {
      grupSayfalari.set(kokId, [sayfa.id]);
    }
  }

  const donemBalonlari: DonemBalonu[] = [];
  let donemlerUstuBalonu: DonemBalonu | null = null;

  for (const [kokId, sayfaIdleri] of grupSayfalari.entries()) {
    if (sayfaIdleri.length === 0) continue;
    if (kokId === DONEMLER_USTU_ID) {
      donemlerUstuBalonu = {
        id: DONEMLER_USTU_ID,
        baslik: DONEMLER_USTU_BASLIK,
        yilAraligi: '',
        baslangic: null,
        bitis: null,
        donemlerUstuMu: true,
        sayfaIdleri,
        maddeSayisi: sayfaIdleri.length,
        altDonemSayisi: 0,
      };
      continue;
    }

    const donem = donemHaritasi.get(kokId);
    if (!donem) continue;

    donemBalonlari.push({
      id: donem.id,
      baslik: donem.baslik,
      yilAraligi: donemYilAraligi(donem.baslangic, donem.bitis),
      baslangic: donem.baslangic,
      bitis: donem.bitis,
      donemlerUstuMu: false,
      sayfaIdleri,
      maddeSayisi: sayfaIdleri.length,
      altDonemSayisi: altDonemSayilari.get(donem.id) ?? 0,
    });
  }

  donemBalonlari.sort((a, b) => {
    const da = donemHaritasi.get(a.id)!;
    const db = donemHaritasi.get(b.id)!;
    return donemKarsilastir(da, db, siraIndeksi);
  });

  if (donemlerUstuBalonu) {
    donemBalonlari.push(donemlerUstuBalonu);
  }

  const baglantilar = birlesikGrupBaglantilariHesapla(tekilSayfalar, sayfaDonemHaritasi);

  return {
    balonlar: donemBalonlari,
    baglantilar,
    sayfaDonemHaritasi,
  };
}

interface AgirlikliGraf {
  n: number;
  komsular: Array<Map<number, number>>; // i -> (j -> agirlik); öz-döngüler i === j burada olabilir
  derece: number[];
  m2: number; // 2 * toplam kenar ağırlığı
}

function louvainFazBir(graf: AgirlikliGraf): { topluluk: number[]; degisti: boolean } {
  const { n, komsular, derece, m2 } = graf;
  const topluluk = Array.from({ length: n }, (_, i) => i);
  if (n <= 1 || m2 <= 0) {
    return { topluluk, degisti: false };
  }

  const sigmaTot = derece.slice();
  let herhangiBirDegisim = false;
  const maxTur = 25;

  for (let tur = 0; tur < maxTur; tur += 1) {
    let turdaDegisti = false;

    for (let i = 0; i < n; i += 1) {
      const ki = derece[i];
      if (ki <= 0) continue;

      const eskiC = topluluk[i];
      sigmaTot[eskiC] -= ki;

      // Düğüm i'nin her komşu topluluğa olan kenar ağırlığı (öz-döngü hariç)
      const komsuAgirlik = new Map<number, number>();
      komsuAgirlik.set(eskiC, 0);

      for (const [j, w] of komsular[i].entries()) {
        if (j === i) continue;
        const cj = topluluk[j];
        komsuAgirlik.set(cj, (komsuAgirlik.get(cj) ?? 0) + w);
      }

      // Deterministik eşitlik bozma için aday toplulukları küçükten büyüğe sırala
      const adaylar = Array.from(komsuAgirlik.keys()).sort((a, b) => a - b);

      let enIyiC = eskiC;
      let enIyiKazanc = (komsuAgirlik.get(eskiC) ?? 0) - (sigmaTot[eskiC] * ki) / m2;

      for (const c of adaylar) {
        if (c === eskiC) continue;
        const kIn = komsuAgirlik.get(c) ?? 0;
        const kazanc = kIn - (sigmaTot[c] * ki) / m2;
        if (kazanc > enIyiKazanc + 1e-9) {
          enIyiKazanc = kazanc;
          enIyiC = c;
        }
      }

      topluluk[i] = enIyiC;
      sigmaTot[enIyiC] += ki;

      if (enIyiC !== eskiC) {
        turdaDegisti = true;
        herhangiBirDegisim = true;
      }
    }

    if (!turdaDegisti) break;
  }

  return { topluluk, degisti: herhangiBirDegisim };
}

function grafiSikistir(
  graf: AgirlikliGraf,
  topluluk: readonly number[],
): { yeniGraf: AgirlikliGraf; esleme: number[] } {
  const eskiYeni = new Map<number, number>();
  const esleme = new Array<number>(graf.n);
  let yeniN = 0;

  for (let i = 0; i < graf.n; i += 1) {
    const c = topluluk[i];
    let yeniC = eskiYeni.get(c);
    if (yeniC === undefined) {
      yeniC = yeniN++;
      eskiYeni.set(c, yeniC);
    }
    esleme[i] = yeniC;
  }

  const komsular: Array<Map<number, number>> = Array.from({ length: yeniN }, () => new Map());
  const derece = new Array<number>(yeniN).fill(0);

  for (let i = 0; i < graf.n; i += 1) {
    const ci = esleme[i];
    for (const [j, w] of graf.komsular[i].entries()) {
      const cj = esleme[j];
      if (j < i) continue; // Her yönsüz kenarı tek kez işle
      if (i === j) {
        // Öz-döngü ağırlığı
        komsular[ci].set(ci, (komsular[ci].get(ci) ?? 0) + w);
        derece[ci] += w;
      } else if (ci === cj) {
        // Aynı topluluk içi kenar -> süper-düğümde 2*w dereceli öz-döngü
        komsular[ci].set(ci, (komsular[ci].get(ci) ?? 0) + 2 * w);
        derece[ci] += 2 * w;
      } else {
        komsular[ci].set(cj, (komsular[ci].get(cj) ?? 0) + w);
        komsular[cj].set(ci, (komsular[cj].get(ci) ?? 0) + w);
        derece[ci] += w;
        derece[cj] += w;
      }
    }
  }

  let m2 = 0;
  for (let i = 0; i < yeniN; i += 1) m2 += derece[i];

  return {
    yeniGraf: { n: yeniN, komsular, derece, m2 },
    esleme,
  };
}

/**
 * Sabit düğüm sırasıyla deterministik ağırlıksız Louvain topluluk bulma.
 * Aynı girdiyle her zaman aynı toplulukları üretir.
 */
export function deterministikToplulukBul(
  dugumIdleri: readonly string[],
  kenarlar: ReadonlyArray<readonly [string, string]>,
): Map<string, number> {
  const siraliIdler = Array.from(new Set(dugumIdleri)).sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
  const n = siraliIdler.length;
  const sonuc = new Map<string, number>();
  if (n === 0) return sonuc;

  const indeks = new Map<string, number>();
  siraliIdler.forEach((id, i) => indeks.set(id, i));

  const komsular: Array<Map<number, number>> = Array.from({ length: n }, () => new Map());
  const derece = new Array<number>(n).fill(0);
  let m2 = 0;

  for (const [uId, vId] of kenarlar) {
    if (uId === vId) continue;
    const u = indeks.get(uId);
    const v = indeks.get(vId);
    if (u === undefined || v === undefined) continue;
    if (komsular[u].has(v)) continue;
    komsular[u].set(v, 1);
    komsular[v].set(u, 1);
    derece[u] += 1;
    derece[v] += 1;
    m2 += 2;
  }

  let mevcutGraf: AgirlikliGraf = { n, komsular, derece, m2 };
  let dugumToplulugu = Array.from({ length: n }, (_, i) => i);

  const maxSeviye = 4;
  for (let seviye = 0; seviye < maxSeviye; seviye += 1) {
    const { topluluk, degisti } = louvainFazBir(mevcutGraf);
    if (!degisti) break;

    const { yeniGraf, esleme } = grafiSikistir(mevcutGraf, topluluk);
    for (let i = 0; i < n; i += 1) {
      dugumToplulugu[i] = esleme[dugumToplulugu[i]];
    }

    if (yeniGraf.n <= 1 || yeniGraf.n >= mevcutGraf.n) break;
    mevcutGraf = yeniGraf;
  }

  // Topluluk kimliklerini 0..k-1 aralığında yeniden numaralandır
  const norm = new Map<number, number>();
  let sayac = 0;
  for (let i = 0; i < n; i += 1) {
    const c = dugumToplulugu[i];
    let nc = norm.get(c);
    if (nc === undefined) {
      nc = sayac++;
      norm.set(c, nc);
    }
    sonuc.set(siraliIdler[i], nc);
  }

  return sonuc;
}

/**
 * Düzey 1: Bir dönemin maddelerini dönem içi bağlantılara göre deterministik konu kümelerine ayırır.
 * Tek maddelik kümeler "Diğer" kümesinde toplanır (dönemde tek 1 madde yoksa).
 * Küme adı: küme içi derecesi en yüksek iki maddenin başlığı "A · B" (tek ise "A").
 */
export function konuGruplariniHesapla(
  donemSayfalari: readonly HaritaSayfaOzeti[],
): KonuGrubuSonucu {
  const tekilSayfalar: HaritaSayfaOzeti[] = [];
  const sayfaHaritasi = new Map<string, HaritaSayfaOzeti>();
  for (const s of donemSayfalari) {
    if (!s.id || sayfaHaritasi.has(s.id)) continue;
    sayfaHaritasi.set(s.id, s);
    tekilSayfalar.push(s);
  }

  if (tekilSayfalar.length === 0) {
    return {
      balonlar: [],
      baglantilar: [],
      sayfaKonuHaritasi: new Map(),
    };
  }

  // Dönemde yalnızca 1 madde varsa tek konu olarak kendi başlığıyla göster
  if (tekilSayfalar.length === 1) {
    const tek = tekilSayfalar[0];
    const konuId = `konu-${tek.id}`;
    const sayfaKonuHaritasi = new Map<string, string>([[tek.id, konuId]]);
    return {
      balonlar: [
        {
          id: konuId,
          baslik: tek.baslik,
          digerMi: false,
          sayfaIdleri: [tek.id],
          maddeSayisi: 1,
        },
      ],
      baglantilar: [],
      sayfaKonuHaritasi,
    };
  }

  // Dönem içi yönsüz kenarları çıkar
  const kenarlar: Array<[string, string]> = [];
  const gorulenCiftler = new Set<string>();
  const donemIciDerece = new Map<string, number>();

  for (const s of tekilSayfalar) {
    donemIciDerece.set(s.id, 0);
  }

  for (const s of tekilSayfalar) {
    for (const hedefId of s.baglantilar) {
      if (!hedefId || hedefId === s.id || !sayfaHaritasi.has(hedefId)) continue;
      const [a, b] = s.id < hedefId ? [s.id, hedefId] : [hedefId, s.id];
      const anahtar = `${a}\u0000${b}`;
      if (gorulenCiftler.has(anahtar)) continue;
      gorulenCiftler.add(anahtar);
      kenarlar.push([a, b]);
      donemIciDerece.set(a, (donemIciDerece.get(a) ?? 0) + 1);
      donemIciDerece.set(b, (donemIciDerece.get(b) ?? 0) + 1);
    }
  }

  const toplulukHaritasi = deterministikToplulukBul(
    tekilSayfalar.map((s) => s.id),
    kenarlar,
  );

  const gruplar = new Map<number, string[]>();
  for (const [sayfaId, toplulukNo] of toplulukHaritasi.entries()) {
    const liste = gruplar.get(toplulukNo);
    if (liste) {
      liste.push(sayfaId);
    } else {
      gruplar.set(toplulukNo, [sayfaId]);
    }
  }

  const normalKonular: KonuBalonu[] = [];
  const digerIdler: string[] = [];

  for (const uyeler of gruplar.values()) {
    if (uyeler.length <= 1) {
      digerIdler.push(...uyeler);
      continue;
    }

    const uyeSeti = new Set(uyeler);
    const kumeIciDerece = new Map<string, number>();
    for (const id of uyeler) kumeIciDerece.set(id, 0);

    for (const [a, b] of kenarlar) {
      if (uyeSeti.has(a) && uyeSeti.has(b)) {
        kumeIciDerece.set(a, (kumeIciDerece.get(a) ?? 0) + 1);
        kumeIciDerece.set(b, (kumeIciDerece.get(b) ?? 0) + 1);
      }
    }

    const siraliUyeler = [...uyeler].sort((a, b) => {
      const kumeFark = (kumeIciDerece.get(b) ?? 0) - (kumeIciDerece.get(a) ?? 0);
      if (kumeFark !== 0) return kumeFark;
      const donemFark = (donemIciDerece.get(b) ?? 0) - (donemIciDerece.get(a) ?? 0);
      if (donemFark !== 0) return donemFark;
      const sa = sayfaHaritasi.get(a)!;
      const sb = sayfaHaritasi.get(b)!;
      const baslikFark = sa.baslik.localeCompare(sb.baslik, 'tr');
      if (baslikFark !== 0) return baslikFark;
      return a < b ? -1 : a > b ? 1 : 0;
    });

    const birinci = sayfaHaritasi.get(siraliUyeler[0])!;
    const ikinci = siraliUyeler.length >= 2 ? sayfaHaritasi.get(siraliUyeler[1])! : null;
    const baslik = ikinci ? `${birinci.baslik} · ${ikinci.baslik}` : birinci.baslik;
    const konuId = `konu-${siraliUyeler[0]}`;

    normalKonular.push({
      id: konuId,
      baslik,
      digerMi: false,
      sayfaIdleri: siraliUyeler,
      maddeSayisi: siraliUyeler.length,
    });
  }

  normalKonular.sort((a, b) => {
    if (b.maddeSayisi !== a.maddeSayisi) return b.maddeSayisi - a.maddeSayisi;
    const baslikFark = a.baslik.localeCompare(b.baslik, 'tr');
    if (baslikFark !== 0) return baslikFark;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  if (digerIdler.length > 0) {
    digerIdler.sort((a, b) => {
      const sa = sayfaHaritasi.get(a)!;
      const sb = sayfaHaritasi.get(b)!;
      const baslikFark = sa.baslik.localeCompare(sb.baslik, 'tr');
      if (baslikFark !== 0) return baslikFark;
      return a < b ? -1 : a > b ? 1 : 0;
    });

    normalKonular.push({
      id: DIGER_KONU_ID,
      baslik: DIGER_KONU_BASLIK,
      digerMi: true,
      sayfaIdleri: digerIdler,
      maddeSayisi: digerIdler.length,
    });
  }

  const sayfaKonuHaritasi = new Map<string, string>();
  for (const konu of normalKonular) {
    for (const sayfaId of konu.sayfaIdleri) {
      sayfaKonuHaritasi.set(sayfaId, konu.id);
    }
  }

  const baglantilar = birlesikGrupBaglantilariHesapla(tekilSayfalar, sayfaKonuHaritasi);

  return {
    balonlar: normalKonular,
    baglantilar,
    sayfaKonuHaritasi,
  };
}

/**
 * Bir konu kümesindeki maddelerden küme dışına (tüm sayfalar içinde) bağlantısı olanları bulur.
 */
export function disBaglantiliMaddeleriBul(
  kumeIdleri: ReadonlySet<string>,
  tumSayfalar: readonly HaritaSayfaOzeti[],
): Set<string> {
  const gecerliIdler = new Set(tumSayfalar.map((s) => s.id));
  const disBaglantili = new Set<string>();

  for (const s of tumSayfalar) {
    const icerdeMi = kumeIdleri.has(s.id);
    for (const hedefId of s.baglantilar) {
      if (!hedefId || hedefId === s.id || !gecerliIdler.has(hedefId)) continue;
      const hedefIcerdeMi = kumeIdleri.has(hedefId);
      if (icerdeMi && !hedefIcerdeMi) {
        disBaglantili.add(s.id);
      } else if (!icerdeMi && hedefIcerdeMi) {
        disBaglantili.add(hedefId);
      }
    }
  }

  return disBaglantili;
}

export interface HamBalonOgesi {
  id: string;
  baslik: string;
  altMetin: string;
  maddeSayisi: number;
  ozelGrupMu: boolean;
}

const MIN_BALON_YARICAP = 36;
const MAX_BALON_YARICAP = 78;

/**
 * Balon yarıçapını madde sayısının kareköküne göre hesaplar.
 */
export function balonYaricapiHesapla(maddeSayisi: number, maxMaddeSayisi: number): number {
  const guvenliMax = Math.max(1, maxMaddeSayisi);
  const guvenliSayi = Math.max(1, maddeSayisi);
  if (guvenliMax === 1) return 52;
  const oran = Math.sqrt(guvenliSayi) / Math.sqrt(guvenliMax);
  return MIN_BALON_YARICAP + (MAX_BALON_YARICAP - MIN_BALON_YARICAP) * oran;
}

/**
 * Dönem (kronolojik) veya konu balonlarını dar ekranda dikey, geniş ekranda yatay
 * düzenli ve çakışmasız konumlara yerleştirir.
 */
export function balonYerlesimiHesapla(
  ogeler: readonly HamBalonOgesi[],
  genislik: number,
  yukseklik: number,
  duzen: 'kronolojik' | 'konu',
): KonumluBalon[] {
  if (ogeler.length === 0) return [];

  const maxSayi = Math.max(1, ...ogeler.map((o) => o.maddeSayisi));
  const yaricaplar = ogeler.map((o) =>
    ogeler.length === 1 ? 64 : balonYaricapiHesapla(o.maddeSayisi, maxSayi),
  );

  const darEkran = genislik < 640 || genislik < yukseklik * 0.9;
  const konumlar: Array<{ x: number; y: number }> = [];

  if (darEkran) {
    // Dikey akış (telefon / portre): yukarıdan aşağı kronolojik veya büyüklük sırası
    const dikeyBosluk = 34;
    let mevcutY = 0;
    for (let i = 0; i < ogeler.length; i += 1) {
      const r = yaricaplar[i];
      if (i > 0) {
        const ozelAyrim = ogeler[i].ozelGrupMu ? 26 : 0;
        mevcutY += yaricaplar[i - 1] + r + dikeyBosluk + ozelAyrim;
      }
      konumlar.push({ x: 0, y: mevcutY });
    }
    const ortaY = mevcutY * 0.5;
    for (const p of konumlar) p.y -= ortaY;
  } else {
    // Geniş ekran (tablet / masaüstü): soldan sağa kronolojik satırlar
    const enBoy = Math.max(1, genislik / Math.max(1, yukseklik));
    const maxSutun =
      duzen === 'kronolojik'
        ? ogeler.length <= 6
          ? ogeler.length
          : Math.max(3, Math.min(6, Math.ceil(Math.sqrt(ogeler.length * enBoy))))
        : Math.max(2, Math.min(5, Math.ceil(Math.sqrt(ogeler.length * enBoy))));

    const satirlar: number[][] = [];
    for (let i = 0; i < ogeler.length; i += maxSutun) {
      const satir: number[] = [];
      for (let j = i; j < Math.min(ogeler.length, i + maxSutun); j += 1) {
        satir.push(j);
      }
      satirlar.push(satir);
    }

    const yatayBosluk = 44;
    const dikeyBosluk = 50;
    const satirY: number[] = [];
    const satirMaxR = satirlar.map((satir) => Math.max(...satir.map((idx) => yaricaplar[idx])));

    let mevcutY = 0;
    for (let s = 0; s < satirlar.length; s += 1) {
      if (s > 0) {
        mevcutY += satirMaxR[s - 1] + satirMaxR[s] + dikeyBosluk;
      }
      satirY.push(mevcutY);
    }
    const ortaY = mevcutY * 0.5;

    for (let s = 0; s < satirlar.length; s += 1) {
      const satir = satirlar[s];
      const y = satirY[s] - ortaY;
      const satirX: number[] = [];
      let mevcutX = 0;

      for (let k = 0; k < satir.length; k += 1) {
        const idx = satir[k];
        if (k > 0) {
          const oncekiIdx = satir[k - 1];
          const ozelAyrim = ogeler[idx].ozelGrupMu ? 28 : 0;
          mevcutX += yaricaplar[oncekiIdx] + yaricaplar[idx] + yatayBosluk + ozelAyrim;
        }
        satirX.push(mevcutX);
      }
      const ortaX = mevcutX * 0.5;
      for (let k = 0; k < satir.length; k += 1) {
        konumlar[satir[k]] = { x: satirX[k] - ortaX, y };
      }
    }
  }

  return ogeler.map((oge, idx) => ({
    id: oge.id,
    baslik: oge.baslik,
    altMetin: oge.altMetin,
    maddeSayisi: oge.maddeSayisi,
    ozelGrupMu: oge.ozelGrupMu,
    renkIndeksi: idx,
    x: konumlar[idx]?.x ?? 0,
    y: konumlar[idx]?.y ?? 0,
    yaricap: yaricaplar[idx],
  }));
}

/**
 * Balonları sahnenin kullanılabilir alanına ortalayıp sığdıran kamera konumunu hesaplar.
 */
export function sigdirBalonKamerasiHesapla(
  balonlar: readonly KonumluBalon[],
  genislik: number,
  yukseklik: number,
  kenarBoslugu: number | KenarBosluklari = 48,
): HaritaKamera {
  const w = Math.max(1, genislik);
  const h = Math.max(1, yukseklik);
  const { ust, sag, alt, sol } =
    typeof kenarBoslugu === 'number'
      ? { ust: kenarBoslugu, sag: kenarBoslugu, alt: kenarBoslugu, sol: kenarBoslugu }
      : {
          ust: kenarBoslugu.ust ?? 48,
          sag: kenarBoslugu.sag ?? 48,
          alt: kenarBoslugu.alt ?? 48,
          sol: kenarBoslugu.sol ?? 48,
        };

  if (balonlar.length === 0) {
    return { x: 0, y: 0, olcek: 1 };
  }

  const kaymaX = (sol - sag) * 0.5;
  const kaymaY = (ust - alt) * 0.5;

  if (balonlar.length === 1) {
    const olcek = 1;
    return {
      x: balonlar[0].x - kaymaX / olcek,
      y: balonlar[0].y - kaymaY / olcek,
      olcek,
    };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const b of balonlar) {
    const pay = b.yaricap + 22;
    if (b.x - pay < minX) minX = b.x - pay;
    if (b.y - pay < minY) minY = b.y - pay;
    if (b.x + pay > maxX) maxX = b.x + pay;
    if (b.y + pay > maxY) maxY = b.y + pay;
  }

  const kutuW = Math.max(80, maxX - minX);
  const kutuH = Math.max(80, maxY - minY);
  const kullanilabilirW = Math.max(80, w - sol - sag);
  const kullanilabilirH = Math.max(80, h - ust - alt);

  const hamOlcek = Math.min(kullanilabilirW / kutuW, kullanilabilirH / kutuH);
  const olcek = Math.max(MIN_OLCEK, Math.min(Math.min(MAX_OLCEK, 1.35), hamOlcek));

  const ortaX = (minX + maxX) * 0.5;
  const ortaY = (minY + maxY) * 0.5;

  return {
    x: ortaX - kaymaX / olcek,
    y: ortaY - kaymaY / olcek,
    olcek,
  };
}

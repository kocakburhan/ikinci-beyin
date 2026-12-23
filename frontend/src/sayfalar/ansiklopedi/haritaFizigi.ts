import type { WikiSayfaOzeti } from './tipler';

export type HaritaSayfaOzeti = WikiSayfaOzeti & {
  baglantilar: string[];
  donemler?: string[];
};

export interface HaritaDugumu {
  id: string;
  sayfa: HaritaSayfaOzeti;
  x: number;
  y: number;
  vx: number;
  vy: number;
  yaricap: number;
  derece: number;
  gidenler: string[];
  gelenler: string[];
  baglantisiz: boolean;
  kaynaksiz: boolean;
  sabit: boolean;
}

export interface HaritaKenari {
  kaynak: string;
  hedef: string;
  kaynakIndeks: number;
  hedefIndeks: number;
  ciftYonlu: boolean;
}

export interface HaritaKamera {
  x: number;
  y: number;
  olcek: number;
}

export interface FizikDurumu {
  dugumler: HaritaDugumu[];
  dugumIndeksi: Map<string, number>;
  kenarlar: HaritaKenari[];
  sicaklik: number;
  durdu: boolean;
  adimSayisi: number;
}

export interface FizikAyarlari {
  itmeGucu: number;
  barnesHutTheta: number;
  yayUzunlugu: number;
  yayGucu: number;
  merkezCekimi: number;
  suruklenme: number;
  sogumaOrani: number;
  durmaSicakligi: number;
  durmaHizi: number;
  enBoyOrani?: number;
}

export interface KenarBosluklari {
  ust?: number;
  sag?: number;
  alt?: number;
  sol?: number;
}

export const VARSAYILAN_FIZIK_AYARLARI: FizikAyarlari = {
  itmeGucu: 2100,
  barnesHutTheta: 0.78,
  yayUzunlugu: 128,
  yayGucu: 0.05,
  merkezCekimi: 0.014,
  suruklenme: 0.82,
  sogumaOrani: 0.982,
  durmaSicakligi: 0.012,
  durmaHizi: 0.06,
  enBoyOrani: 1,
};

export const MIN_OLCEK = 0.06;
export const MAX_OLCEK = 3.2;

const MIN_YARICAP = 5.5;
const MAX_YARICAP = 14.5;
const ALTIN_ACI = Math.PI * (3 - Math.sqrt(5));
const QUADTREE_MAX_DERINLIK = 18;
const MIN_EN_BOY_ORANI = 0.5;
const MAX_EN_BOY_ORANI = 2.4;

function sinirliEnBoyOrani(enBoyOrani = 1): number {
  if (!Number.isFinite(enBoyOrani) || enBoyOrani <= 0) return 1;
  return Math.max(MIN_EN_BOY_ORANI, Math.min(MAX_EN_BOY_ORANI, enBoyOrani));
}

/**
 * Graf büyüklüğü ve sahne en/boy oranına göre dengeli fizik ayarları üretir.
 * Küçük ve orta grafları sahnenin en/boy oranına göre yayar; 1000+ graflarda performansı korur.
 */
export function grafFizikAyarlari(dugumSayisi: number, enBoyOrani = 1): FizikAyarlari {
  const oran = sinirliEnBoyOrani(enBoyOrani);

  if (dugumSayisi <= 45) {
    return {
      ...VARSAYILAN_FIZIK_AYARLARI,
      itmeGucu: 2350,
      yayUzunlugu: 136,
      yayGucu: 0.048,
      merkezCekimi: 0.015,
      enBoyOrani: oran,
    };
  }

  if (dugumSayisi <= 120) {
    return {
      ...VARSAYILAN_FIZIK_AYARLARI,
      itmeGucu: 2100,
      yayUzunlugu: 126,
      yayGucu: 0.05,
      merkezCekimi: 0.014,
      enBoyOrani: 1 + (oran - 1) * 0.85,
    };
  }

  if (dugumSayisi <= 400) {
    return {
      ...VARSAYILAN_FIZIK_AYARLARI,
      itmeGucu: 1750,
      barnesHutTheta: 0.86,
      yayUzunlugu: 116,
      merkezCekimi: 0.016,
      enBoyOrani: 1 + (oran - 1) * 0.5,
    };
  }

  return {
    ...VARSAYILAN_FIZIK_AYARLARI,
    itmeGucu: 1450,
    barnesHutTheta: 0.95,
    yayUzunlugu: 108,
    merkezCekimi: 0.017,
    enBoyOrani: 1 + (oran - 1) * 0.25,
  };
}

/**
 * İlk yükte ana iş parçacığını kilitlememek için düğüm sayısına göre senkron adım sayısı belirler.
 */
export function baslangicAdimSayisi(dugumSayisi: number, hareketAzalt: boolean): number {
  if (dugumSayisi <= 1) return 0;
  if (dugumSayisi <= 80) return hareketAzalt ? 150 : 60;
  if (dugumSayisi <= 300) return hareketAzalt ? 80 : 28;
  if (dugumSayisi <= 800) return hareketAzalt ? 36 : 12;
  return hareketAzalt ? 18 : 6;
}

const TIP_ACI_SIRASI: Record<string, number> = {
  kisi: 0,
  olay: 1,
  yer: 2,
  kurum: 3,
  kavram: 4,
  donem: 5,
  tartisma: 6,
};

/**
 * Düğüm derecesine göre görsel yarıçap hesaplar.
 */
export function dereceYaricapi(derece: number): number {
  const guvenli = Math.max(0, derece);
  return Math.min(MAX_YARICAP, MIN_YARICAP + Math.sqrt(guvenli) * 1.9);
}

function deterministikSiraDegeri(metin: string): number {
  let h = 2166136261;
  for (let i = 0; i < metin.length; i += 1) {
    h ^= metin.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

/**
 * Verilen sayfalardan yalnızca geçerli (mevcut sayfalara giden, öz-bağlantısız)
 * düğüm ve kenar grafını oluşturur ve deterministik başlangıç konumu verir.
 */
export function fizikDurumuOlustur(
  sayfalar: readonly HaritaSayfaOzeti[],
  oncekiDurum?: FizikDurumu | null,
  enBoyOrani = 1,
): FizikDurumu {
  const gecerliIdler = new Set<string>();
  const tekilSayfalar: HaritaSayfaOzeti[] = [];

  for (const sayfa of sayfalar) {
    if (!sayfa.id || gecerliIdler.has(sayfa.id)) continue;
    gecerliIdler.add(sayfa.id);
    tekilSayfalar.push(sayfa);
  }

  const gidenHaritasi = new Map<string, string[]>();
  const gelenHaritasi = new Map<string, string[]>();
  const yonluKenarSeti = new Set<string>();

  for (const sayfa of tekilSayfalar) {
    gidenHaritasi.set(sayfa.id, []);
    gelenHaritasi.set(sayfa.id, []);
  }

  for (const sayfa of tekilSayfalar) {
    const kaynakId = sayfa.id;
    const gorulenHedefler = new Set<string>();
    const gidenler = gidenHaritasi.get(kaynakId)!;

    for (const hedefId of sayfa.baglantilar) {
      if (!hedefId || hedefId === kaynakId) continue;
      if (!gecerliIdler.has(hedefId)) continue;
      if (gorulenHedefler.has(hedefId)) continue;

      gorulenHedefler.add(hedefId);
      gidenler.push(hedefId);
      gelenHaritasi.get(hedefId)!.push(kaynakId);
      yonluKenarSeti.add(`${kaynakId}\u0000${hedefId}`);
    }
  }

  const oncekiDugumHaritasi = new Map<string, HaritaDugumu>();
  if (oncekiDurum) {
    for (const d of oncekiDurum.dugumler) {
      oncekiDugumHaritasi.set(d.id, d);
    }
  }

  const toplam = tekilSayfalar.length;
  const yayilimOlcegi = toplam <= 1 ? 0 : Math.max(68, Math.sqrt(toplam) * 38);
  const hamOran = sinirliEnBoyOrani(enBoyOrani);
  const etkinOran = toplam <= 150 ? hamOran : 1 + (hamOran - 1) * 0.35;
  const xOlcek = Math.sqrt(etkinOran);
  const yOlcek = 1 / xOlcek;

  const dugumler: HaritaDugumu[] = tekilSayfalar.map((sayfa, indeks) => {
    const gidenler = gidenHaritasi.get(sayfa.id) ?? [];
    const gelenler = gelenHaritasi.get(sayfa.id) ?? [];
    const komsuSeti = new Set<string>([...gidenler, ...gelenler]);
    const derece = komsuSeti.size;
    const onceki = oncekiDugumHaritasi.get(sayfa.id);

    let x = 0;
    let y = 0;
    if (onceki && Number.isFinite(onceki.x) && Number.isFinite(onceki.y)) {
      x = onceki.x;
      y = onceki.y;
    } else if (toplam > 1) {
      const tipSirasi = TIP_ACI_SIRASI[sayfa.tip] ?? 0;
      const tipAcisi = (tipSirasi / 7) * Math.PI * 2;
      const hash = deterministikSiraDegeri(sayfa.id);
      const aci = tipAcisi + indeks * ALTIN_ACI * 0.35 + (hash - 0.5) * 0.45;
      const mesafe = yayilimOlcegi * (0.28 + 0.72 * Math.sqrt((indeks + 0.5) / toplam));
      x = Math.cos(aci) * mesafe * xOlcek;
      y = Math.sin(aci) * mesafe * yOlcek;
    }

    return {
      id: sayfa.id,
      sayfa,
      x,
      y,
      vx: 0,
      vy: 0,
      yaricap: dereceYaricapi(derece),
      derece,
      gidenler,
      gelenler,
      baglantisiz: derece === 0,
      kaynaksiz: sayfa.kaynak_sayisi <= 0,
      sabit: false,
    };
  });

  const dugumIndeksi = new Map<string, number>();
  dugumler.forEach((d, i) => dugumIndeksi.set(d.id, i));

  // Çift yönlü bağlantıları tek kenarda topla
  const islenenCiftler = new Set<string>();
  const kenarlar: HaritaKenari[] = [];

  for (const dugum of dugumler) {
    const kaynakIndeks = dugumIndeksi.get(dugum.id)!;
    for (const hedefId of dugum.gidenler) {
      const tersAnahtar = `${hedefId}\u0000${dugum.id}`;
      const ciftYonlu = yonluKenarSeti.has(tersAnahtar);
      const siraliAnahtar =
        dugum.id < hedefId ? `${dugum.id}\u0000${hedefId}` : `${hedefId}\u0000${dugum.id}`;

      if (ciftYonlu && islenenCiftler.has(siraliAnahtar)) {
        continue;
      }
      if (ciftYonlu) {
        islenenCiftler.add(siraliAnahtar);
      }

      const hedefIndeks = dugumIndeksi.get(hedefId);
      if (hedefIndeks === undefined) continue;

      kenarlar.push({
        kaynak: dugum.id,
        hedef: hedefId,
        kaynakIndeks,
        hedefIndeks,
        ciftYonlu,
      });
    }
  }

  return {
    dugumler,
    dugumIndeksi,
    kenarlar,
    sicaklik: toplam <= 1 ? 0 : 1,
    durdu: toplam <= 1,
    adimSayisi: 0,
  };
}

interface QuadDugumu {
  x0: number;
  y0: number;
  genislik: number;
  kutle: number;
  kutleX: number;
  kutleY: number;
  dugumIndeks: number; // -1: boş veya iç düğüm
  cocuklar: [QuadDugumu | null, QuadDugumu | null, QuadDugumu | null, QuadDugumu | null] | null;
}

function quadOlustur(x0: number, y0: number, genislik: number): QuadDugumu {
  return {
    x0,
    y0,
    genislik,
    kutle: 0,
    kutleX: 0,
    kutleY: 0,
    dugumIndeks: -1,
    cocuklar: null,
  };
}

function cocukIndeksiBul(quad: QuadDugumu, x: number, y: number): number {
  const yarim = quad.genislik * 0.5;
  const sag = x >= quad.x0 + yarim ? 1 : 0;
  const alt = y >= quad.y0 + yarim ? 2 : 0;
  return sag + alt;
}

function quadEkle(
  quad: QuadDugumu,
  dugumIndeks: number,
  dugumler: readonly HaritaDugumu[],
  derinlik: number,
): void {
  const d = dugumler[dugumIndeks];

  if (quad.kutle === 0) {
    quad.kutle = 1;
    quad.kutleX = d.x;
    quad.kutleY = d.y;
    quad.dugumIndeks = dugumIndeks;
    return;
  }

  // Maksimum derinlikte aynı noktada biriken düğümleri tek kütlede topla
  if (derinlik >= QUADTREE_MAX_DERINLIK) {
    const yeniKutle = quad.kutle + 1;
    quad.kutleX = (quad.kutleX * quad.kutle + d.x) / yeniKutle;
    quad.kutleY = (quad.kutleY * quad.kutle + d.y) / yeniKutle;
    quad.kutle = yeniKutle;
    return;
  }

  if (quad.cocuklar === null) {
    quad.cocuklar = [null, null, null, null];
    const mevcutIndeks = quad.dugumIndeks;
    quad.dugumIndeks = -1;
    if (mevcutIndeks >= 0) {
      const mevcut = dugumler[mevcutIndeks];
      const ci = cocukIndeksiBul(quad, mevcut.x, mevcut.y);
      const yarim = quad.genislik * 0.5;
      const cx0 = quad.x0 + (ci & 1 ? yarim : 0);
      const cy0 = quad.y0 + (ci & 2 ? yarim : 0);
      quad.cocuklar[ci] = quadOlustur(cx0, cy0, yarim);
      quadEkle(quad.cocuklar[ci]!, mevcutIndeks, dugumler, derinlik + 1);
    }
  }

  const yeniKutle = quad.kutle + 1;
  quad.kutleX = (quad.kutleX * quad.kutle + d.x) / yeniKutle;
  quad.kutleY = (quad.kutleY * quad.kutle + d.y) / yeniKutle;
  quad.kutle = yeniKutle;

  const ci = cocukIndeksiBul(quad, d.x, d.y);
  if (!quad.cocuklar[ci]) {
    const yarim = quad.genislik * 0.5;
    const cx0 = quad.x0 + (ci & 1 ? yarim : 0);
    const cy0 = quad.y0 + (ci & 2 ? yarim : 0);
    quad.cocuklar[ci] = quadOlustur(cx0, cy0, yarim);
  }
  quadEkle(quad.cocuklar[ci]!, dugumIndeks, dugumler, derinlik + 1);
}

function quadtreeKur(dugumler: readonly HaritaDugumu[]): QuadDugumu | null {
  if (dugumler.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const d of dugumler) {
    if (d.x < minX) minX = d.x;
    if (d.y < minY) minY = d.y;
    if (d.x > maxX) maxX = d.x;
    if (d.y > maxY) maxY = d.y;
  }

  const genislik = Math.max(maxX - minX, maxY - minY, 10) + 4;
  const kok = quadOlustur(minX - 2, minY - 2, genislik);

  for (let i = 0; i < dugumler.length; i += 1) {
    quadEkle(kok, i, dugumler, 0);
  }
  return kok;
}

function itmeKuvvetiUygula(
  quad: QuadDugumu,
  dugum: HaritaDugumu,
  dugumIndeks: number,
  ayarlar: FizikAyarlari,
  sicaklik: number,
  itmeXCarpan: number,
  itmeYCarpan: number,
): void {
  if (quad.kutle === 0) return;

  if (quad.cocuklar === null && quad.dugumIndeks === dugumIndeks && quad.kutle === 1) {
    return;
  }

  let dx = dugum.x - quad.kutleX;
  let dy = dugum.y - quad.kutleY;
  let mesafeKare = dx * dx + dy * dy;

  if (mesafeKare < 0.25) {
    const aci = ((dugumIndeks * 137.508) % 360) * (Math.PI / 180);
    dx = Math.cos(aci) * 0.5;
    dy = Math.sin(aci) * 0.5;
    mesafeKare = 0.25;
  }

  const mesafe = Math.sqrt(mesafeKare);

  if (quad.cocuklar === null || quad.genislik / mesafe < ayarlar.barnesHutTheta) {
    // Yakın mesafede yumuşatılmış Coulomb itmesi + çakışma ayırma
    const yumusatilmisKare = mesafeKare + 36;
    const kuvvet = (ayarlar.itmeGucu * quad.kutle * sicaklik) / yumusatilmisKare;
    const sinirliKuvvet = Math.min(kuvvet, 28);
    dugum.vx += (dx / mesafe) * sinirliKuvvet * itmeXCarpan;
    dugum.vy += (dy / mesafe) * sinirliKuvvet * itmeYCarpan;

    // Tekil düğümler çok yakınsa etiketlere de nefes payı bırakacak çakışma önleme itmesi uygula
    const minAyirim = Math.max(30, dugum.yaricap * 3.8);
    if (quad.cocuklar === null && mesafe < minAyirim) {
      const cakisma = (minAyirim - mesafe) * 0.16 * sicaklik;
      dugum.vx += (dx / mesafe) * cakisma;
      dugum.vy += (dy / mesafe) * cakisma;
    }
    return;
  }

  for (let i = 0; i < 4; i += 1) {
    const cocuk = quad.cocuklar[i];
    if (cocuk) {
      itmeKuvvetiUygula(
        cocuk,
        dugum,
        dugumIndeks,
        ayarlar,
        sicaklik,
        itmeXCarpan,
        itmeYCarpan,
      );
    }
  }
}

/**
 * Tek bir fizik simülasyon adımı ilerletir.
 * Barnes-Hut dörtlü ağacı ile O(n log n) itme kuvveti hesaplar.
 */
export function fizikAdimi(
  durum: FizikDurumu,
  ayarlar: FizikAyarlari = VARSAYILAN_FIZIK_AYARLARI,
): boolean {
  const { dugumler, kenarlar } = durum;
  const n = dugumler.length;

  if (n <= 1) {
    if (n === 1 && !dugumler[0].sabit) {
      dugumler[0].x = 0;
      dugumler[0].y = 0;
      dugumler[0].vx = 0;
      dugumler[0].vy = 0;
    }
    durum.sicaklik = 0;
    durum.durdu = true;
    return false;
  }

  if (durum.durdu) return false;

  const sicaklik = durum.sicaklik;
  const oran = sinirliEnBoyOrani(ayarlar.enBoyOrani ?? 1);
  const itmeXCarpan = Math.pow(oran, 0.34);
  const itmeYCarpan = 1 / itmeXCarpan;
  const kok = quadtreeKur(dugumler);

  // 1. Barnes-Hut itme kuvveti O(n log n)
  if (kok) {
    for (let i = 0; i < n; i += 1) {
      const d = dugumler[i];
      if (d.sabit) continue;
      itmeKuvvetiUygula(kok, d, i, ayarlar, sicaklik, itmeXCarpan, itmeYCarpan);
    }
  }

  // 2. Kenar yay çekim kuvveti O(m)
  for (let i = 0; i < kenarlar.length; i += 1) {
    const kenar = kenarlar[i];
    const a = dugumler[kenar.kaynakIndeks];
    const b = dugumler[kenar.hedefIndeks];
    if (!a || !b) continue;

    let dx = b.x - a.x;
    let dy = b.y - a.y;
    let mesafe = Math.sqrt(dx * dx + dy * dy);
    if (mesafe < 0.01) {
      dx = 0.5;
      dy = 0.5;
      mesafe = Math.SQRT1_2;
    }

    const hedefUzunluk = ayarlar.yayUzunlugu + (a.yaricap + b.yaricap) * 1.4;
    const sapma = (mesafe - hedefUzunluk) / mesafe;
    const cekim = sapma * ayarlar.yayGucu * sicaklik;

    const fx = dx * cekim;
    const fy = dy * cekim;

    if (!a.sabit) {
      a.vx += fx;
      a.vy += fy;
    }
    if (!b.sabit) {
      b.vx -= fx;
      b.vy -= fy;
    }
  }

  // 3. En/boy oranına duyarlı merkeze çekim + hız entegrasyonu
  let toplamHiz = 0;
  const maxHiz = 36;
  const enBoyFaktoru = Math.pow(oran, 0.85);

  for (let i = 0; i < n; i += 1) {
    const d = dugumler[i];
    if (d.sabit) {
      d.vx = 0;
      d.vy = 0;
      continue;
    }

    // Bağlantısız düğümler biraz daha güçlü merkez çekimi alır ki dağılıp kaybolmasın
    const cekimKatsayisi = d.baglantisiz ? ayarlar.merkezCekimi * 1.55 : ayarlar.merkezCekimi;
    d.vx -= d.x * (cekimKatsayisi / enBoyFaktoru) * sicaklik;
    d.vy -= d.y * (cekimKatsayisi * enBoyFaktoru) * sicaklik;

    d.vx *= ayarlar.suruklenme;
    d.vy *= ayarlar.suruklenme;

    const hiz = Math.hypot(d.vx, d.vy);
    if (hiz > maxHiz) {
      const oran = maxHiz / hiz;
      d.vx *= oran;
      d.vy *= oran;
    }

    d.x += d.vx;
    d.y += d.vy;
    toplamHiz += Math.hypot(d.vx, d.vy);
  }

  durum.adimSayisi += 1;
  durum.sicaklik *= ayarlar.sogumaOrani;

  const ortalamaHiz = toplamHiz / n;
  if (durum.sicaklik < ayarlar.durmaSicakligi && ortalamaHiz < ayarlar.durmaHizi) {
    durum.durdu = true;
    durum.sicaklik = 0;
    return false;
  }

  return true;
}

/**
 * Simülasyonu yeniden ısıtır (ör. sürükleme veya yapı değişikliği sonrası).
 */
export function fizigiIsit(durum: FizikDurumu, hedefSicaklik = 0.45): void {
  if (durum.dugumler.length <= 1) return;
  durum.sicaklik = Math.max(durum.sicaklik, Math.min(1, hedefSicaklik));
  durum.durdu = false;
}

/**
 * Sahne en/boy oranı belirgin biçimde değiştiğinde (ör. ekran döndürme veya ilk boyut ölçümü)
 * düğüm konumlarını ağırlık merkezi etrafında yumuşakça yeni orana ölçekler.
 */
export function enBoyOraninaGoreOlcekle(
  durum: FizikDurumu,
  oncekiOran: number,
  yeniOran: number,
  yumusatma = 0.85,
): boolean {
  if (durum.dugumler.length <= 1) return false;

  const eski = sinirliEnBoyOrani(oncekiOran);
  const yeni = sinirliEnBoyOrani(yeniOran);
  const oranCarpani = yeni / eski;
  if (!Number.isFinite(oranCarpani) || Math.abs(Math.log(oranCarpani)) < 0.05) {
    return false;
  }

  // Alanı koruyarak (xOlcek * yOlcek = 1) yumuşak ölçek uygula
  const hamXOlcek = Math.pow(oranCarpani, 0.5 * Math.max(0.2, Math.min(1, yumusatma)));
  const xOlcek = Math.max(0.58, Math.min(1.72, hamXOlcek));
  const yOlcek = 1 / xOlcek;

  let toplamX = 0;
  let toplamY = 0;
  for (const d of durum.dugumler) {
    toplamX += d.x;
    toplamY += d.y;
  }
  const merkezX = toplamX / durum.dugumler.length;
  const merkezY = toplamY / durum.dugumler.length;

  for (const d of durum.dugumler) {
    if (d.sabit) continue;
    d.x = merkezX + (d.x - merkezX) * xOlcek;
    d.y = merkezY + (d.y - merkezY) * yOlcek;
    d.vx *= 0.35;
    d.vy *= 0.35;
  }

  return true;
}

/**
 * Hareket azaltma modu veya ilk yerleşim için senkron ön-simülasyon çalıştırır.
 */
export function hizliYerlestir(
  durum: FizikDurumu,
  maxAdim = 140,
  ayarlar: FizikAyarlari = VARSAYILAN_FIZIK_AYARLARI,
): void {
  for (let i = 0; i < maxAdim; i += 1) {
    if (!fizikAdimi(durum, ayarlar)) break;
  }
}

export interface YerelAgSonucu {
  gorunurIdler: Set<string>;
  mesafeler: Map<string, number>;
}

/**
 * Odak düğümden başlayarak 1–3 adım derinlikteki yerel ağı (giden + gelen) BFS ile bulur.
 */
export function yerelAgHesapla(
  durum: FizikDurumu,
  odakId: string,
  derinlik: 1 | 2 | 3,
): YerelAgSonucu {
  const gorunurIdler = new Set<string>();
  const mesafeler = new Map<string, number>();

  const baslangicIndeks = durum.dugumIndeksi.get(odakId);
  if (baslangicIndeks === undefined) {
    return { gorunurIdler, mesafeler };
  }

  const kuyruk: Array<{ id: string; mesafe: number }> = [{ id: odakId, mesafe: 0 }];
  gorunurIdler.add(odakId);
  mesafeler.set(odakId, 0);

  let bas = 0;
  while (bas < kuyruk.length) {
    const { id, mesafe } = kuyruk[bas++];
    if (mesafe >= derinlik) continue;

    const indeks = durum.dugumIndeksi.get(id);
    if (indeks === undefined) continue;
    const dugum = durum.dugumler[indeks];

    for (const komsuId of dugum.gidenler) {
      if (!gorunurIdler.has(komsuId)) {
        gorunurIdler.add(komsuId);
        mesafeler.set(komsuId, mesafe + 1);
        kuyruk.push({ id: komsuId, mesafe: mesafe + 1 });
      }
    }

    for (const komsuId of dugum.gelenler) {
      if (!gorunurIdler.has(komsuId)) {
        gorunurIdler.add(komsuId);
        mesafeler.set(komsuId, mesafe + 1);
        kuyruk.push({ id: komsuId, mesafe: mesafe + 1 });
      }
    }
  }

  return { gorunurIdler, mesafeler };
}

function bosluklariCoz(
  kenarBoslugu: number | KenarBosluklari,
): { ust: number; sag: number; alt: number; sol: number } {
  if (typeof kenarBoslugu === 'number') {
    return {
      ust: kenarBoslugu,
      sag: kenarBoslugu,
      alt: kenarBoslugu,
      sol: kenarBoslugu,
    };
  }
  return {
    ust: kenarBoslugu.ust ?? 48,
    sag: kenarBoslugu.sag ?? 48,
    alt: kenarBoslugu.alt ?? 48,
    sol: kenarBoslugu.sol ?? 48,
  };
}

/**
 * Verilen görünür düğümleri kanvasın boş (kaplanmamış) alanına ortalayıp sığdıran kamera konumunu hesaplar.
 */
export function sigdirKamerasiHesapla(
  dugumler: readonly HaritaDugumu[],
  genislik: number,
  yukseklik: number,
  kenarBoslugu: number | KenarBosluklari = 52,
): HaritaKamera {
  const w = Math.max(1, genislik);
  const h = Math.max(1, yukseklik);
  const { ust, sag, alt, sol } = bosluklariCoz(kenarBoslugu);

  if (dugumler.length === 0) {
    return { x: 0, y: 0, olcek: 1 };
  }

  const kaymaX = (sol - sag) * 0.5;
  const kaymaY = (ust - alt) * 0.5;

  if (dugumler.length === 1) {
    const olcek = 1.15;
    return {
      x: dugumler[0].x - kaymaX / olcek,
      y: dugumler[0].y - kaymaY / olcek,
      olcek,
    };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  // Küçük/orta graflarda etiketlerin de kırpılmaması için düğüm çevresine nefes payı ekle
  const etiketPayiX = dugumler.length <= 120 ? 34 : 14;
  const etiketPayiY = dugumler.length <= 120 ? 22 : 12;

  for (const d of dugumler) {
    const rx = d.yaricap + etiketPayiX;
    const ry = d.yaricap + etiketPayiY;
    if (d.x - rx < minX) minX = d.x - rx;
    if (d.y - ry < minY) minY = d.y - ry;
    if (d.x + rx > maxX) maxX = d.x + rx;
    if (d.y + ry > maxY) maxY = d.y + ry;
  }

  const kutuW = Math.max(40, maxX - minX);
  const kutuH = Math.max(40, maxY - minY);
  const kullanilabilirW = Math.max(80, w - sol - sag);
  const kullanilabilirH = Math.max(80, h - ust - alt);

  const hamOlcek = Math.min(kullanilabilirW / kutuW, kullanilabilirH / kutuH);
  const olcek = Math.max(MIN_OLCEK, Math.min(dugumler.length < 6 ? 1.5 : 2.05, hamOlcek));

  const ortaX = (minX + maxX) * 0.5;
  const ortaY = (minY + maxY) * 0.5;

  return {
    x: ortaX - kaymaX / olcek,
    y: ortaY - kaymaY / olcek,
    olcek,
  };
}

/**
 * Odak düğümü önizleme kartı veya ekran kenarları tarafından kapatılıyorsa,
 * mevcut yakınlaştırmayı (olcek) bozmadan kamerayı düğüm görünür alana gelecek şekilde kaydırır.
 */
export function odagiGorunurAlanaKaydir(
  kamera: HaritaKamera,
  dugum: HaritaDugumu,
  genislik: number,
  yukseklik: number,
  kenarBoslugu: KenarBosluklari,
): HaritaKamera {
  const w = Math.max(1, genislik);
  const h = Math.max(1, yukseklik);
  const { ust, sag, alt, sol } = bosluklariCoz(kenarBoslugu);

  const guvenliSol = Math.min(sol, w * 0.45);
  const guvenliSag = Math.max(guvenliSol + 40, w - sag);
  const guvenliUst = Math.min(ust, h * 0.45);
  const guvenliAlt = Math.max(guvenliUst + 40, h - alt);

  const ekranX = (dugum.x - kamera.x) * kamera.olcek + w * 0.5;
  const ekranY = (dugum.y - kamera.y) * kamera.olcek + h * 0.5;

  const xIcinde = ekranX >= guvenliSol && ekranX <= guvenliSag;
  const yIcinde = ekranY >= guvenliUst && ekranY <= guvenliAlt;

  if (xIcinde && yIcinde) {
    return kamera;
  }

  const hedefEkranX = xIcinde ? ekranX : (guvenliSol + guvenliSag) * 0.5;
  const hedefEkranY = yIcinde ? ekranY : (guvenliUst + guvenliAlt) * 0.5;

  return {
    x: dugum.x - (hedefEkranX - w * 0.5) / kamera.olcek,
    y: dugum.y - (hedefEkranY - h * 0.5) / kamera.olcek,
    olcek: kamera.olcek,
  };
}

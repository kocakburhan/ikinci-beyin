/**
 * Zihin haritası merkezden her yöne (radyal) yerleşim algoritması.
 * Sözleşme: docs/ZIHIN-HARITASI.md §5.3.
 *
 * Saf ve deterministik: aynı girdi her zaman birebir aynı koordinatları üretir.
 * Soldan sağa ağaç düzeni kullanılmaz.
 */

export interface YerlesimGirdisi {
  id: string;
  ust: string | null;
  genislik: number;
  yukseklik: number;
}

export interface YerlesimKutusu {
  id: string;
  ust: string | null;
  x: number;
  y: number;
  genislik: number;
  yukseklik: number;
  derinlik: number;
  aci: number;
}

export interface YerlesimSiniri {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface YerlesimSonucu {
  kutular: Map<string, YerlesimKutusu>;
  liste: YerlesimKutusu[];
  sinir: YerlesimSiniri;
}

const HALKA_BOSLUK = 44;
const KUTU_BOSLUK = 20;
const EN_COK_TUR = 300;
const SAAT_12 = -Math.PI / 2;

interface AgacDugumu {
  girdi: YerlesimGirdisi;
  derinlik: number;
  cocuklar: AgacDugumu[];
  yaprakSayisi: number;
}

/**
 * Görünen ağacı kurar:
 * - Katlanmış kutuların alt dalları yok sayılır.
 * - Döngü veya eksik üst güvenli biçimde kırılır (kök yoksa ilk kutu kök sayılır).
 */
function agacKur(
  dugumler: readonly YerlesimGirdisi[],
  katlananlar: ReadonlySet<string>,
): AgacDugumu | null {
  if (dugumler.length === 0) return null;

  const harita = new Map<string, YerlesimGirdisi>();
  for (const d of dugumler) {
    if (!harita.has(d.id)) {
      harita.set(d.id, d);
    }
  }

  const kokGirdi = dugumler.find((d) => d.ust === null) ?? dugumler[0];
  const cocukListesi = new Map<string, YerlesimGirdisi[]>();

  for (const d of harita.values()) {
    if (d.id === kokGirdi.id) continue;
    const ustId = d.ust !== null && harita.has(d.ust) ? d.ust : kokGirdi.id;
    const liste = cocukListesi.get(ustId) ?? [];
    liste.push(d);
    cocukListesi.set(ustId, liste);
  }

  const ziyaret = new Set<string>();

  function olustur(girdi: YerlesimGirdisi, derinlik: number): AgacDugumu {
    ziyaret.add(girdi.id);
    const dugum: AgacDugumu = {
      girdi,
      derinlik,
      cocuklar: [],
      yaprakSayisi: 1,
    };

    if (!katlananlar.has(girdi.id)) {
      const altlar = cocukListesi.get(girdi.id) ?? [];
      for (const c of altlar) {
        if (!ziyaret.has(c.id)) {
          dugum.cocuklar.push(olustur(c, derinlik + 1));
        }
      }
    }

    if (dugum.cocuklar.length > 0) {
      let toplam = 0;
      for (const c of dugum.cocuklar) {
        toplam += c.yaprakSayisi;
      }
      dugum.yaprakSayisi = toplam;
    }

    return dugum;
  }

  return olustur(kokGirdi, 0);
}

/**
 * Her derinlik halkasının yarıçapını o derinlikteki en büyük kutu köşegenine
 * ve halka çevresindeki kutu sayısına göre hesaplar.
 */
function halkaYaricaplariniHesapla(kok: AgacDugumu): number[] {
  const derinlikKutulari: AgacDugumu[][] = [];

  function topla(d: AgacDugumu) {
    if (!derinlikKutulari[d.derinlik]) {
      derinlikKutulari[d.derinlik] = [];
    }
    derinlikKutulari[d.derinlik].push(d);
    for (const c of d.cocuklar) {
      topla(c);
    }
  }
  topla(kok);

  const yaricaplar: number[] = [0];
  const enBuyukYariKosegen = derinlikKutulari.map((liste) => {
    let enBuyuk = 0;
    for (const d of liste) {
      const kosegen = Math.hypot(d.girdi.genislik, d.girdi.yukseklik) / 2;
      if (kosegen > enBuyuk) enBuyuk = kosegen;
    }
    return enBuyuk;
  });

  for (let derinlik = 1; derinlik < derinlikKutulari.length; derinlik++) {
    const onceki = yaricaplar[derinlik - 1];
    const adim = enBuyukYariKosegen[derinlik - 1] + enBuyukYariKosegen[derinlik] + HALKA_BOSLUK;

    // Aynı halkadaki kutuların çevre boyunca sığabileceği en küçük yarıçap
    let toplamGenislik = 0;
    for (const d of derinlikKutulari[derinlik]) {
      toplamGenislik += Math.max(d.girdi.genislik, d.girdi.yukseklik) + KUTU_BOSLUK;
    }
    const cevreYaricapi = toplamGenislik / (2 * Math.PI);

    yaricaplar[derinlik] = Math.max(onceki + adim, cevreYaricapi);
  }

  return yaricaplar;
}

/**
 * Açı dilimlerini yaprak sayısıyla orantılı dağıtarak ilk konumları üretir.
 * İlk ana dal saat 12 (-π/2) yönündedir, diğerleri saat yönünde ilerler.
 */
function baslangicKonumlari(kok: AgacDugumu, yaricaplar: number[]): YerlesimKutusu[] {
  const liste: YerlesimKutusu[] = [];

  liste.push({
    id: kok.girdi.id,
    ust: null,
    x: 0,
    y: 0,
    genislik: kok.girdi.genislik,
    yukseklik: kok.girdi.yukseklik,
    derinlik: 0,
    aci: SAAT_12,
  });

  if (kok.cocuklar.length === 0) return liste;

  const toplamYaprak = kok.yaprakSayisi;
  const ilkDilim = (2 * Math.PI * kok.cocuklar[0].yaprakSayisi) / toplamYaprak;
  // İlk ana dalın ortası tam saat 12 (-π/2) olacak şekilde başla
  let imlec = SAAT_12 - ilkDilim / 2;

  function altDallariYerlestir(dugum: AgacDugumu, baslangic: number, bitis: number) {
    const aci = (baslangic + bitis) / 2;
    const r = yaricaplar[dugum.derinlik];
    liste.push({
      id: dugum.girdi.id,
      ust: dugum.girdi.ust,
      x: Math.cos(aci) * r,
      y: Math.sin(aci) * r,
      genislik: dugum.girdi.genislik,
      yukseklik: dugum.girdi.yukseklik,
      derinlik: dugum.derinlik,
      aci,
    });

    if (dugum.cocuklar.length === 0) return;

    // Tek ana dal 360° kaplıyorsa alt dalların kökün arkasına dolanmasını önle
    const dilimGenisligi = bitis - baslangic;
    const kullanilanGenislik =
      dugum.derinlik === 1 && dilimGenisligi > Math.PI * 1.25 ? Math.PI * 1.1 : dilimGenisligi;
    let altImlec = aci - kullanilanGenislik / 2;

    for (const cocuk of dugum.cocuklar) {
      const pay = (kullanilanGenislik * cocuk.yaprakSayisi) / dugum.yaprakSayisi;
      altDallariYerlestir(cocuk, altImlec, altImlec + pay);
      altImlec += pay;
    }
  }

  for (const anaDal of kok.cocuklar) {
    const dilim = (2 * Math.PI * anaDal.yaprakSayisi) / toplamYaprak;
    altDallariYerlestir(anaDal, imlec, imlec + dilim);
    imlec += dilim;
  }

  return liste;
}

/**
 * Çakışan kutuları merkezden dışa doğru iterek ayırır (en çok 300 tur).
 * Kök kutu (derinlik === 0) sabit kalır.
 */
function cakismalariGider(liste: YerlesimKutusu[]): void {
  const n = liste.length;
  if (n <= 1) return;

  for (let tur = 0; tur < EN_COK_TUR; tur++) {
    let cakismaVar = false;

    for (let i = 0; i < n; i++) {
      const a = liste[i];
      for (let j = i + 1; j < n; j++) {
        const b = liste[j];

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const gerekliX = (a.genislik + b.genislik) / 2 + KUTU_BOSLUK;
        const gerekliY = (a.yukseklik + b.yukseklik) / 2 + KUTU_BOSLUK;

        const cakismaX = gerekliX - Math.abs(dx);
        const cakismaY = gerekliY - Math.abs(dy);

        if (cakismaX <= 0 || cakismaY <= 0) continue;

        cakismaVar = true;

        // En küçük ayırma eksenini belirle
        let itmeX = 0;
        let itmeY = 0;

        if (cakismaX < cakismaY) {
          const yon = dx > 0 ? 1 : dx < 0 ? -1 : Math.cos(b.aci) >= Math.cos(a.aci) ? 1 : -1;
          itmeX = yon * (cakismaX + 1);
        } else {
          const yon = dy > 0 ? 1 : dy < 0 ? -1 : Math.sin(b.aci) >= Math.sin(a.aci) ? 1 : -1;
          itmeY = yon * (cakismaY + 1);
        }

        if (a.derinlik === 0) {
          b.x += itmeX;
          b.y += itmeY;
        } else if (b.derinlik === 0) {
          a.x -= itmeX;
          a.y -= itmeY;
        } else {
          // Merkezden dışa doğru ağırlıklandır: dışarı itilen kutu daha çok hareket eder
          const aDisa = -itmeX * a.x + -itmeY * a.y;
          const bDisa = itmeX * b.x + itmeY * b.y;

          let aPay = 0.5;
          let bPay = 0.5;
          if (bDisa > 0 && aDisa < 0) {
            aPay = 0.15;
            bPay = 0.85;
          } else if (aDisa > 0 && bDisa < 0) {
            aPay = 0.85;
            bPay = 0.15;
          } else if (b.derinlik > a.derinlik) {
            aPay = 0.2;
            bPay = 0.8;
          } else if (a.derinlik > b.derinlik) {
            aPay = 0.8;
            bPay = 0.2;
          }

          a.x -= itmeX * aPay;
          a.y -= itmeY * aPay;
          b.x += itmeX * bPay;
          b.y += itmeY * bPay;

          // Aynı halkada sıkışmayı hızla açmak için hafif radyal dışa itme ekle
          const radyalPay = Math.min(cakismaX, cakismaY) * 0.12;
          const aUz = Math.hypot(a.x, a.y);
          if (aUz > 0.001) {
            a.x += (a.x / aUz) * radyalPay;
            a.y += (a.y / aUz) * radyalPay;
          } else {
            a.x += Math.cos(a.aci) * radyalPay;
            a.y += Math.sin(a.aci) * radyalPay;
          }

          const bUz = Math.hypot(b.x, b.y);
          if (bUz > 0.001) {
            b.x += (b.x / bUz) * radyalPay;
            b.y += (b.y / bUz) * radyalPay;
          } else {
            b.x += Math.cos(b.aci) * radyalPay;
            b.y += Math.sin(b.aci) * radyalPay;
          }
        }
      }
    }

    if (!cakismaVar) break;
  }
}

export function yerlesimHesapla(
  dugumler: readonly YerlesimGirdisi[],
  katlananlar: ReadonlySet<string> = new Set(),
): YerlesimSonucu {
  const kok = agacKur(dugumler, katlananlar);
  if (!kok) {
    return {
      kutular: new Map(),
      liste: [],
      sinir: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
    };
  }

  const yaricaplar = halkaYaricaplariniHesapla(kok);
  const liste = baslangicKonumlari(kok, yaricaplar);
  cakismalariGider(liste);

  const kutular = new Map<string, YerlesimKutusu>();
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const k of liste) {
    // Küçük kayan nokta gürültüsünü temizle
    k.x = Math.round(k.x * 100) / 100;
    k.y = Math.round(k.y * 100) / 100;
    kutular.set(k.id, k);

    const sol = k.x - k.genislik / 2;
    const sag = k.x + k.genislik / 2;
    const ust = k.y - k.yukseklik / 2;
    const alt = k.y + k.yukseklik / 2;
    if (sol < minX) minX = sol;
    if (sag > maxX) maxX = sag;
    if (ust < minY) minY = ust;
    if (alt > maxY) maxY = alt;
  }

  return {
    kutular,
    liste,
    sinir: { minX, minY, maxX, maxY },
  };
}

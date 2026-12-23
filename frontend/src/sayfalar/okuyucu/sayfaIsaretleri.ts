import type {
  BackendSayfaTuru,
  KaynakDetay,
  KaynakSayfaDiziniOgesi,
  KaynakSayfasi,
  SayfaIsaretiTuru,
} from './tipler';

const ISARET_IFADESI =
  /^<!-- ((?:s\. |pdf |slayt )[\p{L}\p{N}_ .:/–-]{1,80}|\d{2,}:\d{2}:\d{2}) -->[ \t]*$/gmu;

const GORSEL_UZANTILARI = /\.(png|jpe?g|webp|tiff?)$/i;

export function sayfaIsaretiniBicimle(hamIsaret: string | null): {
  tur: SayfaIsaretiTuru;
  etiket: string;
  kisaEtiket: string;
  pdfSayfasi?: number;
} {
  if (!hamIsaret) {
    return {
      tur: 'duz',
      etiket: 'Metin',
      kisaEtiket: 'Metin',
    };
  }

  const temiz = hamIsaret.trim();

  if (temiz.startsWith('s. ')) {
    const deger = temiz.slice(3).trim();
    return {
      tur: 'basili',
      etiket: `s. ${deger}`,
      kisaEtiket: `s. ${deger}`,
    };
  }

  if (temiz.startsWith('pdf ')) {
    const deger = temiz.slice(4).trim();
    const sayi = Number.parseInt(deger, 10);
    return {
      tur: 'pdf',
      etiket: `PDF sayfası ${deger} · basılı numara bilinmiyor`,
      kisaEtiket: `PDF ${deger}`,
      pdfSayfasi: Number.isFinite(sayi) && sayi > 0 ? sayi : undefined,
    };
  }

  if (temiz.startsWith('slayt ')) {
    const deger = temiz.slice(6).trim();
    return {
      tur: 'slayt',
      etiket: `Slayt ${deger}`,
      kisaEtiket: `Slayt ${deger}`,
    };
  }

  if (/^\d{2,}:\d{2}:\d{2}$/.test(temiz)) {
    return {
      tur: 'zaman',
      etiket: temiz,
      kisaEtiket: temiz,
    };
  }

  return {
    tur: 'duz',
    etiket: temiz,
    kisaEtiket: temiz,
  };
}

/**
 * `backend/beyin/kaynak/donustur.py` içindeki `bolumler()` mantığıyla metni
 * sayfa işaretlerine göre böler.
 */
export function metniSayfalaraBol(govde: string): KaynakSayfasi[] {
  const sonuc: KaynakSayfasi[] = [];
  let bas = 0;
  let isaret: string | null = null;

  for (const eslesme of govde.matchAll(ISARET_IFADESI)) {
    const konum = eslesme.index ?? 0;
    const parca = govde.slice(bas, konum).trim();
    if (parca || isaret !== null) {
      const bicim = sayfaIsaretiniBicimle(isaret);
      sonuc.push({
        indeks: sonuc.length,
        hamIsaret: isaret,
        ...bicim,
        metin: parca,
      });
    }
    bas = konum + eslesme[0].length;
    isaret = eslesme[1] ?? null;
  }

  const sonParca = govde.slice(bas).trim();
  if (sonParca || isaret !== null) {
    const bicim = sayfaIsaretiniBicimle(isaret);
    sonuc.push({
      indeks: sonuc.length,
      hamIsaret: isaret,
      ...bicim,
      metin: sonParca,
    });
  }

  return sonuc;
}

export function sayfaSorgusunuBul(sayfalar: KaynakSayfasi[], sorgu: string): number {
  const temiz = sorgu.trim();
  if (!temiz) return -1;

  const tam = sayfalar.findIndex((s) => s.hamIsaret === temiz);
  if (tam !== -1) return tam;

  const kucuk = temiz.toLocaleLowerCase('tr');
  const kisaEslesen = sayfalar.findIndex((s) => {
    if (!s.hamIsaret) return false;
    const sonParca = s.hamIsaret.split(' ').pop() ?? '';
    return (
      s.hamIsaret.toLocaleLowerCase('tr') === kucuk ||
      sonParca.toLocaleLowerCase('tr') === kucuk ||
      s.etiket.toLocaleLowerCase('tr') === kucuk ||
      s.kisaEtiket.toLocaleLowerCase('tr') === kucuk
    );
  });
  if (kisaEslesen !== -1) return kisaEslesen;

  const oneksiz = kucuk.replace(/^(?:s\.|pdf|slayt)\s*/i, '').trim();
  if (oneksiz && oneksiz !== kucuk) {
    const oneksizEslesen = sayfalar.findIndex((s) => {
      if (!s.hamIsaret) return false;
      const sonParca = s.hamIsaret.split(' ').pop() ?? '';
      return sonParca.toLocaleLowerCase('tr') === oneksiz;
    });
    if (oneksizEslesen !== -1) return oneksizEslesen;
  }

  const sayi = Number.parseInt(temiz, 10);
  if (Number.isFinite(sayi) && String(sayi) === temiz && sayi >= 1 && sayi <= sayfalar.length) {
    return sayi - 1;
  }

  return -1;
}

export function metindenPdfSayfasina(
  sayfalar: KaynakSayfasi[],
  aktifIndeks: number,
  hedefSorgu?: string | null,
): number {
  const aktif = sayfalar[aktifIndeks];
  if (aktif?.pdfSayfasi) {
    return aktif.pdfSayfasi;
  }
  if (aktif) {
    return aktif.indeks + 1;
  }
  if (hedefSorgu) {
    const sayi = Number.parseInt(hedefSorgu.replace(/^(?:s\.|pdf)\s*/i, ''), 10);
    if (Number.isFinite(sayi) && sayi > 0) {
      return sayi;
    }
  }
  return 1;
}

export function pdfSayfasindanMetinIndeksine(
  sayfalar: KaynakSayfasi[],
  pdfSayfa: number,
): number {
  if (sayfalar.length === 0) return 0;

  const pdfEslesen = sayfalar.findIndex((s) => s.pdfSayfasi === pdfSayfa);
  if (pdfEslesen !== -1) return pdfEslesen;

  if (pdfSayfa >= 1 && pdfSayfa <= sayfalar.length) {
    return pdfSayfa - 1;
  }

  const basiliEslesen = sayfalar.findIndex((s) => s.hamIsaret === `s. ${pdfSayfa}`);
  if (basiliEslesen !== -1) return basiliEslesen;

  return 0;
}

export function hamIsaretOlustur(tur: BackendSayfaTuru, deger: string): string {
  if (tur === 's') return `s. ${deger}`;
  if (tur === 'pdf') return `pdf ${deger}`;
  if (tur === 'slayt') return `slayt ${deger}`;
  return deger;
}

export function dizinOgesindenSayfaOlustur(
  oge: KaynakSayfaDiziniOgesi,
  indeks: number,
): KaynakSayfasi {
  const hamIsaret = hamIsaretOlustur(oge.tur, oge.deger);
  const bicim = sayfaIsaretiniBicimle(hamIsaret);
  return {
    indeks,
    sira: oge.sira,
    hamIsaret,
    ...bicim,
    pdfSayfasi: oge.pdf_sayfa ?? bicim.pdfSayfasi,
  };
}

export function ozgunSayfaEtiketi(
  sayfalar: KaynakSayfasi[],
  pdfSayfa: number,
  toplamPdfSayfasi: number,
): string {
  const pdfKismi =
    toplamPdfSayfasi > 0 ? `PDF ${pdfSayfa}/${toplamPdfSayfasi}` : `PDF ${pdfSayfa}`;
  const eslesen = sayfalar.find((s) => s.pdfSayfasi === pdfSayfa);
  if (eslesen && eslesen.tur === 'basili') {
    return `${eslesen.kisaEtiket} · ${pdfKismi}`;
  }
  return pdfKismi;
}

export function kaynakPdfMi(kaynak: KaynakDetay): boolean {
  const dosya = kaynak.kunye?.dosya;
  return typeof dosya === 'string' && dosya.trim().toLowerCase().endsWith('.pdf');
}

export function kaynakGorselMi(kaynak: KaynakDetay): boolean {
  if (kaynak.tur === 'gorsel' || kaynak.kunye?.tur === 'gorsel') {
    return true;
  }
  const dosya = kaynak.kunye?.dosya;
  return typeof dosya === 'string' && GORSEL_UZANTILARI.test(dosya.trim());
}

export function kaynakHazirlaniyorMu(kaynak: KaynakDetay): boolean {
  if (kaynak.durum === 'kaydet') return true;
  const isleme = kaynak.isleme ?? kaynak.kunye?.isleme;
  return isleme === 'bekliyor' || isleme === 'ocr';
}

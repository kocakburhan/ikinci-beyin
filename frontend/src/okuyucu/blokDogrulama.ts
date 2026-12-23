import { parse as yamlParse } from 'yaml';
import type {
  AdimAdimBlokVerisi,
  AdimAdimOge,
  BlokKaydi,
  BlokTuru,
  HafizaIpucuBlokVerisi,
  HaritaAdim,
  HaritaBlokVerisi,
  HaritaNokta,
  HaritaRota,
  HtmlBlokVerisi,
  KarsilastirmaBlokVerisi,
  KarsilastirmaSatir,
  KendiniTestEtBlokVerisi,
  Koordinat,
  NedenSonucBlokVerisi,
  SoyAgaciBlokVerisi,
  SoyAgaciKisi,
  ZamanCizelgesiBlokVerisi,
  ZamanCizelgesiOlay,
} from './tipler';

export const BILINEN_BLOK_TURLERI: ReadonlySet<BlokTuru> = new Set([
  'harita',
  'zaman-cizelgesi',
  'neden-sonuc',
  'karsilastirma',
  'soy-agaci',
  'adim-adim',
  'kendini-test-et',
  'hafiza-ipucu',
  'html',
]);

export const VARSAYILAN_HTML_YUKSEKLIK = 360;
const EN_AZ_HTML_YUKSEKLIK = 120;
const EN_COK_HTML_YUKSEKLIK = 1200;

function nesneMi(deger: unknown): deger is Record<string, unknown> {
  return typeof deger === 'object' && deger !== null && !Array.isArray(deger);
}

function bosOlmayanMetin(deger: unknown): string | null {
  if (typeof deger === 'string') {
    const kirpilmis = deger.trim();
    return kirpilmis.length > 0 ? kirpilmis : null;
  }
  if (typeof deger === 'number' && Number.isFinite(deger)) {
    return String(deger);
  }
  return null;
}

function istegeBagliMetin(deger: unknown): string | undefined {
  const metin = bosOlmayanMetin(deger);
  return metin ?? undefined;
}

function koordinatMi(deger: unknown): deger is Koordinat {
  return (
    Array.isArray(deger) &&
    deger.length === 2 &&
    typeof deger[0] === 'number' &&
    Number.isFinite(deger[0]) &&
    typeof deger[1] === 'number' &&
    Number.isFinite(deger[1])
  );
}

function metinListesi(deger: unknown): string[] | null {
  if (!Array.isArray(deger)) return null;
  const sonuc: string[] = [];
  for (const oge of deger) {
    const metin = bosOlmayanMetin(oge);
    if (metin === null) return null;
    sonuc.push(metin);
  }
  return sonuc;
}

function htmlYuksekliginiCoz(nitelik: unknown): number {
  if (nitelik === undefined || nitelik === null || nitelik === '') {
    return VARSAYILAN_HTML_YUKSEKLIK;
  }
  const sayi = Number(nitelik);
  if (!Number.isFinite(sayi) || sayi <= 0) {
    return VARSAYILAN_HTML_YUKSEKLIK;
  }
  return Math.min(EN_COK_HTML_YUKSEKLIK, Math.max(EN_AZ_HTML_YUKSEKLIK, Math.round(sayi)));
}

function gecersiz(
  kimlik: string,
  tur: string,
  baslik: string | undefined,
  hata: string,
  satir?: number,
): BlokKaydi {
  return { kimlik, tur, baslik, gecerli: false, hata, satir };
}

function yamlOlarakCoz(hamGovde: string): { veri: Record<string, unknown> } | { hata: string } {
  if (!hamGovde.trim()) {
    return { hata: 'Blok içeriği boş.' };
  }
  try {
    const cozulen = yamlParse(hamGovde);
    if (!nesneMi(cozulen)) {
      return { hata: 'Blok içeriği anahtar-değer biçiminde olmalıdır.' };
    }
    return { veri: cozulen };
  } catch (err) {
    const detay = err instanceof Error ? err.message.split('\n')[0] : 'Biçim hatası';
    return { hata: `Blok içeriği okunamadı: ${detay}` };
  }
}

function haritaDogrula(
  veri: Record<string, unknown>,
  baslik?: string,
): { veri: HaritaBlokVerisi } | { hata: string } {
  if (!koordinatMi(veri.merkez)) {
    return { hata: 'Harita bloğu için "merkez" alanı [enlem, boylam] olarak gereklidir.' };
  }

  let noktalar: HaritaNokta[] | undefined;
  if (veri.noktalar !== undefined) {
    if (!Array.isArray(veri.noktalar)) {
      return { hata: 'Harita "noktalar" alanı liste olmalıdır.' };
    }
    noktalar = [];
    for (const oge of veri.noktalar) {
      if (!nesneMi(oge)) return { hata: 'Her harita noktası nesne olmalıdır.' };
      const ad = bosOlmayanMetin(oge.ad);
      if (!ad || !koordinatMi(oge.konum)) {
        return { hata: 'Her harita noktasında "ad" ve "konum" alanları gereklidir.' };
      }
      noktalar.push({
        ad,
        konum: oge.konum,
        sayfa: istegeBagliMetin(oge.sayfa),
        vurgu: oge.vurgu === true ? true : undefined,
      });
    }
  }

  let rotalar: HaritaRota[] | undefined;
  if (veri.rotalar !== undefined) {
    if (!Array.isArray(veri.rotalar)) {
      return { hata: 'Harita "rotalar" alanı liste olmalıdır.' };
    }
    rotalar = [];
    for (const oge of veri.rotalar) {
      if (!nesneMi(oge)) return { hata: 'Her rota nesne olmalıdır.' };
      const ad = bosOlmayanMetin(oge.ad);
      if (!ad || !Array.isArray(oge.noktalar) || !oge.noktalar.every(koordinatMi)) {
        return { hata: 'Her rotada "ad" ve koordinatlardan oluşan "noktalar" gereklidir.' };
      }
      rotalar.push({
        ad,
        noktalar: oge.noktalar,
        tarih: istegeBagliMetin(oge.tarih),
      });
    }
  }

  let adimlar: HaritaAdim[] | undefined;
  if (veri.adimlar !== undefined) {
    if (!Array.isArray(veri.adimlar)) {
      return { hata: 'Harita "adimlar" alanı liste olmalıdır.' };
    }
    adimlar = [];
    for (const oge of veri.adimlar) {
      if (!nesneMi(oge)) return { hata: 'Her harita adımı nesne olmalıdır.' };
      const metin = bosOlmayanMetin(oge.metin);
      if (!metin || !koordinatMi(oge.odak)) {
        return { hata: 'Her harita adımında "metin" ve "odak" alanları gereklidir.' };
      }
      adimlar.push({ metin, odak: oge.odak });
    }
  }

  const donem = typeof veri.donem === 'number' && Number.isFinite(veri.donem) ? veri.donem : undefined;
  const yakinlik =
    typeof veri.yakinlik === 'number' && Number.isFinite(veri.yakinlik) ? veri.yakinlik : undefined;

  return {
    veri: {
      baslik,
      donem,
      merkez: veri.merkez,
      yakinlik,
      noktalar,
      rotalar,
      adimlar,
      kaynak: istegeBagliMetin(veri.kaynak),
    },
  };
}

function zamanCizelgesiDogrula(
  veri: Record<string, unknown>,
  baslik?: string,
): { veri: ZamanCizelgesiBlokVerisi } | { hata: string } {
  if (!Array.isArray(veri.olaylar) || veri.olaylar.length === 0) {
    return { hata: 'Zaman çizelgesi bloğu için en az bir öğe içeren "olaylar" alanı gereklidir.' };
  }
  const olaylar: ZamanCizelgesiOlay[] = [];
  for (const oge of veri.olaylar) {
    if (!nesneMi(oge)) {
      return { hata: 'Zaman çizelgesindeki her olayda "tarih" ve "ad" alanları gereklidir.' };
    }
    const tarih = bosOlmayanMetin(oge.tarih);
    const ad = bosOlmayanMetin(oge.ad);
    if (!tarih || !ad) {
      return { hata: 'Zaman çizelgesindeki her olayda "tarih" ve "ad" alanları gereklidir.' };
    }
    olaylar.push({
      tarih,
      tarih_ozgun: istegeBagliMetin(oge.tarih_ozgun),
      ad,
      sayfa: istegeBagliMetin(oge.sayfa),
      vurgu: oge.vurgu === true ? true : undefined,
    });
  }
  return {
    veri: {
      baslik,
      olaylar,
      kaynak: istegeBagliMetin(veri.kaynak),
    },
  };
}

function nedenSonucDogrula(
  veri: Record<string, unknown>,
  baslik?: string,
): { veri: NedenSonucBlokVerisi } | { hata: string } {
  const olay = bosOlmayanMetin(veri.olay);
  if (!olay) {
    return { hata: 'Neden-sonuç bloğu için "olay" alanı gereklidir.' };
  }

  let nedenler: string[] | undefined;
  if (veri.nedenler !== undefined) {
    const liste = metinListesi(veri.nedenler);
    if (!liste) return { hata: 'Neden-sonuç "nedenler" alanı metin listesi olmalıdır.' };
    nedenler = liste;
  }

  let sonuclar: string[] | undefined;
  if (veri.sonuclar !== undefined) {
    const liste = metinListesi(veri.sonuclar);
    if (!liste) return { hata: 'Neden-sonuç "sonuclar" alanı metin listesi olmalıdır.' };
    sonuclar = liste;
  }

  return {
    veri: {
      baslik,
      nedenler,
      olay,
      sonuclar,
      kaynak: istegeBagliMetin(veri.kaynak),
    },
  };
}

function karsilastirmaDogrula(
  veri: Record<string, unknown>,
  baslik?: string,
): { veri: KarsilastirmaBlokVerisi } | { hata: string } {
  const sutunlar = metinListesi(veri.sutunlar);
  if (!sutunlar || sutunlar.length === 0) {
    return { hata: 'Karşılaştırma bloğu için en az bir başlık içeren "sutunlar" alanı gereklidir.' };
  }
  if (!Array.isArray(veri.satirlar) || veri.satirlar.length === 0) {
    return { hata: 'Karşılaştırma bloğu için en az bir satır içeren "satirlar" alanı gereklidir.' };
  }
  const satirlar: KarsilastirmaSatir[] = [];
  for (const oge of veri.satirlar) {
    if (!nesneMi(oge)) {
      return { hata: 'Karşılaştırma satırları "baslik" ve "degerler" alanlarını içermelidir.' };
    }
    const satirBaslik = bosOlmayanMetin(oge.baslik);
    const degerler = metinListesi(oge.degerler);
    if (!satirBaslik || !degerler) {
      return { hata: 'Her karşılaştırma satırında "baslik" ve "degerler" listesi gereklidir.' };
    }
    satirlar.push({ baslik: satirBaslik, degerler });
  }
  return {
    veri: {
      baslik,
      sutunlar,
      satirlar,
      kaynak: istegeBagliMetin(veri.kaynak),
    },
  };
}

function soyAgaciDogrula(
  veri: Record<string, unknown>,
  baslik?: string,
): { veri: SoyAgaciBlokVerisi } | { hata: string } {
  if (!Array.isArray(veri.kisiler) || veri.kisiler.length === 0) {
    return { hata: 'Soy ağacı bloğu için en az bir kişi içeren "kisiler" alanı gereklidir.' };
  }
  const kisiler: SoyAgaciKisi[] = [];
  for (const oge of veri.kisiler) {
    if (!nesneMi(oge)) {
      return { hata: 'Soy ağacındaki her kişide "id" ve "ad" alanları gereklidir.' };
    }
    const id = bosOlmayanMetin(oge.id);
    const ad = bosOlmayanMetin(oge.ad);
    if (!id || !ad) {
      return { hata: 'Soy ağacındaki her kişide "id" ve "ad" alanları gereklidir.' };
    }
    kisiler.push({
      id,
      ad,
      ebeveyn: istegeBagliMetin(oge.ebeveyn),
      vurgu: oge.vurgu === true ? true : undefined,
    });
  }
  return {
    veri: {
      baslik,
      kisiler,
      kaynak: istegeBagliMetin(veri.kaynak),
    },
  };
}

function adimAdimDogrula(
  veri: Record<string, unknown>,
  baslik?: string,
): { veri: AdimAdimBlokVerisi } | { hata: string } {
  if (!Array.isArray(veri.adimlar) || veri.adimlar.length === 0) {
    return { hata: 'Adım adım bloğu için en az bir adım içeren "adimlar" alanı gereklidir.' };
  }
  const adimlar: AdimAdimOge[] = [];
  for (const oge of veri.adimlar) {
    if (!nesneMi(oge)) {
      return { hata: 'Her adımda "baslik" ve "metin" alanları gereklidir.' };
    }
    const adimBaslik = bosOlmayanMetin(oge.baslik);
    const metin = bosOlmayanMetin(oge.metin);
    if (!adimBaslik || !metin) {
      return { hata: 'Her adımda "baslik" ve "metin" alanları gereklidir.' };
    }
    adimlar.push({ baslik: adimBaslik, metin });
  }
  return {
    veri: {
      baslik,
      adimlar,
      kaynak: istegeBagliMetin(veri.kaynak),
    },
  };
}

function kendiniTestEtDogrula(
  veri: Record<string, unknown>,
  baslik?: string,
): { veri: KendiniTestEtBlokVerisi } | { hata: string } {
  const soru = bosOlmayanMetin(veri.soru);
  if (!soru) {
    return { hata: 'Kendini test et bloğu için "soru" alanı gereklidir.' };
  }
  const secenekler = metinListesi(veri.secenekler);
  if (!secenekler || secenekler.length === 0) {
    return { hata: 'Kendini test et bloğu için en az bir seçenek içeren "secenekler" alanı gereklidir.' };
  }
  if (
    typeof veri.dogru !== 'number' ||
    !Number.isInteger(veri.dogru) ||
    veri.dogru < 0 ||
    veri.dogru >= secenekler.length
  ) {
    return {
      hata: `Kendini test et bloğunda "dogru" alanı 0 ile ${secenekler.length - 1} arasında bir tam sayı olmalıdır.`,
    };
  }
  return {
    veri: {
      baslik,
      soru,
      secenekler,
      dogru: veri.dogru,
      aciklama: istegeBagliMetin(veri.aciklama),
      kaynak: istegeBagliMetin(veri.kaynak),
    },
  };
}

function hafizaIpucuDogrula(
  veri: Record<string, unknown>,
  baslik?: string,
): { veri: HafizaIpucuBlokVerisi } | { hata: string } {
  const metin = bosOlmayanMetin(veri.metin);
  if (!metin) {
    return { hata: 'Hafıza ipucu bloğu için "metin" alanı gereklidir.' };
  }
  return {
    veri: {
      baslik,
      metin,
      kaynak: istegeBagliMetin(veri.kaynak),
    },
  };
}

export function bloguAyristirVeDogrula(param: {
  kimlik: string;
  tur: string;
  nitelikler: Record<string, string | null | undefined>;
  hamGovde: string;
  satir?: number;
}): BlokKaydi {
  const { kimlik, tur, nitelikler, hamGovde, satir } = param;
  const baslik = istegeBagliMetin(nitelikler.baslik);

  if (!BILINEN_BLOK_TURLERI.has(tur as BlokTuru)) {
    return gecersiz(kimlik, tur, baslik, `Bilinmeyen blok türü: "${tur}".`, satir);
  }

  if (tur === 'html') {
    const html = hamGovde.trim();
    if (!html) {
      return gecersiz(kimlik, tur, baslik, 'HTML bloğu boş olamaz.', satir);
    }
    const veri: HtmlBlokVerisi = {
      baslik,
      yukseklik: htmlYuksekliginiCoz(nitelikler.yukseklik),
      html,
    };
    return { kimlik, tur: 'html', baslik, gecerli: true, veri, satir };
  }

  const yamlSonuc = yamlOlarakCoz(hamGovde);
  if ('hata' in yamlSonuc) {
    return gecersiz(kimlik, tur, baslik, yamlSonuc.hata, satir);
  }

  const { veri } = yamlSonuc;

  switch (tur as Exclude<BlokTuru, 'html'>) {
    case 'harita': {
      const sonuc = haritaDogrula(veri, baslik);
      return 'hata' in sonuc
        ? gecersiz(kimlik, tur, baslik, sonuc.hata, satir)
        : { kimlik, tur: 'harita', baslik, gecerli: true, veri: sonuc.veri, satir };
    }
    case 'zaman-cizelgesi': {
      const sonuc = zamanCizelgesiDogrula(veri, baslik);
      return 'hata' in sonuc
        ? gecersiz(kimlik, tur, baslik, sonuc.hata, satir)
        : { kimlik, tur: 'zaman-cizelgesi', baslik, gecerli: true, veri: sonuc.veri, satir };
    }
    case 'neden-sonuc': {
      const sonuc = nedenSonucDogrula(veri, baslik);
      return 'hata' in sonuc
        ? gecersiz(kimlik, tur, baslik, sonuc.hata, satir)
        : { kimlik, tur: 'neden-sonuc', baslik, gecerli: true, veri: sonuc.veri, satir };
    }
    case 'karsilastirma': {
      const sonuc = karsilastirmaDogrula(veri, baslik);
      return 'hata' in sonuc
        ? gecersiz(kimlik, tur, baslik, sonuc.hata, satir)
        : { kimlik, tur: 'karsilastirma', baslik, gecerli: true, veri: sonuc.veri, satir };
    }
    case 'soy-agaci': {
      const sonuc = soyAgaciDogrula(veri, baslik);
      return 'hata' in sonuc
        ? gecersiz(kimlik, tur, baslik, sonuc.hata, satir)
        : { kimlik, tur: 'soy-agaci', baslik, gecerli: true, veri: sonuc.veri, satir };
    }
    case 'adim-adim': {
      const sonuc = adimAdimDogrula(veri, baslik);
      return 'hata' in sonuc
        ? gecersiz(kimlik, tur, baslik, sonuc.hata, satir)
        : { kimlik, tur: 'adim-adim', baslik, gecerli: true, veri: sonuc.veri, satir };
    }
    case 'kendini-test-et': {
      const sonuc = kendiniTestEtDogrula(veri, baslik);
      return 'hata' in sonuc
        ? gecersiz(kimlik, tur, baslik, sonuc.hata, satir)
        : { kimlik, tur: 'kendini-test-et', baslik, gecerli: true, veri: sonuc.veri, satir };
    }
    case 'hafiza-ipucu': {
      const sonuc = hafizaIpucuDogrula(veri, baslik);
      return 'hata' in sonuc
        ? gecersiz(kimlik, tur, baslik, sonuc.hata, satir)
        : { kimlik, tur: 'hafiza-ipucu', baslik, gecerli: true, veri: sonuc.veri, satir };
    }
  }
}

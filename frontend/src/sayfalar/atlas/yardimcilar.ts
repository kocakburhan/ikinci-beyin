import type { AtlasKaydi, SinirVerisiDizini, YogunDonem } from '../../api/atlas';
import type { Kadraj } from '../../atlas-motoru/arayuz';

/** Cliopatria kapsamı: MÖ 3400 (astronomik -3399) – MS 2024. */
export const MIN_ATLAS_YILI = -3399;
export const MAX_ATLAS_YILI = 2024;
export const VARSAYILAN_YIL = 1141;

export const VARSAYILAN_ATIF = 'Sınırlar: Cliopatria (Seshat), CC BY 4.0';

export const VARSAYILAN_KADRAJ: Kadraj = {
  merkez: [38.5, 42.0],
  yakinlik: 4,
};

export const BOS_SINIR_DIZINI: SinirVerisiDizini = {
  surum: 'yedek',
  atif: VARSAYILAN_ATIF,
  siyasi: '',
  etiketler: '',
  zemin: { kabartma: '', kara: '', sehirler: '' },
  glifler: '',
};

export type ZamanOlcegi = 'yuzyil' | 'onyil' | 'yil';

export const SERIT_TURLERI = ['olay', 'kisi', 'kurum'] as const;
export type SeritTuru = (typeof SERIT_TURLERI)[number];

export const SERIT_BASLIKLARI: Record<SeritTuru, string> = {
  olay: 'Olaylar',
  kisi: 'Kişiler',
  kurum: 'Kurumlar',
};

export const OLCEK_SECENEKLERI: ReadonlyArray<{ deger: ZamanOlcegi; etiket: string }> = [
  { deger: 'yuzyil', etiket: 'Yüzyıl' },
  { deger: 'onyil', etiket: 'On yıl' },
  { deger: 'yil', etiket: 'Yıl' },
];

export function sinirla(deger: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, deger));
}

export function yilSinirla(yil: number): number {
  if (!Number.isFinite(yil)) return VARSAYILAN_YIL;
  return sinirla(Math.round(yil), MIN_ATLAS_YILI, MAX_ATLAS_YILI);
}

/**
 * Astronomik yıl sayısını Türkçe gösterime çevirir.
 * 0 -> "MÖ 1", -329 -> "MÖ 330", 1141 -> "1141".
 */
export function yilEtiketi(astronomikYil: number): string {
  const tam = Math.floor(astronomikYil);
  if (tam <= 0) {
    return `MÖ ${1 - tam}`;
  }
  return String(tam);
}

export function yilAraligiEtiketi(baslangic: number, bitis: number): string {
  const bas = Math.floor(baslangic);
  const son = Math.floor(bitis);
  if (bas === son) return yilEtiketi(bas);
  return `${yilEtiketi(bas)}–${yilEtiketi(son)}`;
}

export function olcekAdimi(olcek: ZamanOlcegi): number {
  switch (olcek) {
    case 'yuzyil':
      return 100;
    case 'onyil':
      return 10;
    case 'yil':
      return 1;
  }
}

/**
 * URL'deki yıl veya tarih metnini (ör. "1526", "-43", "1526-08-29") astronomik yıl tam sayısına çevirir.
 */
export function sorguYiliniCoz(ham: string | null): number | null {
  if (!ham) return null;
  const temiz = ham.trim();
  const eslesme = temiz.match(/^(-?\d{1,5})(?:-\d{1,2}(?:-\d{1,2})?)?$/);
  if (!eslesme) return null;
  const yil = Number.parseInt(eslesme[1], 10);
  if (!Number.isFinite(yil)) return null;
  return yilSinirla(yil);
}

/**
 * Bir atlas kaydının [baslangic, bitis] tam yıl aralığını döndürür.
 */
export function kayitYilAraligi(kayit: AtlasKaydi): { baslangic: number; bitis: number } | null {
  if (kayit.tarih) {
    const bas = Math.floor(kayit.tarih.baslangic);
    const son = Math.floor(kayit.tarih.bitis);
    return { baslangic: Math.min(bas, son), bitis: Math.max(bas, son) };
  }

  let enKucuk = Infinity;
  let enBuyuk = -Infinity;
  for (const k of kayit.konumlar) {
    enKucuk = Math.min(enKucuk, Math.floor(k.tarih.baslangic));
    enBuyuk = Math.max(enBuyuk, Math.floor(k.tarih.bitis));
  }
  for (const d of kayit.guzergah) {
    enKucuk = Math.min(enKucuk, Math.floor(d.tarih.baslangic));
    enBuyuk = Math.max(enBuyuk, Math.floor(d.tarih.bitis));
  }
  if (Number.isFinite(enKucuk) && Number.isFinite(enBuyuk)) {
    return { baslangic: enKucuk, bitis: enBuyuk };
  }
  return null;
}

export function kayitOdakYili(kayit: AtlasKaydi): number | null {
  const aralik = kayitYilAraligi(kayit);
  if (!aralik) return null;
  return yilSinirla(aralik.baslangic);
}

export function kayitYildaEtkinMi(kayit: AtlasKaydi, yil: number): boolean {
  const aralik = kayitYilAraligi(kayit);
  if (!aralik) return false;
  return aralik.baslangic <= yil && aralik.bitis >= yil;
}

export function yuzYilGrubu(
  tur: SeritTuru,
  kayitlar: readonly AtlasKaydi[],
  yuzyilBas: number,
): AtlasKaydi[] {
  return kayitlar.filter((k) => {
    if (k.tip !== tur) return false;
    const aralik = kayitYilAraligi(k);
    if (!aralik) return false;
    return aralik.bitis >= yuzyilBas && aralik.baslangic < yuzyilBas + 100;
  });
}

export interface YerlestirilmisBlok {
  x: number;
  genislik: number;
  satir: number;
  kayitlar: AtlasKaydi[];
}

/**
 * Demodaki çakışma yerleştiricisi: sığmayan etiketler son satırda tek bir açılır gruba toplanır.
 */
export function bloklariYerlestir(
  adaylar: Array<{ x: number; genislik: number; kayit: AtlasKaydi }>,
  satirSayisi: number,
): YerlestirilmisBlok[] {
  const sirali = [...adaylar].sort((a, b) => a.x - b.x);
  const son: YerlestirilmisBlok[] = [];
  const bloklar: YerlestirilmisBlok[] = [];

  for (const aday of sirali) {
    let satir = 0;
    while (satir < satirSayisi && son[satir] && son[satir].x + son[satir].genislik + 9 > aday.x) {
      satir += 1;
    }
    if (satir === satirSayisi) {
      const hedef = son[satir - 1];
      if (hedef) {
        hedef.kayitlar.push(aday.kayit);
      }
    } else {
      const blok: YerlestirilmisBlok = {
        x: aday.x,
        genislik: aday.genislik,
        satir,
        kayitlar: [aday.kayit],
      };
      son[satir] = blok;
      bloklar.push(blok);
    }
  }
  return bloklar;
}

export interface KadrajEkrani {
  genislik: number;
  yukseklik: number;
  /** Kenarlardan bırakılacak boşluk (px): düğmeler ve işaret etiketleri sığsın diye. */
  bosluk?: { ust?: number; sag?: number; alt?: number; sol?: number };
}

const DUNYA_PIKSEL = 512; // MapLibre'de zoom 0'da dünyanın genişliği
const EN_YAKIN_ACILIS = 6; // tek noktalı kadrajda bile şehir ölçeğine inilmez

function merkatorY(enlem: number): number {
  const r = (sinirla(enlem, -85, 85) * Math.PI) / 180;
  return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2;
}

/**
 * Yoğun dönem kadrajını (köşe enlem/boylamları) merkez + yakınlığa çevirir. Ekran ölçüsü
 * verilirse bütün noktalar boşluklar dışında kalan alana sığacak en yakın ölçek seçilir.
 */
export function kadrajdanMerkezHesapla(
  kadraj: YogunDonem['kadraj'],
  ekran?: KadrajEkrani,
): Kadraj {
  if (!kadraj) return VARSAYILAN_KADRAJ;
  const merkezBoylam = sinirla((kadraj.dogu + kadraj.bati) / 2, -180, 180);

  if (ekran && ekran.genislik > 0 && ekran.yukseklik > 0) {
    const { ust = 0, sag = 0, alt = 0, sol = 0 } = ekran.bosluk ?? {};
    const g = Math.max(80, ekran.genislik - sag - sol);
    const y = Math.max(80, ekran.yukseklik - ust - alt);
    const yK = merkatorY(kadraj.kuzey);
    const yG = merkatorY(kadraj.guney);
    const enSpan = Math.max(Math.abs(kadraj.dogu - kadraj.bati) / 360, 1e-6);
    const boySpan = Math.max(Math.abs(yG - yK), 1e-6);
    const zoom = Math.log2(Math.min(g / (enSpan * DUNYA_PIKSEL), y / (boySpan * DUNYA_PIKSEL)));
    const yakinlik = sinirla(zoom / 1.5 + 2, 2, EN_YAKIN_ACILIS);
    // Merkez, boşluklar çıkarıldıktan sonra kalan alanın ortasına gelecek şekilde kaydırılır.
    const olcek = DUNYA_PIKSEL * 2 ** ((yakinlik - 2) * 1.5);
    const ortaY = (yK + yG) / 2 + (alt - ust) / 2 / olcek;
    const boylam = merkezBoylam + (((sag - sol) / 2 / olcek) * 360);
    const enlem = (Math.atan(Math.sinh(Math.PI * (1 - 2 * ortaY))) * 180) / Math.PI;
    return { merkez: [sinirla(enlem, -85, 85), sinirla(boylam, -180, 180)], yakinlik };
  }

  const merkezEnlem = sinirla((kadraj.kuzey + kadraj.guney) / 2, -85, 85);
  const aciklik = Math.max(
    Math.abs(kadraj.kuzey - kadraj.guney),
    Math.abs(kadraj.dogu - kadraj.bati),
  );
  let yakinlik = 4;
  if (aciklik <= 2) yakinlik = 8;
  else if (aciklik <= 8) yakinlik = 6.5;
  else if (aciklik <= 20) yakinlik = 5;
  else if (aciklik <= 50) yakinlik = 4;
  else if (aciklik <= 110) yakinlik = 3;
  else yakinlik = 2.2;

  return {
    merkez: [merkezEnlem, merkezBoylam],
    yakinlik,
  };
}

/**
 * Eski /zaman?odak=...&proje_id=...&baslangic=...&bitis=...&tarih=...&yil=... bağlantısını
 * yeni /atlas veya /projeler/:id/atlas adresine çevirir.
 */
export function zamanYonlendirmeHedefi(search: string): string {
  const eski = new URLSearchParams(search);
  const projeId = eski.get('proje_id')?.trim();
  const odak = eski.get('odak')?.trim();
  const anlati = eski.get('anlati')?.trim();

  let yil: number | null =
    sorguYiliniCoz(eski.get('yil')) ?? sorguYiliniCoz(eski.get('tarih'));

  if (yil === null) {
    const bas = sorguYiliniCoz(eski.get('baslangic'));
    const bit = sorguYiliniCoz(eski.get('bitis'));
    if (bas !== null && bit !== null) {
      yil = yilSinirla((bas + bit) / 2);
    } else if (bas !== null) {
      yil = bas;
    } else if (bit !== null) {
      yil = bit;
    }
  }

  const yeni = new URLSearchParams();
  if (odak) yeni.set('odak', odak);
  if (yil !== null) yeni.set('yil', String(yil));
  if (anlati) yeni.set('anlati', anlati);

  const temelYol = projeId ? `/projeler/${encodeURIComponent(projeId)}/atlas` : '/atlas';
  const sorgu = yeni.toString();
  return sorgu ? `${temelYol}?${sorgu}` : temelYol;
}

/** "1453", "MÖ 330", "m.ö. 330", "330 MÖ" → astronomik yıl (MÖ 1 = 0). */
export function kullaniciYiliniCoz(ham: string): number | null {
  const metin = ham.trim().toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ');
  const eslesme = /^(?:(m\.?\s?ö\.?)\s*)?(\d{1,4})(?:\s*(m\.?\s?ö\.?))?$/u.exec(metin);
  if (!eslesme) return null;
  const sayi = Number(eslesme[2]);
  const mo = Boolean(eslesme[1] || eslesme[3]);
  if (mo) return sayi === 0 ? null : 1 - sayi;
  return sayi;
}

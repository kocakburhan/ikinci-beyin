import type {
  AtlasKaydi,
  AtlasKonum,
  AtlasTarih,
  AtlasTipi,
  Kesinlik,
  KonumTuru,
} from '../../api/atlas';

export const ATLAS_TIPLERI: readonly AtlasTipi[] = [
  'olay',
  'kisi',
  'kurum',
  'yer',
  'donem',
] as const;

const TIP_ETIKETLERI: Record<AtlasTipi, string> = {
  olay: 'Olay',
  kisi: 'Kişi',
  kurum: 'Kurum',
  yer: 'Yer',
  donem: 'Dönem',
};

const TIP_COGUL_ETIKETLERI: Record<AtlasTipi, string> = {
  olay: 'Olaylar',
  kisi: 'Kişiler',
  kurum: 'Kurumlar',
  yer: 'Yerler',
  donem: 'Dönemler',
};

const KONUM_TURU_ETIKETLERI: Record<KonumTuru, string> = {
  dogum: 'Doğum yeri',
  olum: 'Ölüm yeri',
  'yonetim-merkezi': 'Yönetim merkezi',
  ikamet: 'İkamet',
  siginma: 'Sığınma',
  ziyaret: 'Ziyaret',
  'savas-alani': 'Savaş alanı',
  kusatma: 'Kuşatma',
  kurulus: 'Kuruluş yeri',
  merkez: 'Merkez',
  diger: 'Konum',
};

/** Demodaki çizgisel SVG simge yolları (24x24 viewBox). */
export const ATLAS_SIMGE_YOLLARI: Record<
  AtlasTipi | 'konum' | 'kapat' | 'ag' | 'kitap' | 'ok' | 'sag' | 'odak' | 'ara',
  string
> = {
  olay: 'M4 21 8 17M3 15l6 6M20 21l-4-4m-1 4 6-6M16 13l-10-10-4-1 1 4 10 10m1-8 5-5 3-1-1 4-4 4M8 13l-2 2 3 3 2-2m2 0 2 2 3-3-2-2',
  kisi: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4.5 21v-1a6 6 0 0 1 6-6h3a6 6 0 0 1 6 6v1z',
  kurum: 'M2 8l10-5 10 5H2ZM3 21h18M4 18h16M6 11v5m4-5v5m4-5v5m4-5v5',
  yer: 'M20 10q0 5-8 12-8-7-8-12a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  donem: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 6v6l4 2',
  konum: 'M20 10q0 5-8 12-8-7-8-12a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  kapat: 'M6 6l12 12M6 18 18 6',
  ag: 'M8 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0M22 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0M22 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0M8 11l8-5M8 13l8 5',
  kitap: 'M12 6q-5-3-10-1v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  ok: 'M4 12h16m-7-7 7 7-7 7',
  sag: 'm9 5 7 7-7 7',
  odak: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0M12 1v5m0 12v5M1 12h5m12 0h5M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  ara: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0zm-2 5.5 5 5',
};

export function tipEtiketi(tip: AtlasTipi): string {
  return TIP_ETIKETLERI[tip];
}

export function tipCogulEtiketi(tip: AtlasTipi): string {
  return TIP_COGUL_ETIKETLERI[tip];
}

export function konumTuruEtiketi(tur: KonumTuru): string {
  return KONUM_TURU_ETIKETLERI[tur];
}

/**
 * Kesinlik değerini kullanıcıya gösterilecek sade Türkçe etikete çevirir.
 * 'kesin' için ek uyarı gerekmez (null döner).
 */
export function kesinlikEtiketi(kesinlik: Kesinlik, yaricapKm?: number | null): string | null {
  if (kesinlik === 'kesin') return null;
  const yaricapMetni =
    typeof yaricapKm === 'number' && yaricapKm > 0 ? ` (~${Math.round(yaricapKm)} km)` : '';
  if (kesinlik === 'yaklasik') return `Yaklaşık konum${yaricapMetni}`;
  return `Bölge düzeyinde${yaricapMetni}`;
}

/**
 * Tarihin yaklaşık/belirsiz durumunu sade Türkçe etiket olarak döndürür.
 */
export function tarihKesinlikEtiketi(tarih: AtlasTarih | null): string | null {
  if (!tarih) return null;
  if (tarih.yaklasik && tarih.belirsiz) return 'Yaklaşık ve belirsiz';
  if (tarih.yaklasik) return 'Yaklaşık';
  if (tarih.belirsiz) return 'Belirsiz';
  return null;
}

/**
 * Verilen yılın, astronomik ondalık tarih aralığına düşüp düşmediğini kontrol eder.
 * Ondalık yıllar (ör. 1141.68 = 9 Eylül 1141) tam yıl bazında kapsanır.
 */
export function tarihYildaGecerliMi(tarih: AtlasTarih, yil: number): boolean {
  return Math.floor(tarih.baslangic) <= yil && yil <= Math.floor(tarih.bitis);
}

/**
 * Kaydın verilen yılda geçerli konumlarını sıra numarasına göre artan sırada döndürür.
 */
export function yildaGecerliKonumlar(kayit: AtlasKaydi, yil: number): AtlasKonum[] {
  return kayit.konumlar
    .filter((konum) => tarihYildaGecerliMi(konum.tarih, yil))
    .sort((a, b) => a.sira - b.sira);
}

/**
 * Kaydın verilen yılda etkin/geçerli olup olmadığını belirler.
 */
export function yildaGecerliMi(kayit: AtlasKaydi, yil: number): boolean {
  if (kayit.tarih) {
    return tarihYildaGecerliMi(kayit.tarih, yil);
  }
  return yildaGecerliKonumlar(kayit, yil).length > 0;
}

/**
 * Türkçe büyük/küçük harf ve aksan duyarsız arama için metni normalleştirir.
 * Ör: "İstanbul" -> "istanbul", "Nişâbur" -> "nisabur", "Iğdır" -> "igdir".
 */
export function turkceNormalle(metin: string): string {
  return metin
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replaceAll('ı', 'i')
    .replace(/[’'‘`]/g, '')
    .trim();
}

/**
 * Vault ansiklopedi yolunu uygulama içi `/ansiklopedi/...` rotasına çevirir.
 * Ör: `wiki/olaylar/katvan-savasi.md` -> `/ansiklopedi/olaylar/katvan-savasi`
 */
export function ansiklopediAdresi(yol: string): string | null {
  const temiz = yol.trim().replace(/^\/+/, '');
  if (!temiz) return null;
  const govde = temiz.startsWith('wiki/') ? temiz.slice('wiki/'.length) : temiz;
  const uzantisiz = govde.endsWith('.md') ? govde.slice(0, -'.md'.length) : govde;
  const parcalar = uzantisiz
    .split('/')
    .filter(Boolean)
    .map((p) => encodeURIComponent(p));
  if (parcalar.length === 0) return null;
  return `/ansiklopedi/${parcalar.join('/')}`;
}

export interface DayanakOgesi {
  ham: string;
  metin: string;
  url: string | null;
}

/**
 * Dayanak dizesini okunaklı metne ve (URL ise) bağlantıya dönüştürür.
 */
export function dayanakBicimle(ham: string): DayanakOgesi {
  const temiz = ham.trim();
  if (/^https?:\/\//i.test(temiz)) {
    try {
      const ayrilmis = new URL(temiz);
      const ana = ayrilmis.hostname.replace(/^www\./, '');
      const yol = ayrilmis.pathname === '/' ? '' : decodeURIComponent(ayrilmis.pathname);
      return { ham: temiz, metin: `${ana}${yol}`, url: temiz };
    } catch {
      return { ham: temiz, metin: temiz, url: null };
    }
  }
  return { ham: temiz, metin: temiz, url: null };
}

/**
 * Kayıt kartında gösterilecek tekilleştirilmiş dayanak listesini toplar.
 * Önce o yıldaki geçerli konumların dayanakları, yoksa tüm konum ve güzergâh dayanakları alınır.
 */
export function kayitDayanaklari(kayit: AtlasKaydi, yil: number): DayanakOgesi[] {
  const gecerliler = yildaGecerliKonumlar(kayit, yil);
  const kaynaklar =
    gecerliler.length > 0
      ? gecerliler.flatMap((k) => k.dayanak)
      : [
          ...kayit.konumlar.flatMap((k) => k.dayanak),
          ...kayit.guzergah.flatMap((d) => d.dayanak),
        ];

  const gorulen = new Set<string>();
  const sonuc: DayanakOgesi[] = [];
  for (const ham of kaynaklar) {
    const temiz = ham.trim();
    if (!temiz || gorulen.has(temiz)) continue;
    gorulen.add(temiz);
    sonuc.push(dayanakBicimle(temiz));
  }
  return sonuc;
}

/**
 * Başlıkta Türkçe normalleştirilmiş arama yapar, en çok `sinir` (varsayılan 8) kayıt döndürür.
 */
export function kayitlardaAra(
  kayitlar: readonly AtlasKaydi[],
  sorgu: string,
  sinir = 8,
): AtlasKaydi[] {
  const aranan = turkceNormalle(sorgu);
  if (!aranan) return [];

  const eslesenler: { kayit: AtlasKaydi; basta: boolean }[] = [];
  for (const kayit of kayitlar) {
    const baslik = turkceNormalle(kayit.baslik);
    if (!baslik.includes(aranan)) continue;
    eslesenler.push({ kayit, basta: baslik.startsWith(aranan) });
  }

  eslesenler.sort((a, b) => {
    if (a.basta !== b.basta) return a.basta ? -1 : 1;
    if (a.kayit.onem !== b.kayit.onem) return b.kayit.onem - a.kayit.onem;
    return a.kayit.baslik.localeCompare(b.kayit.baslik, 'tr');
  });

  return eslesenler.slice(0, sinir).map((e) => e.kayit);
}

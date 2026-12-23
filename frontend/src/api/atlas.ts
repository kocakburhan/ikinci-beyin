// Tarih Atlası API sözleşmesi (P0). Arka uç: backend/beyin/atlas/api.py.
// Yıllar astronomik yıl sayısıdır: 0 = MÖ 1, -1 = MÖ 2 (beyin/wiki/zaman.py ile aynı).
import { istek } from './istemci';

export type AtlasTipi = 'olay' | 'kisi' | 'kurum' | 'yer' | 'donem';

export type KonumTuru =
  | 'dogum' | 'olum' | 'yonetim-merkezi' | 'ikamet' | 'siginma' | 'ziyaret'
  | 'savas-alani' | 'kusatma' | 'kurulus' | 'merkez' | 'diger';

export type Kesinlik = 'kesin' | 'yaklasik' | 'bolge';

/** [enlem, boylam] */
export type Koordinat = [number, number];

export interface AtlasTarih {
  edtf: string;
  gosterim: string;          // "9 Eylül 1141", "MÖ 330", "1141–1142"
  baslangic: number;         // ondalık yıl
  bitis: number;
  yaklasik: boolean;
  belirsiz: boolean;
  ozgun: string | null;      // kaynaktaki hâli (hicrî vb.), dönüştürülmeden
}

export interface AtlasKonum {
  sira: number;
  ad: string;
  yer: string | null;        // yer sayfası id
  koordinat: Koordinat;
  tarih: AtlasTarih;
  tur: KonumTuru;
  kesinlik: Kesinlik;
  yaricap_km: number | null;
  dayanak: string[];
}

export interface AtlasDurak {
  sira: number;
  ad: string;
  koordinat: Koordinat;
  tarih: AtlasTarih;
  dayanak: string[];
}

export interface AtlasKaydi {
  id: string;
  tip: AtlasTipi;
  baslik: string;
  ozet: string;
  yol: string;                       // ansiklopedi yolu
  tarih: AtlasTarih | null;          // sayfanın kendi tarihi (olay tarihi, ömür, kurum süresi)
  koordinat: Koordinat | null;       // yalnızca yer
  konumlar: AtlasKonum[];
  guzergah: AtlasDurak[];
  baglantilar: string[];             // proje kapsamında görünen kayıt id'leri
  devletler: string[];               // yalnızca dönem: Wikidata kimlikleri
  projeler: string[];                // ait olduğu projeler
  onem: number;                      // 0–1, K4
  nufus: number | null;              // yalnızca yer, şehir verisinden (yedek önem)
}

export interface AtlasKayitlari {
  kayitlar: AtlasKaydi[];
  aralik: { baslangic: number; bitis: number } | null;   // kayıtların kapsadığı yıllar
}

export interface YogunDonem {
  yil: number;
  aralik: { baslangic: number; bitis: number };
  kadraj: { kuzey: number; guney: number; dogu: number; bati: number } | null;
}

export interface AnlatiDuragi {
  metin: string;
  kayit: string | null;
  yil: number;
  odak: { koordinat: Koordinat; yakinlik: number };
}

export interface AnlatiOzeti {
  id: string;
  baslik: string;
  baslangic: number;
  bitis: number;
  durak_sayisi: number;
  projeler: string[];
}

export interface Anlati extends AnlatiOzeti {
  uyeler: string[];
  duraklar: AnlatiDuragi[];
}

export type SoruDurumu = 'acik' | 'cevaplandi' | 'onemsiz';

export interface AtlasSorusu {
  id: string;
  ozet: string;              // tek satır
  soru: string;              // tam metin (Markdown)
  denenen_kaynaklar: string[];
  hedef: { sayfa: string | null; alan: string | null; koordinat: Koordinat | null; yil: number | null };
  durum: SoruDurumu;
  cevap: string | null;
  olusturuldu: string;
}

export interface SinirVerisiDizini {
  surum: string;
  atif: string;              // ekranın en altındaki atıf metni
  siyasi: string;            // PMTiles adresi (ya da zaman dilimli: siyasi_dilimler)
  siyasi_dilimler?: { baslangic: number; bitis: number; adres: string }[];
  etiketler: string;
  zemin: { kabartma: string; kara: string; sehirler: string };
  glifler: string;           // MapLibre glyphs şablonu: .../{fontstack}/{range}.pbf
}

// Harita dosyaları oturum çerezinin gittiği /api altından sunulur (çerez yolu /api).
// Sunucudaki dizin eski /atlas-veri/ önekini taşıyabilir; burada yeni yola çevrilir.
const ESKI_VERI_ONEKI = '/atlas-veri/';
export const ATLAS_VERI_ONEKI = '/api/atlas-veri/';
const veriAdresi = (adres: string) =>
  adres.startsWith(ESKI_VERI_ONEKI) ? ATLAS_VERI_ONEKI + adres.slice(ESKI_VERI_ONEKI.length) : adres;

export function dizinAdresleriniCevir(d: SinirVerisiDizini): SinirVerisiDizini {
  return {
    ...d,
    siyasi: veriAdresi(d.siyasi),
    siyasi_dilimler: d.siyasi_dilimler?.map((x) => ({ ...x, adres: veriAdresi(x.adres) })),
    etiketler: veriAdresi(d.etiketler),
    zemin: {
      kabartma: veriAdresi(d.zemin.kabartma),
      kara: veriAdresi(d.zemin.kara),
      sehirler: veriAdresi(d.zemin.sehirler),
    },
    glifler: veriAdresi(d.glifler),
  };
}

const proje = (proje_id?: string) => (proje_id ? `?proje_id=${encodeURIComponent(proje_id)}` : '');

export const atlasApi = {
  kayitlar: (proje_id?: string, signal?: AbortSignal) =>
    istek<AtlasKayitlari>(`/api/atlas/kayitlar${proje(proje_id)}`, { signal }),
  kayit: (id: string, signal?: AbortSignal) =>
    istek<AtlasKaydi>(`/api/atlas/kayitlar/${encodeURIComponent(id)}`, { signal }),
  yogunDonem: (proje_id?: string, signal?: AbortSignal) =>
    istek<YogunDonem>(`/api/atlas/yogun-donem${proje(proje_id)}`, { signal }),
  anlatilar: (proje_id?: string, signal?: AbortSignal) =>
    istek<AnlatiOzeti[]>(`/api/atlas/anlatilar${proje(proje_id)}`, { signal }),
  anlati: (id: string, signal?: AbortSignal) =>
    istek<Anlati>(`/api/atlas/anlatilar/${encodeURIComponent(id)}`, { signal }),
  sorular: (signal?: AbortSignal) => istek<AtlasSorusu[]>('/api/atlas/sorular', { signal }),
  soruyuCevapla: (id: string, govde: { cevap: string } | { onemsiz: true }) =>
    istek<AtlasSorusu>(`/api/atlas/sorular/${encodeURIComponent(id)}`, { yontem: 'POST', govde }),
  sinirBildir: (govde: { koordinat: Koordinat; yil: number; not?: string }) =>
    istek<{ kabul: true }>('/api/atlas/sinir-bildir', { yontem: 'POST', govde }),
  sinirDizini: async (signal?: AbortSignal) =>
    dizinAdresleriniCevir(await istek<SinirVerisiDizini>(`${ATLAS_VERI_ONEKI}dizin.json`, { signal })),
};

export type OkumaTemasi = 'acik' | 'sepya' | 'koyu';

export interface AtifBilgisi {
  citekey: string;
  konum?: string;
}

export interface KendiniTestCevabi {
  soru: string;
  dogru: boolean;
}

export interface SatirIciGeriCagrilar {
  sayfaVarMi?: (id: string) => boolean;
  atifEtiketi?: (citekey: string) => string;
  onWikiBaglanti?: (id: string) => void;
  onAtif?: (atif: AtifBilgisi) => void;
  onCevap?: (cevap: KendiniTestCevabi) => void;
}

export interface KonumBilgisi {
  satir: number;
  sutun: number;
  indeks: number;
}

export type SayfaIsaretiTuru = 'sayfa' | 'slayt' | 'zaman' | 'pdf';

export interface SayfaIsareti extends KonumBilgisi {
  tur: SayfaIsaretiTuru;
  deger: string;
  ham: string;
}

export interface KartIsareti extends KonumBilgisi {
  id: string;
  ham: string;
}

export type ParagrafYazan = 'ai' | 'kullanici' | 'karma' | (string & {});

export interface ParagrafIsareti extends KonumBilgisi {
  id: string;
  yazan: ParagrafYazan;
  ham: string;
}

export type Koordinat = [number, number];

export interface HaritaNokta {
  ad: string;
  konum: Koordinat;
  sayfa?: string;
  vurgu?: boolean;
}

export interface HaritaRota {
  ad: string;
  noktalar: Koordinat[];
  tarih?: string;
}

export interface HaritaAdim {
  metin: string;
  odak: Koordinat;
}

export interface HaritaBlokVerisi {
  baslik?: string;
  donem?: number;
  merkez: Koordinat;
  yakinlik?: number;
  noktalar?: HaritaNokta[];
  rotalar?: HaritaRota[];
  adimlar?: HaritaAdim[];
  kaynak?: string;
}

export interface ZamanCizelgesiOlay {
  tarih: string;
  tarih_ozgun?: string;
  ad: string;
  sayfa?: string;
  vurgu?: boolean;
}

export interface ZamanCizelgesiBlokVerisi {
  baslik?: string;
  olaylar: ZamanCizelgesiOlay[];
  kaynak?: string;
}

export interface NedenSonucBlokVerisi {
  baslik?: string;
  nedenler?: string[];
  olay: string;
  sonuclar?: string[];
  kaynak?: string;
}

export interface KarsilastirmaSatir {
  baslik: string;
  degerler: string[];
}

export interface KarsilastirmaBlokVerisi {
  baslik?: string;
  sutunlar: string[];
  satirlar: KarsilastirmaSatir[];
  kaynak?: string;
}

export interface SoyAgaciKisi {
  id: string;
  ad: string;
  ebeveyn?: string;
  vurgu?: boolean;
}

export interface SoyAgaciBlokVerisi {
  baslik?: string;
  kisiler: SoyAgaciKisi[];
  kaynak?: string;
}

export interface AdimAdimOge {
  baslik: string;
  metin: string;
}

export interface AdimAdimBlokVerisi {
  baslik?: string;
  adimlar: AdimAdimOge[];
  kaynak?: string;
}

export interface KendiniTestEtBlokVerisi {
  baslik?: string;
  soru: string;
  secenekler: string[];
  dogru: number;
  aciklama?: string;
  kaynak?: string;
}

export interface HafizaIpucuBlokVerisi {
  baslik?: string;
  metin: string;
  kaynak?: string;
}

export interface HtmlBlokVerisi {
  baslik?: string;
  yukseklik: number;
  html: string;
}

export type BlokTuru =
  | 'harita'
  | 'zaman-cizelgesi'
  | 'neden-sonuc'
  | 'karsilastirma'
  | 'soy-agaci'
  | 'adim-adim'
  | 'kendini-test-et'
  | 'hafiza-ipucu'
  | 'html';

export interface BlokVeriHaritasi {
  harita: HaritaBlokVerisi;
  'zaman-cizelgesi': ZamanCizelgesiBlokVerisi;
  'neden-sonuc': NedenSonucBlokVerisi;
  karsilastirma: KarsilastirmaBlokVerisi;
  'soy-agaci': SoyAgaciBlokVerisi;
  'adim-adim': AdimAdimBlokVerisi;
  'kendini-test-et': KendiniTestEtBlokVerisi;
  'hafiza-ipucu': HafizaIpucuBlokVerisi;
  html: HtmlBlokVerisi;
}

export type GecerliBlokKaydi = {
  [K in BlokTuru]: {
    kimlik: string;
    tur: K;
    baslik?: string;
    gecerli: true;
    veri: BlokVeriHaritasi[K];
    satir?: number;
  };
}[BlokTuru];

export interface GecersizBlokKaydi {
  kimlik: string;
  tur: string;
  baslik?: string;
  gecerli: false;
  hata: string;
  satir?: number;
}

export type BlokKaydi = GecerliBlokKaydi | GecersizBlokKaydi;

export interface IslemeHatasi {
  kaynak: 'frontmatter' | 'blok';
  mesaj: string;
  blokTuru?: string;
  satir?: number;
}

export interface IslemeSonucu {
  frontmatter: Record<string, unknown> | null;
  sayfaIsaretleri: SayfaIsareti[];
  paragrafIsaretleri: ParagrafIsareti[];
  kartIsaretleri: KartIsareti[];
  bloklar: BlokKaydi[];
  hatalar: IslemeHatasi[];
}

export interface MarkdownGosterProps extends SatirIciGeriCagrilar {
  metin: string;
  okumaTemasi?: OkumaTemasi;
  className?: string;
  /** Kart, balon gibi bir kabın içinde: okuyucu zemini çizilmez, yazı boyutu ve rengi kaptan gelir. */
  gomulu?: boolean;
}

/* Çizimi ayrı görevde yapılacak veya tam çizilen blokların bileşen arayüzleri */
export interface HaritaBlokProps extends SatirIciGeriCagrilar {
  veri: HaritaBlokVerisi;
}

export interface ZamanCizelgesiBlokProps extends SatirIciGeriCagrilar {
  veri: ZamanCizelgesiBlokVerisi;
}

export interface SoyAgaciBlokProps extends SatirIciGeriCagrilar {
  veri: SoyAgaciBlokVerisi;
}

export interface NedenSonucBlokProps extends SatirIciGeriCagrilar {
  veri: NedenSonucBlokVerisi;
}

export interface KarsilastirmaBlokProps extends SatirIciGeriCagrilar {
  veri: KarsilastirmaBlokVerisi;
}

export interface AdimAdimBlokProps extends SatirIciGeriCagrilar {
  veri: AdimAdimBlokVerisi;
}

export interface KendiniTestEtBlokProps extends SatirIciGeriCagrilar {
  veri: KendiniTestEtBlokVerisi;
}

export interface HafizaIpucuBlokProps extends SatirIciGeriCagrilar {
  veri: HafizaIpucuBlokVerisi;
}

export interface HtmlBlokProps {
  veri: HtmlBlokVerisi;
}

import type { CipTonu } from '../../bilesenler';
import type { AtifBilgisi } from '../../okuyucu';
import type { WikiDurumu, WikiKaynakOzeti, WikiKlasoru, WikiTipi } from './tipler';

export interface WikiTipBilgisi {
  tip: WikiTipi;
  klasor: WikiKlasoru;
  cogul: string;
  tekil: string;
  cipTonu: CipTonu;
}

export const WIKI_TIPLERI: readonly WikiTipBilgisi[] = [
  { tip: 'kisi', klasor: 'kisiler', cogul: 'Kişiler', tekil: 'Kişi', cipTonu: 'pembe' },
  { tip: 'olay', klasor: 'olaylar', cogul: 'Olaylar', tekil: 'Olay', cipTonu: 'seftali' },
  { tip: 'yer', klasor: 'yerler', cogul: 'Yerler', tekil: 'Yer', cipTonu: 'yesil' },
  { tip: 'kurum', klasor: 'kurumlar', cogul: 'Kurumlar', tekil: 'Kurum', cipTonu: 'sade' },
  { tip: 'kavram', klasor: 'kavramlar', cogul: 'Kavramlar', tekil: 'Kavram', cipTonu: 'pembe' },
  { tip: 'donem', klasor: 'donemler', cogul: 'Dönemler', tekil: 'Dönem', cipTonu: 'seftali' },
  { tip: 'tartisma', klasor: 'tartismalar', cogul: 'Tartışmalar', tekil: 'Tartışma', cipTonu: 'sade' },
] as const;

export const WIKI_TIP_HARITASI: Record<WikiTipi, WikiTipBilgisi> = {
  kisi: WIKI_TIPLERI[0],
  olay: WIKI_TIPLERI[1],
  yer: WIKI_TIPLERI[2],
  kurum: WIKI_TIPLERI[3],
  kavram: WIKI_TIPLERI[4],
  donem: WIKI_TIPLERI[5],
  tartisma: WIKI_TIPLERI[6],
};

export const WIKI_KLASORLERI = new Set<string>(WIKI_TIPLERI.map((t) => t.klasor));

export const TURKCE_ALFABE: readonly string[] = [
  'A', 'B', 'C', 'Ç', 'D', 'E', 'F', 'G', 'Ğ', 'H',
  'I', 'İ', 'J', 'K', 'L', 'M', 'N', 'O', 'Ö', 'P',
  'R', 'S', 'Ş', 'T', 'U', 'Ü', 'V', 'Y', 'Z',
] as const;

export const WIKI_DURUMLARI: readonly { deger: WikiDurumu; etiket: string; ton: CipTonu }[] = [
  { deger: 'onayli', etiket: 'Onaylı', ton: 'yesil' },
  { deger: 'taslak', etiket: 'Taslak', ton: 'seftali' },
  { deger: 'eskimis', etiket: 'Eskimiş', ton: 'sade' },
] as const;

export function gecerliWikiTipiMi(deger: string | null): deger is WikiTipi {
  return deger !== null && deger in WIKI_TIP_HARITASI;
}

export function gecerliWikiDurumuMi(deger: string | null): deger is WikiDurumu {
  return deger === 'taslak' || deger === 'onayli' || deger === 'eskimis';
}

export function gecerliTurkceHarfMi(deger: string | null): deger is string {
  return deger !== null && TURKCE_ALFABE.includes(deger);
}

export function durumBilgisi(
  durum: WikiDurumu | null | undefined,
): { etiket: string; ton: CipTonu } | null {
  if (durum === 'onayli') return { etiket: 'Onaylı', ton: 'yesil' };
  if (durum === 'taslak') return { etiket: 'Taslak', ton: 'seftali' };
  if (durum === 'eskimis') return { etiket: 'Eskimiş', ton: 'sade' };
  return null;
}

/**
 * `wiki/<tur>/<sayfa>.md` biçimindeki yolu `/ansiklopedi/<tur>/<sayfa>` adresine çevirir.
 */
export function wikiYolundanAdrese(yol: string): string | null {
  const eslesme = /^wiki\/([^/]+)\/([^/]+)\.md$/.exec(yol.trim());
  if (!eslesme) return null;
  const [, tur, sayfa] = eslesme;
  if (!WIKI_KLASORLERI.has(tur) || !sayfa) return null;
  return `/ansiklopedi/${encodeURIComponent(tur)}/${encodeURIComponent(sayfa)}`;
}

/**
 * Adres parçalarından backend'in beklediği `wiki/<tur>/<sayfa>.md` yolunu üretir.
 */
export function wikiAdresindenYola(tur?: string, sayfa?: string): string | null {
  if (!tur || !sayfa) return null;
  const temizTur = tur.trim();
  const temizSayfa = sayfa.trim();
  if (!temizTur || !temizSayfa) return null;
  if (temizTur.includes('/') || temizTur.includes('..')) return null;
  if (temizSayfa.includes('/') || temizSayfa.includes('..')) return null;
  return `wiki/${temizTur}/${temizSayfa}.md`;
}

const WIKI_BAGLANTI_DESENI = /(?<!\\)\[\[([^[\]|]+?)(?:\|[^[\]]+?)?\]\]/g;
const KOD_CITI_DESENI = /^ {0,3}(`{3,}|~{3,})/;
const SATIR_ICI_KOD_DESENI = /(?<![`\\])(`+)(?!`).*?(?<!`)\1(?!`)/gs;

/**
 * Markdown gövdesindeki `[[id]]` ve `[[id|metin]]` hedeflerini kod bloklarını atlayarak çıkarır.
 */
export function govdedenWikiIdleriniCikar(govde: string): string[] {
  const satirlar = govde.split('\n');
  const temizSatirlar: string[] = [];
  let aktifCit: string | null = null;

  for (const satir of satirlar) {
    if (aktifCit !== null) {
      const kapanis = satir.trim();
      const citKarakteri = aktifCit[0];
      if (
        kapanis.length >= aktifCit.length &&
        kapanis.split('').every((k) => k === citKarakteri)
      ) {
        aktifCit = null;
      }
      continue;
    }

    const citEslesme = KOD_CITI_DESENI.exec(satir);
    if (citEslesme) {
      aktifCit = citEslesme[1];
      continue;
    }

    temizSatirlar.push(satir);
  }

  const metin = temizSatirlar.join('\n').replace(SATIR_ICI_KOD_DESENI, ' ');
  const idler = new Set<string>();
  WIKI_BAGLANTI_DESENI.lastIndex = 0;

  let eslesme: RegExpExecArray | null;
  while ((eslesme = WIKI_BAGLANTI_DESENI.exec(metin)) !== null) {
    const id = eslesme[1].trim();
    if (id) {
      idler.add(id);
    }
  }

  return Array.from(idler);
}

/**
 * Atıf konumundan (ör. "s. 45", "s. 45-47", "slayt 12") sayfa numarasını çıkarır.
 */
export function atifSayfaNumarasi(konum?: string): string | null {
  if (!konum) return null;
  const temiz = konum.trim();
  if (!temiz) return null;

  const sayfaEslesme = /(?:^|\b)(?:s\.?|sayfa|slayt|pdf)\s*(\d+)/i.exec(temiz);
  if (sayfaEslesme) {
    return sayfaEslesme[1];
  }

  const ilkSayi = /(\d+)/.exec(temiz);
  return ilkSayi ? ilkSayi[1] : null;
}

/**
 * Atıf çipi tıklamasında gidilecek okuyucu adresini oluşturur.
 */
export function atifAdresiniOlustur(atif: AtifBilgisi): string {
  const temel = `/okuyucu/kaynak/${encodeURIComponent(atif.citekey)}`;
  const sayfa = atifSayfaNumarasi(atif.konum);
  return sayfa ? `${temel}?sayfa=${encodeURIComponent(sayfa)}` : temel;
}

export function yazarSoyadi(yazar: string): string {
  const temiz = yazar.trim();
  if (!temiz) return '';
  const virgul = temiz.indexOf(',');
  if (virgul > 0) {
    return temiz.slice(0, virgul).trim();
  }
  const parcalar = temiz.split(/\s+/);
  return parcalar[parcalar.length - 1] ?? temiz;
}

/**
 * Atıf çipi için okunaklı etiket üretir (ör. "İnalcık 1973").
 */
export function atifEtiketiOlustur(
  kaynaklar: readonly WikiKaynakOzeti[],
  citekey: string,
): string {
  const kaynak = kaynaklar.find((k) => k.citekey === citekey);
  if (!kaynak) return citekey;

  const ilkYazar = kaynak.yazarlar[0] ? yazarSoyadi(kaynak.yazarlar[0]) : '';
  const yil = kaynak.yil !== null && kaynak.yil !== undefined ? String(kaynak.yil) : '';

  if (ilkYazar && yil) return `${ilkYazar} ${yil}`;
  if (ilkYazar) return ilkYazar;
  if (kaynak.baslik) return yil ? `${kaynak.baslik} (${yil})` : kaynak.baslik;
  return citekey;
}

/**
 * Kaynak listesinde yazar ve yıl satırını biçimler.
 */
export function kaynakYazarYilMetni(kaynak: WikiKaynakOzeti): string {
  const parcalar: string[] = [];
  if (kaynak.yazarlar.length > 0) {
    parcalar.push(kaynak.yazarlar.join('; '));
  }
  if (kaynak.yil !== null && kaynak.yil !== undefined && String(kaynak.yil).trim()) {
    parcalar.push(String(kaynak.yil));
  }
  return parcalar.join(' · ');
}

/**
 * ISO tarih dizesini (ör. "2026-12-06") okunaklı Türkçe tarihe çevirir.
 */
export function guncellemeTarihiBicimle(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const eslesme = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!eslesme) return iso;

  const yil = Number(eslesme[1]);
  const ay = Number(eslesme[2]) - 1;
  const gun = Number(eslesme[3]);
  const tarih = new Date(Date.UTC(yil, ay, gun));
  if (Number.isNaN(tarih.getTime())) return iso;

  try {
    return new Intl.DateTimeFormat('tr-TR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(tarih);
  } catch {
    return iso;
  }
}

const TEKNIK_SOZCUK_DESENI =
  /\b(edtf|frontmatter|commit|citekey|json|yaml|markdown|harness|token|sqlite)\b/i;

export function kullaniciDostuHataMesaji(
  mesaj: string | undefined,
  varsayilan: string,
): string {
  if (!mesaj || !mesaj.trim()) return varsayilan;
  if (TEKNIK_SOZCUK_DESENI.test(mesaj)) return varsayilan;
  return mesaj.trim();
}

import type { DegisiklikListeOgesi, GorusYonu, KaynakTartismaBilgisi } from './tipler';

/**
 * Wiki dosya yolunu ansiklopedi adresine çevirir:
 * "wiki/kavramlar/timar.md" -> "/ansiklopedi/kavramlar/timar"
 * Wiki dışındaki dosyalar için null döner.
 */
export function wikiAnsiklopediYolu(yol: string): string | null {
  const temiz = yol.replace(/^\/+/, '');
  if (!temiz.startsWith('wiki/') || !temiz.endsWith('.md')) {
    return null;
  }
  const icerik = temiz.slice('wiki/'.length, -'.md'.length);
  const parcalar = icerik.split('/').filter(Boolean);
  if (parcalar.length !== 2) {
    return null;
  }
  return `/ansiklopedi/${encodeURIComponent(parcalar[0])}/${encodeURIComponent(parcalar[1])}`;
}

export const GORUS_YON_ETIKETLERI: Record<GorusYonu, string> = {
  karsi: 'Karşı çıkıyor',
  destek: 'Destekliyor',
  yeni: 'Yeni bir görüş',
};

/**
 * Tartışma bilgisini ansiklopedi adresine çevirir.
 * `yol` dosya yolu, ansiklopedi adresi ya da tek başına sayfa kimliği olabilir.
 */
export function tartismaYolu(tartisma: KaynakTartismaBilgisi | null): string | null {
  if (!tartisma) return null;
  const aday = tartisma.yol?.trim() || tartisma.id?.trim();
  if (!aday) return null;
  if (aday.startsWith('/')) return aday;
  const wikiYolu = wikiAnsiklopediYolu(aday);
  if (wikiYolu) return wikiYolu;
  const temiz = aday.replace(/\.md$/, '').replace(/^wiki\//, '').replace(/^\/+/, '');
  const parcalar = temiz.split('/').filter(Boolean);
  if (parcalar.length >= 2) {
    return `/ansiklopedi/${encodeURIComponent(parcalar[0])}/${encodeURIComponent(parcalar[parcalar.length - 1])}`;
  }
  if (parcalar.length === 1) {
    return `/ansiklopedi/tartismalar/${encodeURIComponent(parcalar[0])}`;
  }
  return null;
}

export interface KartKokenBilgisi {
  metin: string;
  baglantiMetni?: string;
  hedef?: string;
  sonEk?: string;
}

/**
 * Değişiklik kartının nereden geldiğini kullanıcıya sade Türkçe ile açıklar.
 * Backend'de olmayan bir bilgiyi uydurmaz.
 */
export function kartKokeniniCoz(kart: DegisiklikListeOgesi): KartKokenBilgisi {
  if (kart.kaynak) {
    const baslik = kart.kaynak.baslik?.trim();
    const hedef = `/kutuphane?kaynak=${encodeURIComponent(kart.kaynak.citekey)}`;
    if (baslik) {
      return {
        metin: '',
        baglantiMetni: baslik,
        hedef,
        sonEk: ' kaynağı işlenirken',
      };
    }
    return {
      metin: '',
      baglantiMetni: 'Kaynak',
      hedef,
      sonEk: ' işlenirken',
    };
  }

  if (typeof kart.sohbet_id === 'number' && kart.sohbet_id > 0) {
    const hedef = `/sohbet/${kart.sohbet_id}`;
    const sohbetAdi = kart.sohbet_adi?.trim();
    if (sohbetAdi) {
      return {
        metin: '',
        baglantiMetni: sohbetAdi,
        hedef,
        sonEk: ' sohbetinde',
      };
    }
    return {
      metin: 'Sohbet sırasında · ',
      baglantiMetni: 'Sohbete git',
      hedef,
    };
  }

  const isMetni = kart.is_turu ? IS_KOKENLERI[kart.is_turu] : undefined;
  if (isMetni) {
    return { metin: isMetni };
  }

  return {
    metin: 'Sohbet sırasında',
  };
}

const IS_KOKENLERI: Record<string, string> = {
  ajan_wiki_bakim: 'Haftalık wiki bakımı sırasında',
  ajan_sinav_hazirla: 'Deneme sınavı hazırlanırken',
  ajan_sinav_degerlendir: 'Sınav değerlendirilirken',
  ajan_sinav_kartlar: 'Sınavdan kart üretilirken',
};

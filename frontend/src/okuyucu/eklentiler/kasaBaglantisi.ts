import type { Definition, Link, Root } from 'mdast';
import { visit } from 'unist-util-visit';
import { wikiYolundanAdrese } from '../../sayfalar/ansiklopedi/yardimcilar';

// Proje köklerinin kasadaki dizinleri (backend `projeler.KOKLER` ile aynı).
const PROJE_KOKLERI = new Set(['dersler', 'arastirmalar', 'yazim', 'icerik', 'projeler']);
// İndirilebilir proje belgeleri (backend `proje_dosyalari.UZANTILAR`, Markdown hariç).
const INDIRILEN_UZANTILAR = new Set(['pdf', 'docx', 'epub', 'html', 'pptx']);
// Ajan dosyayı kendi çalışma ortamındaki yolla yazabilir: sandbox:/vault/…, /vault/…, file:///vault/…
const KASA_ONEKI = /^(?:sandbox:|file:\/\/)?\/vault\//;
const PROJE_KIMLIGI = /^[a-z0-9][a-z0-9-]*$/;

/**
 * Kasadaki bir proje belgesine giden bağlantıyı uygulamanın indirme adresine çevirir.
 * Tanınmayan bağlantılarda null döner.
 */
export function kasaIndirmeAdresi(url: string): { adres: string; ad: string } | null {
  let yol: string;
  try {
    yol = decodeURIComponent(url.replace(KASA_ONEKI, '').split(/[?#]/)[0]);
  } catch {
    return null;
  }
  const parcalar = yol.split('/');
  if (parcalar.length < 3 || parcalar.some((p) => !p || p === '.' || p === '..')) return null;
  const [kok, projeId] = parcalar;
  const ad = parcalar[parcalar.length - 1];
  const uzanti = ad.includes('.') ? ad.split('.').pop()!.toLowerCase() : '';
  if (!PROJE_KOKLERI.has(kok) || !PROJE_KIMLIGI.test(projeId) || !INDIRILEN_UZANTILAR.has(uzanti)) {
    return null;
  }
  return {
    adres: `/api/projeler/${encodeURIComponent(projeId)}/dosya?yol=${encodeURIComponent(yol)}`,
    ad,
  };
}

/**
 * Kasadaki bir Markdown nota (proje notu ya da ansiklopedi sayfası) giden bağlantıyı
 * uygulama içindeki açılış adresine çevirir. Tanınmayan bağlantılarda null döner.
 */
export function kasaNotAdresi(url: string): string | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(url) && !KASA_ONEKI.test(url)) return null;
  let yol: string;
  try {
    yol = decodeURIComponent(url.replace(KASA_ONEKI, '').split(/[?#]/)[0]).replace(/^\.\//, '');
  } catch {
    return null;
  }
  const parcalar = yol.split('/');
  if (parcalar.length < 3 || parcalar.some((p) => !p || p === '.' || p === '..')) return null;
  if (!yol.toLowerCase().endsWith('.md')) return null;
  if (parcalar[0] === 'wiki') return wikiYolundanAdrese(yol);
  const [kok, projeId] = parcalar;
  if (!PROJE_KOKLERI.has(kok) || !PROJE_KIMLIGI.test(projeId)) return null;
  return `/projeler/${encodeURIComponent(projeId)}/not?${new URLSearchParams({ yol })}`;
}

/** Kasa belgesi bağlantılarını indirilen, kasa notu bağlantılarını uygulama içi bağlantılara çevirir. */
export function remarkKasaBaglantisi() {
  return (agac: Root) => {
    visit(agac, ['link', 'definition'], (dugum) => {
      const baglanti = dugum as Link | Definition;
      const hedef = kasaIndirmeAdresi(baglanti.url);
      if (!hedef) {
        const notAdresi = kasaNotAdresi(baglanti.url);
        if (notAdresi) baglanti.url = notAdresi;
        return;
      }
      baglanti.url = hedef.adres;
      baglanti.data = {
        ...baglanti.data,
        hProperties: { ...(baglanti.data?.hProperties ?? {}), download: hedef.ad },
      };
    });
  };
}

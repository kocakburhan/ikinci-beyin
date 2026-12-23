import { turkceEslesmeler } from '../ortak/turkceArama';

export interface Eslesme {
  mesajId: number;
  aralik: Range;
}

const ATLANAN_ETIKETLER = new Set([
  'IFRAME',
  'SCRIPT',
  'STYLE',
  'TEXTAREA',
  'INPUT',
  'BUTTON',
]);

function ogeKendisiAtlanirMi(
  oge: Element,
  pencere: Window | null,
  onbellek: Map<Element, boolean>,
): boolean {
  const kayitli = onbellek.get(oge);
  if (kayitli !== undefined) return kayitli;

  let atla = false;
  if (ATLANAN_ETIKETLER.has(oge.tagName.toUpperCase())) {
    atla = true;
  } else if (oge.getAttribute('aria-hidden')?.toLowerCase() === 'true') {
    atla = true;
  } else if (oge.hasAttribute('hidden')) {
    atla = true;
  } else if (pencere) {
    const stil = pencere.getComputedStyle(oge);
    if (stil.display === 'none') {
      atla = true;
    } else {
      const opaklik = Number.parseFloat(stil.opacity);
      if (Number.isFinite(opaklik) && opaklik <= 0) atla = true;
    }
  }

  onbellek.set(oge, atla);
  return atla;
}

function gorunurMu(
  dugum: Text,
  kapsayici: HTMLElement,
  pencere: Window | null,
  onbellek: Map<Element, boolean>,
): boolean {
  const ebeveyn = dugum.parentElement;
  if (!ebeveyn) return false;

  // Görünürlük alt öğede yeniden açılabildiği için doğrudan ebeveynin
  // hesaplanmış değerine bakarız; display/opacity ise atalardan miras kalır.
  const dogrudanStil = pencere?.getComputedStyle(ebeveyn);
  if (
    dogrudanStil &&
    (dogrudanStil.visibility === 'hidden' || dogrudanStil.visibility === 'collapse')
  ) {
    return false;
  }

  let oge: Element | null = ebeveyn;
  while (oge) {
    if (ogeKendisiAtlanirMi(oge, pencere, onbellek)) return false;
    if (oge === kapsayici) break;
    oge = oge.parentElement;
  }
  return true;
}

/**
 * Kapsayıcı içindeki yüklü mesajların görünür metin düğümlerinde Türkçe
 * katlamalı arama yapar. DOM'a dokunmaz; yalnızca eşleşme aralıklarını döner.
 */
export function kapsayicidaAra(kapsayici: HTMLElement, sorgu: string): Eslesme[] {
  if (!kapsayici || !sorgu.trim()) return [];

  const belge = kapsayici.ownerDocument;
  if (!belge) return [];

  const pencere = belge.defaultView;
  const onbellek = new Map<Element, boolean>();
  const eslesmeler: Eslesme[] = [];

  const yuruyucu = belge.createTreeWalker(kapsayici, NodeFilter.SHOW_TEXT, {
    acceptNode(dugum: Node): number {
      return gorunurMu(dugum as Text, kapsayici, pencere, onbellek)
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_REJECT;
    },
  });

  let dugum = yuruyucu.nextNode();
  while (dugum) {
    const metinDugumu = dugum as Text;
    const ebeveyn = metinDugumu.parentElement;
    const mesajOgesi = ebeveyn?.closest<HTMLElement>('[data-mesaj-id]') ?? null;

    if (mesajOgesi && kapsayici.contains(mesajOgesi)) {
      const hamId = mesajOgesi.getAttribute('data-mesaj-id');
      const mesajId =
        hamId === null || hamId.trim() === '' ? Number.NaN : Number(hamId);

      if (Number.isFinite(mesajId)) {
        const metin = metinDugumu.data;
        for (const [bas, bit] of turkceEslesmeler(metin, sorgu)) {
          const aralik = belge.createRange();
          aralik.setStart(metinDugumu, bas);
          aralik.setEnd(metinDugumu, bit);
          eslesmeler.push({ mesajId, aralik });
        }
      }
    }

    dugum = yuruyucu.nextNode();
  }

  return eslesmeler;
}

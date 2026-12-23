import type { Html, Node, Paragraph, Parent, Root } from 'mdast';
import type { KartIsareti, KonumBilgisi, ParagrafIsareti, SayfaIsareti } from '../tipler';

export interface GorunmezIsaretToplayici {
  sayfaIsaretleri: SayfaIsareti[];
  paragrafIsaretleri: ParagrafIsareti[];
  kartIsaretleri: KartIsareti[];
}

const YORUM_DESEN = /<!--([\s\S]*?)-->/g;
const SAYFA_DESEN = /^s\.\s*(.+)$/i;
const SLAYT_DESEN = /^slayt\s+(.+)$/i;
const PDF_DESEN = /^pdf\s+(.+)$/i;
const ZAMAN_DESEN = /^(\d{1,2}:\d{2}(?::\d{2})?)$/;
const KART_DESEN = /^kart:([a-zA-Z0-9_-]+)$/;
const PARAGRAF_DESEN = /^p:([a-zA-Z0-9_-]+)\s+yazan:([a-zA-Z0-9_-]+)$/;

function konumHesapla(dugum: Html, eslesmeIndeksi: number): KonumBilgisi {
  const baslangic = dugum.position?.start;
  const onceki = dugum.value.slice(0, eslesmeIndeksi);
  const satirKirilmalari = onceki.split('\n');
  const ekSatir = satirKirilmalari.length - 1;

  const satir = (baslangic?.line ?? 1) + ekSatir;
  const sutun =
    ekSatir === 0
      ? (baslangic?.column ?? 1) + eslesmeIndeksi
      : satirKirilmalari[satirKirilmalari.length - 1].length + 1;
  const indeks = (baslangic?.offset ?? 0) + eslesmeIndeksi;

  return { satir, sutun, indeks };
}

function paragrafaIsaretEkle(paragraf: Paragraph, isaret: ParagrafIsareti): void {
  const veri = (paragraf.data ??= {}) as {
    hProperties?: Record<string, string>;
  };
  veri.hProperties = {
    ...(veri.hProperties ?? {}),
    dataP: isaret.id,
    dataYazan: isaret.yazan,
  };
}

function htmlDugumunuIncele(
  dugum: Html,
  toplayici: GorunmezIsaretToplayici,
): { sonParagrafIsareti: ParagrafIsareti | null; yalnizcaIsaretMi: boolean } {
  YORUM_DESEN.lastIndex = 0;
  let eslesme: RegExpExecArray | null;
  let sonParagrafIsareti: ParagrafIsareti | null = null;
  let bulunanIsaret = false;
  let kalanMetin = dugum.value;

  while ((eslesme = YORUM_DESEN.exec(dugum.value)) !== null) {
    const ham = eslesme[0];
    const icerik = eslesme[1].trim();
    const konum = konumHesapla(dugum, eslesme.index);

    const sayfa = SAYFA_DESEN.exec(icerik);
    if (sayfa) {
      toplayici.sayfaIsaretleri.push({
        tur: 'sayfa',
        deger: sayfa[1].trim(),
        ham,
        ...konum,
      });
      bulunanIsaret = true;
      kalanMetin = kalanMetin.replace(ham, '');
      continue;
    }

    const slayt = SLAYT_DESEN.exec(icerik);
    if (slayt) {
      toplayici.sayfaIsaretleri.push({
        tur: 'slayt',
        deger: slayt[1].trim(),
        ham,
        ...konum,
      });
      bulunanIsaret = true;
      kalanMetin = kalanMetin.replace(ham, '');
      continue;
    }

    const pdf = PDF_DESEN.exec(icerik);
    if (pdf) {
      toplayici.sayfaIsaretleri.push({
        tur: 'pdf',
        deger: pdf[1].trim(),
        ham,
        ...konum,
      });
      bulunanIsaret = true;
      kalanMetin = kalanMetin.replace(ham, '');
      continue;
    }

    const zaman = ZAMAN_DESEN.exec(icerik);
    if (zaman) {
      toplayici.sayfaIsaretleri.push({
        tur: 'zaman',
        deger: zaman[1],
        ham,
        ...konum,
      });
      bulunanIsaret = true;
      kalanMetin = kalanMetin.replace(ham, '');
      continue;
    }

    const kart = KART_DESEN.exec(icerik);
    if (kart) {
      toplayici.kartIsaretleri.push({
        id: kart[1],
        ham,
        ...konum,
      });
      bulunanIsaret = true;
      kalanMetin = kalanMetin.replace(ham, '');
      continue;
    }

    const paragraf = PARAGRAF_DESEN.exec(icerik);
    if (paragraf) {
      const pIsareti: ParagrafIsareti = {
        id: paragraf[1],
        yazan: paragraf[2],
        ham,
        ...konum,
      };
      toplayici.paragrafIsaretleri.push(pIsareti);
      sonParagrafIsareti = pIsareti;
      bulunanIsaret = true;
      kalanMetin = kalanMetin.replace(ham, '');
    }
  }

  return {
    sonParagrafIsareti,
    yalnizcaIsaretMi: bulunanIsaret && kalanMetin.trim().length === 0,
  };
}

function ebeveynMi(dugum: Node): dugum is Parent {
  return 'children' in dugum && Array.isArray((dugum as Parent).children);
}

function agaciGez(ebeveyn: Parent, toplayici: GorunmezIsaretToplayici): void {
  let bekleyenParagraf: ParagrafIsareti | null = null;
  const yeniCocuklar: Node[] = [];

  for (const cocuk of ebeveyn.children) {
    if (cocuk.type === 'containerDirective' || cocuk.type === 'code') {
      yeniCocuklar.push(cocuk);
      continue;
    }

    if (cocuk.type === 'html') {
      const { sonParagrafIsareti, yalnizcaIsaretMi } = htmlDugumunuIncele(
        cocuk as Html,
        toplayici,
      );
      if (sonParagrafIsareti) {
        if (ebeveyn.type === 'paragraph') {
          paragrafaIsaretEkle(ebeveyn as Paragraph, sonParagrafIsareti);
        } else {
          bekleyenParagraf = sonParagrafIsareti;
        }
      }
      if (!yalnizcaIsaretMi) {
        yeniCocuklar.push(cocuk);
      }
      continue;
    }

    if (cocuk.type === 'paragraph') {
      const paragraf = cocuk as Paragraph;
      if (bekleyenParagraf) {
        paragrafaIsaretEkle(paragraf, bekleyenParagraf);
        bekleyenParagraf = null;
      }
      agaciGez(paragraf, toplayici);
      // Başta kalan boş satır/boşlukları temizle (inline yorum paragrafın başındaysa)
      if (paragraf.children.length > 0 && paragraf.children[0].type === 'text') {
        paragraf.children[0].value = paragraf.children[0].value.replace(/^\s*\n/, '');
      }
      yeniCocuklar.push(paragraf);
      continue;
    }

    if (ebeveynMi(cocuk)) {
      agaciGez(cocuk, toplayici);
    }
    yeniCocuklar.push(cocuk);
  }

  ebeveyn.children = yeniCocuklar as Parent['children'];
}

/**
 * Görünmez vault işaretlerini (<!-- s. N -->, <!-- slayt N -->, <!-- kart:... -->,
 * <!-- p:id yazan:... -->) toplar, çıktıdan gizler ve paragraf işaretlerini
 * ilgili paragrafa data-p / data-yazan nitelikleri olarak ekler.
 */
export function remarkGorunmezIsaretler(toplayici: GorunmezIsaretToplayici) {
  return (agac: Root) => {
    agaciGez(agac, toplayici);
  };
}

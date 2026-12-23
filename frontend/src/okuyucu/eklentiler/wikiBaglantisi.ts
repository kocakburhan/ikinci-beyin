import type { PhrasingContent, Root, Text } from 'mdast';
import { visit } from 'unist-util-visit';

const WIKI_DESEN = /\[\[([^[\]|]+?)(?:\|([^[\]]+?))?\]\]/g;
const ATLANACAK_EBEVEYNLER = new Set([
  'code',
  'inlineCode',
  'link',
  'linkReference',
  'definition',
  'yaml',
  'containerDirective',
]);

interface WikiDugumu {
  type: 'ibWiki';
  data: {
    hName: 'ib-wiki';
    hProperties: {
      dataWikiId: string;
      dataWikiMetin: string;
    };
  };
  children: PhrasingContent[];
}

/**
 * [[id]] ve [[id|görünen metin]] sözdizimini özel ib-wiki düğümlerine dönüştürür.
 * Kod blokları, satır içi kod ve bağlantılar içinde çalışmaz.
 */
export function remarkWikiBaglantisi() {
  return (agac: Root) => {
    visit(agac, 'text', (dugum: Text, indeks, ebeveyn) => {
      if (!ebeveyn || indeks === undefined) return;
      if (ATLANACAK_EBEVEYNLER.has(ebeveyn.type)) return;
      if (!dugum.value.includes('[[')) return;

      WIKI_DESEN.lastIndex = 0;
      const yeniCocuklar: Array<PhrasingContent | WikiDugumu> = [];
      let sonIndeks = 0;
      let degisti = false;

      let eslesme: RegExpExecArray | null;
      while ((eslesme = WIKI_DESEN.exec(dugum.value)) !== null) {
        const id = eslesme[1].trim();
        const metin = (eslesme[2] ?? eslesme[1]).trim();
        if (!id || !metin) continue;

        if (eslesme.index > sonIndeks) {
          yeniCocuklar.push({
            type: 'text',
            value: dugum.value.slice(sonIndeks, eslesme.index),
          });
        }

        yeniCocuklar.push({
          type: 'ibWiki',
          data: {
            hName: 'ib-wiki',
            hProperties: {
              dataWikiId: id,
              dataWikiMetin: metin,
            },
          },
          children: [{ type: 'text', value: metin }],
        });

        sonIndeks = eslesme.index + eslesme[0].length;
        degisti = true;
      }

      if (!degisti) return;

      if (sonIndeks < dugum.value.length) {
        yeniCocuklar.push({
          type: 'text',
          value: dugum.value.slice(sonIndeks),
        });
      }

      const cocuklar = ebeveyn.children as Array<PhrasingContent | WikiDugumu>;
      cocuklar.splice(indeks, 1, ...yeniCocuklar);
      return indeks + yeniCocuklar.length;
    });
  };
}

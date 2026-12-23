import type { PhrasingContent, Root, Text } from 'mdast';
import { visit } from 'unist-util-visit';

const ATIF_GRUP_DESEN = /\[(@[^[\]]+)\]/g;
const TEK_ATIF_DESEN = /^@([a-zA-Z0-9._-]+)(?:\s*,\s*(.+))?$/;
const ATLANACAK_EBEVEYNLER = new Set([
  'code',
  'inlineCode',
  'link',
  'linkReference',
  'definition',
  'yaml',
  'containerDirective',
]);

interface AtifDugumu {
  type: 'ibAtif';
  data: {
    hName: 'ib-atif';
    hProperties: {
      dataCitekey: string;
      dataKonum?: string;
    };
  };
  children: PhrasingContent[];
}

interface GenelDugumu {
  type: 'ibGenel';
  data: {
    hName: 'ib-genel';
    hProperties: {
      dataGenel: string;
    };
  };
  children: PhrasingContent[];
}

type OzelDugum = AtifDugumu | GenelDugumu;

function atifGrubunuCoz(icerik: string): OzelDugum[] | null {
  const parcalar = icerik.split(';').map((p) => p.trim());
  if (parcalar.length === 0) return null;

  const sonuc: OzelDugum[] = [];
  for (const parca of parcalar) {
    const eslesme = TEK_ATIF_DESEN.exec(parca);
    if (!eslesme) return null;

    const citekey = eslesme[1];
    const konum = eslesme[2]?.trim() || undefined;

    if (citekey === 'genel' && !konum) {
      sonuc.push({
        type: 'ibGenel',
        data: {
          hName: 'ib-genel',
          hProperties: {
            dataGenel: 'true',
          },
        },
        children: [{ type: 'text', value: 'genel bilgi · doğrulanmadı' }],
      });
    } else {
      sonuc.push({
        type: 'ibAtif',
        data: {
          hName: 'ib-atif',
          hProperties: {
            dataCitekey: citekey,
            ...(konum ? { dataKonum: konum } : {}),
          },
        },
        children: [{ type: 'text', value: konum ? `${citekey}, ${konum}` : citekey }],
      });
    }
  }

  return sonuc;
}

/**
 * [@citekey, s. 45], [@a2010, s. 3; @b2015], [@citekey, slayt 12] ve [@genel]
 * sözdizimlerini özel ib-atif ve ib-genel düğümlerine dönüştürür.
 * Kod blokları ve satır içi kod içinde çalışmaz.
 */
export function remarkAtif() {
  return (agac: Root) => {
    visit(agac, 'text', (dugum: Text, indeks, ebeveyn) => {
      if (!ebeveyn || indeks === undefined) return;
      if (ATLANACAK_EBEVEYNLER.has(ebeveyn.type)) return;
      if (!dugum.value.includes('[@')) return;

      ATIF_GRUP_DESEN.lastIndex = 0;
      const yeniCocuklar: Array<PhrasingContent | OzelDugum> = [];
      let sonIndeks = 0;
      let degisti = false;

      let eslesme: RegExpExecArray | null;
      while ((eslesme = ATIF_GRUP_DESEN.exec(dugum.value)) !== null) {
        const atifDugumleri = atifGrubunuCoz(eslesme[1]);
        if (!atifDugumleri || atifDugumleri.length === 0) continue;

        if (eslesme.index > sonIndeks) {
          yeniCocuklar.push({
            type: 'text',
            value: dugum.value.slice(sonIndeks, eslesme.index),
          });
        }

        atifDugumleri.forEach((atifDugumu, i) => {
          if (i > 0) {
            yeniCocuklar.push({ type: 'text', value: ' ' });
          }
          yeniCocuklar.push(atifDugumu);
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

      const cocuklar = ebeveyn.children as Array<PhrasingContent | OzelDugum>;
      cocuklar.splice(indeks, 1, ...yeniCocuklar);
      return indeks + yeniCocuklar.length;
    });
  };
}

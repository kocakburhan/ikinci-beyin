import type { Root as HastRoot } from 'hast';
import type { Root as MdastRoot, Yaml } from 'mdast';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import remarkDirective from 'remark-directive';
import remarkFrontmatter from 'remark-frontmatter';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { unified } from 'unified';
import { visit } from 'unist-util-visit';
import { parse as yamlParse } from 'yaml';
import { remarkAtif } from './eklentiler/atif';
import { remarkBloklar } from './eklentiler/bloklar';
import { remarkGorunmezIsaretler } from './eklentiler/gorunmezIsaretler';
import { remarkKasaBaglantisi } from './eklentiler/kasaBaglantisi';
import { remarkWikiBaglantisi } from './eklentiler/wikiBaglantisi';
import type { IslemeHatasi, IslemeSonucu } from './tipler';

export const TEMIZLEME_SEMASI = {
  ...defaultSchema,
  tagNames: [
    ...(defaultSchema.tagNames ?? []),
    'ib-wiki',
    'ib-atif',
    'ib-genel',
    'ib-blok',
  ],
  attributes: {
    ...(defaultSchema.attributes ?? {}),
    a: [...(defaultSchema.attributes?.a ?? []), 'download'],
    p: [...(defaultSchema.attributes?.p ?? []), 'dataP', 'dataYazan'],
    'ib-wiki': ['dataWikiId', 'dataWikiMetin'],
    'ib-atif': ['dataCitekey', 'dataKonum'],
    'ib-genel': ['dataGenel'],
    'ib-blok': ['dataBlokKimlik'],
  },
};

function remarkFrontmatterCikar(hedef: {
  frontmatter: Record<string, unknown> | null;
  hatalar: IslemeHatasi[];
}) {
  return (agac: MdastRoot) => {
    visit(agac, 'yaml', (dugum: Yaml, indeks, ebeveyn) => {
      if (hedef.frontmatter === null) {
        try {
          const cozulen = yamlParse(dugum.value);
          if (cozulen && typeof cozulen === 'object' && !Array.isArray(cozulen)) {
            hedef.frontmatter = cozulen as Record<string, unknown>;
          }
        } catch (err) {
          const detay = err instanceof Error ? err.message.split('\n')[0] : 'Biçim hatası';
          hedef.hatalar.push({
            kaynak: 'frontmatter',
            mesaj: `Frontmatter okunamadı: ${detay}`,
            satir: dugum.position?.start.line,
          });
        }
      }
      if (ebeveyn && indeks !== undefined) {
        ebeveyn.children.splice(indeks, 1);
        return indeks;
      }
    });
  };
}

export interface DahiliIslemeSonucu extends IslemeSonucu {
  hast: HastRoot;
}

/**
 * Markdown metnini işleme hattından geçirir ve hem yapısal verileri hem de
 * temizlenmiş HAST ağacını döndürür.
 */
export function isleVeAgacUret(metin: string): DahiliIslemeSonucu {
  const sonuc: Omit<DahiliIslemeSonucu, 'hast'> = {
    frontmatter: null,
    sayfaIsaretleri: [],
    paragrafIsaretleri: [],
    kartIsaretleri: [],
    bloklar: [],
    hatalar: [],
  };

  const isleyici = unified()
    .use(remarkParse)
    .use(remarkFrontmatter, ['yaml'])
    .use(remarkFrontmatterCikar, sonuc)
    .use(remarkGfm)
    .use(remarkDirective)
    .use(remarkBloklar, sonuc)
    .use(remarkGorunmezIsaretler, sonuc)
    .use(remarkWikiBaglantisi)
    .use(remarkAtif)
    .use(remarkKasaBaglantisi)
    .use(remarkRehype, { allowDangerousHtml: false })
    .use(rehypeSanitize, TEMIZLEME_SEMASI);

  const mdast = isleyici.parse(metin);
  const hast = isleyici.runSync(mdast, { value: metin }) as HastRoot;

  return {
    ...sonuc,
    hast,
  };
}

/**
 * Saf fonksiyon: Markdown metnini ayrıştırıp frontmatter, görünmez işaretler,
 * bloklar ve doğrulama hatalarını döndürür.
 */
export function isle(metin: string): IslemeSonucu {
  const { hast: _hast, ...sonuc } = isleVeAgacUret(metin);
  return sonuc;
}

/**
 * YAML içindeki tek satırlık/kısa metin alanlarında wiki bağlantısı ve atıfları
 * aynı satır içi eklentilerle güvenli HAST'a çevirir.
 */
export function satirIciAgacUret(metin: string): HastRoot {
  const isleyici = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkWikiBaglantisi)
    .use(remarkAtif)
    .use(remarkRehype, { allowDangerousHtml: false })
    .use(rehypeSanitize, TEMIZLEME_SEMASI);

  const mdast = isleyici.parse(metin);
  return isleyici.runSync(mdast, { value: metin }) as HastRoot;
}

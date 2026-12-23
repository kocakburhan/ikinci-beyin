import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const kimlik = ({ entry }: { entry: string }) => entry.replace(/\.md$/, '');
const sayfalar = defineCollection({
  loader: glob({ base: '../icerik', pattern: '{tr,en}/sayfalar/*.md', generateId: kimlik }),
  schema: z.object({ baslik: z.string().optional(), ozet: z.string().optional() }),
});
const yazilar = defineCollection({
  loader: glob({ base: '../icerik', pattern: '{tr,en}/yazilar/*.md', generateId: kimlik }),
  schema: z.object({
    baslik: z.string().min(1),
    ozet: z.string(),
    tarih: z.coerce.date(),
    dil: z.enum(['tr', 'en']),
    ceviri_var: z.boolean().optional(),
    ceviri_onayli: z.boolean().optional(),
    tur: z.enum(['makale', 'yazi', 'icerik']),
    yayin_bicimi: z.enum(['tam', 'ozet', 'kunye']),
    dergi: z.string().optional(),
    doi: z.string().optional(),
    baglanti: z.string().optional(),
    kaynak_id: z.string().min(1),
    one_cikan: z.boolean().default(false),
    kapak: z.string().optional(),
    etiketler: z.array(z.string()).default([]),
  }),
});

export const collections = { sayfalar, yazilar };

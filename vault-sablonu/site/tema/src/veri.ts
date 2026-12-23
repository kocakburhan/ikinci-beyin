import { existsSync, readFileSync } from 'node:fs';
import { posix, resolve } from 'node:path';
import { getCollection } from 'astro:content';
import { parse } from 'yaml';

export type Dil = 'tr' | 'en';
type CiftDil = Record<Dil, string>;
type Menu = CiftDil & { slug: string };
type Profil = {
  ad: string; unvan: CiftDil; kurum: CiftDil; biyografi: CiftDil;
  orcid: string; scholar: string; eposta: string; paylasim_gorseli: string;
  sosyal: { ad: string; baglanti: string }[];
};
export type Yayin = {
  slug: string; baslik: string | CiftDil; kunye: string | CiftDil;
  yazarlar?: string[]; tur?: string | CiftDil; yil?: number; dergi?: string;
  cilt?: string; sayi?: string; ilk_sayfa?: string; son_sayfa?: string;
  doi?: string; baglanti?: string; pdf?: string; ozet?: string | CiftDil;
  paylasim_gorseli?: string;
};

function yaml<T>(ad: string): T {
  return parse(readFileSync(resolve(`../veri/${ad}.yaml`), 'utf8')) as T;
}

export const profil = yaml<Profil>('profil');
export const menu = yaml<Menu[]>('menu');
export const yayinlar = yaml<Yayin[]>('yayinlar');
export const siteAdi = profil.ad || 'example.com';
export const koken = 'https://example.com';
export const diller: Dil[] = ['tr', 'en'];
export const metin = {
  tr: { ana: 'Ana sayfa', aciklama: 'Kişisel site ve akademik çalışmalar.', menu: 'Site bölümleri',
    gec: 'İçeriğe geç', son: 'Son yazılar', bos: 'Henüz yazı yayımlanmadı.',
    yayinBos: 'Henüz akademik yayın eklenmedi.', yayin: 'Akademik yayınlar',
    yazilar: 'Yazılar', pdf: 'PDF dosyasını indir', doi: 'DOI', dis: 'Yayın bağlantısı',
    diger: 'Bu yazı yalnızca İngilizce yayımlandı.', geri: 'Tüm çalışmalar', yayinGeri: 'Tüm yayınlar',
    makale: 'Makale', yazi: 'Yazı', icerik: 'İçerik', yayinTuru: 'Akademik yayın',
    calismaBos: 'Henüz yüklenmiş çalışma yok.', eposta: 'E-posta', basaDon: 'Başa dön' },
  en: { ana: 'Home', aciklama: 'Personal website and academic work.', menu: 'Site navigation',
    gec: 'Skip to content', son: 'Recent writing', bos: 'No posts have been published yet.',
    yayinBos: 'No academic publications have been added yet.', yayin: 'Publications',
    yazilar: 'Writing', pdf: 'Download PDF', doi: 'DOI', dis: 'Publication link',
    diger: 'This post is available in Turkish.', geri: 'All works', yayinGeri: 'All publications',
    makale: 'Article', yazi: 'Essay', icerik: 'Feature', yayinTuru: 'Publication',
    calismaBos: 'No works have been added yet.', eposta: 'Email', basaDon: 'Back to top' },
};

export function yerel(deger: string | CiftDil | undefined, dil: Dil): string {
  return typeof deger === 'string' ? deger : deger?.[dil] ?? '';
}

export function sayfaYolu(dil: Dil, ...parcalar: string[]): string {
  const yol = [...(dil === 'en' ? ['en'] : []), ...parcalar].filter(Boolean).join('/');
  return yol ? `/${yol}/` : '/';
}

// Relative URLs keep the exact same build navigable at the public and preview roots.
export function goreli(sayfa: string, hedef: string): string {
  const yol = posix.relative(sayfa, hedef);
  return yol ? yol + (hedef.endsWith('/') ? '/' : '') : './';
}

export function disBaglanti(deger?: string): string | undefined {
  if (!deger) return;
  if (!URL.canParse(deger)) return;
  const url = new URL(deger);
  if (['https:', 'http:'].includes(url.protocol)) return url.href;
}

export function dosyaYolu(ad?: string): string | undefined {
  if (!ad) return;
  const yol = ad.replace(/^\/?dosyalar\//, '');
  if (yol.split('/').some((p) => !p || p.startsWith('.') || p.includes('\\'))) return;
  const dosya = resolve('../dosyalar', yol);
  if (existsSync(dosya)) return '/dosyalar/' + yol.split('/').map(encodeURIComponent).join('/');
}

export const yazilariAl = async () => (await getCollection('yazilar', ({ id, data }) =>
  id.startsWith(data.dil + '/') && (data.dil === 'tr' || data.ceviri_onayli === true)))
  .sort((a, b) => +b.data.tarih - +a.data.tarih);
export type Yazi = Awaited<ReturnType<typeof yazilariAl>>[number];
export const sonParca = (id: string) => id.split('/').at(-1)!;
export const digerDil = (dil: Dil): Dil => dil === 'tr' ? 'en' : 'tr';

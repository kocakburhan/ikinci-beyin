import type { APIRoute } from 'astro';
import { diller, koken, metin, sayfaYolu, siteAdi, sonParca, yayinlar, yazilariAl } from '../veri';
import type { Dil } from '../veri';

function xml(metin: string): string {
  return metin.replace(/[&<>"']/g, (karakter) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  })[karakter]!);
}

export function getStaticPaths() {
  return ['rss', 'en/rss', 'sitemap'].map((akis) => ({ params: { akis } }));
}

export const GET: APIRoute = async ({ params }) => {
  const yazilar = await yazilariAl();
  const akim = params.akis === 'sitemap' ? null : params.akis === 'en/rss' ? 'en' : 'tr';
  const url = (yol: string) => xml(koken + yol);
  function rss(dil: Dil) {
    const ogeler = yazilar.filter(({ data }) => data.dil === dil).map(({ id, data }) => {
      const adres = url(sayfaYolu(dil, 'yazilar', sonParca(id)));
      return `<item><title>${xml(data.baslik)}</title><link>${adres}</link><guid>${adres}</guid>`
        + `<description>${xml(data.yayin_bicimi === 'kunye' ? '' : data.ozet)}</description><pubDate>${data.tarih.toUTCString()}</pubDate></item>`;
    });
    return `<rss version="2.0"><channel><title>${xml(siteAdi)} · ${metin[dil].yazilar}</title>`
      + `<link>${url(sayfaYolu(dil))}</link><description>${xml(metin[dil].aciklama)}</description>`
      + `<language>${dil}</language>${ogeler.join('')}</channel></rss>`;
  }
  // Menü bölümleri ana sayfanın içindedir; ayrı adresleri yalnızca yazı ve yayın listeleridir.
  const bolumler = new Set(['', ...(yazilar.length ? ['yazilar'] : []), ...(yayinlar.length ? ['yayinlar'] : [])]);
  const harita = [
    ...diller.flatMap((dil) => [...bolumler].map((slug) => sayfaYolu(dil, slug))),
    ...diller.flatMap((dil) => yayinlar.map(({ slug }) => sayfaYolu(dil, 'yayinlar', slug))),
    ...yazilar.map(({ id, data }) => sayfaYolu(data.dil, 'yazilar', sonParca(id))),
  ].map((yol) => `<url><loc>${url(yol)}</loc></url>`).join('');
  const govde = akim ? rss(akim) : `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${harita}</urlset>`;
  return new Response('<?xml version="1.0" encoding="UTF-8"?>\n' + govde,
    { headers: { 'Content-Type': akim ? 'application/rss+xml' : 'application/xml' } });
};

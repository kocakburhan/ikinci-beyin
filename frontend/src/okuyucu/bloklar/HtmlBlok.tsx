import type { HtmlBlokProps } from '../tipler';

export const HTML_BLOK_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:;";

export function guvenliSrcDocOlustur(html: string): string {
  return [
    '<!doctype html>',
    '<html lang="tr">',
    '<head>',
    '<meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${HTML_BLOK_CSP}">`,
    '<style>html,body{margin:0;padding:12px;font-family:system-ui,-apple-system,sans-serif;box-sizing:border-box;}</style>',
    '</head>',
    '<body>',
    html,
    '</body>',
    '</html>',
  ].join('');
}

export function HtmlBlok({ veri }: HtmlBlokProps) {
  const srcDoc = guvenliSrcDocOlustur(veri.html);

  return (
    <figure className="ib-blok-kart" data-blok-tur="html" style={{ padding: 0, overflow: 'hidden' }}>
      {veri.baslik && (
        <figcaption
          className="px-4 py-2.5 text-sm font-bold"
          style={{
            borderBottom: '1px solid var(--oku-cizgi)',
            backgroundColor: 'var(--oku-yuzey-yumusak)',
          }}
        >
          {veri.baslik}
        </figcaption>
      )}
      <iframe
        title={veri.baslik ?? 'Özel görselleştirme'}
        sandbox="allow-scripts"
        srcDoc={srcDoc}
        style={{
          display: 'block',
          width: '100%',
          height: `${veri.yukseklik}px`,
          border: 'none',
          backgroundColor: '#ffffff',
        }}
      />
    </figure>
  );
}

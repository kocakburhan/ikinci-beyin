import { useEffect, useRef, useState } from 'react';

// Site tek sayfalıdır: bölümler ana sayfadaki kesitlerdir (menu.yaml ile aynı sırada).
export const BOLUMLER = [
  ['', 'Ana sayfa'],
  ['hakkimda', 'Hakkımda'],
  ['calismalar', 'Çalışmalarım'],
  ['iletisim', 'İletişim'],
] as const;

export type Bolum = typeof BOLUMLER[number][0];
const CIHAZLAR = [
  { ad: 'Bilgisayar', en: 1080, boy: 760 },
  { ad: 'Tablet', en: 768, boy: 900 },
  { ad: 'Telefon', en: 390, boy: 820 },
] as const;

export function SiteOnizleme({ surum, bolum, guncel }: { surum?: string; bolum: Bolum; guncel: boolean }) {
  const [dil, diliSec] = useState<'tr' | 'en'>('tr');
  const [cihaz, cihaziSec] = useState<(typeof CIHAZLAR)[number]>(() =>
    window.innerWidth <= 600 ? CIHAZLAR[2] : CIHAZLAR[0],
  );
  const [alan, alaniAyarla] = useState(0);
  const govde = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const oge = govde.current;
    if (!oge) return;
    const guncelle = () => alaniAyarla(oge.clientWidth);
    guncelle();
    if (typeof ResizeObserver === 'undefined') return;
    const gozlemci = new ResizeObserver(guncelle);
    gozlemci.observe(oge);
    return () => gozlemci.disconnect();
  }, []);

  const adres = dil === 'en' ? 'en' : '';
  const kesit = bolum ? `#${bolum}` : '';
  const olcek = alan ? Math.min(1, alan / cihaz.en) : 1;

  return (
    <section className="site-onizleme" aria-label="Site önizlemesi">
      <div className="site-araclar">
        <span className="site-rozet">{surum && !guncel ? 'Önceki önizleme' : 'Önizleme'}</span>
        <div className="site-secim" role="group" aria-label="Dil">
          <button type="button" aria-label="Türkçe" aria-pressed={dil === 'tr'} onClick={() => diliSec('tr')}>TR</button>
          <button type="button" aria-label="İngilizce" aria-pressed={dil === 'en'} onClick={() => diliSec('en')}>EN</button>
        </div>
        <div className="site-secim" role="group" aria-label="Cihaz">
          {CIHAZLAR.map((secenek) => (
            <button type="button" key={secenek.ad} aria-pressed={cihaz === secenek} onClick={() => cihaziSec(secenek)}>
              {secenek.ad}
            </button>
          ))}
        </div>
      </div>
      <div className="site-tarayici">
        <div className="site-adres"><i aria-hidden="true" /><i aria-hidden="true" /><i aria-hidden="true" /><span>example.com{adres && `/${adres}/`}{kesit}</span></div>
        <div className="site-cerceve-alani" ref={govde}>
          {surum ? (
            <div className="site-cerceve" style={{ width: cihaz.en * olcek, height: cihaz.boy * olcek }}>
              <iframe
                key={`${surum}/${adres}${kesit}`}
                title="Kişisel site önizlemesi"
                sandbox="allow-same-origin allow-downloads"
                referrerPolicy="no-referrer"
                src={`/api/site/onizleme/${surum}/${adres ? `${adres}/` : ''}${kesit}`}
                style={{ width: cihaz.en, height: cihaz.boy, transform: `scale(${olcek})` }}
              />
            </div>
          ) : <p className="site-bos-onizleme">Önizleme hazır olduğunda burada görünecek.</p>}
        </div>
      </div>
    </section>
  );
}

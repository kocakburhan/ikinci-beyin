import { Link } from 'react-router';
import type { WikiSayfaOzeti, WikiTipi } from './tipler';
import {
  WIKI_TIP_HARITASI,
  durumBilgisi,
  guncellemeTarihiBicimle,
  wikiYolundanAdrese,
} from './yardimcilar';

const TIP_IKON_YOLLARI: Record<WikiTipi, string> = {
  kisi: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21a8 7 0 0 1 16 0',
  olay: 'M5 22V3c6-4 8 4 15 0v11c-7 4-9-4-15 0',
  yer: 'M12 22S4 14 4 10a8 8 0 1 1 16 0c0 4-8 12-8 12ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  kurum: 'M2 9l10-6 10 6ZM3 21h18M5 12v6m5-6v6m4-6v6m5-6v6',
  kavram: 'M12 2 2 12l10 10 10-10Z M12 7v10M7 12h10',
  donem: 'M5 3h14M5 21h14M7 3v5l10 8v5M7 21v-5l10-8V3',
  tartisma: 'M3 3h18v14H9l-6 5Z M7 8h10M7 12h6',
};

export function WikiTipIkonu({
  tip,
  kucuk = false,
}: {
  tip: WikiTipi;
  kucuk?: boolean;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={kucuk ? 'wiki-ico wiki-ico--kucuk' : 'wiki-ico'}
    >
      <path d={TIP_IKON_YOLLARI[tip]} />
    </svg>
  );
}

export interface SayfaKartiOzellikleri {
  sayfa: WikiSayfaOzeti;
  gorunum?: 'kart' | 'liste';
  kayitli?: boolean;
  onKayitDegistir?: (id: string) => void;
  baglantiSayisi?: number;
  onBaglantilariAc?: (sayfa: WikiSayfaOzeti) => void;
}

export function SayfaKarti({
  sayfa,
  gorunum = 'kart',
  kayitli = false,
  onKayitDegistir,
  baglantiSayisi,
  onBaglantilariAc,
}: SayfaKartiOzellikleri) {
  const adres = wikiYolundanAdrese(sayfa.yol);
  const tipBilgisi = WIKI_TIP_HARITASI[sayfa.tip];
  const durum =
    sayfa.durum === 'taslak' || sayfa.durum === 'eskimis'
      ? durumBilgisi(sayfa.durum)
      : null;
  const guncelleme = guncellemeTarihiBicimle(sayfa.guncellendi);
  const kaynakEtiketi =
    sayfa.kaynak_sayisi > 0 ? `${sayfa.kaynak_sayisi} kaynak` : 'Kaynaksız';

  return (
    <article
      className={`wiki-kart ${gorunum === 'liste' ? 'wiki-kart--liste' : ''}`}
    >
      {onKayitDegistir ? (
        <button
          type="button"
          aria-label={kayitli ? 'Kaydedilenlerden çıkar' : 'Kaydet'}
          title={kayitli ? 'Kaydedilenlerden çıkar' : 'Kaydet'}
          aria-pressed={kayitli}
          onClick={() => onKayitDegistir(sayfa.id)}
          className={`wiki-kart__kaydet ${kayitli ? 'kayitli' : ''}`}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="wiki-ico">
            <path d="M6 3h12q1 0 1 1v17l-7-5-7 5V4q0-1 1-1Z" />
          </svg>
        </button>
      ) : null}

      <div className="wiki-kart__ust">
        <span className={`wiki-tur-rozeti wiki-tip-${sayfa.tip}`}>
          <WikiTipIkonu tip={sayfa.tip} kucuk />
          {tipBilgisi.tekil}
        </span>
        {durum ? (
          <span
            className={`wiki-durum-etiketi ${
              sayfa.durum === 'eskimis' ? 'wiki-durum-etiketi--eskimis' : ''
            }`}
          >
            {durum.etiket}
          </span>
        ) : null}
      </div>

      <div className="wiki-kart__govde">
        <h3 className="wiki-kart__baslik">
          {adres ? <Link to={adres}>{sayfa.baslik}</Link> : sayfa.baslik}
        </h3>

        {sayfa.ozet ? <p className="wiki-kart__ozet">{sayfa.ozet}</p> : null}

        {sayfa.esanlamlar.length > 0 ? (
          <p className="wiki-kart__diger-adlar">
            Diğer adlar ·{' '}
            <em>
              {sayfa.esanlamlar.slice(0, 3).join(', ')}
              {sayfa.esanlamlar.length > 3 ? ` +${sayfa.esanlamlar.length - 3}` : ''}
            </em>
          </p>
        ) : null}
      </div>

      <div className="wiki-kart__alt">
        <span className="wiki-kart__alt-oge">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="wiki-ico wiki-ico--kucuk">
            <path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14" />
          </svg>
          {kaynakEtiketi}
        </span>

        {baglantiSayisi !== undefined ? (
          onBaglantilariAc ? (
            <button
              type="button"
              aria-label={`${baglantiSayisi} bağlantı`}
              onClick={() => onBaglantilariAc(sayfa)}
              className="wiki-kart__alt-dugme"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="wiki-ico wiki-ico--kucuk">
                <path d="M12 8a3 3 0 1 0 0-6 3 3 0 1 0 0 6ZM5 22a3 3 0 1 0 0-6 3 3 0 1 0 0 6ZM19 22a3 3 0 1 0 0-6 3 3 0 1 0 0 6ZM6 16l5-8m2 0 5 8M8 19h8" />
              </svg>
              {baglantiSayisi} bağlantı
            </button>
          ) : (
            <span className="wiki-kart__alt-oge">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="wiki-ico wiki-ico--kucuk">
                <path d="M12 8a3 3 0 1 0 0-6 3 3 0 1 0 0 6ZM5 22a3 3 0 1 0 0-6 3 3 0 1 0 0 6ZM19 22a3 3 0 1 0 0-6 3 3 0 1 0 0 6ZM6 16l5-8m2 0 5 8M8 19h8" />
              </svg>
              {baglantiSayisi} bağlantı
            </span>
          )
        ) : null}

        {guncelleme ? (
          <span className="wiki-kart__guncelleme" title="Son güncelleme">
            <span className="wiki-kart__guncelleme-etiket">Son güncelleme · </span>
            {guncelleme}
          </span>
        ) : null}

        {adres ? (
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="wiki-ico wiki-ico--kucuk wiki-kart__ok"
          >
            <path d="M4 12h16l-7-7m7 7-7 7" />
          </svg>
        ) : null}
      </div>
    </article>
  );
}

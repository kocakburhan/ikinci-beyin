import { useEffect } from 'react';
import { Link } from 'react-router';
import type { WikiSayfaOzeti } from './tipler';
import { WIKI_TIP_HARITASI, wikiYolundanAdrese } from './yardimcilar';

export interface DizinBaglantilariOzellikleri {
  sayfa: WikiSayfaOzeti;
  gidenler: WikiSayfaOzeti[];
  gelenler: WikiSayfaOzeti[];
  onKapat: () => void;
  onHaritadaAc: (id: string) => void;
}

export function DizinBaglantilari({
  sayfa,
  gidenler,
  gelenler,
  onKapat,
  onHaritadaAc,
}: DizinBaglantilariOzellikleri) {
  useEffect(() => {
    const tusaBasildi = (olay: KeyboardEvent) => {
      if (olay.key === 'Escape') {
        onKapat();
      }
    };
    window.addEventListener('keydown', tusaBasildi);
    return () => window.removeEventListener('keydown', tusaBasildi);
  }, [onKapat]);

  return (
    <div
      className="wiki-diyalog-kaplama"
      onClick={(olay) => {
        if (olay.target === olay.currentTarget) {
          onKapat();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="wiki-baglantilar-baslik"
        className="wiki-diyalog"
      >
        <div className="wiki-diyalog__ust">
          <h2 id="wiki-baglantilar-baslik">Bağlantılar</h2>
          <button
            type="button"
            aria-label="Kapat"
            onClick={onKapat}
            className="wiki-kutu-dugme"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="wiki-ico">
              <path d="M6 6l12 12M6 18 18 6" />
            </svg>
          </button>
        </div>

        <p className="m-0 text-[15px] font-semibold text-ikincil">{sayfa.baslik}</p>

        <h3 className="wiki-diyalog__alt-baslik">Bu sayfanın bağlandıkları</h3>
        {gidenler.length > 0 ? (
          <div className="flex flex-col gap-0.5">
            {gidenler.map((hedef) => {
              const adres = wikiYolundanAdrese(hedef.yol);
              const tipEtiketi = WIKI_TIP_HARITASI[hedef.tip].tekil;
              return adres ? (
                <Link
                  key={hedef.id}
                  to={adres}
                  onClick={onKapat}
                  className="wiki-baglanti-satiri"
                >
                  <span>{hedef.baslik}</span>
                  <small>{tipEtiketi}</small>
                </Link>
              ) : (
                <div key={hedef.id} className="wiki-baglanti-satiri">
                  <span>{hedef.baslik}</span>
                  <small>{tipEtiketi}</small>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="m-0 text-[13px] text-ikincil">Giden bağlantı yok.</p>
        )}

        <h3 className="wiki-diyalog__alt-baslik">Bu sayfaya bağlananlar</h3>
        {gelenler.length > 0 ? (
          <div className="flex flex-col gap-0.5">
            {gelenler.map((kaynak) => {
              const adres = wikiYolundanAdrese(kaynak.yol);
              const tipEtiketi = WIKI_TIP_HARITASI[kaynak.tip].tekil;
              return adres ? (
                <Link
                  key={kaynak.id}
                  to={adres}
                  onClick={onKapat}
                  className="wiki-baglanti-satiri"
                >
                  <span>{kaynak.baslik}</span>
                  <small>{tipEtiketi}</small>
                </Link>
              ) : (
                <div key={kaynak.id} className="wiki-baglanti-satiri">
                  <span>{kaynak.baslik}</span>
                  <small>{tipEtiketi}</small>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="m-0 text-[13px] text-ikincil">Gelen bağlantı yok.</p>
        )}

        <div className="wiki-diyalog__aksiyonlar">
          <button
            type="button"
            onClick={() => onHaritadaAc(sayfa.id)}
            className="wiki-kutu-dugme aktif"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="wiki-ico wiki-ico--kucuk">
              <path d="M12 8a3 3 0 1 0 0-6 3 3 0 1 0 0 6ZM5 22a3 3 0 1 0 0-6 3 3 0 1 0 0 6ZM19 22a3 3 0 1 0 0-6 3 3 0 1 0 0 6ZM6 16l5-8m2 0 5 8M8 19h8" />
            </svg>
            Haritada göster
          </button>
          <button type="button" onClick={onKapat} className="wiki-kutu-dugme">
            Kapat
          </button>
        </div>
      </div>
    </div>
  );
}

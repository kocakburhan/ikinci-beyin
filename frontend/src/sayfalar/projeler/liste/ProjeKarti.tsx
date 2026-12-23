import { useState, type CSSProperties, type MouseEvent } from 'react';
import { Link } from 'react-router';
import type { Proje } from '../../../api';
import { goreliZaman } from '../../genel/genelYardimcilari';
import { ProjeIkonu } from '../projeIkonlari';
import { ProjeMenusu, type ProjeBildirimi } from '../ProjeMenusu';
import {
  PROJE_TURU_ETIKETLERI,
  PROJE_TURU_RENGI,
  PROJE_TURU_SIMGESI,
} from '../projeYardimcilari';
import {
  kartSohbetleri,
  projeSohbetSayisi,
  projeSonEtkinlik,
  sohbetAdresi,
} from './listeYardimcilari';

/** Kartta gösterilen takvim özeti: açık iş sayısı ve en yakın işin tarih çipi. */
export interface ProjeGorevOzeti {
  acik: number;
  cip: { metin: string; vurgulu: boolean };
}

export interface ProjeKartiOzellikleri {
  gorevOzeti?: ProjeGorevOzeti;
  proje: Proje;
  sira: number;
  arama: string;
  cevrimdisi: boolean;
  sabitleniyor: boolean;
  onAc: (projeId: string) => void;
  onGezinme: () => void;
  onSabitle: (proje: Proje) => void;
  onGuncellendi: (proje: Proje, bildirim?: ProjeBildirimi) => void;
  onSilindi: (proje: Proje) => void;
  onYeniSohbet: (projeId: string) => void;
  onGorevEkle: (projeId: string) => void;
}

/** Kartta kapalıyken gösterilen en son sohbet sayısı; fazlası "Daha fazla" ile açılır. */
export const KARTTAKI_SOHBET = 3;

/**
 * Tek bir proje kartı / liste satırı (demo: card()).
 * Kartın boş yerine dokunmak detayı açar; iç düğme ve bağlantılar bunu tetiklemez.
 */
export function ProjeKarti({
  proje,
  sira,
  arama,
  cevrimdisi,
  sabitleniyor,
  gorevOzeti,
  onAc,
  onGezinme,
  onSabitle,
  onGuncellendi,
  onSilindi,
  onYeniSohbet,
  onGorevEkle,
}: ProjeKartiOzellikleri) {
  const sohbetler = kartSohbetleri(proje, arama);
  const [tumSohbetler, setTumSohbetler] = useState(false);
  const gorunenSohbetler = tumSohbetler ? sohbetler : sohbetler.slice(0, KARTTAKI_SOHBET);
  const gizliSohbet = sohbetler.length - KARTTAKI_SOHBET;
  const sohbetSayisi = projeSohbetSayisi(proje);
  const zamanMetni = goreliZaman(projeSonEtkinlik(proje));
  const sabitli = Boolean(proje.sabit);

  function kartTiklandi(olay: MouseEvent<HTMLElement>) {
    if (window.getSelection?.()?.toString()) return;
    const hedef = olay.target as HTMLElement | null;
    if (hedef?.closest('a, button, dialog, input, select, textarea')) return;
    onAc(proje.id);
  }

  const stil = {
    '--renk': PROJE_TURU_RENGI[proje.tur],
    '--gecikme': `${Math.min(sira * 32, 170)}ms`,
  } as CSSProperties;

  return (
    <article
      className={`pj-kutu pj-proje${proje.arsivli ? ' pj-proje--arsiv' : ''}${tumSohbetler ? ' pj-proje--acik' : ''}`}
      data-proje-kart={proje.id}
      style={stil}
      onClick={kartTiklandi}
    >
      <div className="pj-proje__ust">
        <span className="pj-klasor" aria-hidden="true">
          <ProjeIkonu ad={PROJE_TURU_SIMGESI[proje.tur]} boyut={19} />
        </span>
        <span className="pj-etiket">{PROJE_TURU_ETIKETLERI[proje.tur]}</span>
        {proje.arsivli ? (
          <span className="pj-proje__arsiv">
            <ProjeIkonu ad="archive" boyut={13} />
            Arşivde
          </span>
        ) : null}
        <div className="pj-buyu" />
        <button
          type="button"
          className={`pj-kare pj-proje__igne${sabitli ? ' pj-proje__igne--sabit' : ' pj-soluk'}`}
          aria-label={sabitli ? 'Sabitlemeyi kaldır' : 'Sabitle'}
          aria-pressed={sabitli}
          title={sabitli ? 'Sabitlemeyi kaldır' : 'Sabitle'}
          disabled={cevrimdisi || sabitleniyor}
          onClick={(e) => {
            e.stopPropagation();
            onSabitle(proje);
          }}
        >
          <ProjeIkonu ad="pin" />
        </button>
        <ProjeMenusu
          proje={proje}
          onGuncellendi={onGuncellendi}
          onSilindi={() => onSilindi(proje)}
          onAc={() => onAc(proje.id)}
          onYeniSohbet={() => onYeniSohbet(proje.id)}
          onGorevEkle={() => onGorevEkle(proje.id)}
          dugmeSinifi="pj-proje__daha pj-soluk"
        />
      </div>

      <Link
        to={`/projeler/${proje.id}`}
        className="pj-proje__ad"
        onClick={(e) => {
          e.stopPropagation();
          onGezinme();
        }}
      >
        {proje.ad}
      </Link>

      <div className="pj-meta">
        <span>
          <ProjeIkonu ad="messages-square" boyut={15} />
          {sohbetSayisi} sohbet
        </span>
        {proje.dosya_sayisi !== undefined ? (
          <span>
            <ProjeIkonu ad="files" boyut={15} />
            {proje.dosya_sayisi} dosya
          </span>
        ) : null}
        {zamanMetni ? <span>{zamanMetni}</span> : null}
        {gorevOzeti ? (
          <span
            className={`pj-proje__gorev${gorevOzeti.cip.vurgulu ? ' pj-proje__gorev--acil' : ''}`}
            title={`${gorevOzeti.acik} açık iş · en yakını: ${gorevOzeti.cip.metin}`}
          >
            <ProjeIkonu ad="calendar-days" boyut={15} />
            {gorevOzeti.acik} iş · {gorevOzeti.cip.metin}
          </span>
        ) : null}
      </div>

      {gorunenSohbetler.length ? (
        <div className="pj-proje__sohbetler">
          <ul aria-label={`${proje.ad} sohbetleri`}>
            {gorunenSohbetler.map((sohbet) => {
              const sohbetZamani =
                sohbet.son_etkinlik > 0 ? goreliZaman(sohbet.son_etkinlik) : '';
              return (
                <li key={sohbet.id} className="pj-proje__sohbet-satiri">
                  <Link
                    to={sohbetAdresi(proje.id, sohbet)}
                    className="pj-proje__son"
                    onClick={(e) => {
                      e.stopPropagation();
                      onGezinme();
                    }}
                  >
                    <ProjeIkonu ad="corner-down-right" boyut={16} />
                    <span className="pj-kisalt">{sohbet.ad}</span>
                  </Link>
                  {sohbetZamani ? (
                    <span className="pj-proje__sohbet-zaman">{sohbetZamani}</span>
                  ) : null}
                  <ProjeIkonu ad="arrow-up-right" boyut={16} className="pj-proje__son-ok" />
                </li>
              );
            })}
          </ul>
          {gizliSohbet > 0 ? (
            <button
              type="button"
              className="pj-proje__sohbet-ac"
              aria-expanded={tumSohbetler}
              onClick={(e) => {
                e.stopPropagation();
                setTumSohbetler((acik) => !acik);
              }}
            >
              <ProjeIkonu ad={tumSohbetler ? 'chevron-up' : 'chevron-down'} boyut={15} />
              {tumSohbetler ? 'Daha az göster' : `Daha fazla (${gizliSohbet} sohbet)`}
            </button>
          ) : null}
        </div>
      ) : (
        <button
          type="button"
          className="pj-proje__son"
          disabled={cevrimdisi || proje.arsivli}
          onClick={(e) => {
            e.stopPropagation();
            onYeniSohbet(proje.id);
          }}
        >
          <ProjeIkonu ad="plus" boyut={16} />
          <span className="pj-kisalt">İlk sohbeti başlat</span>
          <ProjeIkonu ad="arrow-up-right" boyut={16} className="pj-proje__son-ok" />
        </button>
      )}
    </article>
  );
}

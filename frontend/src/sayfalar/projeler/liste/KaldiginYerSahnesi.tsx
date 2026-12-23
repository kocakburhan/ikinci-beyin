import { Link } from 'react-router';
import type { Proje, ProjeSohbetOzeti } from '../../../api';
import { ProjeIkonu } from '../projeIkonlari';
import { sohbetAdresi } from './listeYardimcilari';

export interface KaldiginYerSahnesiOzellikleri {
  proje: Proje;
  sohbet: ProjeSohbetOzeti;
  onGezinme?: () => void;
}

/**
 * En son sohbet edilen arşivli olmayan proje için "Kaldığın yerden" sahnesi (demo: scene()).
 * Görselsiz düz renk geçişi (--pj-sahne-*); iki ayrı kısayol sunar: son sohbet ve proje detayı.
 */
export function KaldiginYerSahnesi({ proje, sohbet, onGezinme }: KaldiginYerSahnesiOzellikleri) {
  return (
    <section className="pj-sahne" aria-label="Kaldığın yerden">
      <div className="pj-sahne__ust">
        <ProjeIkonu ad="history" boyut={16} />
        <span>KALDIĞIN YERDEN</span>
      </div>
      <h2>{proje.ad}</h2>
      <div className="pj-sahne__alt">
        <ProjeIkonu ad="messages-square" />
        <span className="pj-kisalt">{sohbet.ad}</span>
      </div>
      <div className="pj-sahne__eylemler">
        <Link
          to={sohbetAdresi(proje.id, sohbet)}
          className="pj-sahne__devam"
          onClick={onGezinme}
        >
          <span>Sohbete devam et</span>
          <ProjeIkonu ad="arrow-up-right" />
        </Link>
        <Link
          to={`/projeler/${proje.id}`}
          className="pj-sahne__ac"
          onClick={onGezinme}
        >
          Projeyi aç
        </Link>
      </div>
    </section>
  );
}

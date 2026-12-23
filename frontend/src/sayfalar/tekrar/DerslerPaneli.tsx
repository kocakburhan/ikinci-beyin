import type { CSSProperties } from 'react';
import { TUM_DERSLER_GORUNUMU, dersGorunumu } from './dersGorunumu';
import { TekrarIkonu } from './tekrarIkonlari';
import './grafik.css';

export interface DersSatiri {
  proje_id: string | null;
  baslik: string;
  kalan: number;
}

export interface DerslerPaneliProps {
  dersler: DersSatiri[];
  secili: string | null;
  onSec: (projeId: string | null) => void;
}

export function DerslerPaneli({ dersler, secili, onSec }: DerslerPaneliProps) {
  return (
    <section className="tekrar-kutu tekrar-dersler" aria-labelledby="tekrar-dersler-baslik">
      <div className="tekrar-dersler-ust">
        <h3 id="tekrar-dersler-baslik">Dersler</h3>
        <small>Kalan</small>
      </div>
      <ul className="tekrar-dersler-liste">
        {dersler.map((ders) => {
          const gorunum =
            ders.proje_id === null ? TUM_DERSLER_GORUNUMU : dersGorunumu(ders.proje_id);
          const seciliMi = secili === ders.proje_id;
          const stil = { '--tk-ders-renk': gorunum.renk } as CSSProperties;
          return (
            <li key={ders.proje_id ?? '__tum_dersler'}>
              <button
                type="button"
                className="tekrar-ders-satiri"
                aria-pressed={seciliMi}
                aria-label={ders.baslik}
                onClick={() => onSec(ders.proje_id)}
              >
                <span className="tekrar-ders-rozet" style={stil} aria-hidden="true">
                  <TekrarIkonu ad={gorunum.simge} boyut={18} />
                </span>
                <span className="tekrar-ders-ad" title={ders.baslik}>
                  {ders.baslik}
                </span>
                <b className="tekrar-ders-sayi">{ders.kalan}</b>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

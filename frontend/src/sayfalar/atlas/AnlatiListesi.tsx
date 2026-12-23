import { useEffect, useState } from 'react';
import { atlasApi, type AnlatiOzeti } from '../../api/atlas';
import { EK_SIMGE_YOLLARI, yilAraligiBicimle } from './yardimcilar-anlati';
import './IzSur.css';

export interface AnlatiListesiOzellikleri {
  projeId?: string;
  onSec: (id: string) => void;
}

export function AnlatiListesi({ projeId, onSec }: AnlatiListesiOzellikleri) {
  const [anlatilar, setAnlatilar] = useState<AnlatiOzeti[]>([]);

  useEffect(() => {
    const kontrolcu = new AbortController();
    atlasApi
      .anlatilar(projeId, kontrolcu.signal)
      .then((liste) => {
        if (kontrolcu.signal.aborted) return;
        setAnlatilar(liste);
      })
      .catch(() => {
        if (kontrolcu.signal.aborted) return;
        setAnlatilar([]);
      });

    return () => {
      kontrolcu.abort();
    };
  }, [projeId]);

  if (anlatilar.length === 0) {
    return null;
  }

  return (
    <ul className="atlas-anlati-liste" aria-label="Anlatılar">
      {anlatilar.map((anlati) => (
        <li key={anlati.id} className="atlas-anlati-oge">
          <button
            type="button"
            className="atlas-anlati-satir"
            onClick={() => onSec(anlati.id)}
          >
            <span className="atlas-anlati-ikon" aria-hidden="true">
              <svg
                width={18}
                height={18}
                viewBox="0 0 24 24"
                fill="currentColor"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d={EK_SIMGE_YOLLARI.oynat} />
              </svg>
            </span>

            <span className="atlas-anlati-govde">
              <span className="atlas-anlati-baslik">{anlati.baslik}</span>
              <span className="atlas-anlati-alt">
                {yilAraligiBicimle(anlati.baslangic, anlati.bitis)} · {anlati.durak_sayisi} durak
              </span>
            </span>

            <span className="atlas-anlati-ok" aria-hidden="true">
              <svg
                width={17}
                height={17}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d={EK_SIMGE_YOLLARI.sag} />
              </svg>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

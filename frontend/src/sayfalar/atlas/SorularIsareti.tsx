import { useEffect, useState } from 'react';
import { atlasApi, type AtlasSorusu } from '../../api/atlas';
import { EK_SIMGE_YOLLARI } from './yardimcilar-anlati';
import { SoruPaneli } from './SoruPaneli';
import './Sorular.css';

export interface SorularIsaretiOzellikleri {
  acikSoru?: string;
}

export function SorularIsareti({ acikSoru }: SorularIsaretiOzellikleri) {
  const [sorular, setSorular] = useState<AtlasSorusu[]>([]);
  const [panelAcik, setPanelAcik] = useState(false);

  useEffect(() => {
    const kontrolcu = new AbortController();
    atlasApi
      .sorular(kontrolcu.signal)
      .then((liste) => {
        if (kontrolcu.signal.aborted) return;
        const aciklar = liste.filter((s) => s.durum === 'acik');
        setSorular(aciklar);
        if (acikSoru && aciklar.some((s) => s.id === acikSoru)) {
          setPanelAcik(true);
        }
      })
      .catch(() => {
        if (kontrolcu.signal.aborted) return;
        setSorular([]);
      });

    return () => {
      kontrolcu.abort();
    };
  }, [acikSoru]);

  useEffect(() => {
    if (acikSoru && sorular.some((s) => s.id === acikSoru)) {
      setPanelAcik(true);
    }
  }, [acikSoru, sorular]);

  const soruKaldir = (id: string) => {
    setSorular((onceki) => {
      const kalan = onceki.filter((s) => s.id !== id);
      if (kalan.length === 0) {
        setPanelAcik(false);
      }
      return kalan;
    });
  };

  if (sorular.length === 0) {
    return null;
  }

  return (
    <div className="atlas-sorular-kok">
      <button
        type="button"
        className={`atlas-sorular-isaret ${panelAcik ? 'etkin' : ''}`}
        onClick={() => setPanelAcik((acik) => !acik)}
        aria-expanded={panelAcik}
        aria-label={`${sorular.length} soru cevap bekliyor`}
        title="Cevap bekleyen sorular"
      >
        <svg
          aria-hidden="true"
          width={18}
          height={18}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d={EK_SIMGE_YOLLARI.soru} />
        </svg>
        <span className="atlas-sorular-sayi">{sorular.length}</span>
      </button>

      {panelAcik ? (
        <SoruPaneli
          sorular={sorular}
          acikSoru={acikSoru}
          onCevaplandi={soruKaldir}
          onKapat={() => setPanelAcik(false)}
        />
      ) : null}
    </div>
  );
}

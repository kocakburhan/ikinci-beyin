import { useId } from 'react';
import { HAZIR_RENKLER, gecerliRenk, yaziRengi } from './haritaRenkleri';

export interface RenkSeciciOzellikleri {
  deger: string | null;
  dalRengi: string;
  onSec: (renk: string | null) => void;
}

export function RenkSecici({ deger, dalRengi, onSec }: RenkSeciciOzellikleri) {
  const ozelId = useId();
  const normDeger = gecerliRenk(deger) ? deger.toUpperCase() : null;
  const normDal = gecerliRenk(dalRengi) ? dalRengi.toUpperCase() : null;
  const hazirdaVar = normDeger !== null && HAZIR_RENKLER.some((r) => r.hex.toUpperCase() === normDeger);
  const ozelSecili = normDeger !== null && !hazirdaVar;

  return (
    <div className="harita-renk-secici" role="group" aria-label="Kutu rengi">
      <button
        type="button"
        className={`harita-renk-dal${normDeger === null ? ' harita-renk-secili' : ''}`}
        aria-pressed={normDeger === null}
        onClick={() => onSec(null)}
      >
        <span
          className="harita-renk-ornek"
          style={{ backgroundColor: normDal ?? 'var(--renk-yuzey)' }}
          aria-hidden="true"
        />
        <span>Dal rengi (varsayılan)</span>
      </button>

      <div className="harita-renk-izgara">
        {HAZIR_RENKLER.map((renk) => {
          const secili = normDeger === renk.hex.toUpperCase();
          return (
            <button
              key={renk.hex}
              type="button"
              className={`harita-renk-dugme${secili ? ' harita-renk-secili' : ''}`}
              style={{
                backgroundColor: renk.hex,
                color: yaziRengi(renk.hex),
              }}
              aria-label={renk.ad}
              title={renk.ad}
              aria-pressed={secili}
              onClick={() => onSec(renk.hex.toUpperCase())}
            >
              {secili ? (
                <span className="harita-renk-isaret" aria-hidden="true">
                  ✓
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <label
        htmlFor={ozelId}
        className={`harita-renk-ozel${ozelSecili ? ' harita-renk-secili' : ''}`}
      >
        <input
          id={ozelId}
          type="color"
          className="harita-renk-ozel-girdi"
          aria-label="Özel renk"
          value={normDeger ?? normDal ?? '#8E2C48'}
          onChange={(e) => {
            const yeni = e.target.value.toUpperCase();
            if (gecerliRenk(yeni)) onSec(yeni);
          }}
        />
        <span>Özel renk</span>
        {ozelSecili ? <span className="harita-renk-kod">{normDeger}</span> : null}
      </label>
    </div>
  );
}

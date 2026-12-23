import { useId, useState } from 'react';
import { Link } from 'react-router';
import type { Denetim } from './api';

const n = new Intl.NumberFormat('tr-TR');

export function DenetimOzeti({ denetim, sohbetYolu, satiriGoster }: {
  denetim: Denetim;
  sohbetYolu?: string;
  satiriGoster: (satir: number) => void;
}) {
  const [acik, setAcik] = useState(false);
  const listeId = useId();
  const sorunlar = Array.isArray(denetim.sorunlar) ? denetim.sorunlar : [];
  const denetlenemedi = denetim.denetlenemedi > 0 ? denetim.denetlenemedi : 0;
  const ozet = `${n.format(denetim.denetlenen)} atıf denetlendi, ${
    sorunlar.length ? `${n.format(sorunlar.length)} yerde sorun var` : 'sorun yok'
  }`;

  return (
    <section className="yazim-kart yazim-denetim" aria-label="Atıf denetimi">
      <div className="yazim-denetim-satir">
        {sorunlar.length ? (
          <button
            type="button"
            className="yazim-denetim-ozet"
            aria-expanded={acik}
            aria-controls={listeId}
            onClick={() => setAcik((onceki) => !onceki)}
          >
            {ozet}
          </button>
        ) : (
          <p className="yazim-denetim-ozet">
            {ozet}
            {denetlenemedi > 0 && (
              <span className="yazim-denetim-not">
                {' '}· {n.format(denetlenemedi)} kaynak denetlenemedi
              </span>
            )}
          </p>
        )}
        {sohbetYolu && (
          <Link className="yazim-dugme" to={sohbetYolu}>Sohbette incelet</Link>
        )}
      </div>
      {acik && sorunlar.length > 0 && (
        <>
          <ul id={listeId} className="yazim-denetim-liste" aria-label="Denetim sorunları">
            {sorunlar.map((sorun, i) => (
              <li key={`${sorun.satir}-${sorun.atif}-${i}`}>
                <button
                  type="button"
                  className="yazim-denetim-oge"
                  onClick={() => satiriGoster(sorun.satir)}
                >
                  <span>{sorun.mesaj}</span>
                  {sorun.alinti && (
                    <span className="yazim-denetim-alinti">“{sorun.alinti}”</span>
                  )}
                  {typeof sorun.atif === 'string' && sorun.atif && (
                    <span className="yazim-denetim-not">{sorun.atif}</span>
                  )}
                  <span className="yazim-denetim-not">Satır {n.format(sorun.satir)}</span>
                </button>
              </li>
            ))}
          </ul>
          {denetlenemedi > 0 && (
            <p className="yazim-denetim-not">
              {n.format(denetlenemedi)} kaynak denetlenemedi.
            </p>
          )}
        </>
      )}
    </section>
  );
}

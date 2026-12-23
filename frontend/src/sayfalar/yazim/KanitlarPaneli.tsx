import { useEffect, useId, useState } from 'react';
import { kanitlariGetir, type Kanit } from './api';

export function kanitAtfi(kanit: Kanit) {
  const sayfa = kanit.sayfa == null ? '' : String(kanit.sayfa).trim();
  if (!sayfa) return `[@${kanit.citekey}]`;
  // Vurgunun sayfası "s. 45", "pdf 3", "slayt 2" ya da "00:12:34" olarak kayıtlıdır.
  const etiketli = /^(s\.|pdf\b|slayt\b|\d+:\d{2})/i.test(sayfa);
  return `[@${kanit.citekey}, ${etiketli ? sayfa : `s. ${sayfa}`}]`;
}

export function KanitlarPaneli({ projeId, ekle, devreDisi }: {
  projeId: string;
  ekle: (kanit: Kanit) => void;
  devreDisi?: boolean;
}) {
  const [kanitlar, setKanitlar] = useState<Kanit[]>([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const baslikId = useId();

  useEffect(() => {
    const denetleyici = new AbortController();
    setYukleniyor(true);
    void kanitlariGetir(projeId, denetleyici.signal)
      .then((veri) => {
        if (!denetleyici.signal.aborted) {
          setKanitlar(Array.isArray(veri?.kanitlar) ? veri.kanitlar : []);
        }
      })
      .catch(() => {
        if (!denetleyici.signal.aborted) setKanitlar([]);
      })
      .finally(() => {
        if (!denetleyici.signal.aborted) setYukleniyor(false);
      });
    return () => denetleyici.abort();
  }, [projeId]);

  return (
    <section className="yazim-kart" aria-labelledby={baslikId}>
      <h2 id={baslikId}>Kanıtlar</h2>
      {yukleniyor ? (
        <p>Kanıtlar yükleniyor…</p>
      ) : kanitlar.length === 0 ? (
        <p className="yazim-denetim-not">Henüz kanıt yok.</p>
      ) : (
        <ul className="yazim-kanitlar" aria-label="Kanıt listesi">
          {kanitlar.map((kanit, i) => (
            <li key={`${kanit.citekey}-${kanit.vurgu_id}-${i}`} className="yazim-kanit">
              <p className="yazim-kanit-alinti">“{kanit.alinti}”</p>
              <p className="yazim-denetim-not">{kanitAtfi(kanit)}</p>
              {kanit.aciklama && <p>{kanit.aciklama}</p>}
              <button type="button" disabled={devreDisi} onClick={() => ekle(kanit)}>
                Metne ekle
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

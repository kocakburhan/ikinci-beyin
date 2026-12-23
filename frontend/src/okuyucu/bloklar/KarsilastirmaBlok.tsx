import { SatirIciMetin } from '../SatirIciOgeler';
import type { KarsilastirmaBlokProps } from '../tipler';

export function KarsilastirmaBlok({ veri, ...geriCagrilar }: KarsilastirmaBlokProps) {
  return (
    <section className="ib-blok-kart" data-blok-tur="karsilastirma" aria-label={veri.baslik ?? 'Karşılaştırma'}>
      {veri.baslik && <h3 className="ib-blok-baslik">{veri.baslik}</h3>}
      <div style={{ overflowX: 'auto' }}>
        <table style={{ margin: 0 }}>
          <thead>
            <tr>
              <th scope="col" aria-label="Ölçüt" />
              {veri.sutunlar.map((sutun, i) => (
                <th key={i} scope="col">
                  <SatirIciMetin metin={sutun} {...geriCagrilar} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {veri.satirlar.map((satir, i) => (
              <tr key={i}>
                <th scope="row" style={{ backgroundColor: 'transparent', fontWeight: 700 }}>
                  <SatirIciMetin metin={satir.baslik} {...geriCagrilar} />
                </th>
                {veri.sutunlar.map((_, j) => {
                  const deger = satir.degerler[j] ?? '—';
                  return (
                    <td key={j}>
                      <SatirIciMetin metin={deger} {...geriCagrilar} />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {veri.kaynak && (
        <div className="ib-blok-kaynak">
          <SatirIciMetin metin={veri.kaynak} {...geriCagrilar} />
        </div>
      )}
    </section>
  );
}

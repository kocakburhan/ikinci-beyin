import { SatirIciMetin } from '../SatirIciOgeler';
import type { NedenSonucBlokProps } from '../tipler';

export function NedenSonucBlok({ veri, ...geriCagrilar }: NedenSonucBlokProps) {
  const nedenler = veri.nedenler ?? [];
  const sonuclar = veri.sonuclar ?? [];

  return (
    <section className="ib-blok-kart" data-blok-tur="neden-sonuc" aria-label={veri.baslik ?? 'Neden ve sonuç'}>
      {veri.baslik && <h3 className="ib-blok-baslik">{veri.baslik}</h3>}

      <div className="grid gap-3 md:grid-cols-[1fr_auto_1fr_auto_1fr] md:items-center">
        {nedenler.length > 0 && (
          <>
            <div
              className="rounded-xl p-3"
              style={{
                backgroundColor: 'var(--oku-yuzey-yumusak)',
                border: '1px solid var(--oku-cizgi)',
              }}
            >
              <div
                className="mb-1.5 text-xs font-bold uppercase tracking-wide"
                style={{ color: 'var(--oku-ikincil)' }}
              >
                Nedenler
              </div>
              <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
                {nedenler.map((neden, i) => (
                  <li key={i} style={{ marginBottom: 4 }}>
                    <SatirIciMetin metin={neden} {...geriCagrilar} />
                  </li>
                ))}
              </ul>
            </div>

            <div
              aria-hidden="true"
              className="flex justify-center text-lg font-bold"
              style={{ color: 'var(--oku-vurgu)' }}
            >
              <span className="hidden md:inline">→</span>
              <span className="md:hidden">↓</span>
            </div>
          </>
        )}

        <div
          className="rounded-xl p-3.5 text-center font-bold"
          style={{
            backgroundColor: 'var(--oku-atif-zemin)',
            border: '1px solid var(--oku-wiki-altcizgi)',
            color: 'var(--oku-atif-metin)',
          }}
        >
          <div className="mb-1 text-xs font-bold uppercase tracking-wide opacity-80">Olay</div>
          <div>
            <SatirIciMetin metin={veri.olay} {...geriCagrilar} />
          </div>
        </div>

        {sonuclar.length > 0 && (
          <>
            <div
              aria-hidden="true"
              className="flex justify-center text-lg font-bold"
              style={{ color: 'var(--oku-vurgu)' }}
            >
              <span className="hidden md:inline">→</span>
              <span className="md:hidden">↓</span>
            </div>

            <div
              className="rounded-xl p-3"
              style={{
                backgroundColor: 'var(--oku-yuzey-yumusak)',
                border: '1px solid var(--oku-cizgi)',
              }}
            >
              <div
                className="mb-1.5 text-xs font-bold uppercase tracking-wide"
                style={{ color: 'var(--oku-ikincil)' }}
              >
                Sonuçlar
              </div>
              <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
                {sonuclar.map((sonuc, i) => (
                  <li key={i} style={{ marginBottom: 4 }}>
                    <SatirIciMetin metin={sonuc} {...geriCagrilar} />
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
      </div>

      {veri.kaynak && (
        <div className="ib-blok-kaynak">
          <SatirIciMetin metin={veri.kaynak} {...geriCagrilar} />
        </div>
      )}
    </section>
  );
}

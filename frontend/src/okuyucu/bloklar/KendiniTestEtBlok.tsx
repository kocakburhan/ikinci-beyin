import { useState } from 'react';
import { SatirIciMetin } from '../SatirIciOgeler';
import type { KendiniTestEtBlokProps } from '../tipler';

export function KendiniTestEtBlok({ veri, onCevap, ...geriCagrilar }: KendiniTestEtBlokProps) {
  const [secilen, setSecilen] = useState<number | null>(null);
  const cevaplandi = secilen !== null;
  const dogruMu = secilen === veri.dogru;

  function sec(i: number) {
    if (secilen === null) {
      onCevap?.({ soru: veri.soru, dogru: i === veri.dogru });
    }
    setSecilen(i);
  }

  return (
    <section
      className="ib-blok-kart"
      data-blok-tur="kendini-test-et"
      aria-label={veri.baslik ?? 'Kendini test et'}
      style={{
        backgroundColor: 'var(--oku-seftali-kart-zemin)',
        borderColor: 'var(--oku-seftali-kart-cizgi)',
      }}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3
          className="ib-blok-baslik"
          style={{ margin: 0, color: 'var(--oku-seftali-metin)', fontSize: 15 }}
        >
          {veri.baslik ?? 'Kendini test et'}
        </h3>
        {cevaplandi && (
          <button
            type="button"
            onClick={() => setSecilen(null)}
            className="rounded-lg px-2.5 py-1 text-xs font-semibold"
            style={{
              backgroundColor: 'var(--oku-yuzey)',
              color: 'var(--oku-ikincil)',
              border: '1px solid var(--oku-cizgi)',
              cursor: 'pointer',
            }}
          >
            Tekrar dene
          </button>
        )}
      </div>

      <p style={{ margin: '0 0 12px', fontSize: 15.5, fontWeight: 600 }}>
        <SatirIciMetin metin={veri.soru} {...geriCagrilar} />
      </p>

      <div className="flex flex-col gap-2" role="group" aria-label="Seçenekler">
        {veri.secenekler.map((secenek, i) => {
          const buSecildi = secilen === i;
          const buDogru = i === veri.dogru;

          let arkaPlan = 'var(--oku-yuzey)';
          let kenarlik = '1px solid var(--oku-cizgi)';
          let isaret = '';

          if (cevaplandi) {
            if (buDogru) {
              arkaPlan = 'var(--oku-yesil-zemin)';
              kenarlik = '2px solid var(--oku-yesil-cizgi)';
              isaret = ' ✓';
            } else if (buSecildi) {
              arkaPlan = 'var(--oku-hata-zemin)';
              kenarlik = '2px solid var(--oku-hata-cizgi)';
              isaret = ' ✕';
            }
          }

          return (
            <button
              key={i}
              type="button"
              aria-pressed={buSecildi}
              onClick={() => sec(i)}
              className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm"
              style={{
                minHeight: 44,
                backgroundColor: arkaPlan,
                border: kenarlik,
                color: 'var(--oku-metin)',
                fontWeight: cevaplandi && (buDogru || buSecildi) ? 700 : 500,
                cursor: 'pointer',
              }}
            >
              <span>
                <SatirIciMetin metin={secenek} {...geriCagrilar} />
              </span>
              {isaret && (
                <span aria-hidden="true" style={{ marginLeft: 8, fontWeight: 800 }}>
                  {isaret.trim()}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {cevaplandi && (
        <div
          role="status"
          className="mt-3 rounded-xl px-3.5 py-2.5 text-sm"
          style={{
            backgroundColor: dogruMu ? 'var(--oku-yesil-zemin)' : 'var(--oku-hata-zemin)',
            border: `1px solid ${dogruMu ? 'var(--oku-yesil-cizgi)' : 'var(--oku-hata-cizgi)'}`,
            color: dogruMu ? 'var(--oku-yesil-metin)' : 'var(--oku-hata-metin)',
          }}
        >
          <div className="font-bold">
            {dogruMu ? 'Doğru!' : 'Yanlış, doğru seçenek işaretlendi.'}
          </div>
          {veri.aciklama && (
            <div className="mt-1" style={{ color: 'var(--oku-metin)' }}>
              <SatirIciMetin metin={veri.aciklama} {...geriCagrilar} />
            </div>
          )}
        </div>
      )}

      {veri.kaynak && (
        <div className="ib-blok-kaynak">
          <SatirIciMetin metin={veri.kaynak} {...geriCagrilar} />
        </div>
      )}
    </section>
  );
}

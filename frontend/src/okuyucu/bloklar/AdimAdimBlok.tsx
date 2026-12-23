import { useState } from 'react';
import { SatirIciMetin } from '../SatirIciOgeler';
import type { AdimAdimBlokProps } from '../tipler';

export function AdimAdimBlok({ veri, ...geriCagrilar }: AdimAdimBlokProps) {
  // İlk adım açık başlar; kullanıcı diğer adımları tek tek ya da sırayla açabilir.
  const [acikAdimlar, setAcikAdimlar] = useState<Set<number>>(() => new Set([0]));

  const adimiDegistir = (indeks: number) => {
    setAcikAdimlar((onceki) => {
      const yeni = new Set(onceki);
      if (yeni.has(indeks)) {
        yeni.delete(indeks);
      } else {
        yeni.add(indeks);
      }
      return yeni;
    });
  };

  const hepsiAcik = acikAdimlar.size >= veri.adimlar.length;

  const siradakiAdimiAc = () => {
    setAcikAdimlar((onceki) => {
      const yeni = new Set(onceki);
      for (let i = 0; i < veri.adimlar.length; i += 1) {
        if (!yeni.has(i)) {
          yeni.add(i);
          break;
        }
      }
      return yeni;
    });
  };

  const tumunuDegistir = () => {
    if (hepsiAcik) {
      setAcikAdimlar(new Set([0]));
    } else {
      setAcikAdimlar(new Set(veri.adimlar.map((_, i) => i)));
    }
  };

  return (
    <section className="ib-blok-kart" data-blok-tur="adim-adim" aria-label={veri.baslik ?? 'Adım adım'}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        {veri.baslik ? (
          <h3 className="ib-blok-baslik" style={{ margin: 0 }}>
            {veri.baslik}
          </h3>
        ) : (
          <span className="text-sm font-bold" style={{ color: 'var(--oku-ikincil)' }}>
            Adım adım
          </span>
        )}
        <div className="flex items-center gap-2">
          {!hepsiAcik && (
            <button
              type="button"
              onClick={siradakiAdimiAc}
              className="rounded-xl px-3 py-1.5 text-xs font-bold"
              style={{
                minHeight: 36,
                backgroundColor: 'var(--oku-atif-zemin)',
                color: 'var(--oku-atif-metin)',
                border: 'none',
                cursor: 'pointer',
              }}
            >
              Sonraki adımı göster
            </button>
          )}
          <button
            type="button"
            onClick={tumunuDegistir}
            className="rounded-xl px-3 py-1.5 text-xs font-semibold"
            style={{
              minHeight: 36,
              backgroundColor: 'var(--oku-yuzey-yumusak)',
              color: 'var(--oku-ikincil)',
              border: '1px solid var(--oku-cizgi)',
              cursor: 'pointer',
            }}
          >
            {hepsiAcik ? 'Yalnız ilk adım' : 'Hepsini aç'}
          </button>
        </div>
      </div>

      <ol style={{ listStyle: 'none', margin: 0, padding: 0 }} className="flex flex-col gap-2">
        {veri.adimlar.map((adim, i) => {
          const acik = acikAdimlar.has(i);
          return (
            <li
              key={i}
              className="rounded-xl"
              style={{
                marginBottom: 0,
                border: '1px solid var(--oku-cizgi)',
                backgroundColor: acik ? 'var(--oku-yuzey-yumusak)' : 'var(--oku-yuzey)',
              }}
            >
              <button
                type="button"
                aria-expanded={acik}
                onClick={() => adimiDegistir(i)}
                className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left"
                style={{
                  minHeight: 44,
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--oku-metin)',
                  cursor: 'pointer',
                }}
              >
                <span
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold"
                  style={{
                    backgroundColor: 'var(--oku-atif-zemin)',
                    color: 'var(--oku-atif-metin)',
                  }}
                >
                  {i + 1}
                </span>
                <span className="flex-1 font-bold">
                  <SatirIciMetin metin={adim.baslik} {...geriCagrilar} />
                </span>
                <span aria-hidden="true" style={{ color: 'var(--oku-ikincil)', fontSize: 13 }}>
                  {acik ? '▲' : '▼'}
                </span>
              </button>
              {acik && (
                <div className="px-3.5 pb-3 pl-13 text-[15px]" style={{ color: 'var(--oku-metin)' }}>
                  <SatirIciMetin metin={adim.metin} {...geriCagrilar} />
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {veri.kaynak && (
        <div className="ib-blok-kaynak">
          <SatirIciMetin metin={veri.kaynak} {...geriCagrilar} />
        </div>
      )}
    </section>
  );
}

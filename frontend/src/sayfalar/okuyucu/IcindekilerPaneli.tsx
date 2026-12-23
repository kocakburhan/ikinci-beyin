import { useState } from 'react';
import { sayfaSorgusunuBul } from './sayfaIsaretleri';
import type { KaynakIcindekilerOgesi, KaynakSayfasi } from './tipler';

export interface IcindekilerPaneliProps {
  ogeler: KaynakIcindekilerOgesi[];
  sayfalar: KaynakSayfasi[];
  aktifIndeks: number;
  onSayfayaGit: (sayfa: string) => void;
}

export function IcindekilerPaneli({
  ogeler,
  sayfalar,
  aktifIndeks,
  onSayfayaGit,
}: IcindekilerPaneliProps) {
  const [acik, setAcik] = useState(true);

  if (ogeler.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="İçindekiler"
      className="rounded-[var(--yaricap-kart)] border border-cizgi bg-yuzey px-4 py-3 sm:px-5"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="m-0 text-sm font-extrabold text-metin">İçindekiler</h2>
        <button
          type="button"
          aria-expanded={acik}
          aria-controls="kaynak-icindekiler-listesi"
          onClick={() => setAcik((onceki) => !onceki)}
          className="min-h-[44px] rounded-[var(--yaricap-dugme-kucuk)] border border-cizgi bg-zemin px-3 text-xs font-bold text-metin hover:border-bordo"
        >
          {acik ? 'Gizle' : 'Göster'}
        </button>
      </div>

      {acik && (
        <nav id="kaynak-icindekiler-listesi" aria-label="İçindekiler" className="mt-2 border-t border-ince-cizgi pt-2">
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {ogeler.map((oge, sira) => {
              const duzey = Math.max(0, Math.min(oge.duzey ?? 0, 3));
              const hedefIndeks = oge.sayfa ? sayfaSorgusunuBul(sayfalar, oge.sayfa) : -1;
              const aktifMi = hedefIndeks !== -1 && hedefIndeks === aktifIndeks;
              const solBosluk = duzey > 0 ? { paddingLeft: `${duzey * 16 + 12}px` } : undefined;

              if (oge.sayfa) {
                const sayfa = oge.sayfa;
                return (
                  <li key={`${sira}-${oge.baslik}`}>
                    <a
                      href={`?sayfa=${encodeURIComponent(sayfa)}`}
                      aria-current={aktifMi ? 'location' : undefined}
                      onClick={(e) => {
                        e.preventDefault();
                        onSayfayaGit(sayfa);
                      }}
                      style={solBosluk}
                      className={`flex min-h-[44px] items-center justify-between gap-3 rounded-[var(--yaricap-dugme-kucuk)] px-3 py-2 text-sm font-semibold no-underline transition-colors ${
                        aktifMi
                          ? 'bg-toz-pembe text-toz-pembe-metin'
                          : 'text-metin hover:bg-zemin hover:text-baglanti'
                      }`}
                    >
                      <span className="min-w-0 flex-1">{oge.baslik}</span>
                      <span className="shrink-0 rounded-full bg-zemin px-2.5 py-0.5 text-xs font-bold text-ikincil">
                        {sayfa}
                      </span>
                    </a>
                  </li>
                );
              }

              return (
                <li key={`${sira}-${oge.baslik}`}>
                  <span
                    style={solBosluk}
                    className="flex min-h-[44px] items-center px-3 py-2 text-sm font-semibold text-ikincil"
                  >
                    {oge.baslik}
                  </span>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </section>
  );
}

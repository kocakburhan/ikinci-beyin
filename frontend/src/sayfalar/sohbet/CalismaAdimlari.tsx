import { useState } from 'react';

export interface CalismaAdimlariOzellikleri {
  adimlar: string[];
}

export function CalismaAdimlari({ adimlar }: CalismaAdimlariOzellikleri) {
  const [acik, setAcik] = useState(false);

  if (adimlar.length === 0) return null;

  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        aria-expanded={acik}
        onClick={() => setAcik((onceki) => !onceki)}
        className="inline-flex min-h-[44px] w-fit cursor-pointer items-center gap-2 rounded-[12px] border border-cizgi bg-yuzey px-3 py-1.5 text-[13px] font-semibold text-ikincil transition-colors hover:bg-zemin hover:text-metin"
      >
        <span className="h-2 w-2 shrink-0 rounded-full bg-fistik" aria-hidden="true" />
        <span>Çalışma adımları · {adimlar.length}</span>
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={`shrink-0 transition-transform ${acik ? 'rotate-180' : ''}`}
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {acik ? (
        <ol
          aria-label="Çalışma adımları"
          className="m-0 flex list-none flex-col gap-1.5 rounded-[12px] border border-cizgi bg-yuzey px-3.5 py-2.5 text-[13px] text-metin"
        >
          {adimlar.map((adim, indeks) => (
            <li key={`${indeks}-${adim}`} className="flex items-start gap-2">
              <span
                aria-hidden="true"
                className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-fistik"
              />
              <span className="min-w-0 break-words leading-snug">{adim}</span>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

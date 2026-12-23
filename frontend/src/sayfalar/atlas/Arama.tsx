import { useId, useMemo, useRef, useState } from 'react';
import type { AtlasKaydi } from '../../api/atlas';
import { ATLAS_SIMGE_YOLLARI, kayitlardaAra, tipEtiketi } from './yardimcilar-kart';
import './Arama.css';

export interface AramaOzellikleri {
  kayitlar: AtlasKaydi[];
  onSec: (id: string) => void;
}

function AramaSimge({
  ad,
  boyut = 16,
}: {
  ad: keyof typeof ATLAS_SIMGE_YOLLARI;
  boyut?: number;
}) {
  return (
    <svg
      aria-hidden="true"
      width={boyut}
      height={boyut}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={ATLAS_SIMGE_YOLLARI[ad]} />
    </svg>
  );
}

export function Arama({ kayitlar, onSec }: AramaOzellikleri) {
  const [sorgu, setSorgu] = useState('');
  const [acik, setAcik] = useState(false);
  const [aktifIndeks, setAktifIndeks] = useState(-1);
  const listeId = useId();
  const girdiRef = useRef<HTMLInputElement>(null);

  const sonuclar = useMemo(() => kayitlardaAra(kayitlar, sorgu, 8), [kayitlar, sorgu]);
  const sorguDolu = sorgu.trim().length > 0;
  const listeGorunur = acik && sorguDolu;

  function sec(kayit: AtlasKaydi) {
    onSec(kayit.id);
    setSorgu('');
    setAcik(false);
    setAktifIndeks(-1);
  }

  function klavyeYonet(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      e.preventDefault();
      setAcik(false);
      setSorgu('');
      setAktifIndeks(-1);
      return;
    }

    if (!listeGorunur || sonuclar.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setAktifIndeks((onceki) => (onceki + 1) % sonuclar.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setAktifIndeks((onceki) => (onceki <= 0 ? sonuclar.length - 1 : onceki - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const hedef = aktifIndeks >= 0 ? sonuclar[aktifIndeks] : sonuclar[0];
      if (hedef) {
        sec(hedef);
      }
    }
  }

  const aktifSecenekId =
    listeGorunur && aktifIndeks >= 0 && sonuclar[aktifIndeks]
      ? `${listeId}-secenek-${aktifIndeks}`
      : undefined;

  return (
    <div
      className="atlas-arama"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setAcik(false);
          setAktifIndeks(-1);
        }
      }}
    >
      <div className="atlas-arama-kutu">
        <span className="atlas-arama-ikon" aria-hidden="true">
          <AramaSimge ad="ara" boyut={16} />
        </span>
        <input
          ref={girdiRef}
          type="search"
          role="combobox"
          className="atlas-arama-girdi"
          aria-label="Atlasta ara"
          aria-autocomplete="list"
          aria-expanded={listeGorunur}
          aria-controls={listeGorunur ? listeId : undefined}
          aria-activedescendant={aktifSecenekId}
          placeholder="Olay, kişi, kurum, yer veya dönem ara"
          value={sorgu}
          onFocus={() => setAcik(true)}
          onChange={(e) => {
            setSorgu(e.target.value);
            setAcik(true);
            setAktifIndeks(-1);
          }}
          onKeyDown={klavyeYonet}
        />
        {sorguDolu ? (
          <button
            type="button"
            className="atlas-arama-temizle"
            aria-label="Aramayı temizle"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setSorgu('');
              setAktifIndeks(-1);
              girdiRef.current?.focus();
            }}
          >
            <AramaSimge ad="kapat" boyut={14} />
          </button>
        ) : null}
      </div>

      {listeGorunur ? (
        <div className="atlas-arama-panel">
          {sonuclar.length > 0 ? (
            <ul id={listeId} role="listbox" aria-label="Arama sonuçları" className="atlas-arama-liste">
              {sonuclar.map((kayit, indeks) => {
                const secili = indeks === aktifIndeks;
                return (
                  <li
                    key={kayit.id}
                    id={`${listeId}-secenek-${indeks}`}
                    role="option"
                    aria-selected={secili}
                    className={`atlas-arama-sonuc atlas-tip-${kayit.tip}${secili ? ' aktif' : ''}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setAktifIndeks(indeks)}
                    onClick={() => sec(kayit)}
                  >
                    <span className="atlas-arama-sonuc-ikon" aria-hidden="true">
                      <AramaSimge ad={kayit.tip} boyut={15} />
                    </span>
                    <span className="atlas-arama-sonuc-govde">
                      <span className="atlas-arama-sonuc-ad">{kayit.baslik}</span>
                      <span className="atlas-arama-sonuc-meta">
                        <span>{tipEtiketi(kayit.tip)}</span>
                        {kayit.tarih?.gosterim ? (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>{kayit.tarih.gosterim}</span>
                          </>
                        ) : null}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="atlas-arama-bos" role="status">
              Eşleşen kayıt bulunamadı.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}

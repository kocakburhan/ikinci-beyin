import { useMemo, useState } from 'react';
import type { AtlasKaydi, AtlasTipi } from '../../api/atlas';
import {
  ATLAS_SIMGE_YOLLARI,
  ATLAS_TIPLERI,
  tipCogulEtiketi,
  tipEtiketi,
  yildaGecerliKonumlar,
  yildaGecerliMi,
} from './yardimcilar-kart';
import './Dizin.css';

export interface DizinOzellikleri {
  kayitlar: AtlasKaydi[];
  yil: number;
  onKayitSec: (id: string) => void;
}

function DizinSimge({
  ad,
  boyut = 18,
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

interface DizinGrubu {
  tip: AtlasTipi;
  kayitlar: { kayit: AtlasKaydi; etkin: boolean; konumAdi: string | null }[];
}

export function Dizin({ kayitlar, yil, onKayitSec }: DizinOzellikleri) {
  const [seciliTip, setSeciliTip] = useState<AtlasTipi | null>(null);

  const tipSayilari = useMemo(() => {
    const sayim: Record<AtlasTipi, number> = {
      olay: 0,
      kisi: 0,
      kurum: 0,
      yer: 0,
      donem: 0,
    };
    for (const kayit of kayitlar) {
      sayim[kayit.tip] += 1;
    }
    return sayim;
  }, [kayitlar]);

  const etkinToplam = useMemo(
    () => kayitlar.filter((k) => yildaGecerliMi(k, yil)).length,
    [kayitlar, yil],
  );

  const gruplar = useMemo<DizinGrubu[]>(() => {
    const gorunurTipler = seciliTip ? [seciliTip] : ATLAS_TIPLERI;
    const sonuc: DizinGrubu[] = [];

    for (const tip of gorunurTipler) {
      const tipKayitlari = kayitlar
        .filter((k) => k.tip === tip)
        .map((kayit) => {
          const etkin = yildaGecerliMi(kayit, yil);
          const konumlar = yildaGecerliKonumlar(kayit, yil);
          return {
            kayit,
            etkin,
            konumAdi: konumlar[0]?.ad ?? null,
          };
        })
        .sort((a, b) => {
          if (a.etkin !== b.etkin) return a.etkin ? -1 : 1;
          if (a.kayit.onem !== b.kayit.onem) return b.kayit.onem - a.kayit.onem;
          return a.kayit.baslik.localeCompare(b.kayit.baslik, 'tr');
        });

      if (tipKayitlari.length > 0) {
        sonuc.push({ tip, kayitlar: tipKayitlari });
      }
    }

    return sonuc;
  }, [kayitlar, seciliTip, yil]);

  return (
    <section className="atlas-dizin" aria-label="Atlas dizini">
      <header className="atlas-dizin-ust">
        <p className="atlas-dizin-ozet">
          {kayitlar.length} kayıt · {etkinToplam} kayıt bu yılda etkin
        </p>

        <div className="atlas-dizin-suzgecler" role="group" aria-label="Tipe göre süz">
          <button
            type="button"
            className={`atlas-dizin-suzgec${seciliTip === null ? ' secili' : ''}`}
            aria-pressed={seciliTip === null}
            onClick={() => setSeciliTip(null)}
          >
            <span>Tümü</span>
            <span className="atlas-dizin-sayi">{kayitlar.length}</span>
          </button>

          {ATLAS_TIPLERI.map((tip) => (
            <button
              key={tip}
              type="button"
              className={`atlas-dizin-suzgec atlas-tip-${tip}${seciliTip === tip ? ' secili' : ''}`}
              aria-pressed={seciliTip === tip}
              onClick={() => setSeciliTip((onceki) => (onceki === tip ? null : tip))}
            >
              <DizinSimge ad={tip} boyut={15} />
              <span>{tipCogulEtiketi(tip)}</span>
              <span className="atlas-dizin-sayi">{tipSayilari[tip]}</span>
            </button>
          ))}
        </div>
      </header>

      {gruplar.length === 0 ? (
        <p className="atlas-dizin-bos">Bu seçimde kayıt bulunamadı.</p>
      ) : (
        <div className="atlas-dizin-gruplar">
          {gruplar.map((grup) => (
            <section
              key={grup.tip}
              className={`atlas-dizin-grup atlas-tip-${grup.tip}`}
              aria-labelledby={`atlas-dizin-grup-${grup.tip}`}
            >
              <h3 id={`atlas-dizin-grup-${grup.tip}`} className="atlas-dizin-grup-baslik">
                <DizinSimge ad={grup.tip} boyut={16} />
                <span>{tipCogulEtiketi(grup.tip)}</span>
                <span className="atlas-dizin-grup-sayi">{grup.kayitlar.length}</span>
              </h3>

              <ul className="atlas-dizin-liste">
                {grup.kayitlar.map(({ kayit, etkin, konumAdi }) => (
                  <li key={kayit.id}>
                    <button
                      type="button"
                      className={`atlas-dizin-satir${etkin ? ' atlas-dizin-satir-etkin' : ''}`}
                      data-etkin={etkin ? 'true' : 'false'}
                      onClick={() => onKayitSec(kayit.id)}
                    >
                      <span className="atlas-dizin-ikon" aria-hidden="true">
                        <DizinSimge ad={kayit.tip} boyut={17} />
                      </span>
                      <span className="atlas-dizin-govde">
                        <span className="atlas-dizin-ad-satir">
                          <span className="atlas-dizin-ad">{kayit.baslik}</span>
                          {etkin ? (
                            <span className="atlas-dizin-etkin-rozet">Bu yılda</span>
                          ) : null}
                        </span>
                        <span className="atlas-dizin-alt">
                          {kayit.tarih?.gosterim ?? tipEtiketi(kayit.tip)}
                          {konumAdi ? ` · ${konumAdi}` : ''}
                        </span>
                      </span>
                      <span className="atlas-dizin-sag" aria-hidden="true">
                        <DizinSimge ad="sag" boyut={16} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}

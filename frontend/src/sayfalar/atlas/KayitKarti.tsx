import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { AtlasKaydi } from '../../api/atlas';
import { SohbeteSorDiyalogu } from '../../sohbeteTasi/SohbeteSorDiyalogu';
import {
  ATLAS_SIMGE_YOLLARI,
  ansiklopediAdresi,
  kayitDayanaklari,
  kesinlikEtiketi,
  konumTuruEtiketi,
  tarihKesinlikEtiketi,
  tipEtiketi,
  yildaGecerliKonumlar,
} from './yardimcilar-kart';
import './KayitKarti.css';

export interface KayitKartiOzellikleri {
  kayit: AtlasKaydi | null | undefined;
  yil: number;
  tumKayitlar: AtlasKaydi[];
  onKapat: () => void;
  onKayitSec: (id: string) => void;
  onOdaklan: (id: string) => void;
}

function Simge({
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

export function KayitKarti({
  kayit,
  yil,
  tumKayitlar,
  onKapat,
  onKayitSec,
  onOdaklan,
}: KayitKartiOzellikleri) {
  const gecerliKonumlar = useMemo(
    () => (kayit ? yildaGecerliKonumlar(kayit, yil) : []),
    [kayit, yil],
  );

  const bagliKayitlar = useMemo(() => {
    if (!kayit || kayit.baglantilar.length === 0) return [];
    const harita = new Map(tumKayitlar.map((k) => [k.id, k]));
    const sonuc: AtlasKaydi[] = [];
    for (const id of kayit.baglantilar) {
      const bulunan = harita.get(id);
      if (bulunan && bulunan.id !== kayit.id) {
        sonuc.push(bulunan);
      }
    }
    return sonuc;
  }, [kayit, tumKayitlar]);

  const dayanaklar = useMemo(
    () => (kayit ? kayitDayanaklari(kayit, yil) : []),
    [kayit, yil],
  );

  const [sohbetAcik, setSohbetAcik] = useState(false);

  if (!kayit) {
    return null;
  }

  const tarihKesinlik = tarihKesinlikEtiketi(kayit.tarih);
  const ansiklopediBaglantisi = ansiklopediAdresi(kayit.yol);
  const odaklanilabilir =
    gecerliKonumlar.length > 0 || kayit.konumlar.length > 0 || kayit.koordinat !== null;

  return (
    <article
      className={`atlas-kart atlas-tip-${kayit.tip}`}
      aria-labelledby="atlas-kart-baslik"
      data-kayit-id={kayit.id}
    >
      <button
        type="button"
        className="atlas-kart-kapat"
        onClick={onKapat}
        aria-label="Kartı kapat"
      >
        <Simge ad="kapat" boyut={18} />
      </button>

      <div className="atlas-kart-icerik">
        <div className="atlas-kart-meta">
          <span className="atlas-kart-tip">
            <Simge ad={kayit.tip} boyut={16} />
            {tipEtiketi(kayit.tip)}
          </span>
          {kayit.tarih?.gosterim ? (
            <>
              <span className="atlas-kart-ayirici" aria-hidden="true" />
              <span className="atlas-kart-tarih">{kayit.tarih.gosterim}</span>
            </>
          ) : null}
          {tarihKesinlik ? (
            <span className="atlas-kart-tarih-not">{tarihKesinlik}</span>
          ) : null}
        </div>

        <h2 id="atlas-kart-baslik" className="atlas-kart-baslik">
          {kayit.baslik}
        </h2>

        {kayit.tarih?.ozgun ? (
          <p className="atlas-kart-ozgun-tarih">Kaynakta: {kayit.tarih.ozgun}</p>
        ) : null}

        <div className="atlas-kart-konumlar" aria-label={`${yil} yılı konumları`}>
          {gecerliKonumlar.length > 0 ? (
            <ul className="atlas-kart-konum-listesi">
              {gecerliKonumlar.map((konum) => {
                const kesinlik = kesinlikEtiketi(konum.kesinlik, konum.yaricap_km);
                return (
                  <li key={`${konum.sira}-${konum.ad}`} className="atlas-kart-konum-satir">
                    <Simge ad="konum" boyut={16} />
                    <span className="atlas-kart-konum-metin">
                      <strong>{konum.ad}</strong>
                      {' · '}
                      {konumTuruEtiketi(konum.tur)}
                      {kesinlik ? (
                        <span className="atlas-kart-kesinlik"> · {kesinlik}</span>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : kayit.tip === 'yer' && kayit.koordinat ? (
            <div className="atlas-kart-konum-satir">
              <Simge ad="konum" boyut={16} />
              <span className="atlas-kart-konum-metin">{kayit.baslik}</span>
            </div>
          ) : (
            <div className="atlas-kart-konum-satir atlas-kart-konum-yok">
              <Simge ad="konum" boyut={16} />
              <span className="atlas-kart-konum-metin">
                {yil} yılı için kayıtlı konum yok
              </span>
            </div>
          )}
        </div>

        {kayit.ozet ? <p className="atlas-kart-ozet">{kayit.ozet}</p> : null}

        {bagliKayitlar.length > 0 ? (
          <section className="atlas-kart-bagli" aria-label="Bağlantılı kayıtlar">
            <h3 className="atlas-kart-alt-baslik">
              <Simge ad="ag" boyut={15} />
              Bağlantılar
            </h3>
            <div className="atlas-kart-bagli-liste">
              {bagliKayitlar.map((bagli) => (
                <button
                  key={bagli.id}
                  type="button"
                  className={`atlas-kart-cip atlas-tip-${bagli.tip}`}
                  onClick={() => onKayitSec(bagli.id)}
                >
                  <Simge ad={bagli.tip} boyut={14} />
                  <span>{bagli.baslik}</span>
                </button>
              ))}
            </div>
          </section>
        ) : null}

        <footer className="atlas-kart-altlik">
          <button
            type="button"
            className="atlas-kart-sohbet-dugme"
            onClick={() => setSohbetAcik(true)}
          >
            Sohbette sor
          </button>

          {ansiklopediBaglantisi ? (
            <Link to={ansiklopediBaglantisi} className="atlas-kart-ana-dugme">
              <Simge ad="kitap" boyut={17} />
              <span>Ansiklopedide aç</span>
              <span className="atlas-kart-ok" aria-hidden="true">
                <Simge ad="ok" boyut={16} />
              </span>
            </Link>
          ) : null}

          {odaklanilabilir ? (
            <button
              type="button"
              className="atlas-kart-odak-dugme"
              onClick={() => onOdaklan(kayit.id)}
              aria-label="Haritada odaklan"
              title="Haritada odaklan"
            >
              <Simge ad="odak" boyut={18} />
            </button>
          ) : null}
        </footer>

        {dayanaklar.length > 0 ? (
          <section className="atlas-kart-dayanak" aria-label="Dayanak">
            <h3 className="atlas-kart-dayanak-baslik">Dayanak</h3>
            <ul className="atlas-kart-dayanak-liste">
              {dayanaklar.map((oge) => (
                <li key={oge.ham}>
                  {oge.url ? (
                    <a
                      href={oge.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="atlas-kart-dayanak-bag"
                    >
                      {oge.metin}
                    </a>
                  ) : (
                    <span>{oge.metin}</span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>

      {sohbetAcik ? (
        <SohbeteSorDiyalogu
          metin={[kayit.baslik, kayit.ozet, kayit.tarih?.gosterim ?? '']
            .map((parca) => parca.trim())
            .filter(Boolean)
            .join('\n\n')}
          etiket={`${tipEtiketi(kayit.tip)}${
            kayit.tarih?.gosterim ? ` · ${kayit.tarih.gosterim}` : ''
          }`}
          projeId={kayit.projeler?.[0] ?? null}
          onKapat={() => setSohbetAcik(false)}
        />
      ) : null}
    </article>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { atlasApi, type Anlati } from '../../api/atlas';
import type { AtlasMotoru } from '../../atlas-motoru/arayuz';
import { ATLAS_SIMGE_YOLLARI } from './yardimcilar-kart';
import {
  EK_SIMGE_YOLLARI,
  azaltilmisHareketTercihi,
  durakMetniniAyristir,
  yilBicimle,
} from './yardimcilar-anlati';
import './IzSur.css';

export const DURAK_SURESI_MS = 8000;

export interface IzSurOzellikleri {
  motor: AtlasMotoru | null;
  anlatiId: string | null;
  onKapat: () => void;
  /** Durak yılı verilirse harita o yılda kalır (kaydın kendi yılına sıçramaz). */
  onKayitSec: (id: string, yil?: number) => void;
  onYil: (yil: number) => void;
}

function Simge({
  yol,
  boyut = 18,
  dolu = false,
}: {
  yol: string;
  boyut?: number;
  dolu?: boolean;
}) {
  return (
    <svg
      aria-hidden="true"
      width={boyut}
      height={boyut}
      viewBox="0 0 24 24"
      fill={dolu ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={yol} />
    </svg>
  );
}

export function IzSur({
  motor,
  anlatiId,
  onKapat,
  onKayitSec,
  onYil,
}: IzSurOzellikleri) {
  const [anlati, setAnlati] = useState<Anlati | null>(null);
  const [yukleniyor, setYukleniyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [durakIndeksi, setDurakIndeksi] = useState(0);
  const [oynuyor, setOynuyor] = useState(false);

  const azaltilmisHareket = azaltilmisHareketTercihi();

  const onYilRef = useRef(onYil);
  onYilRef.current = onYil;
  const onKayitSecRef = useRef(onKayitSec);
  onKayitSecRef.current = onKayitSec;

  const izAktifRef = useRef(false);

  // Anlatıyı yükle
  useEffect(() => {
    if (!anlatiId) {
      setAnlati(null);
      setYukleniyor(false);
      setHata(null);
      setDurakIndeksi(0);
      setOynuyor(false);
      if (izAktifRef.current) {
        izAktifRef.current = false;
        motor?.izSur(null);
      }
      return;
    }

    const kontrolcu = new AbortController();
    setYukleniyor(true);
    setHata(null);
    setAnlati(null);
    setDurakIndeksi(0);
    setOynuyor(false);

    atlasApi
      .anlati(anlatiId, kontrolcu.signal)
      .then((veri) => {
        if (kontrolcu.signal.aborted) return;
        setAnlati(veri);
        setDurakIndeksi(0);
        setYukleniyor(false);
        const otomatik = !azaltilmisHareketTercihi() && veri.duraklar.length > 1;
        setOynuyor(otomatik);
      })
      .catch(() => {
        if (kontrolcu.signal.aborted) return;
        setYukleniyor(false);
        setHata('Anlatı yüklenemedi.');
      });

    return () => {
      kontrolcu.abort();
    };
  }, [anlatiId, motor]);

  // Bileşen kaldırıldığında izi kapat
  useEffect(() => {
    return () => {
      if (izAktifRef.current) {
        izAktifRef.current = false;
        motor?.izSur(null);
      }
    };
  }, [motor]);

  // Aktif durağı harita motoruna ve üst bileşene bildir
  useEffect(() => {
    if (!anlati || anlati.duraklar.length === 0) return;
    const durak = anlati.duraklar[durakIndeksi];
    if (!durak) return;

    motor?.kadrajaGit(
      {
        merkez: durak.odak.koordinat,
        yakinlik: durak.odak.yakinlik,
      },
      { ucus: true },
    );

    onYilRef.current(durak.yil);

    if (durak.kayit) {
      const toplam = anlati.duraklar.length;
      const ilerleme = toplam <= 1 ? 1 : (durakIndeksi + 1) / toplam;
      izAktifRef.current = true;
      motor?.izSur({ kayit: durak.kayit, ilerleme });
      onKayitSecRef.current(durak.kayit, durak.yil);
    } else if (izAktifRef.current) {
      izAktifRef.current = false;
      motor?.izSur(null);
    }
  }, [anlati, durakIndeksi, motor]);

  // Otomatik ilerleme zamanlayıcısı (azaltılmış harekette kapalı)
  useEffect(() => {
    if (!oynuyor || azaltilmisHareket || !anlati) return;
    if (durakIndeksi >= anlati.duraklar.length - 1) {
      setOynuyor(false);
      return;
    }

    const zamanlayici = window.setTimeout(() => {
      setDurakIndeksi((onceki) => {
        const sonraki = onceki + 1;
        if (sonraki >= anlati.duraklar.length - 1) {
          setOynuyor(false);
        }
        return Math.min(sonraki, anlati.duraklar.length - 1);
      });
    }, DURAK_SURESI_MS);

    return () => {
      window.clearTimeout(zamanlayici);
    };
  }, [oynuyor, azaltilmisHareket, anlati, durakIndeksi]);

  const durak = anlati?.duraklar[durakIndeksi] ?? null;

  const metinParcalari = useMemo(
    () => (durak ? durakMetniniAyristir(durak.metin) : []),
    [durak],
  );

  if (!anlatiId) {
    return null;
  }

  const kapat = () => {
    setOynuyor(false);
    if (izAktifRef.current) {
      izAktifRef.current = false;
      motor?.izSur(null);
    }
    onKapat();
  };

  if (yukleniyor) {
    return (
      <article className="atlas-izsur" aria-busy="true">
        <button
          type="button"
          className="atlas-izsur-kapat"
          onClick={kapat}
          aria-label="Anlatıyı kapat"
        >
          <Simge yol={ATLAS_SIMGE_YOLLARI.kapat} boyut={18} />
        </button>
        <p className="atlas-izsur-durum">Anlatı yükleniyor…</p>
      </article>
    );
  }

  if (hata || !anlati || !durak) {
    return (
      <article className="atlas-izsur">
        <button
          type="button"
          className="atlas-izsur-kapat"
          onClick={kapat}
          aria-label="Anlatıyı kapat"
        >
          <Simge yol={ATLAS_SIMGE_YOLLARI.kapat} boyut={18} />
        </button>
        <p className="atlas-izsur-durum">{hata ?? 'Bu anlatıda gösterilecek durak yok.'}</p>
      </article>
    );
  }

  const sonDurak = durakIndeksi >= anlati.duraklar.length - 1;
  const ilkDurak = durakIndeksi === 0;

  const oncekiDurak = () => {
    setOynuyor(false);
    setDurakIndeksi((i) => Math.max(0, i - 1));
  };

  const sonrakiDurak = () => {
    setOynuyor(false);
    if (sonDurak) {
      kapat();
      return;
    }
    setDurakIndeksi((i) => Math.min(anlati.duraklar.length - 1, i + 1));
  };

  const oynatDuraklat = () => {
    if (oynuyor) {
      setOynuyor(false);
      return;
    }
    if (sonDurak) {
      setDurakIndeksi(0);
      if (!azaltilmisHareket && anlati.duraklar.length > 1) {
        setOynuyor(true);
      }
      return;
    }
    if (!azaltilmisHareket) {
      setOynuyor(true);
    }
  };

  return (
    <article
      className={`atlas-izsur ${oynuyor && !azaltilmisHareket ? 'akiyor' : ''}`}
      aria-label={`İz sür: ${anlati.baslik}`}
    >
      <div
        className="atlas-izsur-ilerleme"
        role="progressbar"
        aria-label="Anlatı ilerlemesi"
        aria-valuemin={1}
        aria-valuemax={anlati.duraklar.length}
        aria-valuenow={durakIndeksi + 1}
      >
        {anlati.duraklar.map((_, indeks) => {
          const durumSinifi =
            indeks < durakIndeksi
              ? 'bitti'
              : indeks === durakIndeksi
                ? 'simdi'
                : '';
          return (
            <button
              key={indeks}
              type="button"
              className={`atlas-izsur-cubuk ${durumSinifi}`}
              aria-label={`${indeks + 1}. durağa git`}
              onClick={() => {
                setOynuyor(false);
                setDurakIndeksi(indeks);
              }}
            />
          );
        })}
      </div>

      <button
        type="button"
        className="atlas-izsur-kapat"
        onClick={kapat}
        aria-label="Anlatıyı kapat"
      >
        <Simge yol={ATLAS_SIMGE_YOLLARI.kapat} boyut={18} />
      </button>

      <div className="atlas-izsur-meta">
        <span>{anlati.baslik}</span>
        <span aria-hidden="true">·</span>
        <span>
          {durakIndeksi + 1}/{anlati.duraklar.length}
        </span>
      </div>

      <h2 className="atlas-izsur-baslik">{yilBicimle(durak.yil)}</h2>

      <p className="atlas-izsur-metin">
        {metinParcalari.map((parca, i) => {
          if (parca.tur === 'metin') {
            return <span key={i}>{parca.icerik}</span>;
          }
          if (parca.tur === 'baglanti') {
            return (
              <button
                key={i}
                type="button"
                className="atlas-izsur-baglanti"
                onClick={() => onKayitSec(parca.id)}
              >
                {parca.etiket}
              </button>
            );
          }
          return (
            <span key={i} className="atlas-izsur-atif">
              {parca.metin}
            </span>
          );
        })}
      </p>

      <div className="atlas-izsur-kontrol">
        {durak.kayit ? (
          <button
            type="button"
            className="atlas-izsur-kayit"
            onClick={() => onKayitSec(durak.kayit!, durak.yil)}
          >
            <Simge yol={ATLAS_SIMGE_YOLLARI.kitap} boyut={16} />
            <span>Kayıt</span>
          </button>
        ) : (
          <span className="atlas-izsur-bosluk" />
        )}

        <button
          type="button"
          className="atlas-izsur-dugme"
          onClick={oncekiDurak}
          disabled={ilkDurak}
          aria-label="Önceki durak"
        >
          <Simge yol={EK_SIMGE_YOLLARI.sol} boyut={18} />
        </button>

        <button
          type="button"
          className="atlas-izsur-devam"
          onClick={oynatDuraklat}
          disabled={azaltilmisHareket && !sonDurak}
          aria-label={
            oynuyor
              ? 'Anlatıyı duraklat'
              : sonDurak
                ? 'Baştan oynat'
                : 'Anlatıyı oynat'
          }
          title={
            azaltilmisHareket
              ? 'Azaltılmış hareket etkin olduğu için otomatik oynatma kapalı'
              : undefined
          }
        >
          <Simge
            yol={oynuyor ? EK_SIMGE_YOLLARI.dur : EK_SIMGE_YOLLARI.oynat}
            boyut={18}
            dolu
          />
        </button>

        <button
          type="button"
          className="atlas-izsur-dugme"
          onClick={sonrakiDurak}
          aria-label={sonDurak ? 'Anlatıyı bitir' : 'Sonraki durak'}
        >
          <Simge
            yol={sonDurak ? EK_SIMGE_YOLLARI.onay : EK_SIMGE_YOLLARI.sag}
            boyut={18}
          />
        </button>
      </div>
    </article>
  );
}

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent } from 'react';
import type { AtlasMotoru } from '../../atlas-motoru/arayuz';
import { ATLAS_SIMGE_YOLLARI } from './yardimcilar-kart';
import {
  EK_SIMGE_YOLLARI,
  PERDE_MAX,
  PERDE_MIN,
  astronomikYilaCevir,
  astronomikYildanAyir,
  perdeSinirla,
  yilBicimle,
  yilSinirla,
} from './yardimcilar-anlati';
import './Karsilastir.css';

export interface KarsilastirOzellikleri {
  motor: AtlasMotoru | null;
  yil: number;
  acik: boolean;
  onKapat: () => void;
}

type SeciliTaraf = 'sol' | 'sag' | null;

function YilSeciciFormu({
  baslik,
  mevcutYil,
  onSec,
  onKapat,
}: {
  baslik: string;
  mevcutYil: number;
  onSec: (yeniYil: number) => void;
  onKapat: () => void;
}) {
  const baslangic = astronomikYildanAyir(mevcutYil);
  const [mo, setMo] = useState(baslangic.mo);
  const [girdi, setGirdi] = useState(String(baslangic.sayi));

  const uygula = (e: FormEvent) => {
    e.preventDefault();
    const sayi = Number(girdi);
    const cevrilmis = astronomikYilaCevir(sayi, mo);
    if (cevrilmis === null) return;
    onSec(cevrilmis);
    onKapat();
  };

  const adimla = (fark: number) => {
    const yeni = yilSinirla(mevcutYil + fark);
    const parca = astronomikYildanAyir(yeni);
    setMo(parca.mo);
    setGirdi(String(parca.sayi));
    onSec(yeni);
  };

  return (
    <div
      className="atlas-karsilastir-secici"
      role="dialog"
      aria-label={baslik}
    >
      <div className="atlas-karsilastir-secici-ust">
        <span className="atlas-karsilastir-secici-baslik">{baslik}</span>
        <button
          type="button"
          className="atlas-karsilastir-secici-kapat"
          onClick={onKapat}
          aria-label="Yıl seçimini kapat"
        >
          <svg
            aria-hidden="true"
            width={16}
            height={16}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d={ATLAS_SIMGE_YOLLARI.kapat} />
          </svg>
        </button>
      </div>

      <form className="atlas-karsilastir-secici-form" onSubmit={uygula}>
        <div className="atlas-karsilastir-cag" role="group" aria-label="Dönem">
          <button
            type="button"
            className={`atlas-karsilastir-cag-dugme ${mo ? 'etkin' : ''}`}
            aria-pressed={mo}
            onClick={() => setMo(true)}
          >
            MÖ
          </button>
          <button
            type="button"
            className={`atlas-karsilastir-cag-dugme ${!mo ? 'etkin' : ''}`}
            aria-pressed={!mo}
            onClick={() => setMo(false)}
          >
            MS
          </button>
        </div>

        <input
          type="number"
          className="atlas-karsilastir-girdi"
          aria-label="Yıl"
          min={1}
          max={mo ? 3400 : 2024}
          required
          value={girdi}
          onChange={(e) => setGirdi(e.target.value)}
        />

        <button type="submit" className="atlas-karsilastir-uygula">
          Uygula
        </button>
      </form>

      <div className="atlas-karsilastir-adimlar">
        <button type="button" onClick={() => adimla(-100)}>
          −100 yıl
        </button>
        <button type="button" onClick={() => adimla(-10)}>
          −10 yıl
        </button>
        <button type="button" onClick={() => adimla(10)}>
          +10 yıl
        </button>
        <button type="button" onClick={() => adimla(100)}>
          +100 yıl
        </button>
      </div>
    </div>
  );
}

export function Karsilastir({ motor, yil, acik, onKapat }: KarsilastirOzellikleri) {
  const [solYil, setSolYil] = useState(() => yilSinirla(yil - 100));
  const [sagYil, setSagYil] = useState(() => yilSinirla(yil));
  const [perde, setPerde] = useState(0.5);
  const [acikSecici, setAcikSecici] = useState<SeciliTaraf>(null);

  const kapsayiciRef = useRef<HTMLDivElement | null>(null);
  const surukleniyorRef = useRef(false);
  const oncekiAcikRef = useRef(acik);
  const motorAktifRef = useRef(false);

  // Kapalıyken açıldığında varsayılan yıllara (sol = yil - 100, sağ = yil, perde = 0.5) sıfırla
  useEffect(() => {
    if (acik && !oncekiAcikRef.current) {
      setSolYil(yilSinirla(yil - 100));
      setSagYil(yilSinirla(yil));
      setPerde(0.5);
      setAcikSecici(null);
    }
    oncekiAcikRef.current = acik;
  }, [acik, yil]);

  // Motor ile karşılaştırma durumunu senkronize et
  useEffect(() => {
    if (!motor) return;
    if (acik) {
      motorAktifRef.current = true;
      motor.karsilastir({ solYil, sagYil, perde });
    } else if (motorAktifRef.current) {
      motorAktifRef.current = false;
      motor.karsilastir(null);
    }
  }, [motor, acik, solYil, sagYil, perde]);

  // Bileşen kaldırıldığında karşılaştırmayı kapat
  useEffect(() => {
    return () => {
      if (motorAktifRef.current) {
        motorAktifRef.current = false;
        motor?.karsilastir(null);
      }
    };
  }, [motor]);

  if (!acik) {
    return null;
  }

  const konumHesapla = (clientX: number) => {
    const rect = kapsayiciRef.current?.getBoundingClientRect();
    const genislik = rect && rect.width > 0 ? rect.width : window.innerWidth || 1000;
    const sol = rect ? rect.left : 0;
    return perdeSinirla((clientX - sol) / genislik);
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    surukleniyorRef.current = true;
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Dokunma/test ortamında capture desteklenmeyebilir
    }
    if (Number.isFinite(e.clientX)) {
      setPerde(konumHesapla(e.clientX));
    }
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!surukleniyorRef.current) return;
    if (Number.isFinite(e.clientX)) {
      setPerde(konumHesapla(e.clientX));
    }
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!surukleniyorRef.current) return;
    surukleniyorRef.current = false;
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture?.(e.pointerId);
      }
    } catch {
      // Yoksay
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const adim = e.shiftKey ? 0.1 : 0.02;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setPerde((onceki) => perdeSinirla(onceki - adim));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setPerde((onceki) => perdeSinirla(onceki + adim));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setPerde(PERDE_MIN);
    } else if (e.key === 'End') {
      e.preventDefault();
      setPerde(PERDE_MAX);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onKapat();
    }
  };

  const yuzde = Math.round(perde * 100);
  const solEtiket = yilBicimle(solYil);
  const sagEtiket = yilBicimle(sagYil);

  return (
    <div
      ref={kapsayiciRef}
      className="atlas-karsilastir"
      style={{ '--atlas-bolme': `${perde * 100}%` } as React.CSSProperties}
    >
      <div className="atlas-karsilastir-yil-grup atlas-karsilastir-sol">
        <button
          type="button"
          className="atlas-karsilastir-yil-dugme"
          aria-label={`Sol harita yılı: ${solEtiket}`}
          aria-expanded={acikSecici === 'sol'}
          onClick={() => setAcikSecici((s) => (s === 'sol' ? null : 'sol'))}
        >
          <span>{solEtiket}</span>
          <svg
            aria-hidden="true"
            width={16}
            height={16}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d={EK_SIMGE_YOLLARI.asagi} />
          </svg>
        </button>

        {acikSecici === 'sol' ? (
          <YilSeciciFormu
            key={`sol-${solYil}`}
            baslik="Sol harita yılı"
            mevcutYil={solYil}
            onSec={setSolYil}
            onKapat={() => setAcikSecici(null)}
          />
        ) : null}
      </div>

      <div className="atlas-karsilastir-yil-grup atlas-karsilastir-sag">
        <button
          type="button"
          className="atlas-karsilastir-yil-dugme"
          aria-label={`Sağ harita yılı: ${sagEtiket}`}
          aria-expanded={acikSecici === 'sag'}
          onClick={() => setAcikSecici((s) => (s === 'sag' ? null : 'sag'))}
        >
          <span>{sagEtiket}</span>
          <svg
            aria-hidden="true"
            width={16}
            height={16}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d={EK_SIMGE_YOLLARI.asagi} />
          </svg>
        </button>

        {acikSecici === 'sag' ? (
          <YilSeciciFormu
            key={`sag-${sagYil}`}
            baslik="Sağ harita yılı"
            mevcutYil={sagYil}
            onSec={setSagYil}
            onKapat={() => setAcikSecici(null)}
          />
        ) : null}
      </div>

      <button
        type="button"
        className="atlas-karsilastir-kapat"
        onClick={onKapat}
        aria-label="Karşılaştırmayı kapat"
      >
        <svg
          aria-hidden="true"
          width={18}
          height={18}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d={ATLAS_SIMGE_YOLLARI.kapat} />
        </svg>
      </button>

      <div
        className="atlas-karsilastir-perde"
        role="slider"
        tabIndex={0}
        aria-label="Karşılaştırma perdesi"
        aria-valuemin={Math.round(PERDE_MIN * 100)}
        aria-valuemax={Math.round(PERDE_MAX * 100)}
        aria-valuenow={yuzde}
        aria-valuetext={`${solEtiket} ve ${sagEtiket}, yüzde ${yuzde}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
      >
        <span className="atlas-karsilastir-tutamac" aria-hidden="true">
          <svg
            width={22}
            height={22}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d={EK_SIMGE_YOLLARI.tut} />
          </svg>
        </span>
      </div>
    </div>
  );
}

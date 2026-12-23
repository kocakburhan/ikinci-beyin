import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { atlasApi, type AtlasKaydi, type SinirVerisiDizini } from '../../api/atlas';
import type { AtlasMotoru, Kadraj, Tema } from '../../atlas-motoru/arayuz';
import { Kart } from '../../bilesenler';
import { useTema } from '../../tema/tema';
import './MiniAtlas.css';

export interface MiniAtlasOzellikleri {
  sayfaId: string;
}

const VARSAYILAN_YIL = 1141;
const MIN_ATLAS_YILI = -3399;
const MAX_ATLAS_YILI = 2024;
const VARSAYILAN_KADRAJ: Kadraj = {
  merkez: [38.5, 42.0],
  yakinlik: 4,
};

const BOS_SINIR_DIZINI: SinirVerisiDizini = {
  surum: 'yedek',
  atif: 'Sınırlar: Cliopatria (Seshat), CC BY 4.0',
  siyasi: '',
  etiketler: '',
  zemin: { kabartma: '', kara: '', sehirler: '' },
  glifler: '',
};

function yilSinirla(yil: number): number {
  if (!Number.isFinite(yil)) return VARSAYILAN_YIL;
  return Math.max(MIN_ATLAS_YILI, Math.min(MAX_ATLAS_YILI, Math.round(yil)));
}

function konumuVarMi(kayit: AtlasKaydi): boolean {
  return (
    kayit.koordinat !== null ||
    kayit.konumlar.length > 0 ||
    kayit.guzergah.length > 0
  );
}

function odakYiliBul(kayit: AtlasKaydi): number {
  const ham =
    kayit.tarih?.baslangic ??
    kayit.konumlar[0]?.tarih.baslangic ??
    kayit.guzergah[0]?.tarih.baslangic;
  if (ham === undefined || !Number.isFinite(ham)) return VARSAYILAN_YIL;
  return yilSinirla(Math.floor(ham));
}

function baslangicKadrajiBul(kayit: AtlasKaydi): Kadraj {
  const merkez =
    kayit.koordinat ??
    kayit.konumlar[0]?.koordinat ??
    kayit.guzergah[0]?.koordinat ??
    VARSAYILAN_KADRAJ.merkez;
  return {
    merkez,
    yakinlik: 5,
  };
}

function azaltilmisHareketOku(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function useGuvenliTema(): Tema {
  try {
    return useTema().cozulenTema;
  } catch {
    if (typeof document !== 'undefined' && document.documentElement.dataset.tema === 'koyu') {
      return 'koyu';
    }
    return 'acik';
  }
}

export function MiniAtlas({ sayfaId }: MiniAtlasOzellikleri) {
  const tema = useGuvenliTema();
  const [kayit, setKayit] = useState<AtlasKaydi | null>(null);
  const [gorunur, setGorunur] = useState<boolean>(
    () => typeof IntersectionObserver === 'undefined',
  );

  const kapRef = useRef<HTMLDivElement | null>(null);
  const motorRef = useRef<AtlasMotoru | null>(null);
  const temaRef = useRef<Tema>(tema);
  temaRef.current = tema;

  useEffect(() => {
    const denetleyici = new AbortController();
    setKayit(null);

    atlasApi
      .kayit(sayfaId, denetleyici.signal)
      .then((bulunan) => {
        if (denetleyici.signal.aborted) return;
        setKayit(konumuVarMi(bulunan) ? bulunan : null);
      })
      .catch(() => {
        if (!denetleyici.signal.aborted) setKayit(null);
      });

    return () => denetleyici.abort();
  }, [sayfaId]);

  useEffect(() => {
    if (!kayit || gorunur) return;
    const kap = kapRef.current;
    if (!kap || typeof IntersectionObserver === 'undefined') {
      setGorunur(true);
      return;
    }

    const gozlemci = new IntersectionObserver((girdiler) => {
      if (girdiler.some((g) => g.isIntersecting)) {
        setGorunur(true);
        gozlemci.disconnect();
      }
    });
    gozlemci.observe(kap);

    return () => gozlemci.disconnect();
  }, [kayit, gorunur]);

  useEffect(() => {
    if (!kayit || !gorunur || !kapRef.current) return;

    const denetleyici = new AbortController();
    let motor: AtlasMotoru | null = null;

    Promise.all([
      atlasApi.sinirDizini(denetleyici.signal).catch(() => BOS_SINIR_DIZINI),
      import('../../atlas-motoru'),
    ])
      .then(([dizin, { atlasMotoruOlustur }]) => {
        if (denetleyici.signal.aborted || !kapRef.current) return;

        motor = atlasMotoruOlustur({
          kap: kapRef.current,
          dizin,
          tema: temaRef.current,
          kip: 'onizleme',
          azaltilmisHareket: azaltilmisHareketOku(),
          baslangic: {
            yil: odakYiliBul(kayit),
            kadraj: baslangicKadrajiBul(kayit),
          },
        });
        motorRef.current = motor;
        motor.kayitlariAyarla([kayit]);
        motor.secimAyarla({ kayit: kayit.id, vurgulananDonem: null });
        motor.kaydaOdaklan(kayit.id);
      })
      .catch(() => {
        // Motor yüklenemezse önizleme boş kalır.
      });

    return () => {
      denetleyici.abort();
      motor?.yokEt();
      motorRef.current = null;
    };
  }, [kayit, gorunur]);

  useEffect(() => {
    motorRef.current?.temaAyarla(tema);
  }, [tema]);

  if (!kayit) return null;

  return (
    <Kart className="flex flex-col gap-2.5 p-3">
      <div
        ref={kapRef}
        className="mini-atlas-harita"
        aria-label={`${kayit.baslik} harita önizlemesi`}
      />
      <Link
        to={`/atlas?odak=${encodeURIComponent(kayit.id)}`}
        className="inline-flex min-h-[44px] items-center justify-center rounded-[12px] border border-cizgi bg-yuzey px-3.5 text-[13.5px] font-bold text-baglanti transition-colors hover:border-baglanti"
      >
        Atlasta aç
      </Link>
    </Kart>
  );
}

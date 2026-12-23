import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type WheelEvent,
} from 'react';
import type { AtlasKaydi } from '../../api/atlas';
import type { KatmanGorunurlugu } from '../../atlas-motoru/arayuz';
import {
  bloklariYerlestir,
  kayitOdakYili,
  kayitYilAraligi,
  MAX_ATLAS_YILI,
  MIN_ATLAS_YILI,
  OLCEK_SECENEKLERI,
  olcekAdimi,
  SERIT_BASLIKLARI,
  SERIT_TURLERI,
  sinirla,
  yilAraligiEtiketi,
  yilEtiketi,
  yilSinirla,
  yuzYilGrubu,
  type SeritTuru,
  type ZamanOlcegi,
} from './yardimcilar';
import './ZamanSeridi.css';

export interface ZamanSeridiProps {
  yil: number;
  olcek: ZamanOlcegi;
  kayitlar: readonly AtlasKaydi[];
  seciliKayitId: string | null;
  vurgulananDonemId: string | null;
  katmanlar: KatmanGorunurlugu;
  azaltilmisHareket?: boolean;
  onYilDegisti: (yeniYil: number, secenek?: { animasyon?: boolean }) => void;
  onOlcekDegisti: (yeniOlcek: ZamanOlcegi) => void;
  onKayitSec: (kayit: AtlasKaydi) => void;
  onDonemSec?: (donemId: string | null) => void;
  onTurDegistir: (tur: SeritTuru) => void;
  onYilSecAc?: () => void;
}

const VARSAYILAN_GENISLIK = 960;
const HIZLAR = [1, 2, 4] as const;

function pikselBirimHesapla(olcek: ZamanOlcegi, genislik: number): number {
  const guvenliGenislik = Math.max(320, genislik);
  switch (olcek) {
    case 'yuzyil':
      return Math.max(0.85, guvenliGenislik / 900);
    case 'onyil':
      return Math.max(guvenliGenislik / 110, 9.7);
    case 'yil':
      return Math.max(guvenliGenislik / 25, 48);
  }
}

function tahminiMetinGenisligi(metin: string, dar: boolean): number {
  const karakterPx = dar ? 6.8 : 7.6;
  return Math.min(dar ? 142 : 220, metin.length * karakterPx + (dar ? 22 : 28));
}

function turIkonu(tur: SeritTuru) {
  switch (tur) {
    case 'olay':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M5 4v16M5 5h12l-2.5 4.5L17 14H5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'kisi':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="12" cy="8" r="4" />
          <path d="M5 20a7 7 0 0 1 14 0" strokeLinecap="round" />
        </svg>
      );
    case 'kurum':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M3 10h18M5 10v9M10 10v9M14 10v9M19 10v9M3 19h18M12 4l9 6H3l9-6z" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
  }
}

export function ZamanSeridi({
  yil,
  olcek,
  kayitlar,
  seciliKayitId,
  vurgulananDonemId,
  katmanlar,
  azaltilmisHareket = false,
  onYilDegisti,
  onOlcekDegisti,
  onKayitSec,
  onDonemSec,
  onTurDegistir,
  onYilSecAc,
}: ZamanSeridiProps) {
  const cetvelRef = useRef<HTMLDivElement | null>(null);
  const [genislik, setGenislik] = useState(VARSAYILAN_GENISLIK);
  const ilkSeritRef = useRef<HTMLDivElement>(null);
  const [solBosluk, setSolBosluk] = useState(139);
  const [satirSayisi, setSatirSayisi] = useState(1);
  const [oynuyor, setOynuyor] = useState(false);
  const [hizIndeks, setHizIndeks] = useState(0);

  const suruklemeRef = useRef<{
    basili: boolean;
    surukleniyor: boolean;
    baslangicX: number;
    baslangicYil: number;
  }>({
    basili: false,
    surukleniyor: false,
    baslangicX: 0,
    baslangicYil: yil,
  });
  const sonTekerlekRef = useRef(0);

  const hiz = HIZLAR[hizIndeks];
  const dar = genislik < 740;
  const birim = pikselBirimHesapla(olcek, genislik);
  const merkez = genislik / 2;

  useEffect(() => {
    const el = cetvelRef.current;
    if (!el) return;
    const serit = ilkSeritRef.current;
    const baslik = serit?.querySelector<HTMLButtonElement>('.atlas-tur');
    if (!serit || !baslik) return;
    const olc = () => {
      // İki 22 px etiket ve aralarındaki boşluk ancak yeterli yükseklikte sığar.
      setSatirSayisi(serit.clientHeight >= 48 ? 2 : 1);
      if (baslik.offsetWidth > 0) setSolBosluk(baslik.offsetWidth + 4);
      const genislik = serit.getBoundingClientRect().width;
      if (genislik > 0) setGenislik(genislik);
    };
    olc();
    if (typeof ResizeObserver === 'undefined') return;
    const gozlemci = new ResizeObserver(olc);
    gozlemci.observe(el);
    gozlemci.observe(serit);
    gozlemci.observe(baslik);
    return () => gozlemci.disconnect();
  }, []);

  // Görünür kayıtların odak yılları (önceki/sonraki kayıt ve oynatma için)
  const odakYillari = useMemo(() => {
    const kume = new Set<number>();
    for (const k of kayitlar) {
      if (k.tip === 'olay' && !katmanlar.olay) continue;
      if (k.tip === 'kisi' && !katmanlar.kisi) continue;
      if (k.tip === 'kurum' && !katmanlar.kurum) continue;
      if (k.tip === 'yer') continue;
      const odak = kayitOdakYili(k);
      if (odak !== null) kume.add(odak);
    }
    return [...kume].sort((a, b) => a - b);
  }, [kayitlar, katmanlar.olay, katmanlar.kisi, katmanlar.kurum]);

  // Oynatma zamanlayıcısı
  useEffect(() => {
    if (!oynuyor) return;
    const zamanlayici = window.setInterval(() => {
      if (yil >= MAX_ATLAS_YILI) {
        setOynuyor(false);
        return;
      }
      const adim = olcekAdimi(olcek);
      const hedef = yil + adim;
      const aradaKayit = odakYillari.find((n) => n > yil && n <= hedef);
      onYilDegisti(yilSinirla(aradaKayit ?? hedef), { animasyon: !azaltilmisHareket });
    }, 1800 / hiz);
    return () => window.clearInterval(zamanlayici);
  }, [oynuyor, yil, olcek, hiz, odakYillari, onYilDegisti, azaltilmisHareket]);

  const yilKonumu = useCallback(
    (hedefYil: number) => Math.round(merkez + (hedefYil - yil) * birim),
    [merkez, yil, birim],
  );

  const kaydaAdimla = useCallback(
    (yon: -1 | 1) => {
      setOynuyor(false);
      if (odakYillari.length === 0) {
        onYilDegisti(yilSinirla(yil + yon * olcekAdimi(olcek)), { animasyon: !azaltilmisHareket });
        return;
      }
      let sonraki: number | undefined;
      if (yon > 0) {
        sonraki = odakYillari.find((n) => n > yil) ?? odakYillari[0];
      } else {
        for (let i = odakYillari.length - 1; i >= 0; i -= 1) {
          if (odakYillari[i] < yil) {
            sonraki = odakYillari[i];
            break;
          }
        }
        if (sonraki === undefined) sonraki = odakYillari[odakYillari.length - 1];
      }
      if (sonraki !== undefined) {
        onYilDegisti(sonraki, { animasyon: !azaltilmisHareket });
      }
    },
    [odakYillari, yil, olcek, onYilDegisti, azaltilmisHareket],
  );

  // Görünür eksen işaretleri
  const eksenIsaretleri = useMemo(() => {
    const adim = olcekAdimi(olcek);
    const kucukAdim = olcek === 'yil' ? 1 : adim / 10;
    const anaAralik = olcek === 'yil' ? (dar ? 2 : 5) : adim;

    const gorunurSolYil = Math.max(
      MIN_ATLAS_YILI,
      Math.floor(yil + (solBosluk - 20 - merkez) / birim),
    );
    const gorunurSagYil = Math.min(
      MAX_ATLAS_YILI,
      Math.ceil(yil + (genislik - merkez + 20) / birim),
    );

    const ilk = Math.ceil(gorunurSolYil / kucukAdim) * kucukAdim;
    const sonuc: Array<{ yil: number; x: number; ana: boolean; etiket: string }> = [];

    for (let y = ilk; y <= gorunurSagYil; y += kucukAdim) {
      const x = Math.round(merkez + (y - yil) * birim);
      if (x < solBosluk - 14 || x > genislik - 12) continue;
      const ana = ((y % anaAralik) + anaAralik) % anaAralik === 0 || (olcek === 'yil' && dar);
      const etiketGoster = ana && (olcek === 'yuzyil' || Math.abs(x - merkez) > 28);
      sonuc.push({
        yil: y,
        x,
        ana,
        etiket: etiketGoster ? yilEtiketi(y) : '',
      });
    }
    return sonuc;
  }, [olcek, dar, yil, solBosluk, merkez, birim, genislik]);

  // Yüzyıl yoğunluk çubukları için görünür yüzyıl başlangıçları
  const gorunurYuzyillar = useMemo(() => {
    if (olcek !== 'yuzyil') return [];
    const gorunurSolYil = Math.max(
      MIN_ATLAS_YILI,
      Math.floor(yil + (solBosluk - merkez) / birim) - 100,
    );
    const gorunurSagYil = Math.min(
      MAX_ATLAS_YILI,
      Math.ceil(yil + (genislik - merkez) / birim) + 100,
    );
    const ilk = Math.floor(gorunurSolYil / 100) * 100;
    const liste: number[] = [];
    for (let y = ilk; y <= gorunurSagYil; y += 100) {
      liste.push(y);
    }
    return liste;
  }, [olcek, yil, solBosluk, merkez, birim, genislik]);

  // Dönem şerit bantları (K3)
  const donemBantlari = useMemo(() => {
    return kayitlar
      .filter((k) => k.tip === 'donem')
      .map((k) => {
        const aralik = kayitYilAraligi(k);
        if (!aralik) return null;
        const x1 = yilKonumu(aralik.baslangic);
        const x2 = yilKonumu(aralik.bitis + 1);
        if (x2 < solBosluk || x1 > genislik) return null;
        const sol = Math.max(solBosluk + 4, x1);
        const sag = Math.min(genislik - 4, x2);
        return {
          kayit: k,
          sol,
          genislik: Math.max(44, sag - sol),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [kayitlar, yilKonumu, solBosluk, genislik]);

  // Pointer etkileşimi (sürükleme + dokunma)
  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (!Number.isFinite(e.clientX)) return;
    if ((e.target as HTMLElement).closest('.atlas-tur')) return;
    setOynuyor(false);
    suruklemeRef.current = {
      basili: true,
      surukleniyor: false,
      baslangicX: e.clientX,
      baslangicYil: yil,
    };
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const s = suruklemeRef.current;
    if (!s.basili || !Number.isFinite(e.clientX)) return;
    const fark = s.baslangicX - e.clientX;
    if (!s.surukleniyor && Math.abs(fark) < 5) return;
    if (!s.surukleniyor) {
      s.surukleniyor = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Test ortamlarında setPointerCapture desteklenmeyebilir.
      }
    }
    const yeniYil = yilSinirla(s.baslangicYil + fark / birim);
    if (yeniYil !== yil) {
      onYilDegisti(yeniYil, { animasyon: false });
    }
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const s = suruklemeRef.current;
    if (s.basili && !s.surukleniyor && !(e.target as HTMLElement).closest('button')) {
      const rect = e.currentTarget.getBoundingClientRect();
      const goreliX = e.clientX - rect.left;
      const tiklananYil = yilSinirla(yil + (goreliX - merkez) / birim);
      if (tiklananYil !== yil) {
        onYilDegisti(tiklananYil, { animasyon: !azaltilmisHareket });
      }
    }
    suruklemeRef.current.basili = false;
    suruklemeRef.current.surukleniyor = false;
  };

  const handlePointerCancel = () => {
    suruklemeRef.current.basili = false;
    suruklemeRef.current.surukleniyor = false;
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      setOynuyor(false);
      const yon = e.key === 'ArrowLeft' ? -1 : 1;
      onYilDegisti(yilSinirla(yil + yon * olcekAdimi(olcek)), {
        animasyon: !azaltilmisHareket,
      });
    } else if (e.key === 'Home') {
      e.preventDefault();
      setOynuyor(false);
      onYilDegisti(odakYillari[0] ?? MIN_ATLAS_YILI, { animasyon: !azaltilmisHareket });
    } else if (e.key === 'End') {
      e.preventDefault();
      setOynuyor(false);
      onYilDegisti(odakYillari[odakYillari.length - 1] ?? MAX_ATLAS_YILI, {
        animasyon: !azaltilmisHareket,
      });
    }
  };

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    const simdi = Date.now();
    if (simdi - sonTekerlekRef.current < 100) return;
    sonTekerlekRef.current = simdi;
    setOynuyor(false);

    if (e.ctrlKey) {
      const sira = OLCEK_SECENEKLERI.findIndex((o) => o.deger === olcek);
      const yeniSira = sinirla(sira - Math.sign(e.deltaY), 0, OLCEK_SECENEKLERI.length - 1);
      onOlcekDegisti(OLCEK_SECENEKLERI[yeniSira].deger);
      return;
    }

    const yon = Math.sign(e.deltaX || e.deltaY);
    if (yon !== 0) {
      onYilDegisti(yilSinirla(yil + yon * olcekAdimi(olcek)), {
        animasyon: !azaltilmisHareket,
      });
    }
  };

  return (
    <section className="atlas-zaman" aria-label="Zaman şeridi">
      <div className="atlas-oynatici">
        <div className="atlas-oynat">
          <button
            type="button"
            className="atlas-dugme"
            aria-label="Önceki kayıt"
            onClick={() => kaydaAdimla(-1)}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M6 6h2v12H6zm3.5 6 8.5 6V6z" />
            </svg>
          </button>
          <button
            type="button"
            className="atlas-dugme atlas-baslat"
            aria-label={oynuyor ? 'Durdur' : 'Zamanı oynat'}
            aria-pressed={oynuyor}
            onClick={() => setOynuyor((onceki) => !onceki)}
          >
            {oynuyor ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M7 5h4v14H7zm6 0h4v14h-4z" />
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M8 5v14l11-7z" />
              </svg>
            )}
          </button>
          <button
            type="button"
            className="atlas-dugme"
            aria-label="Sonraki kayıt"
            onClick={() => kaydaAdimla(1)}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z" />
            </svg>
          </button>
          <button
            type="button"
            className="atlas-dugme atlas-hiz"
            aria-label="Oynatma hızı"
            onClick={() => setHizIndeks((i) => (i + 1) % HIZLAR.length)}
          >
            {hiz}×
          </button>
        </div>

        <div className="atlas-tarih">
          <button
            type="button"
            className="atlas-dugme"
            aria-label="Bir yıl geri"
            onClick={() => {
              setOynuyor(false);
              onYilDegisti(yilSinirla(yil - 1), { animasyon: !azaltilmisHareket });
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <path d="m15 6-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            className="atlas-dugme atlas-yil-gosterge"
            aria-label={`Seçili yıl ${yilEtiketi(yil)}, yıla git`}
            data-testid="atlas-secili-yil"
            onClick={onYilSecAc}
          >
            <span>{yilEtiketi(yil)}</span>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            className="atlas-dugme"
            aria-label="Bir yıl ileri"
            onClick={() => {
              setOynuyor(false);
              onYilDegisti(yilSinirla(yil + 1), { animasyon: !azaltilmisHareket });
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <path d="m9 6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>

        <div className="atlas-kademeler" role="group" aria-label="Zaman ölçeği">
          {OLCEK_SECENEKLERI.map((secenek) => (
            <button
              key={secenek.deger}
              type="button"
              className={`atlas-dugme ${olcek === secenek.deger ? 'etkin' : ''}`}
              aria-pressed={olcek === secenek.deger}
              onClick={() => onOlcekDegisti(secenek.deger)}
            >
              {secenek.etiket}
            </button>
          ))}
        </div>
      </div>

      <div
        ref={cetvelRef}
        className={`atlas-cetvel ${olcek === 'yuzyil' ? 'genis' : ''}`}
        role="slider"
        tabIndex={0}
        aria-label="Zaman cetveli"
        aria-valuemin={MIN_ATLAS_YILI}
        aria-valuemax={MAX_ATLAS_YILI}
        aria-valuenow={yil}
        aria-valuetext={yilEtiketi(yil)}
        data-testid="atlas-cetvel"
        style={{ ['--atlas-imlec' as string]: `${merkez}px` }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onKeyDown={handleKeyDown}
        onWheel={handleWheel}
      >
        <div className="atlas-yillar">
          {eksenIsaretleri.map((isaret) => (
            <span
              key={isaret.yil}
              className={`atlas-tik ${isaret.ana ? 'ana' : ''}`}
              style={{ left: `${isaret.x}px` }}
            >
              {isaret.etiket}
            </span>
          ))}
          {donemBantlari.map(({ kayit, sol, genislik: bantGen }) => {
            const aktifDonem = vurgulananDonemId === kayit.id;
            return (
              <button
                key={kayit.id}
                type="button"
                className={`atlas-donem-bant ${aktifDonem ? 'etkin' : ''}`}
                style={{ left: `${sol}px`, width: `${bantGen}px` }}
                aria-pressed={aktifDonem}
                onClick={() => onDonemSec?.(aktifDonem ? null : kayit.id)}
              >
                <span>{kayit.baslik}</span>
              </button>
            );
          })}
        </div>

        {SERIT_TURLERI.map((tur) => {
          const gorunur = katmanlar[tur];

          let bloklar: ReturnType<typeof bloklariYerlestir> = [];
          if (olcek !== 'yuzyil') {
            const adaylar: Array<{ x: number; genislik: number; kayit: AtlasKaydi }> = [];
            for (const kayit of kayitlar) {
              if (kayit.tip !== tur) continue;
              const aralik = kayitYilAraligi(kayit);
              if (!aralik) continue;
              const basX = yilKonumu(aralik.baslangic);
              const sonX = yilKonumu(aralik.bitis);
              if (sonX < solBosluk || basX > genislik - 5) continue;
              const x = Math.max(solBosluk + 5, basX);
              const uzunluk = sonX - x;
              const ihtiyac = tahminiMetinGenisligi(kayit.baslik, dar);
              adaylar.push({
                x,
                genislik: Math.max(ihtiyac, uzunluk),
                kayit,
              });
            }
            bloklar = bloklariYerlestir(adaylar, satirSayisi);
          }

          return (
            <div
              key={tur}
              ref={tur === SERIT_TURLERI[0] ? ilkSeritRef : undefined}
              className={`atlas-serit ${tur} ${gorunur ? '' : 'pasif'}`}
            >
              <button
                type="button"
                className="atlas-dugme atlas-tur"
                aria-pressed={gorunur}
                aria-label={`${SERIT_BASLIKLARI[tur]} ${gorunur ? 'gizle' : 'göster'}`}
                onClick={() => onTurDegistir(tur)}
              >
                {turIkonu(tur)}
                <span>{SERIT_BASLIKLARI[tur]}</span>
              </button>

              {olcek === 'yuzyil'
                ? gorunurYuzyillar.map((yuzyilBas) => {
                    const grup = yuzYilGrubu(tur, kayitlar, yuzyilBas);
                    if (grup.length === 0) return null;
                    const x = yilKonumu(yuzyilBas);
                    const kutuGenislik = Math.max(20, 100 * birim - 6);
                    const sol = Math.max(solBosluk, x + 3);
                    const sag = Math.min(genislik, x + 3 + kutuGenislik);
                    if (sag - sol < 24) return null;
                    const yukseklik = Math.min(100, 14 + Math.sqrt(grup.length) * 28);
                    const simdiki = yuzyilBas <= yil && yil < yuzyilBas + 100;
                    const aralikMetin = yilAraligiEtiketi(yuzyilBas, yuzyilBas + 99);
                    return (
                      <button
                        key={yuzyilBas}
                        type="button"
                        className={`atlas-dugme atlas-yogunluk ${simdiki ? 'simdiki' : ''}`}
                        style={{
                          left: `${sol}px`,
                          width: `${sag - sol}px`,
                          ['--atlas-yukseklik' as string]: `${yukseklik}%`,
                        }}
                        aria-label={`${aralikMetin} · ${grup.length} kayıt`}
                        onClick={() => {
                          const ilk = grup[0];
                          const odak = kayitOdakYili(ilk);
                          if (odak !== null) {
                            onYilDegisti(odak, { animasyon: !azaltilmisHareket });
                          }
                          onKayitSec(ilk);
                        }}
                      >
                        <span>{grup.length} kayıt</span>
                      </button>
                    );
                  })
                : bloklar.map((blok, idx) => {
                    const anaKayit =
                      blok.kayitlar.find((k) => k.id === seciliKayitId) ?? blok.kayitlar[0];
                    const secili = anaKayit.id === seciliKayitId;
                    const cok = blok.kayitlar.length > 1;
                    const aralik = kayitYilAraligi(anaKayit);
                    const basX = aralik ? yilKonumu(aralik.baslangic) : blok.x;
                    const sonX = aralik ? yilKonumu(aralik.bitis) : blok.x;
                    const uzun =
                      aralik !== null && sonX - blok.x > 95 && aralik.bitis - aralik.baslangic > 5;
                    const gen = Math.min(blok.genislik, genislik - blok.x);
                    if (gen < 24) return null;
                    const grupGorunum = cok && (gen < 130 || (olcek === 'onyil' && !uzun)) && !secili;
                    const ad = grupGorunum ? `${blok.kayitlar.length} kayıt` : anaKayit.baslik;
                    const tarihKisa =
                      uzun && !grupGorunum && gen > 260 && aralik
                        ? yilAraligiEtiketi(aralik.baslangic, aralik.bitis)
                        : null;

                    return (
                      <button
                        key={`${anaKayit.id}-${idx}`}
                        type="button"
                        className={`atlas-dugme atlas-zkayit ${secili ? 'secili' : ''} ${uzun ? 'sure' : ''} ${basX < solBosluk ? 'gecmis' : ''}`}
                        style={{
                          left: `${blok.x}px`,
                          width: `${gen}px`,
                          top: `${((blok.satir + 0.5) * 100) / satirSayisi}%`,
                        }}
                        aria-pressed={secili}
                        aria-label={blok.kayitlar
                          .map((g) => `${g.baslik}${g.tarih ? ' ' + g.tarih.gosterim : ''}`)
                          .join(', ')}
                        onClick={() => onKayitSec(anaKayit)}
                      >
                        <i aria-hidden="true" />
                        <span>{ad}</span>
                        {tarihKisa ? <small>{tarihKisa}</small> : null}
                        {cok && !grupGorunum ? <b>+{blok.kayitlar.length - 1}</b> : null}
                      </button>
                    );
                  })}
            </div>
          );
        })}

        <div className="atlas-ibre" aria-hidden="true" />
      </div>
    </section>
  );
}

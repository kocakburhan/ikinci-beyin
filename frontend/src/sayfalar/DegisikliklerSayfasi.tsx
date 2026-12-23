import { useCallback, useEffect, useState } from 'react';
import { ApiHatasi, type DegisiklikDurumu } from '../api';
import { Dugme, Kart, Maskot, useGeciciMaskot, type MaskotHali } from '../bilesenler';
import { degisiklikListesiniGetir } from './degisiklikler/api';
import { KaynakTartismasiBolumu } from './degisiklikler/KaynakTartismasiBolumu';
import { OnayDegisiklikKarti } from './degisiklikler/OnayDegisiklikKarti';
import type { DegisiklikListeOgesi } from './degisiklikler/tipler';

const SEKMELER: ReadonlyArray<{
  durum: DegisiklikDurumu;
  etiket: string;
  bosMesaj: string;
}> = [
  {
    durum: 'bekliyor',
    etiket: 'Bekleyenler',
    bosMesaj: 'Onay bekleyen değişiklik yok.',
  },
  {
    durum: 'onaylandi',
    etiket: 'Onaylananlar',
    bosMesaj: 'Henüz onaylanan değişiklik yok.',
  },
  {
    durum: 'geri_alindi',
    etiket: 'Geri alınanlar',
    bosMesaj: 'Henüz geri alınan değişiklik yok.',
  },
];

export default function DegisikliklerSayfasi() {
  const [sekme, setSekme] = useState<DegisiklikDurumu>('bekliyor');
  const [degisiklikler, setDegisiklikler] = useState<DegisiklikListeOgesi[]>([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState<string | null>(null);
  const [yenileSayaci, setYenileSayaci] = useState(0);

  const yukle = useCallback(async (durum: DegisiklikDurumu, signal?: AbortSignal) => {
    setYukleniyor(true);
    setHata(null);
    try {
      const yanit = await degisiklikListesiniGetir(durum, signal);
      if (!signal?.aborted) {
        setDegisiklikler(yanit.degisiklikler);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (!signal?.aborted) {
        setHata(err instanceof ApiHatasi ? err.mesaj : 'Değişiklikler yüklenemedi.');
      }
    } finally {
      if (!signal?.aborted) {
        setYukleniyor(false);
      }
    }
  }, []);

  useEffect(() => {
    const denetleyici = new AbortController();
    void yukle(sekme, denetleyici.signal);
    return () => denetleyici.abort();
  }, [sekme, yenileSayaci, yukle]);

  const temelMaskotHali: MaskotHali = hata
    ? 'sasirmis'
    : !yukleniyor && sekme === 'bekliyor' && degisiklikler.length === 0
      ? 'mutlu'
      : 'standart';
  const [baslikMaskotHali, maskotGoster] = useGeciciMaskot(temelMaskotHali);

  const kartDurumuDegisti = useCallback(
    (kimlik: string, yeniDurum: DegisiklikDurumu) => {
      if (yeniDurum === 'onaylandi') {
        maskotGoster('alkis', 2600);
      } else if (yeniDurum === 'geri_alindi') {
        maskotGoster('standart', 2600);
      }
      setDegisiklikler((onceki) => {
        if (yeniDurum !== sekme) {
          return onceki.filter((k) => k.commit !== kimlik);
        }
        return onceki.map((k) => (k.commit === kimlik ? { ...k, durum: yeniDurum } : k));
      });
    },
    [sekme, maskotGoster],
  );

  const etkinSekme = SEKMELER.find((s) => s.durum === sekme) ?? SEKMELER[0];

  const altBaslik = yukleniyor
    ? 'Yükleniyor…'
    : `${degisiklikler.length} değişiklik kartı`;

  return (
    <section
      aria-labelledby="degisiklikler-sayfa-baslik"
      className="mx-auto flex w-full max-w-4xl min-w-0 flex-col gap-5"
    >
      <header className="flex items-center gap-3">
        <Maskot hal={baslikMaskotHali} boyut={48} dekoratif />
        <div className="flex flex-col gap-1">
          <h1
            id="degisiklikler-sayfa-baslik"
            className="m-0 text-[26px] font-extrabold tracking-[-0.01em] text-metin md:text-[28px]"
          >
            Onay bekleyen değişiklikler
          </h1>
          <p className="m-0 text-[14px] text-ikincil">{altBaslik}</p>
        </div>
      </header>

      <KaynakTartismasiBolumu />

      <div
        role="tablist"
        aria-label="Değişiklik durumu"
        className="flex flex-wrap gap-2"
      >
        {SEKMELER.map((secenek) => {
          const secili = sekme === secenek.durum;
          return (
            <button
              key={secenek.durum}
              type="button"
              role="tab"
              aria-selected={secili}
              onClick={() => setSekme(secenek.durum)}
              className={`min-h-[44px] cursor-pointer rounded-full px-4 text-[14px] font-semibold transition-colors ${
                secili
                  ? 'bg-bordo text-bordo-uzeri'
                  : 'border border-cizgi bg-yuzey text-ikincil hover:text-metin'
              }`}
            >
              {secenek.etiket}
            </button>
          );
        })}
      </div>

      {yukleniyor ? (
        <Kart role="status" aria-live="polite" className="py-10 text-center text-[15px] text-ikincil">
          Değişiklikler yükleniyor…
        </Kart>
      ) : hata ? (
        <Kart className="flex flex-col items-center gap-3 py-8 text-center">
          <Maskot hal="sasirmis" boyut={96} dekoratif />
          <p role="alert" className="m-0 text-[15px] font-medium text-hata">
            {hata}
          </p>
          <Dugme
            type="button"
            tur="sade"
            onClick={() => setYenileSayaci((s) => s + 1)}
          >
            Tekrar dene
          </Dugme>
        </Kart>
      ) : degisiklikler.length === 0 ? (
        <Kart className="flex flex-col items-center gap-3 py-8 text-center">
          <Maskot hal={sekme === 'bekliyor' ? 'mutlu' : 'uyuyor'} boyut={104} dekoratif />
          <p className="m-0 text-[15px] text-ikincil">{etkinSekme.bosMesaj}</p>
        </Kart>
      ) : (
        <div className="flex flex-col gap-3.5" aria-label="Değişiklik listesi">
          {degisiklikler.map((kart) => (
            <OnayDegisiklikKarti
              key={kart.commit}
              kart={kart}
              onDurumDegisti={kartDurumuDegisti}
            />
          ))}
        </div>
      )}
    </section>
  );
}

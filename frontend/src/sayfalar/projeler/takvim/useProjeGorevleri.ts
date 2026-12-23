import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ApiHatasi,
  CALISMA_OLAYI,
  gorevGuncelle,
  projeleriGetir,
  takvimiGetir,
  type TakvimGorevi,
} from '../../../api';
import { bugun as bugunAl, haftaGunleri } from '../../takvim/tarih';
import { gorevTarihi } from './yardimcilar';

/** Bir projede (ya da projeyi verilmezse arşivli olmayan bütün projelerde) görev değişti. */
export const PROJE_GOREVLERI_OLAYI = 'beyin:proje-gorevleri-degisti';
export function projeGorevleriDegistiBildir(): void {
  window.dispatchEvent(new Event(PROJE_GOREVLERI_OLAYI));
}

export interface HaftalikSayim {
  /** YYYY-MM-DD, yerel hafta (Pazartesi–Pazar). */
  gun: string;
  /** O gün açık görev sayısı. */
  sayi: number;
}

export interface ProjeGorevleriDurumu {
  /** Açık görevler tarihe göre (tarihsiz sonda); bu hafta tamamlananlar da "Bitti" olarak listede kalır. */
  gorevler: TakvimGorevi[];
  haftalik: HaftalikSayim[];
  /** Açık görev sayısı. */
  acikSayisi: number;
  yukleniyor: boolean;
  hata: string | null;
  tamamla: (id: string) => Promise<void>;
  yenidenAc: (id: string) => Promise<void>;
  yenile: () => Promise<void>;
}

function hataMetni(err: unknown, varsayilan: string): string {
  if (err instanceof ApiHatasi) return err.mesaj;
  if (err instanceof Error && err.message) return err.message;
  return varsayilan;
}

function gorevSirasi(a: TakvimGorevi, b: TakvimGorevi): number {
  const gunA = gorevTarihi(a) ?? '9999-99-99';
  const gunB = gorevTarihi(b) ?? '9999-99-99';
  if (gunA !== gunB) return gunA.localeCompare(gunB);
  const saatA = a.saat ?? '24:00';
  const saatB = b.saat ?? '24:00';
  if (saatA !== saatB) return saatA.localeCompare(saatB);
  return a.id.localeCompare(b.id);
}

export function useProjeGorevleri(
  secenek: { projeId?: string; arsivliProjeler?: string[] } = {},
): ProjeGorevleriDurumu {
  const { projeId, arsivliProjeler } = secenek;

  const arsivliAnahtar =
    arsivliProjeler === undefined
      ? null
      : [...new Set(arsivliProjeler)].sort().join('\u0000');

  const [hamGorevler, setHamGorevler] = useState<TakvimGorevi[]>([]);
  const [cekilenArsivli, setCekilenArsivli] = useState<string[]>([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState<string | null>(null);

  const hamRef = useRef(hamGorevler);
  hamRef.current = hamGorevler;
  const istekNoRef = useRef(0);
  const kendiBildiriyorRef = useRef(false);
  const yenileRef = useRef<() => Promise<void>>(async () => {});

  const bugunGun = bugunAl();
  const hafta = useMemo(() => haftaGunleri(bugunGun), [bugunGun]);
  const haftaKume = useMemo(() => new Set(hafta), [hafta]);

  const arsivliKume = useMemo(() => {
    const liste = arsivliProjeler ?? cekilenArsivli;
    return new Set(liste);
  }, [arsivliAnahtar, cekilenArsivli]);

  const yenile = useCallback(async () => {
    const istekNo = ++istekNoRef.current;
    setYukleniyor(true);
    setHata(null);
    try {
      const gunler = haftaGunleri(bugunAl());
      const projelerGerekli = projeId === undefined && arsivliAnahtar === null;
      const [gorevSonucu, projeSonucu] = await Promise.allSettled([
        takvimiGetir(gunler[0], gunler[6]),
        projelerGerekli ? projeleriGetir() : Promise.resolve(null),
      ]);
      if (istekNo !== istekNoRef.current) return;
      if (gorevSonucu.status === 'rejected') {
        throw gorevSonucu.reason;
      }
      setHamGorevler(
        Array.isArray(gorevSonucu.value?.gorevler) ? gorevSonucu.value.gorevler : [],
      );
      if (projeSonucu.status === 'fulfilled' && projeSonucu.value) {
        setCekilenArsivli(
          projeSonucu.value.filter((proje) => proje.arsivli).map((proje) => proje.id),
        );
      }
      setHata(null);
    } catch (err) {
      if (istekNo !== istekNoRef.current) return;
      setHata(hataMetni(err, 'Görevler yüklenemedi.'));
    } finally {
      if (istekNo === istekNoRef.current) {
        setYukleniyor(false);
      }
    }
  }, [projeId, arsivliAnahtar]);

  yenileRef.current = yenile;

  useEffect(() => {
    void yenile();
    return () => {
      istekNoRef.current += 1;
    };
  }, [yenile]);

  useEffect(() => {
    const projeOlayi = () => {
      if (kendiBildiriyorRef.current) return;
      void yenileRef.current();
    };
    const calismaOlayi = () => {
      void yenileRef.current();
    };
    const gorunurlukDegisti = () => {
      if (document.visibilityState === 'visible') {
        void yenileRef.current();
      }
    };
    window.addEventListener(PROJE_GOREVLERI_OLAYI, projeOlayi);
    window.addEventListener(CALISMA_OLAYI, calismaOlayi);
    document.addEventListener('visibilitychange', gorunurlukDegisti);
    return () => {
      window.removeEventListener(PROJE_GOREVLERI_OLAYI, projeOlayi);
      window.removeEventListener(CALISMA_OLAYI, calismaOlayi);
      document.removeEventListener('visibilitychange', gorunurlukDegisti);
    };
  }, []);

  const gorevler = useMemo(() => {
    const haftaBas = hafta[0];
    const haftaSon = hafta[hafta.length - 1];
    return hamGorevler
      .filter((gorev) => {
        if (projeId !== undefined) {
          if (gorev.proje !== projeId) return false;
        } else {
          if (!gorev.proje || arsivliKume.has(gorev.proje)) return false;
        }
        if (gorev.durum === 'acik') return true;
        if (gorev.durum === 'tamam' && gorev.tamamlandi) {
          if (haftaKume.has(gorev.tamamlandi)) return true;
          return gorev.tamamlandi >= haftaBas && gorev.tamamlandi <= haftaSon;
        }
        return false;
      })
      .sort(gorevSirasi);
  }, [arsivliKume, hamGorevler, hafta, haftaKume, projeId]);

  const acikSayisi = useMemo(
    () => gorevler.filter((gorev) => gorev.durum === 'acik').length,
    [gorevler],
  );

  const haftalik = useMemo<HaftalikSayim[]>(() => {
    const sayilar = new Map(hafta.map((gun) => [gun, 0]));
    for (const gorev of gorevler) {
      if (gorev.durum !== 'acik') continue;
      const gun = gorevTarihi(gorev);
      if (gun && sayilar.has(gun)) {
        sayilar.set(gun, (sayilar.get(gun) ?? 0) + 1);
      }
    }
    return hafta.map((gun) => ({ gun, sayi: sayilar.get(gun) ?? 0 }));
  }, [gorevler, hafta]);

  const durumDegistir = useCallback(async (id: string, durum: 'tamam' | 'acik') => {
    const eskiGorev = hamRef.current.find((gorev) => gorev.id === id);
    if (!eskiGorev) return;
    const bugunGun = bugunAl();
    const iyimser: TakvimGorevi = {
      ...eskiGorev,
      durum,
      tamamlandi: durum === 'tamam' ? bugunGun : null,
    };
    setHamGorevler((onceki) =>
      onceki.map((gorev) => (gorev.id === id ? iyimser : gorev)),
    );
    setHata(null);
    try {
      const yanit = await gorevGuncelle(id, { durum });
      setHamGorevler((onceki) =>
        onceki.map((gorev) => {
          if (gorev.id !== id) return gorev;
          const birlesik: TakvimGorevi = { ...gorev, ...(yanit ?? {}) };
          if (birlesik.durum === 'tamam' && !birlesik.tamamlandi) {
            birlesik.tamamlandi = bugunGun;
          }
          if (birlesik.durum === 'acik') {
            birlesik.tamamlandi = null;
          }
          return birlesik;
        }),
      );
      kendiBildiriyorRef.current = true;
      try {
        projeGorevleriDegistiBildir();
      } finally {
        kendiBildiriyorRef.current = false;
      }
    } catch (err) {
      setHamGorevler((onceki) =>
        onceki.map((gorev) => (gorev.id === id ? eskiGorev : gorev)),
      );
      setHata(hataMetni(err, 'Görev güncellenemedi.'));
    }
  }, []);

  const tamamla = useCallback(
    (id: string) => durumDegistir(id, 'tamam'),
    [durumDegistir],
  );
  const yenidenAc = useCallback(
    (id: string) => durumDegistir(id, 'acik'),
    [durumDegistir],
  );

  return {
    gorevler,
    haftalik,
    acikSayisi,
    yukleniyor,
    hata,
    tamamla,
    yenidenAc,
    yenile,
  };
}

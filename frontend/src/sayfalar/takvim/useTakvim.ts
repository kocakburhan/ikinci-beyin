import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ApiHatasi,
  CALISMA_OLAYI,
  calismaBaslat as apiCalismaBaslat,
  calismaDegistiBildir,
  gorevGuncelle as apiGorevGuncelle,
  hedefGuncelle as apiHedefGuncelle,
  onerileriOnayla as apiOnerileriOnayla,
  onerileriReddet as apiOnerileriReddet,
  projeleriGetir,
  takvimAyarlariniGetir,
  takvimBugunuGetir,
  takvimiGetir,
  gorevleriTopluGuncelle,
  planOnerisiAl as apiPlanOnerisiAl,
  type GorevDegisikligi,
  type PlanOnerisi,
  type PlanOnerisiIstegi,
  type PlanOnerisiOgesi,
  type TopluGorevDegisikligi,
  type HedefDegisikligi,
  type OneriOgesi,
  type Proje,
  type TakvimAyarlari,
  type TakvimBugun,
  type TakvimGorevi,
  type TakvimGorunumu,
} from '../../api';
import { ayIzgarasi, bugun as bugunGunAl, gunEkle, gunFarki, haftaBasi } from './tarih';
import type {
  GeriAlinabilirDegisiklik,
  OgeSecimi,
  TasimaHedefi,
  TakvimEylemleri,
  TakvimGorunumAdi,
  YeniOgeVarsayilani,
} from './tipler';

/** Arka uç tek istekte en çok 62 gün kabul eder; güvenli dilim 60 gündür. */
export const AZAMI_ISTEK_GUNU = 60;

export const VARSAYILAN_TAKVIM_AYARLARI: TakvimAyarlari = {
  gunluk_sinir_dk: 360,
  sabah_ozeti: true,
  sabah_saati: '08:30',
  aksam_notu: true,
  aksam_saati: '21:00',
  etkinlik_hatirlat_dk: 30,
  sessiz_baslangic: '23:00',
  sessiz_bitis: '08:00',
  haftalik_davet: true,
  haftalik_davet_saati: '19:00',
  aylik_davet: true,
  sinav_daveti: true,
  calisma_baslangic: '09:00',
  calisma_bitis: '21:00',
};

export interface TarihAraligi {
  baslangic: string;
  bitis: string;
}

/** Görünüme göre çekilecek tarih aralığını hesaplar. */
export function takvimAraligi(
  gorunum: TakvimGorunumAdi,
  tarih: string,
  bugunGun: string = bugunGunAl(),
): TarihAraligi {
  switch (gorunum) {
    case 'hafta': {
      const bas = haftaBasi(tarih);
      return { baslangic: bas, bitis: gunEkle(bas, 6) };
    }
    case 'ay': {
      const gunler = ayIzgarasi(tarih);
      return { baslangic: gunler[0], bitis: gunler[gunler.length - 1] };
    }
    case 'gorevler':
      return { baslangic: gunEkle(bugunGun, -30), bitis: gunEkle(bugunGun, 60) };
    case 'hedefler':
      return { baslangic: gunEkle(bugunGun, -60), bitis: gunEkle(bugunGun, 90) };
    case 'bugun': {
      const bas = haftaBasi(tarih);
      return { baslangic: bas, bitis: gunEkle(bas, 6) };
    }
  }
}

/**
 * Uzun bir aralığı arka uç sınırına (en çok 62 gün) sığacak ardışık parçalara böler.
 */
export function araligiBol(
  baslangic: string,
  bitis: string,
  azamiGun: number = AZAMI_ISTEK_GUNU,
): TarihAraligi[] {
  const sinir = Math.max(1, Math.min(62, azamiGun));
  if (gunFarki(baslangic, bitis) < 0) {
    return [{ baslangic, bitis: baslangic }];
  }
  const parcalar: TarihAraligi[] = [];
  let bas = baslangic;
  while (gunFarki(bas, bitis) >= 0) {
    const kalan = gunFarki(bas, bitis);
    const son = kalan <= sinir - 1 ? bitis : gunEkle(bas, sinir - 1);
    parcalar.push({ baslangic: bas, bitis: son });
    bas = gunEkle(son, 1);
  }
  return parcalar;
}

/** Bölünmüş takvim isteklerinin yanıtlarını tek bir TakvimGorunumu'nda birleştirir. */
export function takvimGorunumleriniBirlestir(parcalar: TakvimGorunumu[]): TakvimGorunumu {
  if (parcalar.length === 1) return parcalar[0];
  const ilk = parcalar[0];
  const son = parcalar[parcalar.length - 1];

  const etkinlikHarita = new Map<string, TakvimGorunumu['etkinlikler'][number]>();
  const gorevHarita = new Map<string, TakvimGorevi>();
  const hedefHarita = new Map<string, TakvimGorunumu['hedefler'][number]>();
  const kendiligindenHarita = new Map<string, TakvimGorunumu['kendiliginden'][number]>();
  const gunHarita = new Map<string, TakvimGorunumu['gunler'][number]>();
  const uyariKumesi = new Set<string>();
  let oneriSayisi = 0;

  for (const p of parcalar) {
    if (p.oneri_sayisi > oneriSayisi) oneriSayisi = p.oneri_sayisi;
    for (const e of p.etkinlikler) {
      etkinlikHarita.set(`${e.id}:${e.tekrar_gunu}`, e);
    }
    for (const g of p.gorevler) {
      gorevHarita.set(g.id, g);
    }
    for (const h of p.hedefler) {
      hedefHarita.set(h.id, h);
    }
    for (const k of p.kendiliginden) {
      kendiligindenHarita.set(`${k.tur}:${k.tarih}:${k.baslik}:${k.adres}`, k);
    }
    for (const gun of p.gunler) {
      gunHarita.set(gun.gun, gun);
    }
    for (const u of p.uyarilar) {
      uyariKumesi.add(u);
    }
  }

  return {
    baslangic: ilk.baslangic,
    bitis: son.bitis,
    bugun: son.bugun,
    etkinlikler: Array.from(etkinlikHarita.values()),
    gorevler: Array.from(gorevHarita.values()),
    hedefler: Array.from(hedefHarita.values()),
    kendiliginden: Array.from(kendiligindenHarita.values()),
    gunler: Array.from(gunHarita.values()).sort((a, b) => a.gun.localeCompare(b.gun)),
    oneri_sayisi: oneriSayisi,
    uyarilar: Array.from(uyariKumesi),
  };
}

function iptalHatasiMi(err: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  if (err instanceof DOMException && err.name === 'AbortError') return true;
  if (err instanceof Error && err.name === 'AbortError') return true;
  return false;
}

function hataMetni(err: unknown, varsayilan: string): string {
  return err instanceof ApiHatasi ? err.mesaj : varsayilan;
}

function gorevDegisikliginiUygula(
  gorev: TakvimGorevi,
  degisiklik: GorevDegisikligi,
  bugunGun: string,
): TakvimGorevi {
  const guncel: TakvimGorevi = { ...gorev };
  if (degisiklik.baslik !== undefined) guncel.baslik = degisiklik.baslik;
  if (degisiklik.aciklama !== undefined) guncel.aciklama = degisiklik.aciklama;
  if (degisiklik.adimlar !== undefined) guncel.adimlar = degisiklik.adimlar;
  if (degisiklik.gun !== undefined) guncel.gun = degisiklik.gun;
  if (degisiklik.saat !== undefined) guncel.saat = degisiklik.saat;
  if (degisiklik.sure !== undefined) guncel.sure = degisiklik.sure;
  if (degisiklik.son_gun !== undefined) guncel.son_gun = degisiklik.son_gun;
  if (degisiklik.proje !== undefined) guncel.proje = degisiklik.proje;
  if (degisiklik.hedef !== undefined) guncel.hedef = degisiklik.hedef;
  if (degisiklik.durum !== undefined) {
    guncel.durum = degisiklik.durum;
    guncel.tamamlandi = degisiklik.durum === 'tamam' ? bugunGun : null;
  }
  return guncel;
}

export interface UseTakvimSecenekleri {
  gorunum: TakvimGorunumAdi;
  tarih: string;
  onOgeAc: (secim: OgeSecimi) => void;
  onYeniOge: (varsayilan?: YeniOgeVarsayilani) => void;
  onTarihSec: (gun: string, gorunum?: TakvimGorunumAdi) => void;
  /** Saat seçme modu (Planlanacaklar'dan "Saat seç"). */
  onYerlestirmeBaslat?: (gorevId: string) => void;
}

export interface UseTakvimSonucu {
  veri: TakvimGorunumu | null;
  bugunVeri: TakvimBugun | null;
  projeler: Proje[];
  ayarlar: TakvimAyarlari;
  yukleniyor: boolean;
  hata: string | null;
  bildirim: string | null;
  bildirimiKapat: () => void;
  bildirimGoster: (metin: string) => void;
  yenile: (sessiz?: boolean) => Promise<void>;
  eylemler: TakvimEylemleri;
  /** Geri alınabilir son değişiklik (taşıma, süre, plan). Sayfa "Geri al" ile gösterir. */
  geriAlma: GeriAlinabilirDegisiklik | null;
  geriAl: () => Promise<void>;
  geriAlmayiKapat: () => void;
}

export function useTakvim({
  gorunum,
  tarih,
  onOgeAc,
  onYeniOge,
  onTarihSec,
  onYerlestirmeBaslat,
}: UseTakvimSecenekleri): UseTakvimSonucu {
  const [veri, setVeri] = useState<TakvimGorunumu | null>(null);
  const [bugunVeri, setBugunVeri] = useState<TakvimBugun | null>(null);
  const [projeler, setProjeler] = useState<Proje[]>([]);
  const [ayarlar, setAyarlar] = useState<TakvimAyarlari>(VARSAYILAN_TAKVIM_AYARLARI);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState<string | null>(null);
  const [bildirim, setBildirim] = useState<string | null>(null);

  const denetleyiciRef = useRef<AbortController | null>(null);
  const veriRef = useRef<TakvimGorunumu | null>(veri);
  const bugunVeriRef = useRef<TakvimBugun | null>(bugunVeri);
  const onOgeAcRef = useRef(onOgeAc);
  const onYeniOgeRef = useRef(onYeniOge);
  const onTarihSecRef = useRef(onTarihSec);

  veriRef.current = veri;
  bugunVeriRef.current = bugunVeri;
  onOgeAcRef.current = onOgeAc;
  onYeniOgeRef.current = onYeniOge;
  onTarihSecRef.current = onTarihSec;
  const onYerlestirmeBaslatRef = useRef(onYerlestirmeBaslat);
  onYerlestirmeBaslatRef.current = onYerlestirmeBaslat;
  const [geriAlma, setGeriAlma] = useState<GeriAlinabilirDegisiklik | null>(null);
  const geriAlmaIslemiRef = useRef<(() => Promise<void>) | null>(null);
  const geriAlmaSirasiRef = useRef(0);

  const bildirimiKapat = useCallback(() => setBildirim(null), []);
  const bildirimGoster = useCallback((metin: string) => setBildirim(metin), []);

  // Ayarlar ve projeler sayfa açılışında bir kez yüklenir.
  useEffect(() => {
    let iptal = false;
    void Promise.allSettled([takvimAyarlariniGetir(), projeleriGetir()]).then(([ayarSonuc, projeSonuc]) => {
      if (iptal) return;
      if (ayarSonuc.status === 'fulfilled') {
        setAyarlar(ayarSonuc.value);
      }
      if (projeSonuc.status === 'fulfilled') {
        setProjeler(projeSonuc.value);
      }
    });
    return () => {
      iptal = true;
    };
  }, []);

  const yenile = useCallback(
    async (sessiz = false) => {
      denetleyiciRef.current?.abort();
      const denetleyici = new AbortController();
      denetleyiciRef.current = denetleyici;

      if (!sessiz) {
        setYukleniyor(true);
        setHata(null);
      }

      try {
        const aralik = takvimAraligi(gorunum, tarih);
        const parcalar = araligiBol(aralik.baslangic, aralik.bitis);

        const aralikIstegi = Promise.all(
          parcalar.map((p) => takvimiGetir(p.baslangic, p.bitis, denetleyici.signal)),
        ).then(takvimGorunumleriniBirlestir);

        if (gorunum === 'bugun') {
          const [bugunYanit, gorunumYanit] = await Promise.all([
            takvimBugunuGetir(denetleyici.signal),
            aralikIstegi,
          ]);
          if (denetleyici.signal.aborted) return;
          setBugunVeri(bugunYanit);
          setVeri(gorunumYanit);
          setHata(null);
        } else {
          const gorunumYanit = await aralikIstegi;
          if (denetleyici.signal.aborted) return;
          setVeri(gorunumYanit);
          setHata(null);
        }
      } catch (err) {
        if (iptalHatasiMi(err, denetleyici.signal)) return;
        const mesaj = hataMetni(err, 'Takvim verileri yüklenemedi.');
        if (!sessiz || !veriRef.current) {
          setHata(mesaj);
        } else {
          setBildirim(mesaj);
        }
      } finally {
        if (!denetleyici.signal.aborted && denetleyiciRef.current === denetleyici) {
          setYukleniyor(false);
        }
      }
    },
    [gorunum, tarih],
  );

  useEffect(() => {
    void yenile(false);
    return () => {
      denetleyiciRef.current?.abort();
    };
  }, [yenile]);

  // Sayfa tekrar görünür olunca ve odak sayacı değişince sessizce yenile.
  useEffect(() => {
    function gorunurlukDegisti() {
      if (document.visibilityState === 'visible') {
        void yenile(true);
      }
    }
    function calismaDegisti() {
      void yenile(true);
    }
    document.addEventListener('visibilitychange', gorunurlukDegisti);
    window.addEventListener(CALISMA_OLAYI, calismaDegisti);
    return () => {
      document.removeEventListener('visibilitychange', gorunurlukDegisti);
      window.removeEventListener(CALISMA_OLAYI, calismaDegisti);
    };
  }, [yenile]);

  const yerelGorevGuncelle = useCallback((id: string, degisiklik: GorevDegisikligi) => {
    const bugunGun = veriRef.current?.bugun ?? bugunVeriRef.current?.bugun ?? bugunGunAl();
    setVeri((onceki) =>
      onceki
        ? {
            ...onceki,
            gorevler: onceki.gorevler.map((g) =>
              g.id === id ? gorevDegisikliginiUygula(g, degisiklik, bugunGun) : g,
            ),
          }
        : onceki,
    );
    setBugunVeri((onceki) =>
      onceki
        ? {
            ...onceki,
            gorevler: onceki.gorevler.map((g) =>
              g.id === id ? gorevDegisikliginiUygula(g, degisiklik, bugunGun) : g,
            ),
          }
        : onceki,
    );
  }, []);

  const gorevGuncelle = useCallback(
    async (id: string, degisiklik: GorevDegisikligi) => {
      const oncekiVeri = veriRef.current;
      const oncekiBugun = bugunVeriRef.current;
      yerelGorevGuncelle(id, degisiklik);
      try {
        await apiGorevGuncelle(id, degisiklik);
        await yenile(true);
      } catch (err) {
        setVeri(oncekiVeri);
        setBugunVeri(oncekiBugun);
        setBildirim(hataMetni(err, 'Görev güncellenemedi.'));
      }
    },
    [yenile, yerelGorevGuncelle],
  );

  const gorevTamamla = useCallback(
    async (id: string, tamam: boolean) => {
      await gorevGuncelle(id, { durum: tamam ? 'tamam' : 'acik' });
    },
    [gorevGuncelle],
  );

  const hedefGuncelle = useCallback(
    async (id: string, degisiklik: HedefDegisikligi) => {
      try {
        await apiHedefGuncelle(id, degisiklik);
        await yenile(true);
      } catch (err) {
        setBildirim(hataMetni(err, 'Hedef güncellenemedi.'));
      }
    },
    [yenile],
  );

  const calismaBaslat = useCallback(
    async (gorevId: string) => {
      try {
        await apiCalismaBaslat({ gorev_id: gorevId });
        calismaDegistiBildir();
        await yenile(true);
      } catch (err) {
        setBildirim(hataMetni(err, 'Odak sayacı başlatılamadı.'));
      }
    },
    [yenile],
  );

  const oneriOnayla = useCallback(
    async (ogeler: OneriOgesi[]) => {
      try {
        await apiOnerileriOnayla(ogeler);
        await yenile(true);
      } catch (err) {
        setBildirim(hataMetni(err, 'Öneri onaylanamadı.'));
      }
    },
    [yenile],
  );

  const oneriReddet = useCallback(
    async (ogeler: OneriOgesi[]) => {
      try {
        await apiOnerileriReddet(ogeler);
        await yenile(true);
      } catch (err) {
        setBildirim(hataMetni(err, 'Öneri reddedilemedi.'));
      }
    },
    [yenile],
  );

  const gorevBul = useCallback((id: string): TakvimGorevi | undefined => {
    return (
      veriRef.current?.gorevler.find((g) => g.id === id) ??
      bugunVeriRef.current?.gorevler.find((g) => g.id === id)
    );
  }, []);

  const geriAlmaKur = useCallback((mesaj: string, islem: () => Promise<void>) => {
    geriAlmaIslemiRef.current = islem;
    geriAlmaSirasiRef.current += 1;
    setGeriAlma({ mesaj, sira: geriAlmaSirasiRef.current });
  }, []);

  const geriAlmayiKapat = useCallback(() => {
    geriAlmaIslemiRef.current = null;
    setGeriAlma(null);
  }, []);

  /** Birden çok görevi iyimser güncelleyip tek kayıtta yazar. Hata olursa eski hâle döner. */
  const topluYaz = useCallback(
    async (degisiklikler: TopluGorevDegisikligi[], hataMesaji: string): Promise<boolean> => {
      const oncekiVeri = veriRef.current;
      const oncekiBugun = bugunVeriRef.current;
      for (const { id, ...degisiklik } of degisiklikler) yerelGorevGuncelle(id, degisiklik);
      try {
        if (degisiklikler.length === 1) {
          const { id, ...degisiklik } = degisiklikler[0];
          await apiGorevGuncelle(id, degisiklik);
        } else {
          await gorevleriTopluGuncelle(degisiklikler);
        }
        void yenile(true);
        return true;
      } catch (err) {
        setVeri(oncekiVeri);
        setBugunVeri(oncekiBugun);
        setBildirim(hataMetni(err, hataMesaji));
        return false;
      }
    },
    [yenile, yerelGorevGuncelle],
  );

  const gorevTasi = useCallback(
    async (id: string, hedef: TasimaHedefi, mesaj = 'Görev taşındı'): Promise<boolean> => {
      const eski = gorevBul(id);
      if (!eski) return false;
      const ileri: TopluGorevDegisikligi = { id, gun: hedef.gun, saat: hedef.saat };
      if (hedef.sure !== undefined) ileri.sure = hedef.sure;
      const geri: TopluGorevDegisikligi = { id, gun: eski.gun, saat: eski.saat };
      if (hedef.sure !== undefined) geri.sure = eski.sure;
      const tamam = await topluYaz([ileri], 'Kaydedilemedi. Görev eski yerine döndü.');
      if (tamam) {
        geriAlmaKur(mesaj, async () => {
          if (await topluYaz([geri], 'Geri alınamadı. Lütfen tekrar dene.')) {
            setBildirim('Değişiklik geri alındı.');
          }
        });
      }
      return tamam;
    },
    [geriAlmaKur, gorevBul, topluYaz],
  );

  const planUygula = useCallback(
    async (oneriler: PlanOnerisiOgesi[]): Promise<boolean> => {
      if (!oneriler.length) return true;
      const ileri: TopluGorevDegisikligi[] = oneriler.map((o) => ({ id: o.id, gun: o.gun, saat: o.saat, sure: o.sure }));
      const geri: TopluGorevDegisikligi[] = [];
      for (const o of oneriler) {
        const eski = gorevBul(o.id);
        if (eski) geri.push({ id: o.id, gun: eski.gun, saat: eski.saat, sure: eski.sure });
      }
      const tamam = await topluYaz(ileri, 'Plan kaydedilemedi. Takvim değişmedi.');
      if (tamam) {
        geriAlmaKur(`${oneriler.length} görev yerleştirildi`, async () => {
          if (await topluYaz(geri, 'Geri alınamadı. Lütfen tekrar dene.')) {
            setBildirim('Plan geri alındı.');
          }
        });
      }
      return tamam;
    },
    [geriAlmaKur, gorevBul, topluYaz],
  );

  const planOnerisiAl = useCallback(async (istek?: PlanOnerisiIstegi): Promise<PlanOnerisi | null> => {
    try {
      return await apiPlanOnerisiAl(istek);
    } catch (err) {
      setBildirim(hataMetni(err, 'Plan önerisi alınamadı.'));
      return null;
    }
  }, []);

  const geriAl = useCallback(async () => {
    const islem = geriAlmaIslemiRef.current;
    geriAlmaIslemiRef.current = null;
    setGeriAlma(null);
    if (islem) await islem();
  }, []);

  const eylemler = useMemo<TakvimEylemleri>(
    () => ({
      ogeAc: (secim) => onOgeAcRef.current(secim),
      yeniOge: (varsayilan) => onYeniOgeRef.current(varsayilan),
      gorevGuncelle,
      gorevTamamla,
      hedefGuncelle,
      calismaBaslat,
      oneriOnayla,
      oneriReddet,
      tarihSec: (gun, yeniGorunum) => onTarihSecRef.current(gun, yeniGorunum),
      gorevTasi,
      planOnerisiAl,
      planUygula,
      yerlestirmeBaslat: (gorevId) => onYerlestirmeBaslatRef.current?.(gorevId),
    }),
    [gorevGuncelle, gorevTamamla, hedefGuncelle, calismaBaslat, oneriOnayla, oneriReddet, gorevTasi, planOnerisiAl,
      planUygula],
  );

  return {
    veri,
    bugunVeri,
    projeler,
    ayarlar,
    yukleniyor,
    hata,
    bildirim,
    bildirimiKapat,
    bildirimGoster,
    yenile,
    eylemler,
    geriAlma,
    geriAl,
    geriAlmayiKapat,
  };
}

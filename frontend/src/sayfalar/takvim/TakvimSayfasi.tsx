import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router';
import {
  aktifCalismayiGetir,
  ApiHatasi,
  CALISMA_OLAYI,
  davetiKapat,
  etkinlikEkle,
  etkinlikGuncelle,
  etkinlikSil,
  gorevEkle,
  gorevGuncelle,
  gorevSil,
  hatirlatmalariGetir,
  hedefEkle,
  hedefGuncelle,
  hedefSil,
  mesajGonder,
  onerileriOnayla,
  onerileriReddet,
  takvimSohbetiniAc,
  type CalismaOturumu,
  type EtkinlikDegisikligi,
  type EtkinlikGirdisi,
  type EtkinlikKapsami,
  type GorevDegisikligi,
  type GorevGirdisi,
  type HedefDegisikligi,
  type HedefGirdisi,
  type PlanOnerisiIstegi,
  type TakvimDaveti,
  type TakvimHatirlatmasi,
  type TakvimOgeTuru,
} from '../../api';
import { useTema } from '../../tema/tema';
import { AsistanPaneli, TAKVIM_SOHBET_CIPLERI } from './AsistanPaneli';
import { AyGorunumu } from './AyGorunumu';
import { BugunGorunumu } from './BugunGorunumu';
import { gecikenGorevleriBul, GecikenlerPenceresi } from './GecikenlerPenceresi';
import { GorevlerGorunumu } from './GorevlerGorunumu';
import { HaftaGorunumu } from './HaftaGorunumu';
import { HaftalikYukPenceresi } from './HaftalikYukPenceresi';
import { HedeflerGorunumu } from './HedeflerGorunumu';
import { HizliEkle } from './HizliEkle';
import { OdakPenceresi } from './OdakPenceresi';
import { OgeDuzenleyici } from './OgeDuzenleyici';
import { OneriPaneli } from './OneriPaneli';
import { planlanacakGorevler, Planlanacaklar } from './Planlanacaklar';
import { PlanOneriPenceresi } from './PlanOneriPenceresi';
import { SiradakiKart } from './SiradakiKart';
import { TakvimIkonu } from './takvimIkonlari';
import {
  AY_ADLARI,
  ayBasligi,
  ayEkle,
  bugun as bugunGunAl,
  gecerliGun,
  gunEkle,
  haftaBasi,
  kisaTarih,
  uzunTarih,
} from './tarih';
import type { OgeSecimi, TakvimGorunumAdi, YeniOgeVarsayilani } from './tipler';
import { useTakvim } from './useTakvim';
import { ZilPaneli } from './ZilPaneli';
import './takvim-belirtec.css';
import './takvim.css';
import './sayfa.css';

export { TAKVIM_SOHBET_CIPLERI };

const GECERLI_GORUNUMLER: ReadonlySet<TakvimGorunumAdi> = new Set([
  'bugun',
  'hafta',
  'ay',
  'gorevler',
  'hedefler',
]);

const SEKMELER: ReadonlyArray<{ id: TakvimGorunumAdi; etiket: string }> = [
  { id: 'bugun', etiket: 'Gün' },
  { id: 'hafta', etiket: 'Hafta' },
  { id: 'ay', etiket: 'Ay' },
  { id: 'gorevler', etiket: 'Görevler' },
  { id: 'hedefler', etiket: 'Hedefler' },
];

const TOAST_SURESI_MS = 5500;

function baslangicGenisligi(): number {
  if (typeof window === 'undefined') return 1280;
  return window.innerWidth || 1280;
}

/** `ac` adres parametresini (docs/TAKVIM.md §9.6) ayrıştırır. Tanınmazsa null döner. */
export function acParametresiniAyristir(deger: string): OgeSecimi | null {
  const parcalar = deger.split(':');
  const tur = parcalar[0];
  const id = parcalar[1];
  if (!id) return null;
  if (tur === 'gorev' && parcalar.length === 2) {
    return { tur: 'gorev', id };
  }
  if (tur === 'hedef' && parcalar.length === 2) {
    return { tur: 'hedef', id };
  }
  if (tur === 'etkinlik') {
    if (parcalar.length === 2) {
      return { tur: 'etkinlik', id };
    }
    if (parcalar.length === 3 && gecerliGun(parcalar[2])) {
      return { tur: 'etkinlik', id, tekrarGunu: parcalar[2] };
    }
  }
  return null;
}

/** "14–20 Aralık" ya da ay değişiyorsa "28 Aralık – 3 Ocak". */
export function haftaBasligi(tarih: string, referans: string): string {
  const bas = haftaBasi(tarih);
  const son = gunEkle(bas, 6);
  const ayniYil = bas.slice(0, 4) === son.slice(0, 4);
  const ayniAy = ayniYil && bas.slice(5, 7) === son.slice(5, 7);
  if (ayniAy) {
    const basGun = Number(bas.slice(8, 10));
    const sonGun = Number(son.slice(8, 10));
    const ayAdi = AY_ADLARI[Number(bas.slice(5, 7)) - 1];
    const yilEk = bas.slice(0, 4) !== referans.slice(0, 4) ? ` ${bas.slice(0, 4)}` : '';
    return `${basGun}–${sonGun} ${ayAdi}${yilEk}`;
  }
  return `${kisaTarih(bas, referans)} – ${kisaTarih(son, referans)}`;
}

export function kisaHaftaBasligi(tarih: string): string {
  const bas = haftaBasi(tarih);
  const son = gunEkle(bas, 6);
  const ayniAy = bas.slice(0, 7) === son.slice(0, 7);
  if (ayniAy) {
    const basGun = Number(bas.slice(8, 10));
    const sonGun = Number(son.slice(8, 10));
    const ayAdi = AY_ADLARI[Number(bas.slice(5, 7)) - 1].slice(0, 3);
    return `${basGun}–${sonGun} ${ayAdi}`;
  }
  const basAy = AY_ADLARI[Number(bas.slice(5, 7)) - 1].slice(0, 3);
  const sonAy = AY_ADLARI[Number(son.slice(5, 7)) - 1].slice(0, 3);
  return `${Number(bas.slice(8, 10))} ${basAy}–${Number(son.slice(8, 10))} ${sonAy}`;
}

function gorunumBasligi(
  gorunum: TakvimGorunumAdi,
  tarih: string,
  bugunGun: string,
  darTelefon: boolean = false,
): string {
  switch (gorunum) {
    case 'bugun':
      return darTelefon ? kisaTarih(tarih, bugunGun) : uzunTarih(tarih, bugunGun);
    case 'hafta':
      return darTelefon ? kisaHaftaBasligi(tarih) : haftaBasligi(tarih, bugunGun);
    case 'ay':
      return ayBasligi(tarih);
    case 'gorevler':
      return 'Görevler';
    case 'hedefler':
      return 'Hedefler';
  }
}

function hataMesaji(err: unknown, varsayilan: string): string {
  return err instanceof ApiHatasi ? err.mesaj : varsayilan;
}

function girdiOdaktaMi(): boolean {
  const el = document.activeElement;
  if (!el) return false;
  const etiket = el.tagName;
  return (
    etiket === 'INPUT' ||
    etiket === 'TEXTAREA' ||
    etiket === 'SELECT' ||
    (el as HTMLElement).isContentEditable
  );
}

export default function TakvimSayfasi() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { cozulenTema, secimiAyarla } = useTema();

  const kokRef = useRef<HTMLDivElement>(null);
  const [genislik, setGenislik] = useState<number>(baslangicGenisligi);
  const [varsayilanGorunum] = useState<TakvimGorunumAdi>(() =>
    baslangicGenisligi() < 740 ? 'bugun' : 'hafta',
  );
  const bugunGun = bugunGunAl();

  useEffect(() => {
    const kok = kokRef.current;
    const guncelle = () => {
      const olculen = kok?.clientWidth || window.innerWidth || 1280;
      if (olculen > 0) setGenislik(olculen);
    };
    guncelle();

    if (typeof ResizeObserver !== 'undefined' && kok) {
      const gozlemci = new ResizeObserver((girdiler) => {
        const w = girdiler[0]?.contentRect.width;
        if (w && w > 0) setGenislik(w);
      });
      gozlemci.observe(kok);
      window.addEventListener('resize', guncelle);
      return () => {
        gozlemci.disconnect();
        window.removeEventListener('resize', guncelle);
      };
    }

    window.addEventListener('resize', guncelle);
    return () => window.removeEventListener('resize', guncelle);
  }, []);

  const hamGorunum = searchParams.get('gorunum');
  const gorunum: TakvimGorunumAdi =
    hamGorunum && GECERLI_GORUNUMLER.has(hamGorunum as TakvimGorunumAdi)
      ? (hamGorunum as TakvimGorunumAdi)
      : varsayilanGorunum;

  const hamTarih = searchParams.get('tarih');
  const tarih = hamTarih && gecerliGun(hamTarih) ? hamTarih : bugunGun;
  const hamAc = searchParams.get('ac');

  // Geçersiz URL parametrelerini sessizce varsayılana döndür.
  useEffect(() => {
    const gecersizGorunum =
      hamGorunum !== null && !GECERLI_GORUNUMLER.has(hamGorunum as TakvimGorunumAdi);
    const gecersizTarih = hamTarih !== null && !gecerliGun(hamTarih);
    if (!gecersizGorunum && !gecersizTarih) return;

    const yeni = new URLSearchParams(searchParams);
    if (gecersizGorunum) yeni.set('gorunum', varsayilanGorunum);
    if (gecersizTarih) yeni.set('tarih', bugunGun);
    setSearchParams(yeni, { replace: true });
  }, [bugunGun, hamGorunum, hamTarih, searchParams, setSearchParams, varsayilanGorunum]);

  const [duzenleyiciSecim, setDuzenleyiciSecim] = useState<
    OgeSecimi | { yeni: YeniOgeVarsayilani } | null
  >(null);
  const [hizliEkleAcik, setHizliEkleAcik] = useState(false);
  const [hizliEkleVarsayilan, setHizliEkleVarsayilan] = useState<YeniOgeVarsayilani | undefined>(
    undefined,
  );
  const [oneriPaneliAcik, setOneriPaneliAcik] = useState(false);
  const [uyarilarGizli, setUyarilarGizli] = useState(false);

  const [sikiGorunum, setSikiGorunum] = useState(false);
  const [yerlestirilecekGorevId, setYerlestirilecekGorevId] = useState<string | null>(null);
  const [planlaDiyalogAcik, setPlanlaDiyalogAcik] = useState(false);
  const [planOneriAcik, setPlanOneriAcik] = useState(false);
  const [planOneriIstegi, setPlanOneriIstegi] = useState<PlanOnerisiIstegi | undefined>(undefined);
  const [gecikenlerAcik, setGecikenlerAcik] = useState(false);
  const [zilAcik, setZilAcik] = useState(false);
  const [yukPenceresiAcik, setYukPenceresiAcik] = useState(false);
  const [odakAcik, setOdakAcik] = useState(false);

  const [aktifOturum, setAktifOturum] = useState<CalismaOturumu | null>(null);
  const [yaklasanHatirlatmaVar, setYaklasanHatirlatmaVar] = useState(false);

  // Asistan varsayılan kapalı (isteğe bağlı panel).
  const [asistanAcik, setAsistanAcik] = useState(false);
  const [sohbetId, setSohbetId] = useState<number | null>(null);
  const [sohbetYukleniyor, setSohbetYukleniyor] = useState(false);
  const [sohbetHata, setSohbetHata] = useState<string | null>(null);
  const [sohbetYenileme, setSohbetYenileme] = useState(0);
  const [asistanCalisiyor, setAsistanCalisiyor] = useState(false);
  const sohbetIstegiRef = useRef<Promise<number> | null>(null);

  const genisAsistan = genislik >= 1000;
  const darEkran = genislik < 960;
  const darTelefon = genislik < 580;

  const parametreGuncelle = useCallback(
    (yeniGorunum: TakvimGorunumAdi, yeniTarih: string) => {
      const yeni = new URLSearchParams(searchParams);
      yeni.set('gorunum', yeniGorunum);
      yeni.set('tarih', yeniTarih);
      setSearchParams(yeni);
    },
    [searchParams, setSearchParams],
  );

  const onOgeAc = useCallback((secim: OgeSecimi) => {
    setDuzenleyiciSecim(secim);
  }, []);

  const onYeniOge = useCallback((varsayilan?: YeniOgeVarsayilani) => {
    setDuzenleyiciSecim({ yeni: varsayilan ?? {} });
  }, []);

  const onTarihSec = useCallback(
    (gun: string, hedefGorunum?: TakvimGorunumAdi) => {
      const g = gecerliGun(gun) ? gun : bugunGun;
      const yeniGorunum =
        hedefGorunum ?? (gorunum === 'gorevler' || gorunum === 'hedefler' ? 'hafta' : gorunum);
      parametreGuncelle(yeniGorunum, g);
    },
    [bugunGun, gorunum, parametreGuncelle],
  );

  const onYerlestirmeBaslat = useCallback(
    (gorevId: string) => {
      setPlanlaDiyalogAcik(false);
      setYerlestirilecekGorevId(gorevId);
      if (gorunum !== 'hafta') {
        parametreGuncelle('hafta', tarih);
      }
    },
    [gorunum, parametreGuncelle, tarih],
  );

  const {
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
  } = useTakvim({
    gorunum,
    tarih,
    onOgeAc,
    onYeniOge,
    onTarihSec,
    onYerlestirmeBaslat,
  });

  // `ac` adres parametresi: veri yüklendikten sonra düzenleyiciyi aç ve parametreyi sil (§9.6).
  useEffect(() => {
    if (!hamAc || !veri) return;
    const secim = acParametresiniAyristir(hamAc);
    if (secim) {
      setDuzenleyiciSecim(secim);
    }
    const yeni = new URLSearchParams(searchParams);
    yeni.delete('ac');
    setSearchParams(yeni, { replace: true });
  }, [hamAc, searchParams, setSearchParams, veri]);

  // Aktif odak oturumunu çek ve değişiklikleri dinle.
  const oturumuYukle = useCallback(() => {
    aktifCalismayiGetir()
      .then((o) => setAktifOturum(o))
      .catch(() => {
        // Sessizce geçilir.
      });
  }, []);

  useEffect(() => {
    oturumuYukle();
    window.addEventListener(CALISMA_OLAYI, oturumuYukle);
    return () => window.removeEventListener(CALISMA_OLAYI, oturumuYukle);
  }, [oturumuYukle]);

  useEffect(() => {
    if (bugunVeri && bugunVeri.aktif_oturum !== undefined) {
      setAktifOturum(bugunVeri.aktif_oturum);
    }
  }, [bugunVeri]);

  // Zildeki nokta için yaklaşan hatırlatmaları kontrol et.
  const hatirlatmaDurumunuGuncelle = useCallback((liste: TakvimHatirlatmasi[]) => {
    setYaklasanHatirlatmaVar(liste.some((h) => !h.sessiz));
  }, []);

  useEffect(() => {
    let iptal = false;
    hatirlatmalariGetir(7)
      .then((liste) => {
        if (!iptal) hatirlatmaDurumunuGuncelle(liste);
      })
      .catch(() => {
        // Sessizce geçilir.
      });
    return () => {
      iptal = true;
    };
  }, [hatirlatmaDurumunuGuncelle, veri]);

  // Geri alma bildirimi 5,5 sn sonra otomatik kapanır.
  useEffect(() => {
    if (!geriAlma) return;
    const zamanlayici = window.setTimeout(() => {
      geriAlmayiKapat();
    }, TOAST_SURESI_MS);
    return () => window.clearTimeout(zamanlayici);
  }, [geriAlma, geriAlmayiKapat]);

  const herhangiDiyalogAcik =
    Boolean(duzenleyiciSecim) ||
    hizliEkleAcik ||
    oneriPaneliAcik ||
    planlaDiyalogAcik ||
    planOneriAcik ||
    gecikenlerAcik ||
    zilAcik ||
    yukPenceresiAcik ||
    odakAcik ||
    (!genisAsistan && asistanAcik);

  // Klavye kısayolları: Ctrl/Cmd+Z geri alır, Escape saat seçme modunu ve "Günü planla" diyalogunu kapatır.
  useEffect(() => {
    function tusBasildi(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (planlaDiyalogAcik) {
          setPlanlaDiyalogAcik(false);
          return;
        }
        if (!herhangiDiyalogAcik && yerlestirilecekGorevId) {
          setYerlestirilecekGorevId(null);
        }
        return;
      }
      if (
        !herhangiDiyalogAcik &&
        !girdiOdaktaMi() &&
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'z' &&
        !e.shiftKey &&
        geriAlma
      ) {
        e.preventDefault();
        void geriAl();
      }
    }
    window.addEventListener('keydown', tusBasildi);
    return () => window.removeEventListener('keydown', tusBasildi);
  }, [geriAl, geriAlma, herhangiDiyalogAcik, planlaDiyalogAcik, yerlestirilecekGorevId]);

  const takvimSohbetiniGarantile = useCallback(async (): Promise<number> => {
    if (sohbetId !== null) return sohbetId;
    if (sohbetIstegiRef.current) return sohbetIstegiRef.current;

    setSohbetYukleniyor(true);
    setSohbetHata(null);
    const istek = takvimSohbetiniAc()
      .then((sohbet) => {
        setSohbetId(sohbet.id);
        return sohbet.id;
      })
      .catch((err) => {
        const mesaj = hataMesaji(err, 'Takvim sohbeti açılamadı.');
        setSohbetHata(mesaj);
        throw err;
      })
      .finally(() => {
        setSohbetYukleniyor(false);
        sohbetIstegiRef.current = null;
      });
    sohbetIstegiRef.current = istek;
    return istek;
  }, [sohbetId]);

  useEffect(() => {
    if (asistanAcik && sohbetId === null && !sohbetIstegiRef.current) {
      void takvimSohbetiniGarantile().catch(() => {
        // Hata sohbetHata durumunda gösterilir.
      });
    }
  }, [asistanAcik, sohbetId, takvimSohbetiniGarantile]);

  const onTurDurumu = useCallback(
    (suruyor: boolean) => {
      setAsistanCalisiyor(suruyor);
      if (!suruyor) {
        void yenile(true);
      }
    },
    [yenile],
  );

  const gezin = useCallback(
    (yon: -1 | 1) => {
      if (gorunum === 'hafta') {
        parametreGuncelle('hafta', gunEkle(tarih, yon * (darTelefon ? 3 : 7)));
      } else if (gorunum === 'ay') {
        parametreGuncelle('ay', ayEkle(tarih, yon));
      } else if (gorunum === 'bugun') {
        parametreGuncelle('bugun', gunEkle(tarih, yon));
      }
    },
    [darTelefon, gorunum, parametreGuncelle, tarih],
  );

  // Düzenleyici bağlantıları
  const onGorevKaydet = useCallback(
    async (id: string | null, girdi: GorevGirdisi | GorevDegisikligi) => {
      try {
        if (id === null) {
          await gorevEkle(girdi as GorevGirdisi);
        } else {
          await gorevGuncelle(id, girdi as GorevDegisikligi);
        }
        await yenile(true);
      } catch (err) {
        bildirimGoster(hataMesaji(err, 'Görev kaydedilemedi.'));
        throw err;
      }
    },
    [bildirimGoster, yenile],
  );

  const onEtkinlikKaydet = useCallback(
    async (
      id: string | null,
      girdi: EtkinlikGirdisi | EtkinlikDegisikligi,
      kapsam?: EtkinlikKapsami,
    ) => {
      try {
        if (id === null) {
          await etkinlikEkle(girdi as EtkinlikGirdisi);
        } else {
          await etkinlikGuncelle(id, girdi as EtkinlikDegisikligi, kapsam);
        }
        await yenile(true);
      } catch (err) {
        bildirimGoster(hataMesaji(err, 'Etkinlik kaydedilemedi.'));
        throw err;
      }
    },
    [bildirimGoster, yenile],
  );

  const onHedefKaydet = useCallback(
    async (id: string | null, girdi: HedefGirdisi | HedefDegisikligi) => {
      try {
        if (id === null) {
          await hedefEkle(girdi as HedefGirdisi);
        } else {
          await hedefGuncelle(id, girdi as HedefDegisikligi);
        }
        await yenile(true);
      } catch (err) {
        bildirimGoster(hataMesaji(err, 'Hedef kaydedilemedi.'));
        throw err;
      }
    },
    [bildirimGoster, yenile],
  );

  const onSil = useCallback(
    async (tur: TakvimOgeTuru, id: string, kapsam?: EtkinlikKapsami) => {
      try {
        if (tur === 'gorev') await gorevSil(id);
        else if (tur === 'etkinlik') await etkinlikSil(id, kapsam);
        else await hedefSil(id);
        await yenile(true);
      } catch (err) {
        bildirimGoster(hataMesaji(err, 'Öğe silinemedi.'));
        throw err;
      }
    },
    [bildirimGoster, yenile],
  );

  // Hızlı ekleme bağlantıları
  const onHizliGorevEkle = useCallback(
    async (girdi: GorevGirdisi) => {
      try {
        await gorevEkle(girdi);
        await yenile(true);
      } catch (err) {
        bildirimGoster(hataMesaji(err, 'Görev eklenemedi.'));
        throw err;
      }
    },
    [bildirimGoster, yenile],
  );

  const onHizliEtkinlikEkle = useCallback(
    async (girdi: EtkinlikGirdisi) => {
      try {
        await etkinlikEkle(girdi);
        await yenile(true);
      } catch (err) {
        bildirimGoster(hataMesaji(err, 'Etkinlik eklenemedi.'));
        throw err;
      }
    },
    [bildirimGoster, yenile],
  );

  const onHizliHedefEkle = useCallback(
    async (girdi: HedefGirdisi) => {
      try {
        await hedefEkle(girdi);
        await yenile(true);
      } catch (err) {
        bildirimGoster(hataMesaji(err, 'Hedef eklenemedi.'));
        throw err;
      }
    },
    [bildirimGoster, yenile],
  );

  const onHizliAyrintili = useCallback((varsayilan: YeniOgeVarsayilani & { baslik?: string }) => {
    setHizliEkleAcik(false);
    setDuzenleyiciSecim({ yeni: varsayilan });
  }, []);

  // Davet bağlantıları
  const onDavetPlanla = useCallback(
    (davet: TakvimDaveti) => {
      setAsistanAcik(true);
      void (async () => {
        try {
          const id = await takvimSohbetiniGarantile();
          await mesajGonder(id, davet.hedef_mesaj);
          await davetiKapat(davet.id);
          setSohbetYenileme((n) => n + 1);
          await yenile(true);
        } catch (err) {
          bildirimGoster(hataMesaji(err, 'Planlama mesajı gönderilemedi.'));
        }
      })();
    },
    [bildirimGoster, takvimSohbetiniGarantile, yenile],
  );

  const onDavetKapat = useCallback(
    (davet: TakvimDaveti) => {
      void (async () => {
        try {
          await davetiKapat(davet.id);
          await yenile(true);
        } catch (err) {
          bildirimGoster(hataMesaji(err, 'Davet kapatılamadı.'));
        }
      })();
    },
    [bildirimGoster, yenile],
  );

  // Öneri paneli toplu işlemler
  const onHepsiniOnayla = useCallback(async () => {
    try {
      await onerileriOnayla([], true);
      await yenile(true);
    } catch (err) {
      bildirimGoster(hataMesaji(err, 'Öneriler onaylanamadı.'));
    }
  }, [bildirimGoster, yenile]);

  const onHepsiniReddet = useCallback(async () => {
    try {
      await onerileriReddet([], true);
      await yenile(true);
    } catch (err) {
      bildirimGoster(hataMesaji(err, 'Öneriler reddedilemedi.'));
    }
  }, [bildirimGoster, yenile]);

  const etkinBugun = veri?.bugun ?? bugunVeri?.bugun ?? bugunGun;
  const tumGorevler = useMemo(
    () => veri?.gorevler ?? bugunVeri?.gorevler ?? [],
    [bugunVeri?.gorevler, veri?.gorevler],
  );
  const havuzSayisi = useMemo(() => planlanacakGorevler(tumGorevler).length, [tumGorevler]);
  const gecikenSayisi = useMemo(
    () => gecikenGorevleriBul(tumGorevler, etkinBugun).length,
    [etkinBugun, tumGorevler],
  );
  const yerlestirilecekGorev = useMemo(
    () =>
      yerlestirilecekGorevId
        ? tumGorevler.find((g) => g.id === yerlestirilecekGorevId) ?? null
        : null,
    [tumGorevler, yerlestirilecekGorevId],
  );
  const odakGorevi = useMemo(
    () =>
      aktifOturum?.gorev_id
        ? tumGorevler.find((g) => g.id === aktifOturum.gorev_id) ?? null
        : null,
    [aktifOturum?.gorev_id, tumGorevler],
  );

  const tarihGezinmeGorunur = gorunum === 'bugun' || gorunum === 'hafta' || gorunum === 'ay';
  const baslik = useMemo(
    () => gorunumBasligi(gorunum, tarih, etkinBugun, darTelefon),
    [darTelefon, etkinBugun, gorunum, tarih],
  );
  // Dar ekranda görünen başlık kısalır; ekran okuyucu tam başlığı duyar.
  const tamBaslik = useMemo(
    () => gorunumBasligi(gorunum, tarih, etkinBugun, false),
    [etkinBugun, gorunum, tarih],
  );
  const oneriSayisi = veri?.oneri_sayisi ?? 0;

  const siradakiKartOgesi = (
    <SiradakiKart
      gorevler={tumGorevler}
      bugun={etkinBugun}
      aktifOturum={aktifOturum}
      onOdakBaslat={async (id) => {
        await eylemler.calismaBaslat(id);
        oturumuYukle();
      }}
      onOdakPenceresiAc={() => {
        setPlanlaDiyalogAcik(false);
        setOdakAcik(true);
      }}
      onGorevEkle={() => {
        setPlanlaDiyalogAcik(false);
        setHizliEkleVarsayilan({ gun: etkinBugun });
        setHizliEkleAcik(true);
      }}
    />
  );

  const planlanacaklarOgesi = (
    <Planlanacaklar
      gorevler={tumGorevler}
      projeler={projeler}
      gecikenSayisi={gecikenSayisi}
      dar={darEkran}
      onTarihsizEkle={() => {
        setPlanlaDiyalogAcik(false);
        eylemler.yeniOge({ tur: 'gorev' });
      }}
      onOgeAc={(secim) => {
        setPlanlaDiyalogAcik(false);
        eylemler.ogeAc(secim);
      }}
      onSaatSec={eylemler.yerlestirmeBaslat}
      onGecikenleriAc={() => {
        setPlanlaDiyalogAcik(false);
        setGecikenlerAcik(true);
      }}
      onPlanOnerisiAc={() => {
        setPlanlaDiyalogAcik(false);
        setPlanOneriIstegi(undefined);
        setPlanOneriAcik(true);
      }}
    />
  );

  return (
    <div ref={kokRef} className="tk">
      {asistanCalisiyor ? (
        <p className="tk-bant" role="status">
          Asistan takvimin üzerinde çalışıyor. Bitince değişiklikler burada görünecek.
        </p>
      ) : null}

      <header className="tk-ust">
        <div className="tk-marka">
          <TakvimIkonu ad="calendar-days" boyut={31} className="tk-marka-ikon" />
          <h1>Takvim</h1>
        </div>

        <nav className="tk-sekmeler" role="tablist" aria-label="Takvim görünümleri">
          {SEKMELER.map((sekme) => (
            <button
              key={sekme.id}
              type="button"
              role="tab"
              aria-selected={gorunum === sekme.id}
              className="tk-dugme"
              onClick={() => {
                setYerlestirilecekGorevId(null);
                parametreGuncelle(sekme.id, tarih);
              }}
            >
              {sekme.etiket}
            </button>
          ))}
        </nav>

        <div className="tk-araclar">
          <button
            type="button"
            className="tk-dugme tk-dugme--kare"
            aria-label="Temayı değiştir"
            title="Temayı değiştir"
            onClick={() => secimiAyarla(cozulenTema === 'acik' ? 'koyu' : 'acik')}
          >
            <TakvimIkonu ad={cozulenTema === 'acik' ? 'moon' : 'sun'} />
          </button>

          <button
            type="button"
            className={`tk-dugme tk-dugme--kare tk-zil ${yaklasanHatirlatmaVar ? 'tk-zil--uyari' : ''}`}
            aria-label="Hatırlatıcılar"
            title="Hatırlatıcılar"
            onClick={() => setZilAcik(true)}
          >
            <TakvimIkonu ad="bell" />
          </button>

          <button
            type="button"
            className={`tk-dugme tk-asistan-dugme ${asistanAcik ? 'tk-dugme--etkin' : ''}`}
            aria-label="Takvim asistanı"
            aria-expanded={asistanAcik}
            title="Takvim asistanı"
            onClick={() => setAsistanAcik((onceki) => !onceki)}
          >
            <TakvimIkonu ad="sparkles" />
            <span className="tk-masa">Asistan</span>
          </button>

          <button
            type="button"
            className="tk-dugme tk-dugme--ana"
            aria-label="Yeni ekle"
            onClick={() => {
              setHizliEkleVarsayilan({ gun: tarih });
              setHizliEkleAcik(true);
            }}
          >
            <TakvimIkonu ad="plus" />
            <span className="tk-ekle-etiket">Ekle</span>
          </button>
        </div>
      </header>

      {veri && veri.uyarilar.length > 0 && !uyarilarGizli ? (
        <div role="status" className="tk-bant tk-bant--uyari">
          <span>{veri.uyarilar.join(' · ')}</span>
          <button
            type="button"
            className="tk-dugme tk-dugme--kucuk"
            onClick={() => setUyarilarGizli(true)}
          >
            Gizle
          </button>
        </div>
      ) : null}

      <div className="tk-dis-govde">
        <div className={`tk-calisma ${gorunum === 'hafta' ? 'tk-calisma--hafta' : ''}`}>
          <aside className="tk-kenar" aria-label="Çalışma alanı">
            {siradakiKartOgesi}
            {planlanacaklarOgesi}
          </aside>

          <main className="tk-ana">
            <div className="tk-bar">
              {tarihGezinmeGorunur ? (
                <>
                  <button
                    type="button"
                    className="tk-dugme tk-dugme--kare"
                    aria-label="Önceki"
                    onClick={() => gezin(-1)}
                  >
                    <TakvimIkonu ad="chevron-left" />
                  </button>
                  <h2 aria-label={tamBaslik}>{baslik}</h2>
                  <button
                    type="button"
                    className="tk-dugme tk-dugme--kare"
                    aria-label="Sonraki"
                    onClick={() => gezin(1)}
                  >
                    <TakvimIkonu ad="chevron-right" />
                  </button>
                  <button
                    type="button"
                    className="tk-dugme tk-dugme--cerceve tk-dugme--kucuk"
                    onClick={() => parametreGuncelle(gorunum, bugunGun)}
                  >
                    Bugün
                  </button>
                </>
              ) : (
                <h2 aria-label={tamBaslik}>{baslik}</h2>
              )}

              <div className="tk-esne" />

              {oneriSayisi > 0 ? (
                <button
                  type="button"
                  className="tk-dugme tk-oneri-cip"
                  onClick={() => setOneriPaneliAcik(true)}
                >
                  {oneriSayisi} öneri bekliyor
                </button>
              ) : null}

              <button
                type="button"
                className="tk-dugme tk-dugme--etkin tk-mobil-planla"
                aria-label="Planlanacaklar"
                onClick={() => setPlanlaDiyalogAcik(true)}
              >
                <TakvimIkonu ad="inbox" />
                <span className="tk-mobil-planla-etiket">Planla</span>
                <span>{havuzSayisi}</span>
              </button>

              {gorunum === 'hafta' ? (
                <>
                  <button
                    type="button"
                    className="tk-dugme tk-dugme--kare"
                    aria-label="Haftalık yük"
                    title="Haftalık yük"
                    onClick={() => setYukPenceresiAcik(true)}
                  >
                    <TakvimIkonu ad="chart-no-axes-column" />
                  </button>
                  <button
                    type="button"
                    className="tk-dugme tk-dugme--kare"
                    aria-label="Saat aralığını değiştir"
                    aria-pressed={sikiGorunum}
                    title="Saat aralığını değiştir"
                    onClick={() => setSikiGorunum((s) => !s)}
                  >
                    <TakvimIkonu ad={sikiGorunum ? 'expand' : 'shrink'} />
                  </button>
                </>
              ) : null}

              {gorunum === 'hedefler' ? (
                <button
                  type="button"
                  className="tk-dugme tk-dugme--ana tk-dugme--kucuk tk-hedef-ekle-dugme"
                  onClick={() => eylemler.yeniOge({ tur: 'hedef' })}
                >
                  + Hedef
                </button>
              ) : null}
            </div>

            {yerlestirilecekGorev ? (
              <div className="tk-uyari-cubugu" role="status">
                <span>{yerlestirilecekGorev.baslik} için boş bir saate dokun.</span>
                <div className="tk-esne" />
                <button
                  type="button"
                  className="tk-dugme tk-dugme--kare"
                  aria-label="Vazgeç"
                  onClick={() => setYerlestirilecekGorevId(null)}
                >
                  <TakvimIkonu ad="x" />
                </button>
              </div>
            ) : null}

            <section className="tk-gorunum-alani" aria-label="Takvim içeriği">
              {yukleniyor && !veri && !bugunVeri ? (
                <div className="tk-iskelet" role="status" aria-live="polite">
                  <span>Takvim yükleniyor…</span>
                  <div className="tk-iskelet-satir" />
                  <div className="tk-iskelet-satir" />
                  <div className="tk-iskelet-satir" />
                </div>
              ) : hata && !veri && !bugunVeri ? (
                <div className="tk-durum">
                  <p role="alert" className="tk-uyari-metin">
                    {hata}
                  </p>
                  <button
                    type="button"
                    className="tk-dugme tk-dugme--cerceve"
                    onClick={() => void yenile(false)}
                  >
                    Tekrar dene
                  </button>
                </div>
              ) : (
                <>
                  {gorunum === 'bugun' && bugunVeri ? (
                    <BugunGorunumu
                      veri={bugunVeri}
                      eylemler={eylemler}
                      projeler={projeler}
                      ayarlar={ayarlar}
                      onDavetPlanla={onDavetPlanla}
                      onDavetKapat={onDavetKapat}
                      tarih={tarih}
                      aralikVeri={veri}
                      siradakiKart={darEkran && tarih === etkinBugun ? siradakiKartOgesi : undefined}
                    />
                  ) : null}

                  {gorunum === 'hafta' && veri ? (
                    <HaftaGorunumu
                      veri={veri}
                      eylemler={eylemler}
                      projeler={projeler}
                      ayarlar={ayarlar}
                      tarih={tarih}
                      yerlestirilecekGorevId={yerlestirilecekGorevId}
                      onYerlestirmeBitti={() => setYerlestirilecekGorevId(null)}
                      sikiGorunum={sikiGorunum}
                    />
                  ) : null}

                  {gorunum === 'ay' && veri ? (
                    <AyGorunumu
                      veri={veri}
                      eylemler={eylemler}
                      projeler={projeler}
                      ayarlar={ayarlar}
                      tarih={tarih}
                      yerlestirilecekGorevId={yerlestirilecekGorevId}
                      onYerlestirmeBitti={() => setYerlestirilecekGorevId(null)}
                    />
                  ) : null}

                  {gorunum === 'gorevler' && veri ? (
                    <GorevlerGorunumu
                      veri={veri}
                      eylemler={eylemler}
                      projeler={projeler}
                      ayarlar={ayarlar}
                      tarih={tarih}
                    />
                  ) : null}

                  {gorunum === 'hedefler' && veri ? (
                    <HedeflerGorunumu
                      veri={veri}
                      eylemler={eylemler}
                      projeler={projeler}
                      ayarlar={ayarlar}
                      tarih={tarih}
                    />
                  ) : null}
                </>
              )}
            </section>
          </main>
        </div>

        <AsistanPaneli
          acik={asistanAcik}
          yanPanel={genisAsistan}
          sohbetId={sohbetId}
          yukleniyor={sohbetYukleniyor}
          hata={sohbetHata}
          yenilemeAnahtari={sohbetYenileme}
          onTurDurumu={onTurDurumu}
          onTekrarDene={() => void takvimSohbetiniGarantile().catch(() => {})}
          onKapat={() => setAsistanAcik(false)}
        />
      </div>

      {planlaDiyalogAcik
        ? createPortal(
            <div
              className="tk-katman tk-diyalog-arka"
              role="presentation"
              onClick={(e) => {
                if (e.target === e.currentTarget) setPlanlaDiyalogAcik(false);
              }}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Günü planla"
                className="tk-diyalog"
              >
                <div className="tk-diyalog-ust">
                  <h2>Günü planla</h2>
                  <button
                    type="button"
                    className="tk-dugme tk-dugme--kare"
                    aria-label="Kapat"
                    onClick={() => setPlanlaDiyalogAcik(false)}
                  >
                    <TakvimIkonu ad="x" />
                  </button>
                </div>
                {siradakiKartOgesi}
                <div style={{ marginTop: 14 }}>{planlanacaklarOgesi}</div>
              </div>
            </div>,
            document.body,
          )
        : null}

      <OdakPenceresi
        acik={odakAcik}
        oturum={aktifOturum}
        gorev={odakGorevi}
        onGuncellendi={setAktifOturum}
        onGorevTamamla={(id) => eylemler.gorevTamamla(id, true)}
        onKapat={() => setOdakAcik(false)}
      />

      <PlanOneriPenceresi
        acik={planOneriAcik}
        istek={planOneriIstegi}
        ayarlar={ayarlar}
        projeler={projeler}
        bugun={etkinBugun}
        onOneriAl={eylemler.planOnerisiAl}
        onUygula={eylemler.planUygula}
        onKapat={() => setPlanOneriAcik(false)}
      />

      <GecikenlerPenceresi
        acik={gecikenlerAcik}
        gorevler={tumGorevler}
        projeler={projeler}
        bugun={etkinBugun}
        onOgeAc={eylemler.ogeAc}
        onTasi={eylemler.gorevTasi}
        onUygunSaatlerOner={(gorevIdler) => {
          setPlanOneriIstegi({ gorevler: gorevIdler });
          setPlanOneriAcik(true);
        }}
        onKapat={() => setGecikenlerAcik(false)}
      />

      <ZilPaneli
        acik={zilAcik}
        projeler={projeler}
        bugun={etkinBugun}
        onOgeAc={eylemler.ogeAc}
        onDegisti={hatirlatmaDurumunuGuncelle}
        onKapat={() => setZilAcik(false)}
      />

      <HaftalikYukPenceresi
        acik={yukPenceresiAcik}
        tarih={tarih}
        gunler={veri?.gunler ?? []}
        ayarlar={ayarlar}
        onGunSec={(gun) => eylemler.tarihSec(gun, 'bugun')}
        onPlanOnerisiAc={() => {
          setPlanOneriIstegi(undefined);
          setPlanOneriAcik(true);
        }}
        onKapat={() => setYukPenceresiAcik(false)}
      />

      {duzenleyiciSecim && veri ? (
        <OgeDuzenleyici
          secim={duzenleyiciSecim}
          veri={veri}
          ayarlar={ayarlar}
          projeler={projeler}
          onGorevKaydet={onGorevKaydet}
          onEtkinlikKaydet={onEtkinlikKaydet}
          onHedefKaydet={onHedefKaydet}
          onSil={onSil}
          onCalismaBaslat={eylemler.calismaBaslat}
          onKapat={() => setDuzenleyiciSecim(null)}
        />
      ) : null}

      <HizliEkle
        acik={hizliEkleAcik}
        varsayilan={hizliEkleVarsayilan}
        projeler={projeler}
        bugun={etkinBugun}
        ayarlar={ayarlar}
        onGorevEkle={onHizliGorevEkle}
        onEtkinlikEkle={onHizliEtkinlikEkle}
        onHedefEkle={onHizliHedefEkle}
        onAyrintili={onHizliAyrintili}
        onKapat={() => setHizliEkleAcik(false)}
      />

      {veri ? (
        <OneriPaneli
          acik={oneriPaneliAcik}
          veri={veri}
          projeler={projeler}
          onTekOnayla={(oge) => eylemler.oneriOnayla([oge])}
          onTekReddet={(oge) => eylemler.oneriReddet([oge])}
          onHepsiniOnayla={onHepsiniOnayla}
          onHepsiniReddet={onHepsiniReddet}
          onGuneGit={(gun) => onTarihSec(gun, gorunum === 'ay' ? 'ay' : 'hafta')}
          onKapat={() => setOneriPaneliAcik(false)}
        />
      ) : null}

      {geriAlma || bildirim
        ? createPortal(
            <div
              className="tk-katman tk-toast"
              role={bildirim && !geriAlma ? 'alert' : 'status'}
              aria-live="polite"
            >
              <span>{geriAlma ? geriAlma.mesaj : bildirim}</span>
              {geriAlma ? (
                <button
                  type="button"
                  className="tk-dugme"
                  onClick={() => void geriAl()}
                >
                  Geri al
                </button>
              ) : (
                <button
                  type="button"
                  className="tk-dugme"
                  onClick={bildirimiKapat}
                >
                  Kapat
                </button>
              )}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

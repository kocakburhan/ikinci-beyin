import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  ApiHatasi,
  haritaSohbetiniAc,
  haritayiGetir,
  haritayiKaydet,
  projeyiGetir,
  type ZihinHaritasi,
} from '../../api';
import { Dugme, Kart } from '../../bilesenler';
import { wikiVarSorgula } from '../ansiklopedi/api';
import { atifAdresiniOlustur, wikiYolundanAdrese } from '../ansiklopedi/yardimcilar';
import { HaritaDuzenleyici } from './HaritaDuzenleyici';
import { HaritaSohbetPaneli } from './HaritaSohbetPaneli';
import { HaritaTuvali } from './HaritaTuvali';
import {
  altDalEkle,
  altKutular,
  bekleyenOneriler,
  dugumGuncelle,
  dugumSil,
  kardesSirasi,
  kardesSirasiDegistir,
  kayitOlustur,
  okEkle,
  okGuncelle,
  okOneriOnayla,
  okOneriReddet,
  okSil,
  oneriOnayla,
  oneriReddet,
  tasi,
} from './haritaIslemleri';
import { dalRengiBul, HAZIR_RENKLER } from './haritaRenkleri';
import type {
  DugumDegisikligi,
  HaritaTuvaliTutamaci,
  HaritaVerisi,
  KutuEylemi,
  TuvalKipi,
} from './tipler';
import './sayfa.css';

const KAYDETME_GECIKMESI_MS = 800;
const EN_FAZLA_GECMIS = 30;
const BIRLESME_SURESI_MS = 1000;
const SOHBET_PANEL_ANAHTARI = 'harita-sohbet-acik';
const ATIF_DESEN = /^\[?@([a-zA-Z0-9._-]+)(?:\s*,\s*([^\]]+))?\]?$/;

type KayitDurumu = 'bosta' | 'bekliyor' | 'kaydediliyor' | 'kaydedildi' | 'hata';

function katliAnahtari(projeId: string, haritaId: string): string {
  return `harita-katli:${projeId}:${haritaId}`;
}

function katlananlariOku(projeId: string, haritaId: string): Set<string> {
  try {
    const ham = window.localStorage.getItem(katliAnahtari(projeId, haritaId));
    if (!ham) return new Set();
    const dizi = JSON.parse(ham) as unknown;
    if (!Array.isArray(dizi)) return new Set();
    return new Set(dizi.filter((x): x is string => typeof x === 'string'));
  } catch {
    return new Set();
  }
}

function katlananlariKaydet(projeId: string, haritaId: string, kume: ReadonlySet<string>): void {
  try {
    window.localStorage.setItem(
      katliAnahtari(projeId, haritaId),
      JSON.stringify(Array.from(kume)),
    );
  } catch {
    // Depolama doluysa ya da engelliyse sessizce geçilir.
  }
}

function sohbetPanelTercihiOku(): boolean {
  try {
    const ham = window.localStorage.getItem(SOHBET_PANEL_ANAHTARI);
    return ham === null ? true : ham === '1';
  } catch {
    return true;
  }
}

function sohbetPanelTercihiKaydet(acik: boolean): void {
  try {
    window.localStorage.setItem(SOHBET_PANEL_ANAHTARI, acik ? '1' : '0');
  } catch {
    // Sessizce geçilir.
  }
}

function genisEkranMi(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return true;
  }
  return window.matchMedia('(min-width: 900px)').matches;
}

function haritaVerisiAyniMi(a: HaritaVerisi, b: HaritaVerisi): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function dosyaAdiTemizle(baslik: string): string {
  const temiz = baslik.trim().replace(/[\\/:*?"<>|]+/g, '-');
  return temiz || 'zihin-haritasi';
}

export default function HaritaSayfasi() {
  const { id: projeId, harita: haritaId } = useParams<{ id: string; harita: string }>();
  const navigate = useNavigate();

  const [yukleniyor, setYukleniyor] = useState(true);
  const [bulunamadi, setBulunamadi] = useState(false);
  const [sayfaHata, setSayfaHata] = useState<string | null>(null);

  const [veri, setVeri] = useState<HaritaVerisi>({ dugumler: [], oklar: [] });
  const [surum, setSurum] = useState('');
  const [haritaBasligi, setHaritaBasligi] = useState('');
  const [uyarilar, setUyarilar] = useState<string[]>([]);
  const [uyarilarAcik, setUyarilarAcik] = useState(true);
  const [projeTuru, setProjeTuru] = useState<string>('genel');
  const [sohbetId, setSohbetId] = useState<number | null>(null);

  const [seciliId, setSeciliId] = useState<string | null>(null);
  const [katlananlar, setKatlananlar] = useState<Set<string>>(() =>
    projeId && haritaId ? katlananlariOku(projeId, haritaId) : new Set(),
  );
  const [kip, setKip] = useState<TuvalKipi>('duzenle');
  const [acilanlar, setAcilanlar] = useState<Set<string>>(() => new Set());
  const [okKaynagi, setOkKaynagi] = useState<string | null>(null);
  const [duzenlenenId, setDuzenlenenId] = useState<string | null>(null);
  const [renkOdakli, setRenkOdakli] = useState(false);

  const [geriYigin, setGeriYigin] = useState<HaritaVerisi[]>([]);
  const [ileriYigin, setIleriYigin] = useState<HaritaVerisi[]>([]);

  const [kayitDurumu, setKayitDurumu] = useState<KayitDurumu>('bosta');
  const [kayitHatasi, setKayitHatasi] = useState<string | null>(null);
  const [bildirim, setBildirim] = useState<string | null>(null);

  const [genisEkran, setGenisEkran] = useState<boolean>(genisEkranMi);
  const [sohbetPaneliAcik, setSohbetPaneliAcik] = useState<boolean>(sohbetPanelTercihiOku);
  const [aktifSekme, setAktifSekme] = useState<'harita' | 'sohbet'>('harita');

  const [disaAktarAcik, setDisaAktarAcik] = useState(false);
  const [silmeOnayi, setSilmeOnayi] = useState<{ dugumId: string; altSayisi: number } | null>(null);
  const [yeniOkDiyalogu, setYeniOkDiyalogu] = useState<{
    kaynak: string;
    hedef: string;
    etiket: string;
  } | null>(null);
  const [okDuzenleDiyalogu, setOkDuzenleDiyalogu] = useState<{
    okId: string;
    etiket: string;
  } | null>(null);

  const tuvalRef = useRef<HaritaTuvaliTutamaci | null>(null);
  const veriRef = useRef<HaritaVerisi>(veri);
  const surumRef = useRef<string>(surum);
  const kipRef = useRef<TuvalKipi>(kip);
  const oncekiKipRef = useRef<'duzenle' | 'sina'>('duzenle');
  const oneriSirasiRef = useRef(0);
  const sonAdimRef = useRef<{ anahtar: string | null; zaman: number }>({
    anahtar: null,
    zaman: 0,
  });

  const zamanlayiciRef = useRef<number | null>(null);
  const kayitSuruyorRef = useRef(false);
  const tekrarKaydetRef = useRef(false);
  const bekleyenDegisiklikRef = useRef(false);
  const disaAktarRef = useRef<HTMLDivElement | null>(null);

  veriRef.current = veri;
  surumRef.current = surum;
  kipRef.current = kip;

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 900px)');
    const degisti = (e: MediaQueryListEvent) => setGenisEkran(e.matches);
    setGenisEkran(mq.matches);
    mq.addEventListener('change', degisti);
    return () => mq.removeEventListener('change', degisti);
  }, []);

  useEffect(() => {
    if (!disaAktarAcik) return;
    function disariTiklandi(e: MouseEvent) {
      if (disaAktarRef.current && !disaAktarRef.current.contains(e.target as Node)) {
        setDisaAktarAcik(false);
      }
    }
    function tusBasildi(e: KeyboardEvent) {
      if (e.key === 'Escape') setDisaAktarAcik(false);
    }
    document.addEventListener('mousedown', disariTiklandi);
    document.addEventListener('keydown', tusBasildi);
    return () => {
      document.removeEventListener('mousedown', disariTiklandi);
      document.removeEventListener('keydown', tusBasildi);
    };
  }, [disaAktarAcik]);

  const haritaYanitiniUygula = useCallback((yanit: ZihinHaritasi) => {
    const yeniVeri: HaritaVerisi = { dugumler: yanit.dugumler, oklar: yanit.oklar };
    veriRef.current = yeniVeri;
    surumRef.current = yanit.surum;
    setVeri(yeniVeri);
    setSurum(yanit.surum);
    setHaritaBasligi(yanit.baslik);
    setUyarilar(yanit.uyarilar);
    setUyarilarAcik(yanit.uyarilar.length > 0);
    if (yanit.sohbet_id !== null) {
      setSohbetId(yanit.sohbet_id);
    }
  }, []);

  const haritayiYenidenYukle = useCallback(async () => {
    if (!projeId || !haritaId) return;
    try {
      const yanit = await haritayiGetir(projeId, haritaId);
      haritaYanitiniUygula(yanit);
    } catch {
      // Yeniden yükleme başarısız olursa mevcut görünüm korunur.
    }
  }, [haritaId, haritaYanitiniUygula, projeId]);

  const yukle = useCallback(async (signal?: AbortSignal) => {
    if (!projeId || !haritaId) {
      setYukleniyor(false);
      setBulunamadi(true);
      return;
    }

    setYukleniyor(true);
    setBulunamadi(false);
    setSayfaHata(null);
    setBildirim(null);
    setKatlananlar(katlananlariOku(projeId, haritaId));
    setGeriYigin([]);
    setIleriYigin([]);
    setSeciliId(null);
    setDuzenlenenId(null);
    setOkKaynagi(null);
    setKayitDurumu('bosta');
    setKayitHatasi(null);

    try {
      const yanit = await haritayiGetir(projeId, haritaId, signal);
      if (signal?.aborted) return;
      haritaYanitiniUygula(yanit);

      void projeyiGetir(projeId)
        .then((p) => {
          if (!signal?.aborted) setProjeTuru(p.tur);
        })
        .catch(() => {
          // Proje türü alınamazsa genel varsayılır.
        });

      void haritaSohbetiniAc(projeId, haritaId)
        .then((sohbet) => {
          if (!signal?.aborted) setSohbetId(sohbet.id);
        })
        .catch(() => {
          // Sohbet alınamazsa panel sohbet olmadan bekler.
        });
    } catch (err) {
      if (signal?.aborted) return;
      if (err instanceof ApiHatasi && err.durum === 404) {
        setBulunamadi(true);
      } else {
        setSayfaHata(err instanceof ApiHatasi ? err.mesaj : 'Zihin haritası yüklenemedi.');
      }
    } finally {
      if (!signal?.aborted) {
        setYukleniyor(false);
      }
    }
  }, [haritaId, haritaYanitiniUygula, projeId]);

  useEffect(() => {
    const denetleyici = new AbortController();
    void yukle(denetleyici.signal);
    return () => {
      denetleyici.abort();
      if (zamanlayiciRef.current !== null) {
        window.clearTimeout(zamanlayiciRef.current);
        zamanlayiciRef.current = null;
      }
    };
  }, [yukle]);

  // Sayfa görünür olunca bekleyen yerel değişiklik yoksa son hâli yeniden yükle.
  useEffect(() => {
    function gorunurlukDegisti() {
      if (
        document.visibilityState === 'visible' &&
        !bekleyenDegisiklikRef.current &&
        !kayitSuruyorRef.current &&
        zamanlayiciRef.current === null
      ) {
        void haritayiYenidenYukle();
      }
    }
    document.addEventListener('visibilitychange', gorunurlukDegisti);
    return () => document.removeEventListener('visibilitychange', gorunurlukDegisti);
  }, [haritayiYenidenYukle]);

  const kaydetmeyiCalistir = useCallback(async () => {
    if (!projeId || !haritaId) return;
    if (kayitSuruyorRef.current) {
      tekrarKaydetRef.current = true;
      return;
    }

    kayitSuruyorRef.current = true;
    tekrarKaydetRef.current = false;
    bekleyenDegisiklikRef.current = false;

    const gonderilenVeri = veriRef.current;
    setKayitDurumu('kaydediliyor');
    setKayitHatasi(null);

    try {
      const kayit = kayitOlustur(gonderilenVeri, surumRef.current);
      const yanit = await haritayiKaydet(projeId, haritaId, kayit);
      surumRef.current = yanit.surum;
      setSurum(yanit.surum);
      setHaritaBasligi(yanit.baslik);

      const yanitVerisi: HaritaVerisi = { dugumler: yanit.dugumler, oklar: yanit.oklar };
      if (
        !tekrarKaydetRef.current &&
        veriRef.current === gonderilenVeri &&
        !haritaVerisiAyniMi(yanitVerisi, veriRef.current)
      ) {
        veriRef.current = yanitVerisi;
        setVeri(yanitVerisi);
      }

      kayitSuruyorRef.current = false;
      if (tekrarKaydetRef.current) {
        void kaydetmeyiCalistir();
      } else {
        setKayitDurumu('kaydedildi');
      }
    } catch (err) {
      kayitSuruyorRef.current = false;
      if (err instanceof ApiHatasi && err.durum === 409 && err.kod === 'harita_degismis') {
        tekrarKaydetRef.current = false;
        bekleyenDegisiklikRef.current = false;
        if (zamanlayiciRef.current !== null) {
          window.clearTimeout(zamanlayiciRef.current);
          zamanlayiciRef.current = null;
        }
        setKayitDurumu('bosta');
        setKayitHatasi(null);
        setBildirim('Harita bu sırada değişti. Son hâli yüklendi.');
        await haritayiYenidenYukle();
      } else {
        setKayitDurumu('hata');
        setKayitHatasi(err instanceof ApiHatasi ? err.mesaj : 'Harita kaydedilemedi.');
      }
    }
  }, [haritaId, haritayiYenidenYukle, projeId]);

  const kaydetmeyiPlanla = useCallback(() => {
    bekleyenDegisiklikRef.current = true;
    setKayitDurumu((onceki) => (onceki === 'kaydediliyor' ? onceki : 'bekliyor'));
    setKayitHatasi(null);

    if (kayitSuruyorRef.current) {
      tekrarKaydetRef.current = true;
      return;
    }

    if (zamanlayiciRef.current !== null) {
      window.clearTimeout(zamanlayiciRef.current);
    }
    zamanlayiciRef.current = window.setTimeout(() => {
      zamanlayiciRef.current = null;
      void kaydetmeyiCalistir();
    }, KAYDETME_GECIKMESI_MS);
  }, [kaydetmeyiCalistir]);

  const yerelDegisiklikUygula = useCallback(
    (yeniVeri: HaritaVerisi, birlesmeAnahtari: string | null = null) => {
      const mevcut = veriRef.current;
      if (yeniVeri === mevcut) return;

      const simdi = Date.now();
      const birlesir =
        birlesmeAnahtari !== null &&
        sonAdimRef.current.anahtar === birlesmeAnahtari &&
        simdi - sonAdimRef.current.zaman <= BIRLESME_SURESI_MS;

      if (!birlesir) {
        setGeriYigin((onceki) => [...onceki, mevcut].slice(-EN_FAZLA_GECMIS));
        setIleriYigin([]);
      }
      sonAdimRef.current = { anahtar: birlesmeAnahtari, zaman: simdi };

      veriRef.current = yeniVeri;
      setVeri(yeniVeri);
      kaydetmeyiPlanla();
    },
    [kaydetmeyiPlanla],
  );

  const geriAl = useCallback(() => {
    if (kipRef.current !== 'duzenle') return;
    setGeriYigin((onceki) => {
      if (onceki.length === 0) return onceki;
      const hedef = onceki[onceki.length - 1];
      const simdiki = veriRef.current;
      setIleriYigin((ileri) => [...ileri, simdiki].slice(-EN_FAZLA_GECMIS));
      sonAdimRef.current = { anahtar: null, zaman: 0 };
      veriRef.current = hedef;
      setVeri(hedef);
      kaydetmeyiPlanla();
      return onceki.slice(0, -1);
    });
  }, [kaydetmeyiPlanla]);

  const yinele = useCallback(() => {
    if (kipRef.current !== 'duzenle') return;
    setIleriYigin((onceki) => {
      if (onceki.length === 0) return onceki;
      const hedef = onceki[onceki.length - 1];
      const simdiki = veriRef.current;
      setGeriYigin((geri) => [...geri, simdiki].slice(-EN_FAZLA_GECMIS));
      sonAdimRef.current = { anahtar: null, zaman: 0 };
      veriRef.current = hedef;
      setVeri(hedef);
      kaydetmeyiPlanla();
      return onceki.slice(0, -1);
    });
  }, [kaydetmeyiPlanla]);

  const onTurDurumu = useCallback(
    (suruyor: boolean) => {
      if (suruyor) {
        if (kipRef.current !== 'kilitli') {
          oncekiKipRef.current = kipRef.current;
        }
        setKip('kilitli');
        setDuzenlenenId(null);
        setOkKaynagi(null);
      } else {
        setKip(oncekiKipRef.current);
        void haritayiYenidenYukle();
      }
    },
    [haritayiYenidenYukle],
  );

  const onEylem = useCallback(
    (eylem: KutuEylemi, id: string) => {
      if (kipRef.current !== 'duzenle') return;
      switch (eylem) {
        case 'alt-dal': {
          const { veri: yeniVeri, id: yeniId } = altDalEkle(veriRef.current, id);
          yerelDegisiklikUygula(yeniVeri);
          setSeciliId(yeniId);
          setDuzenlenenId(yeniId);
          setRenkOdakli(false);
          break;
        }
        case 'duzenle': {
          setSeciliId(id);
          setDuzenlenenId(id);
          setRenkOdakli(false);
          break;
        }
        case 'renk': {
          setSeciliId(id);
          setDuzenlenenId(id);
          setRenkOdakli(true);
          break;
        }
        case 'ok': {
          setOkKaynagi(id);
          setDuzenlenenId(null);
          break;
        }
        case 'katla': {
          setKatlananlar((onceki) => {
            const yeni = new Set(onceki);
            if (yeni.has(id)) {
              yeni.delete(id);
            } else {
              yeni.add(id);
            }
            if (projeId && haritaId) {
              katlananlariKaydet(projeId, haritaId, yeni);
            }
            return yeni;
          });
          break;
        }
        case 'sil': {
          const dugum = veriRef.current.dugumler.find((d) => d.id === id);
          if (!dugum || dugum.ust === null) return;
          const altSayisi = altKutular(veriRef.current, id).length;
          setSilmeOnayi({ dugumId: id, altSayisi });
          break;
        }
      }
    },
    [haritaId, projeId, yerelDegisiklikUygula],
  );

  const silmeyiOnayla = useCallback(() => {
    if (!silmeOnayi) return;
    const { dugumId } = silmeOnayi;
    const yeniVeri = dugumSil(veriRef.current, dugumId);
    yerelDegisiklikUygula(yeniVeri);
    if (seciliId === dugumId || !yeniVeri.dugumler.some((d) => d.id === seciliId)) {
      setSeciliId(null);
    }
    if (duzenlenenId === dugumId || !yeniVeri.dugumler.some((d) => d.id === duzenlenenId)) {
      setDuzenlenenId(null);
    }
    setSilmeOnayi(null);
  }, [duzenlenenId, seciliId, silmeOnayi, yerelDegisiklikUygula]);

  const onOkHedefi = useCallback(
    (hedefId: string) => {
      if (!okKaynagi || hedefId === okKaynagi) {
        setOkKaynagi(null);
        return;
      }
      setYeniOkDiyalogu({ kaynak: okKaynagi, hedef: hedefId, etiket: '' });
      setOkKaynagi(null);
    },
    [okKaynagi],
  );

  const yeniOkuKaydet = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      if (!yeniOkDiyalogu) return;
      const { veri: yeniVeri, id } = okEkle(
        veriRef.current,
        yeniOkDiyalogu.kaynak,
        yeniOkDiyalogu.hedef,
        yeniOkDiyalogu.etiket,
      );
      if (id !== null) {
        yerelDegisiklikUygula(yeniVeri);
      }
      setYeniOkDiyalogu(null);
    },
    [yeniOkDiyalogu, yerelDegisiklikUygula],
  );

  const onOkSec = useCallback((okId: string) => {
    if (kipRef.current !== 'duzenle') return;
    const ok = veriRef.current.oklar.find((o) => o.id === okId);
    if (!ok) return;
    setOkDuzenleDiyalogu({ okId, etiket: ok.etiket });
  }, []);

  const okEtiketiniKaydet = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      if (!okDuzenleDiyalogu) return;
      yerelDegisiklikUygula(
        okGuncelle(veriRef.current, okDuzenleDiyalogu.okId, okDuzenleDiyalogu.etiket),
      );
      setOkDuzenleDiyalogu(null);
    },
    [okDuzenleDiyalogu, yerelDegisiklikUygula],
  );

  const seciliOkuSil = useCallback(() => {
    if (!okDuzenleDiyalogu) return;
    yerelDegisiklikUygula(okSil(veriRef.current, okDuzenleDiyalogu.okId));
    setOkDuzenleDiyalogu(null);
  }, [okDuzenleDiyalogu, yerelDegisiklikUygula]);

  const onTasi = useCallback(
    (id: string, yeniUst: string) => {
      if (kipRef.current !== 'duzenle') return;
      yerelDegisiklikUygula(tasi(veriRef.current, id, yeniUst));
    },
    [yerelDegisiklikUygula],
  );

  const onOneriOnayla = useCallback(
    (id: string) => {
      if (kipRef.current !== 'duzenle') return;
      yerelDegisiklikUygula(oneriOnayla(veriRef.current, id));
    },
    [yerelDegisiklikUygula],
  );

  const onOneriReddet = useCallback(
    (id: string) => {
      if (kipRef.current !== 'duzenle') return;
      const yeniVeri = oneriReddet(veriRef.current, id);
      yerelDegisiklikUygula(yeniVeri);
      if (seciliId === id) setSeciliId(null);
      if (duzenlenenId === id) setDuzenlenenId(null);
    },
    [duzenlenenId, seciliId, yerelDegisiklikUygula],
  );

  const onOkOneriOnayla = useCallback(
    (okId: string) => {
      if (kipRef.current !== 'duzenle') return;
      yerelDegisiklikUygula(okOneriOnayla(veriRef.current, okId));
    },
    [yerelDegisiklikUygula],
  );

  const onOkOneriReddet = useCallback(
    (okId: string) => {
      if (kipRef.current !== 'duzenle') return;
      yerelDegisiklikUygula(okOneriReddet(veriRef.current, okId));
    },
    [yerelDegisiklikUygula],
  );

  const onSinaAc = useCallback((id: string) => {
    setAcilanlar((onceki) => {
      if (onceki.has(id)) return onceki;
      const yeni = new Set(onceki);
      yeni.add(id);
      return yeni;
    });
  }, []);

  const onAnsiklopediAc = useCallback(
    (sayfaId: string) => {
      void wikiVarSorgula([sayfaId])
        .then((sayfalar) => {
          const yol = sayfalar[sayfaId];
          const adres = yol ? wikiYolundanAdrese(yol) : null;
          void navigate(adres ?? `/ansiklopedi?q=${encodeURIComponent(sayfaId)}`);
        })
        .catch(() => {
          void navigate(`/ansiklopedi?q=${encodeURIComponent(sayfaId)}`);
        });
    },
    [navigate],
  );

  const onKaynakAc = useCallback(
    (atif: string) => {
      const eslesme = ATIF_DESEN.exec(atif.trim());
      if (!eslesme) return;
      const citekey = eslesme[1];
      const konum = eslesme[2]?.trim() || undefined;
      void navigate(atifAdresiniOlustur({ citekey, konum }));
    },
    [navigate],
  );

  const oneriListesi = useMemo(() => bekleyenOneriler(veri), [veri]);

  const siradakiOneriyeGit = useCallback(() => {
    if (oneriListesi.length === 0) return;
    const indeks = oneriSirasiRef.current % oneriListesi.length;
    oneriSirasiRef.current = indeks + 1;
    const oneri = oneriListesi[indeks];
    if (oneri.tur === 'dugum') {
      setSeciliId(oneri.id);
      tuvalRef.current?.odakla(oneri.id);
    } else {
      const ok = veriRef.current.oklar.find((o) => o.id === oneri.id);
      if (ok) {
        setSeciliId(ok.kaynak);
        tuvalRef.current?.odakla(ok.kaynak);
      }
    }
  }, [oneriListesi]);

  const sinaBaslat = useCallback(() => {
    if (kipRef.current === 'kilitli') return;
    if (kipRef.current === 'sina') {
      setKip('duzenle');
      setAcilanlar(new Set());
      return;
    }
    setKip('sina');
    setAcilanlar(new Set());
    setSeciliId(null);
    setDuzenlenenId(null);
    setOkKaynagi(null);
  }, []);

  const sinaHepsiniGoster = useCallback(() => {
    const hepsi = new Set(
      veriRef.current.dugumler.filter((d) => !d.oneri).map((d) => d.id),
    );
    setAcilanlar(hepsi);
  }, []);

  const sinaBitir = useCallback(() => {
    setKip('duzenle');
    setAcilanlar(new Set());
  }, []);

  const resimIndir = useCallback(async () => {
    setDisaAktarAcik(false);
    if (!tuvalRef.current) return;
    try {
      const blob = await tuvalRef.current.pngOlustur();
      const url = URL.createObjectURL(blob);
      const baglanti = document.createElement('a');
      const baslik =
        veriRef.current.dugumler.find((d) => d.ust === null)?.baslik || haritaBasligi;
      baglanti.href = url;
      baglanti.download = `${dosyaAdiTemizle(baslik)}.png`;
      document.body.appendChild(baglanti);
      baglanti.click();
      baglanti.remove();
      URL.revokeObjectURL(url);
    } catch {
      setBildirim('Resim oluşturulamadı.');
    }
  }, [haritaBasligi]);

  const pdfYazdir = useCallback(() => {
    setDisaAktarAcik(false);
    window.print();
  }, []);

  const sohbetPaneliniDegistir = useCallback(() => {
    setSohbetPaneliAcik((onceki) => {
      const yeni = !onceki;
      sohbetPanelTercihiKaydet(yeni);
      return yeni;
    });
  }, []);

  const duzenlenenDugum = useMemo(
    () =>
      duzenlenenId && kip === 'duzenle'
        ? (veri.dugumler.find((d) => d.id === duzenlenenId) ?? null)
        : null,
    [duzenlenenId, kip, veri.dugumler],
  );

  const duzenlenenSira = useMemo(
    () => (duzenlenenDugum ? kardesSirasi(veri, duzenlenenDugum.id) : { ilk: true, son: true }),
    [duzenlenenDugum, veri],
  );

  const duzenlenenDalRengi = useMemo(() => {
    if (!duzenlenenDugum) return HAZIR_RENKLER[0].hex;
    return dalRengiBul(veri.dugumler, duzenlenenDugum.id) ?? HAZIR_RENKLER[0].hex;
  }, [duzenlenenDugum, veri.dugumler]);

  const onDuzenleyiciDegistir = useCallback(
    (degisiklik: DugumDegisikligi) => {
      if (!duzenlenenId || kipRef.current !== 'duzenle') return;
      const alanlar = Object.keys(degisiklik).sort().join(',');
      const anahtar = alanlar ? `dugum:${duzenlenenId}:${alanlar}` : null;
      yerelDegisiklikUygula(dugumGuncelle(veriRef.current, duzenlenenId, degisiklik), anahtar);
    },
    [duzenlenenId, yerelDegisiklikUygula],
  );

  const onDuzenleyiciSiraDegistir = useCallback(
    (yon: -1 | 1) => {
      if (!duzenlenenId || kipRef.current !== 'duzenle') return;
      yerelDegisiklikUygula(kardesSirasiDegistir(veriRef.current, duzenlenenId, yon));
    },
    [duzenlenenId, yerelDegisiklikUygula],
  );

  if (yukleniyor) {
    return (
      <section className="mx-auto flex max-w-4xl flex-col gap-4 py-6">
        <p role="status" aria-live="polite" className="m-0 text-[15px] text-ikincil">
          Zihin haritası yükleniyor…
        </p>
      </section>
    );
  }

  if (bulunamadi) {
    return (
      <section className="mx-auto flex max-w-4xl flex-col gap-4">
        <Link
          to={projeId ? `/projeler/${encodeURIComponent(projeId)}` : '/projeler'}
          className="text-[14px] font-semibold"
        >
          ← Projeye dön
        </Link>
        <Kart className="flex flex-col gap-3">
          <h1 className="m-0 text-[18px] font-bold text-metin">Zihin haritası bulunamadı</h1>
          <p className="m-0 text-[15px] text-ikincil">
            Aradığın harita silinmiş ya da adresi yanlış olabilir.
          </p>
        </Kart>
      </section>
    );
  }

  if (sayfaHata) {
    return (
      <section className="mx-auto flex max-w-4xl flex-col gap-4">
        <Link
          to={projeId ? `/projeler/${encodeURIComponent(projeId)}` : '/projeler'}
          className="text-[14px] font-semibold"
        >
          ← Projeye dön
        </Link>
        <Kart className="flex flex-col items-start gap-3">
          <p role="alert" className="m-0 text-[15px] font-medium text-hata">
            {sayfaHata}
          </p>
          <Dugme tur="sade" onClick={() => void yukle()}>
            Tekrar dene
          </Dugme>
        </Kart>
      </section>
    );
  }

  const kokBaslik =
    veri.dugumler.find((d) => d.ust === null)?.baslik || haritaBasligi || 'Zihin haritası';
  const kayitMetni =
    kayitDurumu === 'kaydediliyor'
      ? 'Kaydediliyor…'
      : kayitDurumu === 'kaydedildi'
        ? 'Kaydedildi'
        : kayitDurumu === 'hata'
          ? (kayitHatasi ?? 'Kaydedilemedi')
          : null;

  const tuvalGorunur = genisEkran || aktifSekme === 'harita';
  const sohbetGorunur = genisEkran ? sohbetPaneliAcik : aktifSekme === 'sohbet';

  return (
    <section aria-label="Zihin haritası" className="harita-sayfasi">
      <header className="harita-ust-cubuk">
        <div className="harita-ust-sol">
          <Link
            to={`/projeler/${encodeURIComponent(projeId ?? '')}`}
            aria-label="Projeye dön"
            className="harita-geri-bag"
          >
            ← Geri
          </Link>
          <div className="harita-baslik-sarici">
            <h1 className="harita-baslik">{kokBaslik}</h1>
            {kayitMetni ? (
              <span
                role={kayitDurumu === 'hata' ? 'alert' : 'status'}
                aria-live="polite"
                className={`harita-kayit-durumu ${
                  kayitDurumu === 'hata' ? 'harita-kayit-durumu--hata' : ''
                }`}
              >
                {kayitMetni}
              </span>
            ) : null}
          </div>
        </div>

        <div className="harita-ust-eylemler">
          {oneriListesi.length > 0 && kip !== 'sina' ? (
            <button
              type="button"
              className="harita-oneri-cipi"
              onClick={siradakiOneriyeGit}
            >
              {oneriListesi.length} öneri bekliyor
            </button>
          ) : null}

          <button
            type="button"
            className="harita-arac-dugme"
            onClick={geriAl}
            disabled={geriYigin.length === 0 || kip !== 'duzenle'}
            aria-label="Geri al"
          >
            Geri al
          </button>

          <button
            type="button"
            className="harita-arac-dugme"
            onClick={yinele}
            disabled={ileriYigin.length === 0 || kip !== 'duzenle'}
            aria-label="Yinele"
          >
            Yinele
          </button>

          <button
            type="button"
            className={`harita-arac-dugme ${kip === 'sina' ? 'harita-arac-dugme--etkin' : ''}`}
            onClick={sinaBaslat}
            disabled={kip === 'kilitli'}
            aria-pressed={kip === 'sina'}
          >
            Kendini sına
          </button>

          <div className="harita-menu-sarici" ref={disaAktarRef}>
            <button
              type="button"
              className="harita-arac-dugme"
              aria-haspopup="menu"
              aria-expanded={disaAktarAcik}
              onClick={() => setDisaAktarAcik((onceki) => !onceki)}
            >
              Dışa aktar
            </button>
            {disaAktarAcik ? (
              <div role="menu" className="harita-acilir-menu">
                <button
                  type="button"
                  role="menuitem"
                  className="harita-acilir-menu-oge"
                  onClick={() => void resimIndir()}
                >
                  Resim
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="harita-acilir-menu-oge"
                  onClick={pdfYazdir}
                >
                  PDF
                </button>
              </div>
            ) : null}
          </div>

          <button
            type="button"
            className="harita-arac-dugme"
            onClick={() => tuvalRef.current?.ortala()}
          >
            Ortala
          </button>

          {genisEkran ? (
            <button
              type="button"
              className={`harita-arac-dugme ${sohbetPaneliAcik ? 'harita-arac-dugme--etkin' : ''}`}
              aria-pressed={sohbetPaneliAcik}
              onClick={sohbetPaneliniDegistir}
            >
              Sohbet
            </button>
          ) : null}
        </div>
      </header>

      {kip === 'kilitli' ? (
        <div role="status" aria-live="polite" className="harita-bant harita-bant--kilit">
          <span>Yapay zekâ haritaya bakıyor…</span>
        </div>
      ) : null}

      {bildirim ? (
        <div role="status" aria-live="polite" className="harita-bant harita-bant--bildirim">
          <span>{bildirim}</span>
          <button
            type="button"
            className="harita-bant-kapat"
            onClick={() => setBildirim(null)}
          >
            Tamam
          </button>
        </div>
      ) : null}

      {uyarilar.length > 0 && uyarilarAcik ? (
        <div role="status" className="harita-bant harita-bant--uyari">
          <span>{uyarilar.join(' · ')}</span>
          <button
            type="button"
            className="harita-bant-kapat"
            onClick={() => setUyarilarAcik(false)}
          >
            Gizle
          </button>
        </div>
      ) : null}

      {okKaynagi ? (
        <div role="status" className="harita-bant harita-bant--ok">
          <span>Okun gideceği kutuya dokun.</span>
          <button
            type="button"
            className="harita-bant-kapat"
            onClick={() => setOkKaynagi(null)}
          >
            Vazgeç
          </button>
        </div>
      ) : null}

      {!genisEkran ? (
        <div role="tablist" aria-label="Görünüm" className="harita-sekmeler">
          <button
            type="button"
            role="tab"
            aria-selected={aktifSekme === 'harita'}
            className="harita-sekme-dugme"
            onClick={() => setAktifSekme('harita')}
          >
            Harita
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={aktifSekme === 'sohbet'}
            className="harita-sekme-dugme"
            onClick={() => setAktifSekme('sohbet')}
          >
            Sohbet
          </button>
        </div>
      ) : null}

      <div className="harita-govde">
        <div className={`harita-tuval-alani ${tuvalGorunur ? '' : 'harita-tuval-alani--gizli'}`}>
          <HaritaTuvali
            ref={tuvalRef}
            veri={veri}
            kip={kip}
            seciliId={seciliId}
            katlananlar={katlananlar}
            acilanlar={acilanlar}
            okKaynagi={okKaynagi}
            onSec={setSeciliId}
            onEylem={onEylem}
            onOneriOnayla={onOneriOnayla}
            onOneriReddet={onOneriReddet}
            onTasi={onTasi}
            onOkHedefi={onOkHedefi}
            onOkSec={onOkSec}
            onOkOneriOnayla={onOkOneriOnayla}
            onOkOneriReddet={onOkOneriReddet}
            onSinaAc={onSinaAc}
            onAnsiklopediAc={onAnsiklopediAc}
            onKaynakAc={onKaynakAc}
          />

          {!genisEkran && duzenlenenDugum && projeId ? (
            <HaritaDuzenleyici
              dugum={duzenlenenDugum}
              projeId={projeId}
              dalRengi={duzenlenenDalRengi}
              renkOdakli={renkOdakli}
              ilkKardes={duzenlenenSira.ilk}
              sonKardes={duzenlenenSira.son}
              onDegistir={onDuzenleyiciDegistir}
              onSiraDegistir={onDuzenleyiciSiraDegistir}
              onKapat={() => {
                setDuzenlenenId(null);
                setRenkOdakli(false);
              }}
            />
          ) : null}

          {kip === 'sina' ? (
            <div className="harita-sina-cubugu" role="toolbar" aria-label="Kendini sına">
              <Dugme tur="sade" onClick={sinaHepsiniGoster}>
                Hepsini göster
              </Dugme>
              <Dugme tur="birincil" onClick={sinaBitir}>
                Bitir
              </Dugme>
            </div>
          ) : null}
        </div>

        {genisEkran && duzenlenenDugum && projeId ? (
            <HaritaDuzenleyici
              dugum={duzenlenenDugum}
              projeId={projeId}
              dalRengi={duzenlenenDalRengi}
              renkOdakli={renkOdakli}
              ilkKardes={duzenlenenSira.ilk}
              sonKardes={duzenlenenSira.son}
              onDegistir={onDuzenleyiciDegistir}
              onSiraDegistir={onDuzenleyiciSiraDegistir}
              onKapat={() => {
                setDuzenlenenId(null);
                setRenkOdakli(false);
              }}
            />
          ) : null}
        <div
          className={`harita-sohbet-bolumu ${sohbetGorunur && !(genisEkran && duzenlenenDugum) ? '' : 'harita-sohbet-bolumu--gizli'}`}
        >
          {sohbetId !== null ? (
            <HaritaSohbetPaneli
              sohbetId={sohbetId}
              projeTuru={projeTuru}
              onTurDurumu={onTurDurumu}
            />
          ) : (
            <div className="flex flex-1 items-center justify-center p-4 text-[14px] text-ikincil">
              Sohbet hazırlanıyor…
            </div>
          )}
        </div>
      </div>

      {silmeOnayi ? (
        <div
          className="harita-diyalog-arka"
          role="dialog"
          aria-modal="true"
          aria-labelledby="harita-sil-baslik"
        >
          <div className="harita-diyalog">
            <h2 id="harita-sil-baslik" className="harita-diyalog-baslik">
              Kutuyu sil
            </h2>
            <p className="harita-diyalog-metin">
              {silmeOnayi.altSayisi > 0
                ? `Bu kutu ve altındaki ${silmeOnayi.altSayisi} kutu silinsin mi?`
                : 'Bu kutu silinsin mi?'}
            </p>
            <div className="harita-diyalog-dugmeler">
              <Dugme tur="sade" onClick={() => setSilmeOnayi(null)}>
                Vazgeç
              </Dugme>
              <Dugme tur="birincil" onClick={silmeyiOnayla}>
                Sil
              </Dugme>
            </div>
          </div>
        </div>
      ) : null}

      {yeniOkDiyalogu ? (
        <div
          className="harita-diyalog-arka"
          role="dialog"
          aria-modal="true"
          aria-labelledby="harita-yeni-ok-baslik"
        >
          <form className="harita-diyalog" onSubmit={yeniOkuKaydet}>
            <h2 id="harita-yeni-ok-baslik" className="harita-diyalog-baslik">
              Ok etiketi
            </h2>
            <input
              type="text"
              aria-label="Ok etiketi"
              placeholder="İsteğe bağlı etiket (ör. neden oldu)"
              value={yeniOkDiyalogu.etiket}
              onChange={(e) =>
                setYeniOkDiyalogu((onceki) =>
                  onceki ? { ...onceki, etiket: e.target.value } : null,
                )
              }
              className="harita-diyalog-girdi"
              autoFocus
            />
            <div className="harita-diyalog-dugmeler">
              <Dugme type="button" tur="sade" onClick={() => setYeniOkDiyalogu(null)}>
                Vazgeç
              </Dugme>
              <Dugme type="submit" tur="birincil">
                Ekle
              </Dugme>
            </div>
          </form>
        </div>
      ) : null}

      {okDuzenleDiyalogu ? (
        <div
          className="harita-diyalog-arka"
          role="dialog"
          aria-modal="true"
          aria-labelledby="harita-ok-duzenle-baslik"
        >
          <form className="harita-diyalog" onSubmit={okEtiketiniKaydet}>
            <h2 id="harita-ok-duzenle-baslik" className="harita-diyalog-baslik">
              Oku düzenle
            </h2>
            <input
              type="text"
              aria-label="Ok etiketi"
              placeholder="İsteğe bağlı etiket"
              value={okDuzenleDiyalogu.etiket}
              onChange={(e) =>
                setOkDuzenleDiyalogu((onceki) =>
                  onceki ? { ...onceki, etiket: e.target.value } : null,
                )
              }
              className="harita-diyalog-girdi"
              autoFocus
            />
            <div className="harita-diyalog-dugmeler">
              <Dugme type="button" tur="sade" onClick={seciliOkuSil}>
                Oku sil
              </Dugme>
              <Dugme type="button" tur="sade" onClick={() => setOkDuzenleDiyalogu(null)}>
                Vazgeç
              </Dugme>
              <Dugme type="submit" tur="birincil">
                Kaydet
              </Dugme>
            </div>
          </form>
        </div>
      ) : null}
    </section>
  );
}

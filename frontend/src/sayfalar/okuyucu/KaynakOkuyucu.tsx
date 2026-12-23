import { kaynakBasligi } from '../../api/kaynaklar';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { ApiHatasi } from '../../api/istemci';
import type { OkumaTemasi } from '../../okuyucu';
import {
  kaynakDosyaAdresi,
  kaynakGetir,
  kaynakMetinAraligiGetir,
  kaynakSayfalariGetir,
  kaynakTumMetniGetir,
  kaynakVurguEkle,
  kaynakVurguGuncelle,
  kaynakVurgulariGetir,
  kaynakVurguSil,
  okumaKonumunuGetir,
  okumaKonumunuKaydet,
} from './api';
import { GorselGorunumu } from './GorselGorunumu';
import { IcindekilerPaneli } from './IcindekilerPaneli';
import { MetinGorunumu } from './MetinGorunumu';
import './okuyucuSayfa.css';
import {
  dizinOgesindenSayfaOlustur,
  kaynakGorselMi,
  kaynakHazirlaniyorMu,
  kaynakPdfMi,
  metindenPdfSayfasina,
  metniSayfalaraBol,
  ozgunSayfaEtiketi,
  pdfSayfasindanMetinIndeksine,
  sayfaSorgusunuBul,
} from './sayfaIsaretleri';
import type {
  KaynakDetay,
  KaynakSayfasi,
  KaynakVurgusu,
  OkumaGorunumu,
  VurguEkleIstegi,
  VurguRengi,
} from './tipler';
import type { SecimTaslagi } from './VurguCubugu';
import { VurguDuzenleDiyalog, VurgularPaneli } from './Vurgular';

const PdfGorunumu = lazy(() => import('./PdfGorunumu'));

const TEMA_ANAHTARI = 'ib-okuma-temasi';
const BOYUT_ANAHTARI = 'ib-okuma-boyutu';
const VARSAYILAN_BOYUT = 18;
const EN_KUCUK_BOYUT = 14;
const EN_BUYUK_BOYUT = 24;
const PARCA_BOYUTU = 10;
const EN_FAZLA_ARALIK = 50;
const OKUMA_KAYIT_ARALIGI_MS = 5000;

const TEMA_SECENEKLERI: Array<{
  deger: OkumaTemasi;
  etiket: string;
  zemin: string;
  metin: string;
}> = [
  { deger: 'acik', etiket: 'Açık tema', zemin: '#FFFFFF', metin: '#3A2A32' },
  { deger: 'sepya', etiket: 'Sepya tema', zemin: '#F3E9D6', metin: '#5A4630' },
  { deger: 'koyu', etiket: 'Koyu tema', zemin: '#3A2A32', metin: '#FFFFFF' },
];

function kayitliTemaOku(): OkumaTemasi | undefined {
  try {
    const deger = localStorage.getItem(TEMA_ANAHTARI);
    if (deger === 'acik' || deger === 'sepya' || deger === 'koyu') {
      return deger;
    }
  } catch {
    // Depolama erişimi yoksa varsayılan kullanılır.
  }
  return undefined;
}

function kayitliBoyutOku(): number {
  try {
    const ham = localStorage.getItem(BOYUT_ANAHTARI);
    const sayi = ham ? Number.parseInt(ham, 10) : NaN;
    if (Number.isFinite(sayi) && sayi >= EN_KUCUK_BOYUT && sayi <= EN_BUYUK_BOYUT) {
      return sayi;
    }
  } catch {
    // Depolama erişimi yoksa varsayılan kullanılır.
  }
  return VARSAYILAN_BOYUT;
}

type MetinDurumu = 'yukleniyor' | 'hazir' | 'hazirlaniyor' | 'yok' | 'hata';

export function KaynakOkuyucu() {
  const { citekey = '' } = useParams<{ citekey: string }>();
  const [aramaParametreleri] = useSearchParams();
  const sayfaParam = aramaParametreleri.get('sayfa');

  const [kaynak, setKaynak] = useState<KaynakDetay | null>(null);
  const [kaynakYukleniyor, setKaynakYukleniyor] = useState<boolean>(true);
  const [kaynakBulunamadi, setKaynakBulunamadi] = useState<boolean>(false);
  const [kaynakHatasi, setKaynakHatasi] = useState<string | null>(null);

  const [sayfalar, setSayfalar] = useState<KaynakSayfasi[]>([]);
  const [metinDurumu, setMetinDurumu] = useState<MetinDurumu>('yukleniyor');
  const [metinHatasi, setMetinHatasi] = useState<string | null>(null);

  const [gorunum, setGorunum] = useState<OkumaGorunumu>('metin');
  const [aktifIndeks, setAktifIndeks] = useState<number>(0);
  const [pdfSayfasi, setPdfSayfasi] = useState<number>(() => {
    if (!sayfaParam) return 1;
    const sayi = Number.parseInt(sayfaParam.replace(/^(?:s\.|pdf)\s*/i, ''), 10);
    return Number.isFinite(sayi) && sayi > 0 ? sayi : 1;
  });
  const [toplamPdfSayfasi, setToplamPdfSayfasi] = useState<number>(0);

  const [sayfaGiris, setSayfaGiris] = useState<string>('');
  const [sayfaUyarisi, setSayfaUyarisi] = useState<string | null>(null);

  const [okumaTemasi, setOkumaTemasi] = useState<OkumaTemasi | undefined>(() => kayitliTemaOku());
  const [yaziBoyutu, setYaziBoyutu] = useState<number>(() => kayitliBoyutOku());
  const [yenileSayaci, setYenileSayaci] = useState<number>(0);

  const [vurgular, setVurgular] = useState<KaynakVurgusu[]>([]);
  const [vurguMesgul, setVurguMesgul] = useState<boolean>(false);
  const [vurguHatasi, setVurguHatasi] = useState<string | null>(null);
  const [duzenlenenVurgu, setDuzenlenenVurgu] = useState<KaynakVurgusu | null>(null);
  const [yeniNotSecimi, setYeniNotSecimi] = useState<SecimTaslagi | null>(null);
  const [odakVurguId, setOdakVurguId] = useState<string | null>(null);
  const [bulunamayanHaritasi, setBulunamayanHaritasi] = useState<Record<number, string[]>>({});

  const [kaldigiYerBildirim, setKaldigiYerBildirim] = useState<boolean>(false);

  const sayfalarRef = useRef<KaynakSayfasi[]>([]);
  sayfalarRef.current = sayfalar;
  const sonOkumaKaydiRef = useRef<string | null>(null);
  const sonOkumaZamaniRef = useRef<number>(0);
  const bekleyenOkumaKonumuRef = useRef<string | null>(null);
  const okumaZamanlayiciRef = useRef<number | undefined>(undefined);
  const guncelSayfaRef = useRef<string | null>(null);
  const sonGorulenSayfaRef = useRef<string | null>(null);
  const yuklenmisSiralarRef = useRef<Set<number>>(new Set());
  const yukleniyorSiralarRef = useRef<Set<number>>(new Set());
  const aralikDenetleyiciRef = useRef<AbortController | null>(null);

  // Son sayfa en çok 5 saniyede bir sunucuya yazılır; bekleyen konum varsa
  // süre dolunca en günceli tek kez yazılır (sözleşme §6, görev F4).
  const okumaKonumunuYaz = useCallback(
    (sayfaHam: string | null, zorla = false) => {
      if (!citekey || !sayfaHam) return;
      if (sonOkumaKaydiRef.current === sayfaHam) return;
      const kimlik = citekey;
      const simdi = Date.now();
      const kalan = OKUMA_KAYIT_ARALIGI_MS - (simdi - sonOkumaZamaniRef.current);
      if (!zorla && sonOkumaZamaniRef.current > 0 && kalan > 0) {
        bekleyenOkumaKonumuRef.current = sayfaHam;
        if (okumaZamanlayiciRef.current === undefined) {
          okumaZamanlayiciRef.current = window.setTimeout(() => {
            okumaZamanlayiciRef.current = undefined;
            const bekleyen = bekleyenOkumaKonumuRef.current;
            bekleyenOkumaKonumuRef.current = null;
            if (bekleyen && sonOkumaKaydiRef.current !== bekleyen) {
              sonOkumaZamaniRef.current = Date.now();
              sonOkumaKaydiRef.current = bekleyen;
              void okumaKonumunuKaydet(kimlik, bekleyen).catch(() => {
                // Okuma konumu kaydedilemezse okuma engellenmez.
              });
            }
          }, kalan);
        }
        return;
      }
      if (okumaZamanlayiciRef.current !== undefined) {
        window.clearTimeout(okumaZamanlayiciRef.current);
        okumaZamanlayiciRef.current = undefined;
      }
      bekleyenOkumaKonumuRef.current = null;
      sonOkumaZamaniRef.current = simdi;
      sonOkumaKaydiRef.current = sayfaHam;
      void okumaKonumunuKaydet(kimlik, sayfaHam).catch(() => {
        // Okuma konumu kaydedilemezse okuma engellenmez.
      });
    },
    [citekey],
  );

  // Çıkarken bekleyen okuma konumunu bir kez yazar.
  useEffect(() => {
    return () => {
      if (okumaZamanlayiciRef.current !== undefined) {
        window.clearTimeout(okumaZamanlayiciRef.current);
        okumaZamanlayiciRef.current = undefined;
      }
      const hedef = bekleyenOkumaKonumuRef.current ?? guncelSayfaRef.current;
      bekleyenOkumaKonumuRef.current = null;
      if (hedef && sonOkumaKaydiRef.current !== hedef) {
        sonOkumaKaydiRef.current = hedef;
        void okumaKonumunuKaydet(citekey, hedef).catch(() => {
          // Çıkışta kayıt başarısızsa sessizce geçilir.
        });
      }
    };
  }, [citekey]);

  useEffect(() => {
    if (!citekey) return;
    const denetleyici = new AbortController();
    aralikDenetleyiciRef.current?.abort();
    aralikDenetleyiciRef.current = new AbortController();
    yuklenmisSiralarRef.current.clear();
    yukleniyorSiralarRef.current.clear();

    setKaynakYukleniyor(true);
    setKaynakBulunamadi(false);
    setKaynakHatasi(null);
    setMetinDurumu('yukleniyor');
    setMetinHatasi(null);
    setSayfalar([]);
    setSayfaUyarisi(null);
    setVurgular([]);
    setVurguHatasi(null);
    setDuzenlenenVurgu(null);
    setYeniNotSecimi(null);
    setOdakVurguId(null);
    setBulunamayanHaritasi({});
    setKaldigiYerBildirim(false);
    sonOkumaKaydiRef.current = null;
    sonOkumaZamaniRef.current = 0;
    bekleyenOkumaKonumuRef.current = null;
    guncelSayfaRef.current = null;
    sonGorulenSayfaRef.current = null;
    if (okumaZamanlayiciRef.current !== undefined) {
      window.clearTimeout(okumaZamanlayiciRef.current);
      okumaZamanlayiciRef.current = undefined;
    }

    async function yukle() {
      let yuklenenKaynak: KaynakDetay;
      try {
        yuklenenKaynak = await kaynakGetir(citekey, denetleyici.signal);
        if (denetleyici.signal.aborted) return;
        setKaynak(yuklenenKaynak);
        setKaynakYukleniyor(false);
      } catch (err) {
        if (denetleyici.signal.aborted) return;
        setKaynakYukleniyor(false);
        if (err instanceof ApiHatasi && err.durum === 404) {
          setKaynakBulunamadi(true);
          return;
        }
        setKaynakHatasi(
          err instanceof ApiHatasi ? err.mesaj : 'Kaynak bilgileri alınamadı.',
        );
        return;
      }

      // Adreste sayfa yoksa açılış sayfası sunucudaki son okuma konumudur.
      const kaydedilenKonumIstegi: Promise<string | null> = sayfaParam
        ? Promise.resolve(null)
        : okumaKonumunuGetir(citekey, denetleyici.signal)
            .then((konum) => konum?.sayfa ?? null)
            .catch(() => null);

      void kaynakVurgulariGetir(citekey, denetleyici.signal)
        .then((liste) => {
          if (!denetleyici.signal.aborted && Array.isArray(liste)) {
            setVurgular(liste);
          }
        })
        .catch(() => {
          // Vurgular yüklenemezse metin okumayı engelleme.
        });

      if (yuklenenKaynak.durum === 'kaydet') {
        setMetinDurumu('hazirlaniyor');
        return;
      }

      const gorselMi = kaynakGorselMi(yuklenenKaynak);

      try {
        const hamDizin = await kaynakSayfalariGetir(citekey, denetleyici.signal);
        if (denetleyici.signal.aborted) return;

        const dizinSayfalari = hamDizin.map((oge, indeks) =>
          dizinOgesindenSayfaOlustur(oge, indeks),
        );

        if (dizinSayfalari.length === 0) {
          // Sayfa işareti olmayan metin (ör. web sayfası veya tek sayfalık görsel OCR) tek parça olarak yüklenir.
          const tum = await kaynakTumMetniGetir(citekey, denetleyici.signal);
          if (denetleyici.signal.aborted) return;
          const parcalar = metniSayfalaraBol(tum.metin);
          if (parcalar.length === 0) {
            setSayfalar([]);
            setMetinDurumu('yok');
            if (gorselMi) {
              setGorunum('ozgun');
            }
            return;
          }
          for (const parca of parcalar) {
            yuklenmisSiralarRef.current.add(parca.indeks + 1);
          }
          const kaydedilenParca = sayfaParam ? null : await kaydedilenKonumIstegi;
          if (denetleyici.signal.aborted) return;
          let parcaIndeksi = 0;
          if (kaydedilenParca) {
            const bulunanParca = sayfaSorgusunuBul(parcalar, kaydedilenParca);
            if (bulunanParca !== -1) {
              parcaIndeksi = bulunanParca;
              sonOkumaKaydiRef.current =
                parcalar[bulunanParca].hamIsaret ?? kaydedilenParca;
              if (bulunanParca > 0) setKaldigiYerBildirim(true);
            }
          }
          sayfalarRef.current = parcalar;
          setSayfalar(parcalar);
          setAktifIndeks(parcaIndeksi);
          setMetinDurumu('hazir');
          if (gorselMi) {
            setGorunum('ozgun');
          }
          return;
        }

        if (sayfaParam) {
          const bulunan = sayfaSorgusunuBul(dizinSayfalari, sayfaParam);
          if (bulunan !== -1) {
            setAktifIndeks(bulunan);
            setPdfSayfasi(metindenPdfSayfasina(dizinSayfalari, bulunan, sayfaParam));
          } else {
            setAktifIndeks(0);
            setSayfaUyarisi(`İstenen sayfa (${sayfaParam}) bulunamadı; ilk sayfa gösteriliyor.`);
          }
        } else {
          const kaydedilen = await kaydedilenKonumIstegi;
          if (denetleyici.signal.aborted) return;
          if (kaydedilen) {
            const bulunan = sayfaSorgusunuBul(dizinSayfalari, kaydedilen);
            if (bulunan !== -1) {
              setAktifIndeks(bulunan);
              setPdfSayfasi(metindenPdfSayfasina(dizinSayfalari, bulunan));
              sonOkumaKaydiRef.current = dizinSayfalari[bulunan].hamIsaret ?? kaydedilen;
              if (bulunan > 0) setKaldigiYerBildirim(true);
            } else {
              setAktifIndeks(0);
            }
          } else {
            setAktifIndeks(0);
          }
        }

        sayfalarRef.current = dizinSayfalari;
        setSayfalar(dizinSayfalari);
        setMetinDurumu('hazir');
      } catch (err) {
        if (denetleyici.signal.aborted) return;

        if (err instanceof ApiHatasi) {
          if (
            err.kod === 'kaynak_bekliyor' ||
            err.durum === 409 ||
            (err.durum === 404 && kaynakHazirlaniyorMu(yuklenenKaynak))
          ) {
            setMetinDurumu('hazirlaniyor');
            return;
          }
          if (err.durum === 404) {
            setMetinDurumu('yok');
            if (gorselMi) {
              setGorunum('ozgun');
            }
            return;
          }
          setMetinHatasi(err.mesaj);
        } else {
          setMetinHatasi('Kaynak metni yüklenemedi.');
        }
        setMetinDurumu('hata');
      }
    }

    void yukle();

    return () => {
      denetleyici.abort();
      aralikDenetleyiciRef.current?.abort();
    };
  }, [citekey, sayfaParam, yenileSayaci]);

  const temaSec = (tema: OkumaTemasi) => {
    setOkumaTemasi(tema);
    try {
      localStorage.setItem(TEMA_ANAHTARI, tema);
    } catch {
      // Depolama erişimi yoksa yok say.
    }
  };

  const boyutDegistir = (fark: number) => {
    setYaziBoyutu((onceki) => {
      const yeni = Math.min(EN_BUYUK_BOYUT, Math.max(EN_KUCUK_BOYUT, onceki + fark));
      try {
        localStorage.setItem(BOYUT_ANAHTARI, String(yeni));
      } catch {
        // Depolama erişimi yoksa yok say.
      }
      return yeni;
    });
  };

  const gorunumuDegistir = (hedef: OkumaGorunumu) => {
    if (hedef === gorunum) return;
    setSayfaUyarisi(null);

    if (hedef === 'ozgun') {
      const hedefPdf = metindenPdfSayfasina(sayfalar, aktifIndeks, sayfaParam);
      setPdfSayfasi(hedefPdf);
      setGorunum('ozgun');
      return;
    }

    if (sayfalar.length > 0) {
      const hedefMetin = pdfSayfasindanMetinIndeksine(sayfalar, pdfSayfasi);
      setAktifIndeks(hedefMetin);
    }
    setGorunum('metin');
  };

  const sayfayaGit = (e: FormEvent) => {
    e.preventDefault();
    const giris = sayfaGiris.trim();
    if (!giris) return;
    setSayfaUyarisi(null);

    if (gorunum === 'ozgun' && pdfMi) {
      const sayi = Number.parseInt(giris.replace(/^(?:s\.|pdf)\s*/i, ''), 10);
      if (!Number.isFinite(sayi) || sayi < 1) {
        setSayfaUyarisi('Geçerli bir sayfa numarası girin.');
        return;
      }
      const sinirli = toplamPdfSayfasi > 0 ? Math.min(sayi, toplamPdfSayfasi) : sayi;
      setPdfSayfasi(sinirli);
      setSayfaGiris('');
      return;
    }

    const bulunan = sayfaSorgusunuBul(sayfalar, giris);
    if (bulunan === -1) {
      setSayfaUyarisi(`"${giris}" sayfası bulunamadı.`);
      return;
    }
    setAktifIndeks(bulunan);
    setSayfaGiris('');
  };

  const icindekilerSayfasinaGit = (hedefSayfa: string) => {
    setSayfaUyarisi(null);

    if (gorunum === 'ozgun' && pdfMi) {
      const bulunan = sayfaSorgusunuBul(sayfalar, hedefSayfa);
      if (bulunan !== -1) {
        const hedefPdf = metindenPdfSayfasina(sayfalar, bulunan, hedefSayfa);
        const sinirli = toplamPdfSayfasi > 0 ? Math.min(hedefPdf, toplamPdfSayfasi) : hedefPdf;
        setPdfSayfasi(sinirli);
        return;
      }
      const sayi = Number.parseInt(hedefSayfa.replace(/^(?:s\.|pdf)\s*/i, ''), 10);
      if (Number.isFinite(sayi) && sayi >= 1) {
        const sinirli = toplamPdfSayfasi > 0 ? Math.min(sayi, toplamPdfSayfasi) : sayi;
        setPdfSayfasi(sinirli);
        return;
      }
      setSayfaUyarisi(`"${hedefSayfa}" sayfası bulunamadı.`);
      return;
    }

    const bulunan = sayfaSorgusunuBul(sayfalar, hedefSayfa);
    if (bulunan === -1) {
      setSayfaUyarisi(`"${hedefSayfa}" sayfası bulunamadı.`);
      return;
    }
    setAktifIndeks(bulunan);
  };

  const sayfaMetniIste = useCallback(
    (sayfa: KaynakSayfasi) => {
      if (!citekey) return;
      const tumSayfalar = sayfalarRef.current;
      if (tumSayfalar.length === 0) return;

      const siraAl = (oge: KaynakSayfasi) => oge.sira ?? oge.indeks + 1;
      const hedefSira = siraAl(sayfa);
      if (
        yuklenmisSiralarRef.current.has(hedefSira) ||
        yukleniyorSiralarRef.current.has(hedefSira)
      ) {
        return;
      }

      let basIndeks = Math.max(0, sayfa.indeks - 2);
      let sonIndeks = Math.min(tumSayfalar.length - 1, basIndeks + PARCA_BOYUTU - 1);

      while (basIndeks <= sonIndeks) {
        const s = siraAl(tumSayfalar[basIndeks]);
        if (!yuklenmisSiralarRef.current.has(s) && !yukleniyorSiralarRef.current.has(s)) {
          break;
        }
        basIndeks += 1;
      }

      while (sonIndeks >= basIndeks) {
        const s = siraAl(tumSayfalar[sonIndeks]);
        if (!yuklenmisSiralarRef.current.has(s) && !yukleniyorSiralarRef.current.has(s)) {
          break;
        }
        sonIndeks -= 1;
      }

      if (basIndeks > sonIndeks) return;

      const basSira = siraAl(tumSayfalar[basIndeks]);
      while (sonIndeks > basIndeks && siraAl(tumSayfalar[sonIndeks]) - basSira >= EN_FAZLA_ARALIK) {
        sonIndeks -= 1;
      }
      const sonSira = siraAl(tumSayfalar[sonIndeks]);

      const istenenDilim = tumSayfalar.slice(basIndeks, sonIndeks + 1);
      const istenenSiralar = istenenDilim.map(siraAl);
      for (const s of istenenSiralar) {
        yukleniyorSiralarRef.current.add(s);
      }

      const signal = aralikDenetleyiciRef.current?.signal;
      void kaynakMetinAraligiGetir(citekey, basSira, sonSira, signal)
        .then((yanit) => {
          if (signal?.aborted) return;
          const bolunmus = metniSayfalaraBol(yanit.metin);
          const metinHaritasi = new Map<number, string>();

          istenenDilim.forEach((oge, i) => {
            const s = siraAl(oge);
            const metin = bolunmus[i]?.metin ?? '';
            metinHaritasi.set(s, metin);
            yuklenmisSiralarRef.current.add(s);
            yukleniyorSiralarRef.current.delete(s);
          });

          setSayfalar((onceki) =>
            onceki.map((oge) => {
              const s = siraAl(oge);
              const yeniMetin = metinHaritasi.get(s);
              return yeniMetin !== undefined ? { ...oge, metin: yeniMetin } : oge;
            }),
          );
        })
        .catch(() => {
          for (const s of istenenSiralar) {
            yukleniyorSiralarRef.current.delete(s);
          }
        });
    },
    [citekey],
  );

  const bulunamayanIdler = useMemo(() => {
    const kume = new Set<string>();
    for (const liste of Object.values(bulunamayanHaritasi)) {
      for (const id of liste) {
        kume.add(id);
      }
    }
    return kume;
  }, [bulunamayanHaritasi]);

  const bulunamayanlariGuncelle = useCallback((sayfaIndeks: number, liste: string[]) => {
    setBulunamayanHaritasi((onceki) => {
      const mevcut = onceki[sayfaIndeks] ?? [];
      if (mevcut.length === liste.length && mevcut.every((id, i) => id === liste[i])) {
        return onceki;
      }
      return { ...onceki, [sayfaIndeks]: liste };
    });
  }, []);

  const vurguEkle = useCallback(
    async (veri: VurguEkleIstegi): Promise<KaynakVurgusu | undefined> => {
      if (!citekey) return undefined;
      setVurguMesgul(true);
      setVurguHatasi(null);
      try {
        const yeni = await kaynakVurguEkle(citekey, veri);
        setVurgular((onceki) => [...onceki, yeni]);
        return yeni;
      } catch (err) {
        setVurguHatasi(err instanceof ApiHatasi ? err.mesaj : 'Vurgu kaydedilemedi.');
        return undefined;
      } finally {
        setVurguMesgul(false);
      }
    },
    [citekey],
  );

  const yeniNotluVurguKaydet = useCallback(
    async (renk: VurguRengi, notMetni: string) => {
      if (!citekey || !yeniNotSecimi) return;
      setVurguMesgul(true);
      setVurguHatasi(null);
      try {
        const yeni = await kaynakVurguEkle(citekey, {
          alinti: yeniNotSecimi.alinti,
          sayfa: yeniNotSecimi.sayfa,
          renk,
          not_metni: notMetni || null,
          onek: yeniNotSecimi.onek || null,
          sonek: yeniNotSecimi.sonek || null,
        });
        setVurgular((onceki) => [...onceki, yeni]);
        setYeniNotSecimi(null);
      } catch (err) {
        setVurguHatasi(err instanceof ApiHatasi ? err.mesaj : 'Vurgu kaydedilemedi.');
      } finally {
        setVurguMesgul(false);
      }
    },
    [citekey, yeniNotSecimi],
  );

  const vurguRenkDegistir = useCallback(
    async (vurgu: KaynakVurgusu, renk: VurguRengi) => {
      if (!citekey) return;
      setVurguMesgul(true);
      setVurguHatasi(null);
      try {
        const guncel = await kaynakVurguGuncelle(citekey, vurgu.id, { renk });
        setVurgular((onceki) => onceki.map((v) => (v.id === guncel.id ? guncel : v)));
        setDuzenlenenVurgu((mevcut) => (mevcut?.id === guncel.id ? guncel : mevcut));
      } catch (err) {
        setVurguHatasi(err instanceof ApiHatasi ? err.mesaj : 'Vurgu rengi güncellenemedi.');
      } finally {
        setVurguMesgul(false);
      }
    },
    [citekey],
  );

  const vurguNotKaydet = useCallback(
    async (vurgu: KaynakVurgusu, notMetni: string) => {
      if (!citekey) return;
      setVurguMesgul(true);
      setVurguHatasi(null);
      try {
        const guncel = await kaynakVurguGuncelle(citekey, vurgu.id, {
          not_metni: notMetni || null,
        });
        setVurgular((onceki) => onceki.map((v) => (v.id === guncel.id ? guncel : v)));
        setDuzenlenenVurgu(null);
      } catch (err) {
        setVurguHatasi(err instanceof ApiHatasi ? err.mesaj : 'Kenar notu kaydedilemedi.');
      } finally {
        setVurguMesgul(false);
      }
    },
    [citekey],
  );

  const vurguSil = useCallback(
    async (vurgu: KaynakVurgusu) => {
      if (!citekey) return;
      setVurguMesgul(true);
      setVurguHatasi(null);
      try {
        await kaynakVurguSil(citekey, vurgu.id);
        setVurgular((onceki) => onceki.filter((v) => v.id !== vurgu.id));
        setDuzenlenenVurgu(null);
      } catch (err) {
        setVurguHatasi(err instanceof ApiHatasi ? err.mesaj : 'Vurgu silinemedi.');
      } finally {
        setVurguMesgul(false);
      }
    },
    [citekey],
  );

  const vurguyaGit = useCallback((vurgu: KaynakVurgusu, sayfaIndeks: number) => {
    setSayfaUyarisi(null);
    if (sayfaIndeks === -1) {
      setSayfaUyarisi('Bu vurgunun yeri kaynak metninde bulunamadı.');
      return;
    }
    setGorunum('metin');
    setAktifIndeks(sayfaIndeks);
    setOdakVurguId(vurgu.id);
  }, []);

  const odakTemizle = useCallback(() => {
    setOdakVurguId(null);
  }, []);

  const notluVurguVar = useMemo(
    () => vurgular.some((v) => Boolean(v.not_metni)),
    [vurgular],
  );

  const pdfMi = useMemo(() => (kaynak ? kaynakPdfMi(kaynak) : false), [kaynak]);
  const gorselMi = useMemo(() => (kaynak ? kaynakGorselMi(kaynak) : false), [kaynak]);
  const ozgunDestekli = pdfMi || gorselMi;

  // Sayfa değişince (en çok 5 saniyede bir) son sayfayı sunucuya yazar.
  useEffect(() => {
    const ham =
      gorunum === 'ozgun' && pdfMi
        ? (sayfalar.find((s) => s.pdfSayfasi === pdfSayfasi)?.hamIsaret ?? `pdf ${pdfSayfasi}`)
        : (sayfalar[Math.min(Math.max(0, aktifIndeks), Math.max(0, sayfalar.length - 1))]
            ?.hamIsaret ?? null);
    guncelSayfaRef.current = ham;
    if (!ham || ham === sonGorulenSayfaRef.current) return;
    const oncekiSayfa = sonGorulenSayfaRef.current;
    sonGorulenSayfaRef.current = ham;
    // Açılış sayfası okuma sayılmaz: bir atıftan gelip hemen çıkmak ya da kayıtlı
    // sayfanın alınamaması, kaldığı yeri silmez. Yalnızca sonraki değişimler yazılır.
    if (!oncekiSayfa) {
      sonOkumaKaydiRef.current = ham;
      return;
    }
    okumaKonumunuYaz(ham);
  }, [aktifIndeks, pdfSayfasi, gorunum, pdfMi, sayfalar, okumaKonumunuYaz]);

  // "Kaldığın yerden açıldı" bildirimi kısa süre görünür.
  useEffect(() => {
    if (!kaldigiYerBildirim) return;
    const zamanlayici = window.setTimeout(() => setKaldigiYerBildirim(false), 8000);
    return () => window.clearTimeout(zamanlayici);
  }, [kaldigiYerBildirim]);

  const basaDon = useCallback(() => {
    setKaldigiYerBildirim(false);
    setAktifIndeks(0);
    if (gorunum === 'ozgun' && pdfMi) {
      setPdfSayfasi(metindenPdfSayfasina(sayfalar, 0));
    }
  }, [gorunum, pdfMi, sayfalar]);

  const baslik = kaynakBasligi(kaynak?.kunye?.baslik);

  const altBilgi = useMemo(() => {
    if (!kaynak?.kunye) return '';
    const parcalar: string[] = [];
    if (Array.isArray(kaynak.kunye.yazarlar) && kaynak.kunye.yazarlar.length > 0) {
      parcalar.push(kaynak.kunye.yazarlar.join(', '));
    }
    if (typeof kaynak.kunye.yil === 'number') {
      parcalar.push(String(kaynak.kunye.yil));
    }
    return parcalar.join(' · ');
  }, [kaynak]);

  const aktifSayfa = sayfalar[aktifIndeks];
  const kutuphaneAdresi = `/kutuphane?kaynak=${encodeURIComponent(citekey)}`;

  if (kaynakYukleniyor) {
    return (
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 px-4 py-8">
        <div
          role="status"
          aria-live="polite"
          className="rounded-[var(--yaricap-kart)] border border-cizgi bg-yuzey px-6 py-10 text-center text-[15px] font-semibold text-ikincil"
        >
          Kaynak yükleniyor…
        </div>
      </div>
    );
  }

  if (kaynakBulunamadi) {
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col items-center gap-4 px-4 py-12 text-center">
        <div className="w-full rounded-[var(--yaricap-kart)] border border-cizgi bg-yuzey px-6 py-8">
          <h1 className="m-0 text-xl font-extrabold text-metin">Kaynak bulunamadı</h1>
          <p className="mt-2 text-sm text-ikincil">
            Aradığınız kaynak kütüphanede yer almıyor veya silinmiş olabilir.
          </p>
          <Link
            to="/kutuphane"
            className="mt-4 inline-flex min-h-[44px] items-center rounded-[var(--yaricap-dugme)] bg-bordo px-5 py-2 text-sm font-bold text-bordo-uzeri hover:bg-bordo-hover"
          >
            Kütüphaneye dön
          </Link>
        </div>
      </div>
    );
  }

  if (kaynakHatasi) {
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col items-center gap-4 px-4 py-12 text-center">
        <div
          role="alert"
          className="w-full rounded-[var(--yaricap-kart)] border border-cizgi bg-hata-zemin px-6 py-8"
        >
          <h1 className="m-0 text-lg font-extrabold text-hata">Bir sorun oluştu</h1>
          <p className="mt-2 text-sm text-metin">{kaynakHatasi}</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => setYenileSayaci((s) => s + 1)}
              className="min-h-[44px] rounded-[var(--yaricap-dugme)] bg-bordo px-4 py-2 text-sm font-bold text-bordo-uzeri"
            >
              Tekrar dene
            </button>
            <Link
              to={kutuphaneAdresi}
              className="inline-flex min-h-[44px] items-center rounded-[var(--yaricap-dugme)] border border-cizgi bg-yuzey px-4 py-2 text-sm font-semibold text-metin"
            >
              Kütüphaneye dön
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`kaynak-okuyucu-kapsayici mx-auto flex w-full flex-col gap-4 px-3 py-4 sm:px-6 sm:py-6 ${
        gorunum === 'metin' && notluVurguVar ? 'max-w-5xl' : 'max-w-4xl'
      }`}
    >
      <header className="flex flex-col gap-3 rounded-[var(--yaricap-kart)] border border-cizgi bg-yuzey px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <Link
              to={kutuphaneAdresi}
              aria-label="Kütüphaneye dön"
              className="inline-flex min-h-[44px] shrink-0 items-center rounded-[var(--yaricap-dugme-kucuk)] border border-cizgi bg-zemin px-3 text-sm font-bold text-metin hover:border-bordo"
            >
              ← Kütüphane
            </Link>
            <div className="min-w-0">
              <h1 className="m-0 truncate text-lg font-extrabold text-metin sm:text-xl">
                {baslik}
              </h1>
              {altBilgi && <div className="mt-0.5 text-xs text-ikincil">{altBilgi}</div>}
            </div>
          </div>

          {ozgunDestekli && (
            <div
              role="group"
              aria-label="Okuma görünümü"
              className="flex shrink-0 items-center gap-1 rounded-[var(--yaricap-dugme-kucuk)] bg-zemin p-1"
            >
              <button
                type="button"
                aria-pressed={gorunum === 'metin'}
                onClick={() => gorunumuDegistir('metin')}
                className={`min-h-[44px] rounded-lg px-3 text-sm font-bold transition-colors ${
                  gorunum === 'metin'
                    ? 'bg-bordo text-bordo-uzeri'
                    : 'bg-transparent text-metin'
                }`}
              >
                Metin
              </button>
              <button
                type="button"
                aria-pressed={gorunum === 'ozgun'}
                onClick={() => gorunumuDegistir('ozgun')}
                className={`min-h-[44px] rounded-lg px-3 text-sm font-bold transition-colors ${
                  gorunum === 'ozgun'
                    ? 'bg-bordo text-bordo-uzeri'
                    : 'bg-transparent text-metin'
                }`}
              >
                Özgün
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ince-cizgi pt-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {(gorunum === 'metin' && sayfalar.length > 0) || (gorunum === 'ozgun' && pdfMi) ? (
              <>
                <span className="rounded-full bg-zemin px-3 py-1 text-xs font-bold text-metin">
                  {gorunum === 'ozgun'
                    ? ozgunSayfaEtiketi(sayfalar, pdfSayfasi, toplamPdfSayfasi)
                    : `${aktifSayfa?.kisaEtiket ?? 'Metin'} (${aktifIndeks + 1}/${sayfalar.length})`}
                </span>

                <form onSubmit={sayfayaGit} className="flex items-center gap-1.5">
                  <label htmlFor="kaynak-sayfaya-git" className="sr-only">
                    Sayfaya git
                  </label>
                  <input
                    id="kaynak-sayfaya-git"
                    type="text"
                    value={sayfaGiris}
                    onChange={(e) => setSayfaGiris(e.target.value)}
                    placeholder="Sayfa (ör. 45)"
                    className="h-[38px] w-28 rounded-[var(--yaricap-dugme-kucuk)] border border-cizgi bg-zemin px-2.5 text-xs font-semibold text-metin placeholder:text-ikincil"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] rounded-[var(--yaricap-dugme-kucuk)] border border-cizgi bg-yuzey px-3 text-xs font-bold text-metin hover:border-bordo"
                  >
                    Sayfaya git
                  </button>
                </form>
              </>
            ) : null}
          </div>

          {gorunum === 'metin' && (
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Yazı boyutu"
                className="flex items-center gap-1 rounded-[var(--yaricap-dugme-kucuk)] border border-cizgi bg-zemin px-1 py-0.5"
              >
                <button
                  type="button"
                  aria-label="Yazıyı küçült"
                  onClick={() => boyutDegistir(-2)}
                  disabled={yaziBoyutu <= EN_KUCUK_BOYUT}
                  className="min-h-[44px] min-w-[36px] rounded-lg px-2 text-xs font-bold text-metin disabled:opacity-40"
                >
                  A-
                </button>
                <span className="px-1 text-xs font-semibold text-ikincil">{yaziBoyutu}</span>
                <button
                  type="button"
                  aria-label="Yazıyı büyüt"
                  onClick={() => boyutDegistir(2)}
                  disabled={yaziBoyutu >= EN_BUYUK_BOYUT}
                  className="min-h-[44px] min-w-[36px] rounded-lg px-2 text-xs font-bold text-metin disabled:opacity-40"
                >
                  A+
                </button>
              </div>

              <div
                role="group"
                aria-label="Okuma teması"
                className="flex items-center gap-1 rounded-[var(--yaricap-dugme-kucuk)] bg-zemin p-1"
              >
                {TEMA_SECENEKLERI.map((secenek) => {
                  const aktif = okumaTemasi === secenek.deger;
                  return (
                    <button
                      key={secenek.deger}
                      type="button"
                      aria-label={secenek.etiket}
                      aria-pressed={aktif}
                      onClick={() => temaSec(secenek.deger)}
                      className="h-9 w-9 rounded-lg text-[13px] font-bold"
                      style={{
                        backgroundColor: secenek.zemin,
                        color: secenek.metin,
                        border: aktif
                          ? '2px solid var(--renk-bordo)'
                          : '1px solid var(--renk-cizgi)',
                        cursor: 'pointer',
                      }}
                    >
                      A
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </header>

      {sayfaUyarisi && (
        <div
          role="status"
          className="flex items-center justify-between rounded-[var(--yaricap-dugme)] border border-cizgi bg-seftali px-4 py-2 text-xs font-semibold text-seftali-metin"
        >
          <span>{sayfaUyarisi}</span>
          <button
            type="button"
            onClick={() => setSayfaUyarisi(null)}
            className="ml-2 text-xs font-bold text-seftali-metin"
          >
            Kapat
          </button>
        </div>
      )}

      {kaldigiYerBildirim && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-[var(--yaricap-dugme)] border border-cizgi bg-toz-pembe px-4 py-2 text-xs font-semibold text-toz-pembe-metin"
        >
          <span>
            Kaldığın yerden açıldı ·{' '}
            <button
              type="button"
              onClick={basaDon}
              className="min-h-[36px] cursor-pointer text-xs font-bold text-toz-pembe-metin underline underline-offset-2"
            >
              Başa dön
            </button>
          </span>
          <button
            type="button"
            onClick={() => setKaldigiYerBildirim(false)}
            aria-label="Bildirimi kapat"
            className="min-h-[36px] cursor-pointer text-xs font-bold text-toz-pembe-metin"
          >
            Kapat
          </button>
        </div>
      )}

      {vurguHatasi && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-[var(--yaricap-dugme)] border border-cizgi bg-hata-zemin px-4 py-2 text-xs font-semibold text-hata"
        >
          <span>{vurguHatasi}</span>
          <button
            type="button"
            onClick={() => setVurguHatasi(null)}
            className="ml-2 min-h-[36px] cursor-pointer text-xs font-bold text-hata"
          >
            Kapat
          </button>
        </div>
      )}

      {((kaynak?.icindekiler && kaynak.icindekiler.length > 0) ||
        metinDurumu === 'hazir' ||
        vurgular.length > 0) && (
        <div
          className={
            kaynak?.icindekiler && kaynak.icindekiler.length > 0
              ? 'grid grid-cols-1 items-start gap-3 lg:grid-cols-2'
              : undefined
          }
        >
          {kaynak?.icindekiler && kaynak.icindekiler.length > 0 && (
            <IcindekilerPaneli
              ogeler={kaynak.icindekiler}
              sayfalar={sayfalar}
              aktifIndeks={
                gorunum === 'ozgun'
                  ? pdfSayfasindanMetinIndeksine(sayfalar, pdfSayfasi)
                  : aktifIndeks
              }
              onSayfayaGit={icindekilerSayfasinaGit}
            />
          )}

          {(metinDurumu === 'hazir' || vurgular.length > 0) && (
            <VurgularPaneli
              vurgular={vurgular}
              sayfalar={sayfalar}
              bulunamayanIdler={bulunamayanIdler}
              onVurguyaGit={vurguyaGit}
            />
          )}
        </div>
      )}

      {gorunum === 'ozgun' && pdfMi && (
        <Suspense
          fallback={
            <div
              role="status"
              aria-live="polite"
              className="rounded-[var(--yaricap-kart)] border border-cizgi bg-yuzey px-6 py-12 text-center text-sm font-semibold text-ikincil"
            >
              Özgün belge görüntüleyici yükleniyor…
            </div>
          }
        >
          <PdfGorunumu
            dosyaAdresi={kaynakDosyaAdresi(citekey)}
            sayfa={pdfSayfasi}
            onSayfaDegisti={setPdfSayfasi}
            onToplamSayfaBilindi={setToplamPdfSayfasi}
          />
        </Suspense>
      )}

      {gorunum === 'ozgun' && !pdfMi && gorselMi && (
        <GorselGorunumu dosyaAdresi={kaynakDosyaAdresi(citekey)} baslik={baslik} />
      )}

      {gorunum === 'metin' && metinDurumu === 'yukleniyor' && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-[var(--yaricap-kart)] border border-cizgi bg-yuzey px-6 py-10 text-center text-sm font-semibold text-ikincil"
        >
          Kaynak metni yükleniyor…
        </div>
      )}

      {gorunum === 'metin' && metinDurumu === 'hazirlaniyor' && (
        <div
          role="status"
          className="rounded-[var(--yaricap-kart)] border border-cizgi bg-seftali-kart-zemin px-6 py-8 text-center"
        >
          <h2 className="m-0 text-base font-extrabold text-seftali-metin">
            Kaynak hâlâ hazırlanıyor
          </h2>
          <p className="mt-2 text-sm text-metin">
            Bu kaynağın metni henüz okuma için hazırlanıyor. Biraz sonra tekrar kontrol edebilirsiniz.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => setYenileSayaci((s) => s + 1)}
              className="min-h-[44px] rounded-[var(--yaricap-dugme)] bg-bordo px-4 py-2 text-sm font-bold text-bordo-uzeri"
            >
              Durumu yenile
            </button>
            {ozgunDestekli && (
              <button
                type="button"
                onClick={() => gorunumuDegistir('ozgun')}
                className="min-h-[44px] rounded-[var(--yaricap-dugme)] border border-cizgi bg-yuzey px-4 py-2 text-sm font-semibold text-metin"
              >
                Özgün belgeyi aç
              </button>
            )}
          </div>
        </div>
      )}

      {gorunum === 'metin' && metinDurumu === 'yok' && (
        <div className="rounded-[var(--yaricap-kart)] border border-cizgi bg-yuzey px-6 py-8 text-center">
          <h2 className="m-0 text-base font-extrabold text-metin">Kaynak metni bulunamadı</h2>
          <p className="mt-2 text-sm text-ikincil">
            Bu kaynak için çıkarılmış okuma metni bulunmuyor.
          </p>
          {ozgunDestekli && (
            <button
              type="button"
              onClick={() => gorunumuDegistir('ozgun')}
              className="mt-4 min-h-[44px] rounded-[var(--yaricap-dugme)] bg-bordo px-4 py-2 text-sm font-bold text-bordo-uzeri"
            >
              Özgün görünümü aç
            </button>
          )}
        </div>
      )}

      {gorunum === 'metin' && metinDurumu === 'hata' && (
        <div
          role="alert"
          className="rounded-[var(--yaricap-kart)] border border-cizgi bg-hata-zemin px-6 py-8 text-center"
        >
          <p className="m-0 text-sm font-semibold text-hata">
            {metinHatasi ?? 'Kaynak metni yüklenemedi.'}
          </p>
          <button
            type="button"
            onClick={() => setYenileSayaci((s) => s + 1)}
            className="mt-4 min-h-[44px] rounded-[var(--yaricap-dugme)] bg-bordo px-4 py-2 text-sm font-bold text-bordo-uzeri"
          >
            Tekrar dene
          </button>
        </div>
      )}

      {gorunum === 'metin' && metinDurumu === 'hazir' && (
        <MetinGorunumu
          citekey={citekey}
          kaynakBasligi={baslik}
          sayfalar={sayfalar}
          aktifIndeks={aktifIndeks}
          onAktifIndeksDegisti={setAktifIndeks}
          onSayfaMetniIste={sayfaMetniIste}
          okumaTemasi={okumaTemasi}
          yaziBoyutu={yaziBoyutu}
          vurgular={vurgular}
          odakVurguId={odakVurguId}
          onOdakTamamlandi={odakTemizle}
          vurguMesgul={vurguMesgul}
          onVurguEkle={vurguEkle}
          onNotluVurguBaslat={setYeniNotSecimi}
          onVurguSec={setDuzenlenenVurgu}
          onBulunamayanlarDegisti={bulunamayanlariGuncelle}
        />
      )}

      <VurguDuzenleDiyalog
        vurgu={duzenlenenVurgu}
        yeniSecim={yeniNotSecimi}
        mesgul={vurguMesgul}
        onKapat={() => {
          setDuzenlenenVurgu(null);
          setYeniNotSecimi(null);
        }}
        onYeniKaydet={yeniNotluVurguKaydet}
        onRenkDegistir={vurguRenkDegistir}
        onNotKaydet={vurguNotKaydet}
        onSil={vurguSil}
      />
    </div>
  );
}

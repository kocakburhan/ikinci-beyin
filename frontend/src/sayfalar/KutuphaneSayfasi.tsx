import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { ApiHatasi, projeleriGetir, type Proje } from '../api';
import {
  kaynagiGetir,
  kaynakBasligi,
  kaynakIcerigindeAra,
  kaynaklariGetir,
  etkinAlimlariGetir,
  notlardaAra,
  type AlimGorunumu,
  type AramaSonucu,
  type KaynakGorunumu,
  type KaynakTuru,
} from '../api/kaynaklar';
import { Dugme, Kart, Maskot } from '../bilesenler';
import { useKayitlar } from './useKayitlar';
import { AlimDurumSatiri } from './kutuphane/AlimDurumSatiri';
import { IcerikAramaListesi } from './kutuphane/IcerikAramaListesi';
import { KaynakAyrintiPaneli } from './kutuphane/KaynakAyrintiPaneli';
import { KaynakEkleDiyalogu } from './kutuphane/KaynakEkleDiyalogu';
import { KaynakSatiri } from './kutuphane/KaynakSatiri';
import {
  KutuphaneListeAraclari,
  KutuphaneUstCubuk,
  type AramaModu,
  type DurumFiltresi,
  type ListeSekmesi,
  type SiralamaSecenegi,
} from './kutuphane/KutuphaneAraclari';
import { NotAramaListesi } from './kutuphane/NotAramaListesi';
import { VurguAramaListesi, type VurguRenkFiltresi } from './kutuphane/VurguAramaListesi';
import { vurgulariAra } from './okuyucu/api';
import type { GenelVurgu } from './okuyucu/tipler';
import {
  kaynakDurumOzeti,
  teknikTerimleriSadelestir,
} from './kutuphane/kutuphaneYardimcilari';
import { useAlimTakibi, type AlimTakipKaydi } from './kutuphane/useAlimTakibi';
import './kutuphane/Kutuphane.css';

const DAR_EKRAN_SORGUSU = '(max-width: 900px)';

function useDarEkran(): boolean {
  const [dar, setDar] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(DAR_EKRAN_SORGUSU).matches
      : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const sorgu = window.matchMedia(DAR_EKRAN_SORGUSU);
    setDar(sorgu.matches);
    const dinle = (olay: MediaQueryListEvent) => setDar(olay.matches);
    sorgu.addEventListener('change', dinle);
    return () => sorgu.removeEventListener('change', dinle);
  }, []);

  return dar;
}

function durumaUygunMu(kaynak: KaynakGorunumu, filtre: DurumFiltresi): boolean {
  if (filtre === 'tumu') return true;
  if (filtre === 'hata') return kaynak.is?.durum === 'hata';
  const hazirlaniyor = kaynakDurumOzeti(kaynak).yuzde !== undefined;
  if (filtre === 'hazirlaniyor') return hazirlaniyor;
  if (kaynak.is?.durum === 'hata' || hazirlaniyor) return false;
  if (filtre === 'tamamlandi') return kaynak.isleme === 'tamamlandi';
  if (filtre === 'kismi') return kaynak.isleme === 'kismi';
  return true;
}

export default function KutuphaneSayfasi() {
  const [aramaParametreleri, setAramaParametreleri] = useSearchParams();
  const seciliKimlik = aramaParametreleri.get('kaynak');
  const ekleParam = aramaParametreleri.get('ekle');
  const adrestenEkleAcik = ekleParam === '1' || ekleParam === 'foto';
  const fotoModu = ekleParam === 'foto';

  const darEkran = useDarEkran();
  const { kayitlar: favoriler, degistir: favoriDegistir } = useKayitlar('kaynak');

  const [kaynaklar, setKaynaklar] = useState<KaynakGorunumu[]>([]);
  const [projeler, setProjeler] = useState<Proje[]>([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState<string | null>(null);

  const [turFiltresi, setTurFiltresi] = useState<KaynakTuru | 'tumu'>('tumu');
  const [durumFiltresi, setDurumFiltresi] = useState<DurumFiltresi>('tumu');
  const [projeFiltresi, setProjeFiltresi] = useState<string>('');
  const [aramaMetni, setAramaMetni] = useState('');
  const [aramaModu, setAramaModu] = useState<AramaModu>('liste');
  const [sekme, setSekme] = useState<ListeSekmesi>(() =>
    aramaParametreleri.get('sekme') === 'kunye_eksik' ? 'kunye_eksik' : 'tumu',
  );
  const [siralama, setSiralama] = useState<SiralamaSecenegi>('varsayilan');

  const aramaKutusuRef = useRef<HTMLInputElement>(null);
  const ayrintiSutunRef = useRef<HTMLDivElement>(null);
  const sonTiklananRef = useRef<HTMLButtonElement | null>(null);
  const kayitliKaydirmaRef = useRef<number>(0);

  const [icerikSonuclari, setIcerikSonuclari] = useState<AramaSonucu[]>([]);
  const [icerikAraniyor, setIcerikAraniyor] = useState(false);
  const [icerikHatasi, setIcerikHatasi] = useState<string | null>(null);

  const [notSonuclari, setNotSonuclari] = useState<AramaSonucu[]>([]);
  const [notAraniyor, setNotAraniyor] = useState(false);
  const [notHatasi, setNotHatasi] = useState<string | null>(null);

  const [vurguRengi, setVurguRengi] = useState<VurguRenkFiltresi>('tumu');
  const [vurguSonuclari, setVurguSonuclari] = useState<GenelVurgu[]>([]);
  const [vurguAraniyor, setVurguAraniyor] = useState(false);
  const [vurguHatasi, setVurguHatasi] = useState<string | null>(null);

  const [hariciSecili, setHariciSecili] = useState<KaynakGorunumu | null>(null);
  const [seciliYukleniyor, setSeciliYukleniyor] = useState(false);
  const [seciliHatasi, setSeciliHatasi] = useState<string | null>(null);

  const [ekleDiyaloguAcik, setEkleDiyaloguAcik] = useState(false);
  const [alimTakipleri, setAlimTakipleri] = useState<AlimTakipKaydi[]>([]);

  const projeleriYukle = useCallback(async () => {
    try {
      const liste = await projeleriGetir();
      setProjeler(liste);
    } catch {
      // Projeler yüklenemezse kütüphane yine çalışır.
    }
  }, []);

  const kaynaklariYukle = useCallback(
    async (signal?: AbortSignal, sessiz = false) => {
      if (!sessiz) {
        setYukleniyor(true);
        setHata(null);
      }
      try {
        const liste = await kaynaklariGetir(
          {
            tur: turFiltresi === 'tumu' ? null : turFiltresi,
            projeId: projeFiltresi || null,
            q: aramaModu === 'liste' ? aramaMetni : null,
          },
          signal,
        );
        setKaynaklar(liste);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (sessiz) return;
        setHata(
          err instanceof ApiHatasi
            ? teknikTerimleriSadelestir(err.mesaj)
            : 'Kaynaklar yüklenemedi.',
        );
      } finally {
        if (!signal?.aborted && !sessiz) {
          setYukleniyor(false);
        }
      }
    },
    [turFiltresi, projeFiltresi, aramaModu, aramaMetni],
  );

  useEffect(() => {
    void projeleriYukle();
  }, [projeleriYukle]);

  useEffect(() => {
    const denetleyici = new AbortController();
    void kaynaklariYukle(denetleyici.signal);
    return () => denetleyici.abort();
  }, [kaynaklariYukle]);

  // Listede hazırlanmakta olan bir kaynak varsa liste sessizce yenilenir; işlem bitince durum güncellenir.
  const hazirlananVar = kaynaklar.some((kaynak) => kaynakDurumOzeti(kaynak).yuzde !== undefined);
  useEffect(() => {
    if (!hazirlananVar) return;
    const denetleyici = new AbortController();
    const zaman = window.setTimeout(() => void kaynaklariYukle(denetleyici.signal, true), 3000);
    return () => {
      denetleyici.abort();
      window.clearTimeout(zaman);
    };
  }, [hazirlananVar, kaynaklar, kaynaklariYukle]);

  // İçerikte veya notlarda arama modu aktifken /api/ara çağrılır.
  useEffect(() => {
    if (aramaModu !== 'icerik' && aramaModu !== 'notlar') return;
    const notModu = aramaModu === 'notlar';
    const setSonuclar = notModu ? setNotSonuclari : setIcerikSonuclari;
    const setAraniyor = notModu ? setNotAraniyor : setIcerikAraniyor;
    const setAramaHatasi = notModu ? setNotHatasi : setIcerikHatasi;
    const ara = notModu ? notlardaAra : kaynakIcerigindeAra;
    const varsayilanHata = notModu
      ? 'Not araması tamamlanamadı.'
      : 'İçerik araması tamamlanamadı.';

    const temiz = aramaMetni.trim();
    if (!temiz) {
      setSonuclar([]);
      setAramaHatasi(null);
      setAraniyor(false);
      return;
    }

    const denetleyici = new AbortController();
    setAraniyor(true);
    setAramaHatasi(null);

    const zamanlayici = setTimeout(() => {
      void ara(temiz, projeFiltresi || null, denetleyici.signal)
        .then((sonuclar) => {
          if (!denetleyici.signal.aborted) {
            setSonuclar(sonuclar);
          }
        })
        .catch((err) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setAramaHatasi(
            err instanceof ApiHatasi
              ? teknikTerimleriSadelestir(err.mesaj)
              : varsayilanHata,
          );
        })
        .finally(() => {
          if (!denetleyici.signal.aborted) {
            setAraniyor(false);
          }
        });
    }, 180);

    return () => {
      clearTimeout(zamanlayici);
      denetleyici.abort();
    };
  }, [aramaModu, aramaMetni, projeFiltresi]);

  // "Altını çizdiklerim" kapsamında /api/vurgular çağrılır; sorgu boşken de listelenir.
  useEffect(() => {
    if (aramaModu !== 'vurgular') return;

    const denetleyici = new AbortController();
    setVurguAraniyor(true);
    setVurguHatasi(null);

    const zamanlayici = setTimeout(() => {
      void vurgulariAra(
        {
          q: aramaMetni,
          renk: vurguRengi === 'tumu' ? null : vurguRengi,
          projeId: projeFiltresi || null,
          limit: 100,
        },
        denetleyici.signal,
      )
        .then((sonuclar) => {
          if (!denetleyici.signal.aborted) {
            setVurguSonuclari(sonuclar);
          }
        })
        .catch((err) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setVurguHatasi(
            err instanceof ApiHatasi
              ? teknikTerimleriSadelestir(err.mesaj)
              : 'Altını çizdiklerin alınamadı.',
          );
        })
        .finally(() => {
          if (!denetleyici.signal.aborted) {
            setVurguAraniyor(false);
          }
        });
    }, 180);

    return () => {
      clearTimeout(zamanlayici);
      denetleyici.abort();
    };
  }, [aramaModu, aramaMetni, projeFiltresi, vurguRengi]);

  const kaynaklarHaritasi = useMemo(
    () => new Map(kaynaklar.map((kaynak) => [kaynak.citekey, kaynak])),
    [kaynaklar],
  );

  const durumSuzulmus = useMemo(
    () => kaynaklar.filter((kaynak) => durumaUygunMu(kaynak, durumFiltresi)),
    [kaynaklar, durumFiltresi],
  );

  const favoriListesi = useMemo(
    () => durumSuzulmus.filter((kaynak) => favoriler.has(kaynak.citekey)),
    [durumSuzulmus, favoriler],
  );

  const kunyeEksikListesi = useMemo(
    () => durumSuzulmus.filter((kaynak) => Boolean(kaynak.kunye.kunye_eksik)),
    [durumSuzulmus],
  );

  const gorunenKaynaklar = useMemo(() => {
    const baz =
      sekme === 'favoriler'
        ? favoriListesi
        : sekme === 'kunye_eksik'
          ? kunyeEksikListesi
          : durumSuzulmus;

    if (siralama === 'varsayilan') return baz;

    const kopya = [...baz];
    if (siralama === 'baslik') {
      kopya.sort((a, b) =>
        kaynakBasligi(a.kunye.baslik).localeCompare(kaynakBasligi(b.kunye.baslik), 'tr'),
      );
      return kopya;
    }

    kopya.sort((a, b) => {
      const yilA = a.kunye.yil ?? Number.NEGATIVE_INFINITY;
      const yilB = b.kunye.yil ?? Number.NEGATIVE_INFINITY;
      if (yilB !== yilA) return yilB - yilA;
      return kaynakBasligi(a.kunye.baslik).localeCompare(kaynakBasligi(b.kunye.baslik), 'tr');
    });
    return kopya;
  }, [durumSuzulmus, favoriListesi, kunyeEksikListesi, sekme, siralama]);

  const listeSuzuluyor =
    turFiltresi !== 'tumu' ||
    durumFiltresi !== 'tumu' ||
    Boolean(projeFiltresi) ||
    Boolean(aramaMetni.trim()) ||
    sekme !== 'tumu';

  const seciliListede = Boolean(
    seciliKimlik && gorunenKaynaklar.some((kaynak) => kaynak.citekey === seciliKimlik),
  );

  const gecerliIcerikKimlikleri = useMemo(
    () =>
      icerikSonuclari
        .map((sonuc) => sonuc.citekey)
        .filter((kimlik): kimlik is string => Boolean(kimlik)),
    [icerikSonuclari],
  );

  // Etkin seçimi süzmelerle uyumlu tut: listeden düşen eski URL seçimini temizle.
  useEffect(() => {
    if (yukleniyor || aramaModu !== 'liste') return;
    if (!seciliKimlik || !listeSuzuluyor || seciliListede) return;
    const yeni = new URLSearchParams(aramaParametreleri);
    yeni.delete('kaynak');
    setAramaParametreleri(yeni, { replace: true });
  }, [
    yukleniyor,
    aramaModu,
    seciliKimlik,
    listeSuzuluyor,
    seciliListede,
    aramaParametreleri,
    setAramaParametreleri,
  ]);

  const etkinKimlik = useMemo(() => {
    if (aramaModu === 'icerik') {
      if (seciliKimlik && gecerliIcerikKimlikleri.includes(seciliKimlik)) {
        return seciliKimlik;
      }
      if (seciliKimlik && !aramaMetni.trim()) {
        return seciliKimlik;
      }
      return !darEkran ? (gecerliIcerikKimlikleri[0] ?? null) : null;
    }

    if (aramaModu === 'notlar' || aramaModu === 'vurgular') return null;

    if (seciliListede) return seciliKimlik;
    if (seciliKimlik && !listeSuzuluyor) return seciliKimlik;
    if (!darEkran) return gorunenKaynaklar[0]?.citekey ?? null;
    return null;
  }, [
    aramaModu,
    seciliKimlik,
    gecerliIcerikKimlikleri,
    aramaMetni,
    darEkran,
    seciliListede,
    listeSuzuluyor,
    gorunenKaynaklar,
  ]);

  // Adresten ?kaynak=<id> veya içerik aramasından gelen kaynak listede yoksa sunucudan çek.
  useEffect(() => {
    if (!etkinKimlik) {
      setHariciSecili(null);
      setSeciliHatasi(null);
      setSeciliYukleniyor(false);
      return;
    }

    if (kaynaklarHaritasi.has(etkinKimlik)) {
      setHariciSecili(null);
      setSeciliHatasi(null);
      setSeciliYukleniyor(false);
      return;
    }

    const denetleyici = new AbortController();
    setSeciliYukleniyor(true);
    setSeciliHatasi(null);

    void kaynagiGetir(etkinKimlik, denetleyici.signal)
      .then((kaynak) => {
        if (!denetleyici.signal.aborted) {
          setHariciSecili(kaynak);
        }
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setHariciSecili(null);
        setSeciliHatasi(
          err instanceof ApiHatasi
            ? teknikTerimleriSadelestir(err.mesaj)
            : 'Seçilen kaynak bulunamadı.',
        );
      })
      .finally(() => {
        if (!denetleyici.signal.aborted) {
          setSeciliYukleniyor(false);
        }
      });

    return () => denetleyici.abort();
  }, [etkinKimlik, kaynaklarHaritasi]);

  // Seçili kaynak değişince sağdaki yapışkan paneli en üste sar.
  useEffect(() => {
    if (ayrintiSutunRef.current) {
      ayrintiSutunRef.current.scrollTop = 0;
    }
  }, [etkinKimlik]);

  const seciliKaynak = etkinKimlik
    ? kaynaklarHaritasi.get(etkinKimlik) ?? hariciSecili
    : null;

  const detayAcikDarEkranda = darEkran && Boolean(etkinKimlik);

  const kaynakSec = useCallback(
    (kimlik: string, tetikleyici?: HTMLButtonElement) => {
      if (darEkran && !detayAcikDarEkranda) {
        kayitliKaydirmaRef.current = window.scrollY;
        sonTiklananRef.current = tetikleyici ?? null;
      }
      const yeni = new URLSearchParams(aramaParametreleri);
      yeni.set('kaynak', kimlik);
      setAramaParametreleri(yeni);
      if (darEkran) {
        window.scrollTo({ top: 0 });
      }
    },
    [aramaParametreleri, setAramaParametreleri, darEkran, detayAcikDarEkranda],
  );

  const secimiTemizle = useCallback(() => {
    const yeni = new URLSearchParams(aramaParametreleri);
    yeni.delete('kaynak');
    setAramaParametreleri(yeni, { replace: true });
    if (darEkran) {
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: kayitliKaydirmaRef.current });
        if (sonTiklananRef.current?.isConnected) {
          sonTiklananRef.current.focus({ preventScroll: true });
        }
      });
    }
  }, [aramaParametreleri, setAramaParametreleri, darEkran]);

  // Dar ekranda ayrıntı açıkken Escape ile listeye ve eski konuma dön.
  useEffect(() => {
    if (!detayAcikDarEkranda) return;
    const tusDinle = (olay: KeyboardEvent) => {
      if (olay.key !== 'Escape') return;
      if (document.querySelector('[role="dialog"]')) return;
      secimiTemizle();
    };
    window.addEventListener('keydown', tusDinle);
    return () => window.removeEventListener('keydown', tusDinle);
  }, [detayAcikDarEkranda, secimiTemizle]);

  const ekleDiyalogunuKapat = useCallback(() => {
    setEkleDiyaloguAcik(false);
    if (aramaParametreleri.has('ekle')) {
      const yeni = new URLSearchParams(aramaParametreleri);
      yeni.delete('ekle');
      setAramaParametreleri(yeni, { replace: true });
    }
  }, [aramaParametreleri, setAramaParametreleri]);

  const alimGuncelle = useCallback((alimId: number, yeniAlim: AlimGorunumu) => {
    setAlimTakipleri((onceki) =>
      onceki.map((kayit) => {
        if (kayit.alimId !== alimId) return kayit;
        const zatenVardi = kayit.zatenVardi || Boolean(yeniAlim.mukerrer);
        return { ...kayit, alim: yeniAlim, zatenVardi };
      }),
    );
  }, []);

  const alimTamamlandi = useCallback(
    (alim: AlimGorunumu) => {
      if (alim.durum === 'hazir') {
        void kaynaklariYukle();
      }
    },
    [kaynaklariYukle],
  );

  // Ekrandan çıkıp dönünce (ya da uygulama yeniden açılınca) süren alımlar kaybolmasın.
  useEffect(() => {
    const denetleyici = new AbortController();
    etkinAlimlariGetir(denetleyici.signal)
      .then((etkinler) => {
        if (etkinler.length === 0) return;
        setAlimTakipleri((onceki) => {
          const bilinen = new Set(onceki.map((kayit) => kayit.alimId));
          const yeniler = etkinler
            .filter((alim) => !bilinen.has(alim.alim_id))
            .map(({ ad, ...alim }) => ({
              alimId: alim.alim_id,
              ad: ad?.trim() || 'Kaynak',
              alim,
              zatenVardi: Boolean(alim.mukerrer),
            }));
          return yeniler.length > 0 ? [...onceki, ...yeniler] : onceki;
        });
      })
      .catch(() => {
        // Liste alınamazsa yalnızca bu oturumda başlatılan yüklemeler gösterilir.
      });
    return () => denetleyici.abort();
  }, []);

  useAlimTakibi(alimTakipleri, alimGuncelle, alimTamamlandi);

  function kaynakGuncellendi(guncel: KaynakGorunumu) {
    setKaynaklar((onceki) =>
      onceki.map((kayit) => (kayit.citekey === guncel.citekey ? guncel : kayit)),
    );
    if (hariciSecili?.citekey === guncel.citekey) {
      setHariciSecili(guncel);
    }
  }

  function tumFiltreleriTemizle() {
    setTurFiltresi('tumu');
    setDurumFiltresi('tumu');
    setProjeFiltresi('');
    setAramaMetni('');
    setSekme('tumu');
    setSiralama('varsayilan');
  }

  const ozetMetni = yukleniyor
    ? 'Yükleniyor…'
    : kaynaklar.length === 0
      ? 'Henüz kaynak yok'
      : `${kaynaklar.length} kaynak`;

  return (
    <section aria-labelledby="kutuphane-sayfa-baslik" className="ktp-sayfa">
      <div className={detayAcikDarEkranda ? 'ktp-dar-gizli' : ''}>
        <KutuphaneUstCubuk
          ozetMetni={ozetMetni}
          aramaMetni={aramaMetni}
          onAramaMetniDegisti={setAramaMetni}
          aramaKutusuRef={aramaKutusuRef}
          aramaModu={aramaModu}
          onAramaModuDegisti={setAramaModu}
          projeler={projeler}
          projeFiltresi={projeFiltresi}
          onProjeFiltresiDegisti={setProjeFiltresi}
          turFiltresi={turFiltresi}
          durumFiltresi={durumFiltresi}
          onFiltreleriUygula={(yeniTur, yeniDurum) => {
            setTurFiltresi(yeniTur);
            setDurumFiltresi(yeniDurum);
          }}
          onTurTemizle={() => setTurFiltresi('tumu')}
          onDurumTemizle={() => setDurumFiltresi('tumu')}
          onKaynakEkle={() => setEkleDiyaloguAcik(true)}
        />
      </div>

      <div
        className={`flex flex-col gap-2 empty:hidden ${detayAcikDarEkranda ? 'ktp-dar-gizli' : ''}`}
        aria-label="Kaynak alımları"
      >
        {alimTakipleri.map((kayit) => (
          <AlimDurumSatiri key={kayit.alimId} kayit={kayit} />
        ))}
      </div>

      <div className="ktp-izgara" style={aramaModu === 'notlar' || aramaModu === 'vurgular' ? { gridTemplateColumns: 'minmax(0, 1fr)' } : undefined}>
        <div className={`ktp-liste-sutun ${detayAcikDarEkranda ? 'ktp-dar-gizli' : ''}`}>
          {aramaModu === 'liste' ? (
            <KutuphaneListeAraclari
              sekme={sekme}
              onSekmeDegisti={setSekme}
              tumuSayisi={durumSuzulmus.length}
              favoriSayisi={favoriListesi.length}
              kunyeEksikSayisi={kunyeEksikListesi.length}
              siralama={siralama}
              onSiralamaDegisti={setSiralama}
            />
          ) : null}

          {aramaModu === 'icerik' ? (
            <IcerikAramaListesi
              sorgu={aramaMetni}
              yukleniyor={icerikAraniyor}
              hata={icerikHatasi}
              sonuclar={icerikSonuclari}
              seciliKimlik={etkinKimlik}
              onKaynakSec={kaynakSec}
            />
          ) : aramaModu === 'notlar' ? (
            <NotAramaListesi
              sorgu={aramaMetni}
              yukleniyor={notAraniyor}
              hata={notHatasi}
              sonuclar={notSonuclari}
            />
          ) : aramaModu === 'vurgular' ? (
            <VurguAramaListesi
              sorgu={aramaMetni}
              yukleniyor={vurguAraniyor}
              hata={vurguHatasi}
              vurgular={vurguSonuclari}
              renkFiltresi={vurguRengi}
              onRenkDegisti={setVurguRengi}
            />
          ) : yukleniyor ? (
            <div role="status" className="flex items-center gap-3 py-4 text-[15px] text-ikincil">
              <Maskot hal="okuyor" boyut={44} dekoratif />
              Kaynaklar yükleniyor…
            </div>
          ) : hata ? (
            <Kart className="flex flex-col gap-3">
              <Maskot hal="sasirmis" boyut={96} dekoratif />
              <p role="alert" className="m-0 text-[15px] font-medium text-hata">
                {hata}
              </p>
              <div>
                <Dugme type="button" tur="sade" onClick={() => void kaynaklariYukle()}>
                  Tekrar dene
                </Dugme>
              </div>
            </Kart>
          ) : gorunenKaynaklar.length === 0 ? (
            <div className="ktp-bos">
              <Maskot hal={listeSuzuluyor ? 'dusunceli' : 'uyuyor'} boyut={104} dekoratif />
              <p className="ktp-bos-metin">
                {!listeSuzuluyor
                  ? 'Kütüphanende henüz kaynak yok. İlk kaynağını yükleyerek veya bağlantı ekleyerek başlayabilirsin.'
                  : sekme === 'favoriler'
                    ? 'Henüz favori kaynağın yok. Satırlardaki ayraç simgesiyle sık kullandıklarını işaretleyebilirsin.'
                    : sekme === 'kunye_eksik'
                      ? 'Künyesi eksik kaynak kalmadı.'
                      : 'Seçilen ölçütlere uyan kaynak bulunamadı.'}
              </p>
              {!listeSuzuluyor ? (
                <Dugme type="button" onClick={() => setEkleDiyaloguAcik(true)}>
                  Kaynak ekle
                </Dugme>
              ) : (
                <Dugme type="button" tur="sade" onClick={tumFiltreleriTemizle}>
                  Tüm kaynakları göster
                </Dugme>
              )}
            </div>
          ) : (
            <div className="ktp-liste" aria-label="Kaynak listesi">
              {gorunenKaynaklar.map((kaynak) => (
                <KaynakSatiri
                  key={kaynak.citekey}
                  kaynak={kaynak}
                  secili={etkinKimlik === kaynak.citekey}
                  favori={favoriler.has(kaynak.citekey)}
                  onSec={(tetikleyici) => kaynakSec(kaynak.citekey, tetikleyici)}
                  onFavoriDegistir={() => favoriDegistir(kaynak.citekey)}
                />
              ))}
            </div>
          )}
        </div>

        <div
          hidden={aramaModu === 'notlar' || aramaModu === 'vurgular'}
          ref={ayrintiSutunRef}
          className={`ktp-ayrinti-sutun ${darEkran && !detayAcikDarEkranda ? 'ktp-dar-gizli' : ''}`}
        >
          {seciliYukleniyor ? (
            <Kart className="flex items-center gap-3">
              <Maskot hal="okuyor" boyut={44} dekoratif />
              <p role="status" className="m-0 text-[15px] text-ikincil">
                Kaynak ayrıntısı yükleniyor…
              </p>
            </Kart>
          ) : seciliHatasi ? (
            <Kart className="flex flex-col gap-3">
              <Maskot hal="sasirmis" boyut={96} dekoratif />
              <p role="alert" className="m-0 text-[15px] font-medium text-hata">
                {seciliHatasi}
              </p>
              <div>
                <Dugme type="button" tur="sade" onClick={secimiTemizle}>
                  Kütüphaneye dön
                </Dugme>
              </div>
            </Kart>
          ) : seciliKaynak ? (
            <KaynakAyrintiPaneli
              key={seciliKaynak.citekey}
              kaynak={seciliKaynak}
              projeler={projeler}
              onGuncellendi={kaynakGuncellendi}
              onGeri={secimiTemizle}
              onSilindi={() => {
                secimiTemizle();
                setHariciSecili(null);
                setKaynaklar((liste) =>
                  liste.filter((kaynak) => kaynak.citekey !== seciliKaynak.citekey),
                );
                setAlimTakipleri((liste) =>
                  liste.filter((kayit) => kayit.alim?.citekey !== seciliKaynak.citekey),
                );
                setIcerikSonuclari((liste) =>
                  liste.filter((sonuc) => sonuc.citekey !== seciliKaynak.citekey),
                );
                void kaynaklariYukle();
              }}
            />
          ) : (
            <Kart>
              <p className="m-0 text-[14px] text-ikincil">
                Ayrıntılarını görmek için soldaki listeden bir kaynak seç.
              </p>
            </Kart>
          )}
        </div>
      </div>

      <KaynakEkleDiyalogu
        acik={ekleDiyaloguAcik || adrestenEkleAcik}
        fotoModu={fotoModu}
        projeler={projeler}
        varsayilanProjeId={projeFiltresi || null}
        takipler={alimTakipleri}
        onKapat={ekleDiyalogunuKapat}
        onAlimlarEklendi={(yeniTakipler) => {
          setAlimTakipleri((onceki) => {
            const yeniKimlikler = new Set(yeniTakipler.map((t) => t.alimId));
            return [...yeniTakipler, ...onceki.filter((t) => !yeniKimlikler.has(t.alimId))];
          });
          if (yeniTakipler.some((t) => t.alim.durum === 'hazir')) {
            void kaynaklariYukle();
          }
        }}
        onKaynagaGit={(kimlik) => {
          kaynakSec(kimlik);
        }}
      />
    </section>
  );
}

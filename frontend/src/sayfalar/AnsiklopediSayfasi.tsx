import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { ApiHatasi } from '../api/istemci';
import { projeleriGetir } from '../api/projeler';
import type { Proje } from '../api/tipler';
import { Dugme, Kart, Maskot } from '../bilesenler';
import { BaglantiHaritasi } from './ansiklopedi/BaglantiHaritasi';
import { DizinBaglantilari } from './ansiklopedi/DizinBaglantilari';
import {
  AktifSuzmeCipleri,
  AracCubugu,
  DizinKontrolCubugu,
  HarfSeridi,
  SolTurRayi,
  type DurumSayaclari,
  type TipSayaclari,
} from './ansiklopedi/DizinFiltreleri';
import { SayfaKarti } from './ansiklopedi/SayfaKarti';
import './ansiklopedi/WikiDizin.css';
import { wikiHaritasiGetir, wikiListesiGetir } from './ansiklopedi/api';
import { WikiSagligiOzeti } from './ansiklopedi/saglik/WikiSagligiOzeti';
import type {
  WikiDurumu,
  WikiGorunum,
  WikiHaritaDonemi,
  WikiHaritaSayfasi,
  WikiSayfaOzeti,
  WikiSiralama,
  WikiTipi,
} from './ansiklopedi/tipler';
import {
  WIKI_TIP_HARITASI,
  gecerliTurkceHarfMi,
  gecerliWikiDurumuMi,
  gecerliWikiTipiMi,
  kullaniciDostuHataMesaji,
} from './ansiklopedi/yardimcilar';
import { useKayitlar } from './useKayitlar';

const SAYFA_BOYUTU = 30;

function gecerliGorunum(deger: string | null): WikiGorunum {
  if (deger === 'kart' || deger === 'liste' || deger === 'harita') {
    return deger;
  }
  return 'harita';
}

function gecerliSiralama(deger: string | null): WikiSiralama {
  if (deger === 'guncelleme' || deger === 'kaynak' || deger === 'baslik') {
    return deger;
  }
  return 'baslik';
}

const TURKCE_KUCUK_BUYUK: Record<string, string> = {
  a: 'A', b: 'B', c: 'C', ç: 'Ç', d: 'D', e: 'E', f: 'F', g: 'G', ğ: 'Ğ',
  h: 'H', ı: 'I', i: 'İ', j: 'J', k: 'K', l: 'L', m: 'M', n: 'N', o: 'O',
  ö: 'Ö', p: 'P', r: 'R', s: 'S', ş: 'Ş', t: 'T', u: 'U', ü: 'Ü', v: 'V',
  y: 'Y', z: 'Z', â: 'A', î: 'İ', û: 'U', Â: 'A', Î: 'İ', Û: 'U',
};

function turkceHarfBuyut(deger: string | null | undefined): string {
  if (!deger) return '';
  const ilk = deger.trim().normalize('NFC').charAt(0);
  if (!ilk) return '';
  return TURKCE_KUCUK_BUYUK[ilk] ?? ilk.toLocaleUpperCase('tr-TR');
}

function harfNormalize(sayfa: WikiHaritaSayfasi): string {
  if (sayfa.harf) return turkceHarfBuyut(sayfa.harf);
  return turkceHarfBuyut(sayfa.baslik);
}

function tarihPuani(iso: string | null): string {
  return iso ?? '';
}

function sayfalariSirala(
  liste: readonly WikiHaritaSayfasi[],
  sira: WikiSiralama,
): WikiHaritaSayfasi[] {
  if (sira === 'baslik') {
    return [...liste];
  }
  return [...liste].sort((a, b) => {
    if (sira === 'guncelleme') {
      const fark = tarihPuani(b.guncellendi).localeCompare(tarihPuani(a.guncellendi));
      if (fark !== 0) return fark;
    } else if (sira === 'kaynak') {
      const fark = b.kaynak_sayisi - a.kaynak_sayisi;
      if (fark !== 0) return fark;
    }
    return a.baslik.localeCompare(b.baslik, 'tr');
  });
}

export default function AnsiklopediSayfasi() {
  const [aramaParametreleri, setAramaParametreleri] = useSearchParams();

  const gorunum = gecerliGorunum(aramaParametreleri.get('gorunum'));
  const odak = aramaParametreleri.get('odak') || undefined;

  const tipParam = aramaParametreleri.get('tip');
  const tip: WikiTipi | null = gecerliWikiTipiMi(tipParam) ? tipParam : null;

  const harfParam = aramaParametreleri.get('harf');
  const normalizeHarf = harfParam ? turkceHarfBuyut(harfParam) : null;
  const harf: string | null = gecerliTurkceHarfMi(normalizeHarf) ? normalizeHarf : null;

  const durumParam = aramaParametreleri.get('durum');
  const durum: WikiDurumu | null = gecerliWikiDurumuMi(durumParam) ? durumParam : null;

  const projeId = aramaParametreleri.get('proje_id') || '';
  const urlArama = aramaParametreleri.get('q') || '';
  const kayitAktif = aramaParametreleri.get('kayit') === '1';
  const sira = gecerliSiralama(aramaParametreleri.get('sira'));

  const { kayitlar, degistir: kayitDegistir } = useKayitlar('wiki');

  const [aramaGirdisi, setAramaGirdisi] = useState(urlArama);
  const [projeler, setProjeler] = useState<Proje[]>([]);

  // Normal A–Z listesi (/api/wiki)
  const [listeSayfalari, setListeSayfalari] = useState<WikiSayfaOzeti[]>([]);
  const [sonrakiOnce, setSonrakiOnce] = useState<string | null>(null);
  const [listeYukleniyor, setListeYukleniyor] = useState(false);
  const [dahaFazlaYukleniyor, setDahaFazlaYukleniyor] = useState(false);
  const [listeHata, setListeHata] = useState<string | null>(null);

  // Harita ve toplu indeks (/api/wiki/harita)
  const [donemListesi, setDonemListesi] = useState<WikiHaritaDonemi[]>([]);
  const [tumHaritaSayfalari, setTumHaritaSayfalari] = useState<WikiHaritaSayfasi[] | null>(
    null,
  );
  const [tumHaritaYukleniyor, setTumHaritaYukleniyor] = useState(true);
  const [tumHaritaHata, setTumHaritaHata] = useState<string | null>(null);

  const [filtreliHaritaSayfalari, setFiltreliHaritaSayfalari] = useState<
    WikiHaritaSayfasi[] | null
  >(null);
  const [filtreliHaritaYukleniyor, setFiltreliHaritaYukleniyor] = useState(false);
  const [filtreliHaritaHata, setFiltreliHaritaHata] = useState<string | null>(null);

  const [istemciLimit, setIstemciLimit] = useState(SAYFA_BOYUTU);
  const [yenileSayaci, setYenileSayaci] = useState(0);
  const [baglantiDiyalogSayfasi, setBaglantiDiyalogSayfasi] =
    useState<WikiSayfaOzeti | null>(null);

  const dahaFazlaDenetleyici = useRef<AbortController | null>(null);

  const sunucuSuzmesiAktifMi = Boolean(tip || harf || urlArama || projeId || durum);
  const suzmeAktifMi = sunucuSuzmesiAktifMi || kayitAktif;
  const haritaKaynakliMod =
    gorunum === 'harita' || sira !== 'baslik' || kayitAktif;

  useEffect(() => {
    setAramaGirdisi(urlArama);
  }, [urlArama]);

  useEffect(() => {
    setIstemciLimit(SAYFA_BOYUTU);
  }, [tip, harf, urlArama, projeId, durum, kayitAktif, sira, gorunum]);

  useEffect(() => {
    let iptal = false;
    projeleriGetir()
      .then((liste) => {
        if (!iptal) {
          setProjeler(liste.filter((p) => !p.arsivli));
        }
      })
      .catch(() => {
        // Proje listesi yüklenemezse ansiklopedi çalışmaya devam eder.
      });
    return () => {
      iptal = true;
    };
  }, []);

  const parametreGuncelle = useCallback(
    (anahtar: string, deger: string | null) => {
      setAramaParametreleri(
        (onceki) => {
          const yeni = new URLSearchParams(onceki);
          if (deger && deger.trim()) {
            yeni.set(anahtar, deger.trim());
          } else {
            yeni.delete(anahtar);
          }
          return yeni;
        },
        { replace: true },
      );
    },
    [setAramaParametreleri],
  );

  const gorunumGuncelle = useCallback(
    (yeniGorunum: WikiGorunum) => {
      setAramaParametreleri(
        (onceki) => {
          const yeni = new URLSearchParams(onceki);
          yeni.set('gorunum', yeniGorunum);
          return yeni;
        },
        { replace: true },
      );
    },
    [setAramaParametreleri],
  );

  const odakGuncelle = useCallback(
    (id: string | undefined) => {
      parametreGuncelle('odak', id ?? null);
    },
    [parametreGuncelle],
  );

  const tipSec = useCallback(
    (yeniTip: WikiTipi | null) => {
      setAramaParametreleri(
        (onceki) => {
          const yeni = new URLSearchParams(onceki);
          if (yeniTip) {
            yeni.set('tip', yeniTip);
          } else {
            yeni.delete('tip');
            yeni.delete('kayit');
          }
          return yeni;
        },
        { replace: true },
      );
    },
    [setAramaParametreleri],
  );

  const haritadaOdakla = useCallback(
    (id: string) => {
      setBaglantiDiyalogSayfasi(null);
      setAramaParametreleri(
        (onceki) => {
          const yeni = new URLSearchParams(onceki);
          yeni.set('gorunum', 'harita');
          yeni.set('odak', id);
          return yeni;
        },
        { replace: true },
      );
    },
    [setAramaParametreleri],
  );

  // Arama girdisini kısa gecikmeyle URL parametresine yansıt
  useEffect(() => {
    if (aramaGirdisi === urlArama) return;
    const zamanlayici = window.setTimeout(() => {
      parametreGuncelle('q', aramaGirdisi || null);
    }, 150);
    return () => window.clearTimeout(zamanlayici);
  }, [aramaGirdisi, urlArama, parametreGuncelle]);

  // 1) Tüm sayfaların toplu harita verisi (sayaçlar, harfler, bağlantılar ve süzmesiz harita)
  useEffect(() => {
    const denetleyici = new AbortController();
    setTumHaritaYukleniyor(true);
    setTumHaritaHata(null);

    wikiHaritasiGetir({}, denetleyici.signal)
      .then((yanit) => {
        setTumHaritaSayfalari(Array.isArray(yanit.sayfalar) ? yanit.sayfalar : []);
        setDonemListesi(Array.isArray(yanit.donem_listesi) ? yanit.donem_listesi : []);
        setTumHaritaYukleniyor(false);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const mesaj =
          err instanceof ApiHatasi
            ? kullaniciDostuHataMesaji(err.mesaj, 'Ansiklopedi sayfaları yüklenemedi.')
            : 'Ansiklopedi sayfaları yüklenemedi.';
        setTumHaritaHata(mesaj);
        setTumHaritaYukleniyor(false);
      });

    return () => {
      denetleyici.abort();
    };
  }, [yenileSayaci]);

  // 2) Sunucu süzmeleri etkinse filtrelenmiş harita verisi
  useEffect(() => {
    if (!sunucuSuzmesiAktifMi) {
      setFiltreliHaritaSayfalari(null);
      setFiltreliHaritaYukleniyor(false);
      setFiltreliHaritaHata(null);
      return;
    }

    const denetleyici = new AbortController();
    setFiltreliHaritaYukleniyor(true);
    setFiltreliHaritaHata(null);

    wikiHaritasiGetir(
      {
        tip: tip ?? undefined,
        harf: harf ?? undefined,
        q: urlArama || undefined,
        proje_id: projeId || undefined,
        durum: durum ?? undefined,
      },
      denetleyici.signal,
    )
      .then((yanit) => {
        setFiltreliHaritaSayfalari(Array.isArray(yanit.sayfalar) ? yanit.sayfalar : []);
        setFiltreliHaritaYukleniyor(false);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const mesaj =
          err instanceof ApiHatasi
            ? kullaniciDostuHataMesaji(err.mesaj, 'Ansiklopedi sayfaları yüklenemedi.')
            : 'Ansiklopedi sayfaları yüklenemedi.';
        setFiltreliHaritaHata(mesaj);
        setFiltreliHaritaYukleniyor(false);
      });

    return () => {
      denetleyici.abort();
    };
  }, [sunucuSuzmesiAktifMi, tip, harf, urlArama, projeId, durum, yenileSayaci]);

  // 3) Normal A–Z kart/liste görünümü için gerçek /api/wiki sayfalama isteği
  useEffect(() => {
    if (haritaKaynakliMod) {
      return;
    }

    dahaFazlaDenetleyici.current?.abort();
    const denetleyici = new AbortController();
    setListeYukleniyor(true);
    setListeHata(null);

    wikiListesiGetir(
      {
        tip: tip ?? undefined,
        harf: harf ?? undefined,
        q: urlArama || undefined,
        proje_id: projeId || undefined,
        durum: durum ?? undefined,
        limit: SAYFA_BOYUTU,
      },
      denetleyici.signal,
    )
      .then((yanit) => {
        setListeSayfalari(yanit.sayfalar);
        setSonrakiOnce(yanit.sonraki_once);
        setListeYukleniyor(false);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const mesaj =
          err instanceof ApiHatasi
            ? kullaniciDostuHataMesaji(err.mesaj, 'Ansiklopedi sayfaları yüklenemedi.')
            : 'Ansiklopedi sayfaları yüklenemedi.';
        setListeHata(mesaj);
        setListeYukleniyor(false);
      });

    return () => {
      denetleyici.abort();
    };
  }, [haritaKaynakliMod, tip, harf, urlArama, projeId, durum, yenileSayaci]);

  const dahaFazlaYukle = useCallback(async () => {
    if (haritaKaynakliMod) {
      setIstemciLimit((onceki) => onceki + SAYFA_BOYUTU);
      return;
    }

    if (!sonrakiOnce || dahaFazlaYukleniyor) return;

    dahaFazlaDenetleyici.current?.abort();
    const denetleyici = new AbortController();
    dahaFazlaDenetleyici.current = denetleyici;

    setDahaFazlaYukleniyor(true);
    setListeHata(null);

    try {
      const yanit = await wikiListesiGetir(
        {
          tip: tip ?? undefined,
          harf: harf ?? undefined,
          q: urlArama || undefined,
          proje_id: projeId || undefined,
          durum: durum ?? undefined,
          limit: SAYFA_BOYUTU,
          once: sonrakiOnce,
        },
        denetleyici.signal,
      );
      setListeSayfalari((onceki) => {
        const mevcut = new Set(onceki.map((s) => s.id));
        const yeniler = yanit.sayfalar.filter((s) => !mevcut.has(s.id));
        return [...onceki, ...yeniler];
      });
      setSonrakiOnce(yanit.sonraki_once);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      const mesaj =
        err instanceof ApiHatasi
          ? kullaniciDostuHataMesaji(err.mesaj, 'Sonraki sayfalar yüklenemedi.')
          : 'Sonraki sayfalar yüklenemedi.';
      setListeHata(mesaj);
    } finally {
      setDahaFazlaYukleniyor(false);
    }
  }, [
    haritaKaynakliMod,
    sonrakiOnce,
    dahaFazlaYukleniyor,
    tip,
    harf,
    urlArama,
    projeId,
    durum,
  ]);

  // Bağlantı indeksi (tüm harita verisinden giden + gelen bağlantılar)
  const baglantiIndeksi = useMemo(() => {
    if (!tumHaritaSayfalari) return null;

    const sayfaHaritasi = new Map<string, WikiHaritaSayfasi>();
    for (const s of tumHaritaSayfalari) {
      sayfaHaritasi.set(s.id, s);
    }

    const gelenHaritasi = new Map<string, WikiHaritaSayfasi[]>();
    for (const s of tumHaritaSayfalari) {
      const hedefler = Array.isArray(s.baglantilar) ? s.baglantilar : [];
      for (const hedefId of hedefler) {
        if (!sayfaHaritasi.has(hedefId) || hedefId === s.id) continue;
        const mevcut = gelenHaritasi.get(hedefId);
        if (mevcut) {
          mevcut.push(s);
        } else {
          gelenHaritasi.set(hedefId, [s]);
        }
      }
    }

    const indeks = new Map<
      string,
      { gidenler: WikiHaritaSayfasi[]; gelenler: WikiHaritaSayfasi[]; toplam: number }
    >();
    for (const s of tumHaritaSayfalari) {
      const hedefler = Array.isArray(s.baglantilar) ? s.baglantilar : [];
      const gidenler: WikiHaritaSayfasi[] = [];
      const gorulenGiden = new Set<string>();
      for (const hedefId of hedefler) {
        if (hedefId === s.id || gorulenGiden.has(hedefId)) continue;
        const hedef = sayfaHaritasi.get(hedefId);
        if (hedef) {
          gorulenGiden.add(hedefId);
          gidenler.push(hedef);
        }
      }
      const gelenler = gelenHaritasi.get(s.id) ?? [];
      const benzersizKomsu = new Set<string>([
        ...gidenler.map((x) => x.id),
        ...gelenler.map((x) => x.id),
      ]);
      indeks.set(s.id, { gidenler, gelenler, toplam: benzersizKomsu.size });
    }
    return indeks;
  }, [tumHaritaSayfalari]);

  // Aktif harita veri kaynağı
  const hamHaritaVerisi = sunucuSuzmesiAktifMi
    ? filtreliHaritaSayfalari
    : tumHaritaSayfalari;

  const haritaGosterilen = useMemo(() => {
    if (!hamHaritaVerisi) return [];
    const kayitliListe = kayitAktif
      ? hamHaritaVerisi.filter((s) => kayitlar.has(s.id))
      : hamHaritaVerisi;
    return sayfalariSirala(kayitliListe, sira);
  }, [hamHaritaVerisi, kayitAktif, kayitlar, sira]);

  // Sayaçlar ve harf durumu (gerçek /api/wiki/harita sonucundan)
  const toplamMaddeSayisi = tumHaritaSayfalari ? tumHaritaSayfalari.length : null;

  const kayitSayisi = useMemo(() => {
    if (!tumHaritaSayfalari) return kayitlar.size;
    return tumHaritaSayfalari.filter((s) => kayitlar.has(s.id)).length;
  }, [tumHaritaSayfalari, kayitlar]);

  const tipSayaclari = useMemo<TipSayaclari | null>(() => {
    if (!tumHaritaSayfalari) return null;
    const tipler: Record<WikiTipi, number> = {
      kisi: 0,
      olay: 0,
      yer: 0,
      kurum: 0,
      kavram: 0,
      donem: 0,
      tartisma: 0,
    };
    for (const s of tumHaritaSayfalari) {
      if (s.tip in tipler) {
        tipler[s.tip] += 1;
      }
    }
    return { tumu: tumHaritaSayfalari.length, tipler };
  }, [tumHaritaSayfalari]);

  const harfSayaclari = useMemo<ReadonlyMap<string, number> | null>(() => {
    if (!tumHaritaSayfalari) return null;
    const sayaclar = new Map<string, number>();
    for (const s of tumHaritaSayfalari) {
      const h = harfNormalize(s);
      if (h) {
        sayaclar.set(h, (sayaclar.get(h) ?? 0) + 1);
      }
    }
    return sayaclar;
  }, [tumHaritaSayfalari]);

  const durumSayaclari = useMemo<DurumSayaclari | null>(() => {
    const kaynak =
      !urlArama && !projeId && tumHaritaSayfalari
        ? tumHaritaSayfalari.filter(
            (s) =>
              (!tip || s.tip === tip) &&
              (!harf || harfNormalize(s) === harf) &&
              (!kayitAktif || kayitlar.has(s.id)),
          )
        : !durum && hamHaritaVerisi
          ? kayitAktif
            ? hamHaritaVerisi.filter((s) => kayitlar.has(s.id))
            : hamHaritaVerisi
          : null;

    if (!kaynak) return null;
    let onayli = 0;
    let taslak = 0;
    let eskimis = 0;
    for (const s of kaynak) {
      if (s.durum === 'onayli') onayli += 1;
      else if (s.durum === 'taslak') taslak += 1;
      else if (s.durum === 'eskimis') eskimis += 1;
    }
    return { tumu: kaynak.length, onayli, taslak, eskimis };
  }, [tumHaritaSayfalari, hamHaritaVerisi, urlArama, projeId, tip, harf, durum, kayitAktif, kayitlar]);

  // Gösterilecek kart/liste öğeleri, yükleniyor ve hata durumları
  const gosterilenListe = haritaKaynakliMod
    ? haritaGosterilen.slice(0, istemciLimit)
    : listeSayfalari;

  const dahaFazlaVar = haritaKaynakliMod
    ? haritaGosterilen.length > istemciLimit
    : Boolean(sonrakiOnce);

  const kalanAdet = haritaKaynakliMod
    ? Math.max(0, haritaGosterilen.length - istemciLimit)
    : null;

  const yukleniyor = haritaKaynakliMod
    ? sunucuSuzmesiAktifMi
      ? filtreliHaritaYukleniyor
      : tumHaritaYukleniyor
    : listeYukleniyor;

  const hata = haritaKaynakliMod
    ? sunucuSuzmesiAktifMi
      ? filtreliHaritaHata
      : tumHaritaHata
    : listeHata;

  const sonucSayisi = haritaKaynakliMod
    ? yukleniyor
      ? null
      : haritaGosterilen.length
    : hamHaritaVerisi
      ? hamHaritaVerisi.length
      : listeYukleniyor
        ? null
        : listeSayfalari.length;

  const suzmeleriTemizle = useCallback(() => {
    setAramaGirdisi('');
    setAramaParametreleri(
      (onceki) => {
        const yeni = new URLSearchParams();
        const mevcutGorunum = onceki.get('gorunum');
        if (mevcutGorunum) {
          yeni.set('gorunum', mevcutGorunum);
        }
        return yeni;
      },
      { replace: true },
    );
  }, [setAramaParametreleri]);

  const seciliProjeAdi = projeId
    ? projeler.find((p) => p.id === projeId)?.ad ?? 'Proje'
    : null;

  const bolumBasligi = kayitAktif
    ? 'Kaydedilenler'
    : tip
      ? WIKI_TIP_HARITASI[tip].cogul
      : 'Tüm maddeler';

  const diyalogBaglantilari = baglantiDiyalogSayfasi
    ? baglantiIndeksi?.get(baglantiDiyalogSayfasi.id)
    : null;

  return (
    <div
      className={`wiki-dizin ${gorunum === 'harita' ? 'wiki-dizin--harita' : ''}`}
    >
      {/* Üst başlık */}
      <header className="wiki-baslik">
        <div className="wiki-baslik__sol">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="wiki-ico wiki-ico--buyuk wiki-baslik__ikon"
          >
            <path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14" />
          </svg>
          <h1>Ansiklopedi</h1>
          {toplamMaddeSayisi !== null ? (
            <span className="wiki-sayac-hap">{toplamMaddeSayisi} madde</span>
          ) : null}
        </div>

        <div className="wiki-baslik__sag">
          <WikiSagligiOzeti />
        </div>
      </header>

      {/* Arama, kompakt süzme paneli ve görünüm seçimi (her zaman görünür) */}
      <DizinKontrolCubugu
        aramaGirdisi={aramaGirdisi}
        onAramaDegistir={setAramaGirdisi}
        projeId={projeId}
        projeler={projeler}
        onProjeDegistir={(v) => parametreGuncelle('proje_id', v)}
        tip={tip}
        tipSayaclari={tipSayaclari}
        onTipSec={(v) => parametreGuncelle('tip', v)}
        durum={durum}
        durumSayaclari={durumSayaclari}
        onDurumDegistir={(v) => parametreGuncelle('durum', v)}
        harf={harf}
        harfSayaclari={harfSayaclari}
        onHarfSec={(v) => parametreGuncelle('harf', v)}
        kayitAktif={kayitAktif}
        kayitSayisi={kayitSayisi}
        onKayitToggle={() => parametreGuncelle('kayit', kayitAktif ? null : '1')}
        onTemizle={suzmeleriTemizle}
        gorunum={gorunum}
        onGorunumDegistir={gorunumGuncelle}
      />

      <AktifSuzmeCipleri
        tip={tip}
        harf={harf}
        durum={durum}
        projeAdi={seciliProjeAdi}
        kayitAktif={kayitAktif}
        aramaAktif={Boolean(urlArama)}
        onTipKaldir={() => parametreGuncelle('tip', null)}
        onHarfKaldir={() => parametreGuncelle('harf', null)}
        onDurumKaldir={() => parametreGuncelle('durum', null)}
        onProjeKaldir={() => parametreGuncelle('proje_id', null)}
        onKayitKaldir={() => parametreGuncelle('kayit', null)}
        onTemizle={suzmeleriTemizle}
      />

      {/* Harita görünümü */}
      {gorunum === 'harita' ? (
        <>
          {hata ? (
            <Kart className="flex flex-wrap items-center justify-between gap-3 border-hata/30 bg-hata-zemin text-hata">
              <div className="flex items-center gap-3">
                <Maskot hal="sasirmis" boyut={48} dekoratif />
                <p role="alert" className="m-0 text-[14px] font-semibold">
                  {hata}
                </p>
              </div>
              <Dugme tur="sade" onClick={() => setYenileSayaci((s) => s + 1)}>
                Tekrar dene
              </Dugme>
            </Kart>
          ) : null}

          {yukleniyor ? (
            <div
              role="status"
              aria-live="polite"
              className="wiki-harita-sahne items-center justify-center p-8 text-[15px] text-ikincil"
            >
              Bağlantı haritası yükleniyor…
            </div>
          ) : haritaGosterilen.length === 0 ? (
            <Kart className="flex flex-col items-center gap-3 py-10 text-center">
              <Maskot
                hal={suzmeAktifMi ? 'dusunceli' : 'uyuyor'}
                boyut={104}
                dekoratif
              />
              <p className="m-0 text-[16px] font-bold text-metin">
                {suzmeAktifMi
                  ? 'Seçili süzmelerle eşleşen sayfa bulunamadı.'
                  : 'Ansiklopedide henüz sayfa yok.'}
              </p>
              <p className="m-0 max-w-md text-[14px] text-ikincil">
                {suzmeAktifMi
                  ? 'Farklı bir harf, tür veya arama sözcüğü deneyebilirsiniz.'
                  : 'Kaynaklar işlendikçe ansiklopedi sayfaları burada birikir.'}
              </p>
              {suzmeAktifMi ? (
                <Dugme tur="sade" onClick={suzmeleriTemizle}>
                  Süzmeleri temizle
                </Dugme>
              ) : null}
            </Kart>
          ) : (
            <div className="wiki-harita-sahne">
              <BaglantiHaritasi
                sayfalar={haritaGosterilen}
                donemListesi={donemListesi}
                odak={odak}
                onOdak={odakGuncelle}
              />
            </div>
          )}
        </>
      ) : (
        /* Kartlar ve Liste görünümleri */
        <>
          <HarfSeridi
            harf={harf}
            harfSayaclari={harfSayaclari}
            onSec={(v) => parametreGuncelle('harf', v)}
          />

          <div className="wiki-duzen">
            <SolTurRayi
              tip={tip}
              tipSayaclari={tipSayaclari}
              onTipSec={tipSec}
              kayitAktif={kayitAktif}
              kayitSayisi={kayitSayisi}
              onKayitToggle={() =>
                parametreGuncelle('kayit', kayitAktif ? null : '1')
              }
            />

            <section className="min-w-0">
              <AracCubugu
                baslik={bolumBasligi}
                sonucSayisi={sonucSayisi}
                sira={sira}
                onSiraDegistir={(v) =>
                  parametreGuncelle('sira', v === 'baslik' ? null : v)
                }
              />

              {hata ? (
                <Kart className="mb-4 flex flex-wrap items-center justify-between gap-3 border-hata/30 bg-hata-zemin text-hata">
                  <div className="flex items-center gap-3">
                    <Maskot hal="sasirmis" boyut={48} dekoratif />
                    <p role="alert" className="m-0 text-[14px] font-semibold">
                      {hata}
                    </p>
                  </div>
                  <Dugme
                    tur="sade"
                    onClick={() => setYenileSayaci((s) => s + 1)}
                  >
                    Tekrar dene
                  </Dugme>
                </Kart>
              ) : null}

              {yukleniyor ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="wiki-sonuclar"
                >
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-36 animate-pulse rounded-[17px] border border-cizgi bg-yuzey p-5"
                    >
                      <div className="h-5 w-1/2 rounded bg-cizgi" />
                      <div className="mt-3 h-4 w-5/6 rounded bg-ince-cizgi" />
                      <div className="mt-2 h-4 w-2/3 rounded bg-ince-cizgi" />
                    </div>
                  ))}
                  <span className="sr-only">Ansiklopedi sayfaları yükleniyor…</span>
                </div>
              ) : gosterilenListe.length === 0 ? (
                <Kart className="flex flex-col items-center gap-3 py-10 text-center">
                  <Maskot
                    hal={suzmeAktifMi ? 'dusunceli' : 'uyuyor'}
                    boyut={104}
                    dekoratif
                  />
                  <p className="m-0 text-[16px] font-bold text-metin">
                    {suzmeAktifMi
                      ? 'Seçili süzmelerle eşleşen sayfa bulunamadı.'
                      : 'Ansiklopedide henüz sayfa yok.'}
                  </p>
                  <p className="m-0 max-w-md text-[14px] text-ikincil">
                    {suzmeAktifMi
                      ? 'Farklı bir harf, tür veya arama sözcüğü deneyebilirsiniz.'
                      : 'Kaynaklar işlendikçe ansiklopedi sayfaları burada birikir.'}
                  </p>
                  {suzmeAktifMi ? (
                    <Dugme tur="sade" onClick={suzmeleriTemizle}>
                      Süzmeleri temizle
                    </Dugme>
                  ) : null}
                </Kart>
              ) : (
                <>
                  <div
                    className={
                      gorunum === 'liste'
                        ? 'wiki-sonuclar--liste'
                        : 'wiki-sonuclar'
                    }
                  >
                    {gosterilenListe.map((sayfa) => {
                      const baglanti = baglantiIndeksi?.get(sayfa.id);
                      return (
                        <SayfaKarti
                          key={sayfa.id}
                          sayfa={sayfa}
                          gorunum={gorunum}
                          kayitli={kayitlar.has(sayfa.id)}
                          onKayitDegistir={kayitDegistir}
                          baglantiSayisi={baglanti ? baglanti.toplam : undefined}
                          onBaglantilariAc={
                            baglanti ? setBaglantiDiyalogSayfasi : undefined
                          }
                        />
                      );
                    })}
                  </div>

                  {dahaFazlaVar ? (
                    <div className="flex justify-center pt-5">
                      <Dugme
                        tur="sade"
                        onClick={dahaFazlaYukle}
                        disabled={dahaFazlaYukleniyor}
                      >
                        {dahaFazlaYukleniyor
                          ? 'Yükleniyor…'
                          : kalanAdet && kalanAdet > 0
                            ? `Daha fazla göster · ${kalanAdet}`
                            : 'Daha fazla göster'}
                      </Dugme>
                    </div>
                  ) : null}
                </>
              )}
            </section>
          </div>
        </>
      )}

      {/* Bağlantılar diyalogu */}
      {baglantiDiyalogSayfasi && diyalogBaglantilari ? (
        <DizinBaglantilari
          sayfa={baglantiDiyalogSayfasi}
          gidenler={diyalogBaglantilari.gidenler}
          gelenler={diyalogBaglantilari.gelenler}
          onKapat={() => setBaglantiDiyalogSayfasi(null)}
          onHaritadaAc={haritadaOdakla}
        />
      ) : null}
    </div>
  );
}

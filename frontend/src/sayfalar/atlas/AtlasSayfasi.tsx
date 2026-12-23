import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router';
import { ApiHatasi, projeyiGetir } from '../../api';
import { atlasApi, type AtlasKaydi, type SinirVerisiDizini } from '../../api/atlas';
import { atlasMotoruOlustur } from '../../atlas-motoru';
import type { AtlasMotoru, Kadraj, KatmanGorunurlugu } from '../../atlas-motoru/arayuz';
import { useTema } from '../../tema/tema';
import {
  atlasReducer,
  baslangicDurumuOlustur,
  derinBaglantiVarMi,
  durumdanUrlParametreleri,
  urlParametreleriniOku,
} from './durum';
import {
  BOS_SINIR_DIZINI,
  kadrajdanMerkezHesapla,
  kayitOdakYili,
  sinirla,
  VARSAYILAN_ATIF,
  VARSAYILAN_KADRAJ,
  kullaniciYiliniCoz,
  yilEtiketi,
  yilSinirla,
  type SeritTuru,
  type ZamanOlcegi,
} from './yardimcilar';
import { ZamanSeridi } from './ZamanSeridi';
import { KayitKarti } from './KayitKarti';
import { Dizin } from './Dizin';
import { Arama } from './Arama';
import { Karsilastir } from './Karsilastir';
import { ZamanMercegi } from './ZamanMercegi';
import { IzSur } from './IzSur';
import { AnlatiListesi } from './AnlatiListesi';
import { SorularIsareti } from './SorularIsareti';
import './AtlasSayfasi.css';

function azaltilmisHareketOku(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const KATMAN_ETIKETLERI: ReadonlyArray<{ anahtar: keyof KatmanGorunurlugu; etiket: string }> = [
  { anahtar: 'siyasi', etiket: 'Siyasi sınırlar' },
  { anahtar: 'kabartma', etiket: 'Yer şekilleri' },
  { anahtar: 'sehirler', etiket: 'Şehir adları' },
  { anahtar: 'baglantilar', etiket: 'Bağlantılar' },
  { anahtar: 'guzergahlar', etiket: 'Güzergâhlar' },
];

/** Kayıt kartının haritada örttüğü alan: telefonda alttaki sayfa, tablette soldaki panel. */
/** Açılış kadrajı için haritanın ölçüsü; sağdaki düğmeler ve işaret etiketleri için boşluk bırakır. */
function acilisEkrani(kap: HTMLElement | null) {
  if (!kap) return undefined;
  const telefon =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(max-width: 740px)').matches;
  return {
    genislik: kap.clientWidth,
    yukseklik: kap.clientHeight,
    bosluk: telefon
      ? { ust: 56, sag: 104, alt: 48, sol: 40 }
      : { ust: 64, sag: 110, alt: 48, sol: 64 },
  };
}

function panelBoslugu(): { sol?: number; alt?: number } {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return {};
  if (window.matchMedia('(max-width: 740px)').matches) return { alt: Number.POSITIVE_INFINITY };
  return { sol: Math.min(360, Math.max(300, window.innerWidth * 0.23)) + 28 };
}

function KapatSimgesi() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}

export default function AtlasSayfasi() {
  const { id: projeId } = useParams<{ id?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { pathname: sayfaYolu } = useLocation();
  const { cozulenTema } = useTema();

  const ilkUrlRef = useRef(urlParametreleriniOku(searchParams));
  const [durum, dispatch] = useReducer(atlasReducer, ilkUrlRef.current, baslangicDurumuOlustur);

  const [kayitlar, setKayitlar] = useState<AtlasKaydi[]>([]);
  const [projeAdi, setProjeAdi] = useState<string | null>(null);
  const [dizin, setDizin] = useState<SinirVerisiDizini | null>(null);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState<string | null>(null);
  const [motorUyari, setMotorUyari] = useState<string | null>(null);
  const [denemeSayaci, setDenemeSayaci] = useState(0);
  const [azaltilmisHareket, setAzaltilmisHareket] = useState<boolean>(azaltilmisHareketOku);
  const [yilGirdisi, setYilGirdisi] = useState<string>(() => yilEtiketi(durum.yil));
  const [mercekAcik, setMercekAcik] = useState(false);

  const haritaKabiRef = useRef<HTMLDivElement | null>(null);
  const motorRef = useRef<AtlasMotoru | null>(null);
  const [motorHazir, setMotorHazir] = useState<AtlasMotoru | null>(null);
  const kadrajRef = useRef<Kadraj>(VARSAYILAN_KADRAJ);
  const acilisKadrajiRef = useRef<Kadraj | null>(null);
  const ilkYuklemeTamamRef = useRef(false);
  const animasyonIstegiRef = useRef<boolean>(true);

  // Karşılaştır ile mercek aynı anda açık kalmaz (ikisi de haritanın ikinci kopyasını kullanır).
  useEffect(() => {
    if (durum.acikPanel === 'karsilastir') setMercekAcik(false);
  }, [durum.acikPanel]);

  const mercekDegistir = useCallback(() => {
    setMercekAcik((acik) => {
      if (!acik && durum.acikPanel === 'karsilastir') dispatch({ tur: 'PANEL_AC', panel: null });
      return !acik;
    });
  }, [durum.acikPanel]);

  // prefers-reduced-motion takibi
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const sorgu = window.matchMedia('(prefers-reduced-motion: reduce)');
    setAzaltilmisHareket(sorgu.matches);
    const dinle = (olay: MediaQueryListEvent) => setAzaltilmisHareket(olay.matches);
    sorgu.addEventListener('change', dinle);
    return () => sorgu.removeEventListener('change', dinle);
  }, []);

  // Sınır dizinini yükle (hata olursa varsayılan atıf ve yedek dizin)
  useEffect(() => {
    const denetleyici = new AbortController();
    atlasApi
      .sinirDizini(denetleyici.signal)
      .then((sonuc) => {
        if (!denetleyici.signal.aborted) setDizin(sonuc);
      })
      .catch(() => {
        if (!denetleyici.signal.aborted) setDizin(BOS_SINIR_DIZINI);
      });
    return () => denetleyici.abort();
  }, []);

  // Proje kapsamındaysa proje adını getir (hata olursa genel etiketle devam)
  useEffect(() => {
    if (!projeId) {
      setProjeAdi(null);
      return;
    }
    const denetleyici = new AbortController();
    projeyiGetir(projeId)
      .then((proje) => {
        if (!denetleyici.signal.aborted) setProjeAdi(proje.ad);
      })
      .catch(() => {
        if (!denetleyici.signal.aborted) setProjeAdi(null);
      });
    return () => denetleyici.abort();
  }, [projeId]);

  // Kayıtları ve yoğun dönemi yükle
  useEffect(() => {
    const denetleyici = new AbortController();
    setYukleniyor(true);
    setHata(null);

    const urlBaslangic = urlParametreleriniOku(searchParams);
    const derinBaglanti = derinBaglantiVarMi(urlBaslangic);

    const kayitIstegi = atlasApi.kayitlar(projeId, denetleyici.signal);
    const yogunIstegi = atlasApi
      .yogunDonem(projeId, denetleyici.signal)
      .catch(() => null);

    Promise.all([kayitIstegi, yogunIstegi])
      .then(([kayitYaniti, yogunYaniti]) => {
        if (denetleyici.signal.aborted) return;
        setKayitlar(kayitYaniti.kayitlar);
        setYukleniyor(false);
        ilkYuklemeTamamRef.current = true;

        if (!derinBaglanti && yogunYaniti) {
          const hedefYil = yilSinirla(yogunYaniti.yil);
          const hedefKadraj = kadrajdanMerkezHesapla(yogunYaniti.kadraj, acilisEkrani(haritaKabiRef.current));
          kadrajRef.current = hedefKadraj;
          animasyonIstegiRef.current = false;
          dispatch({ tur: 'YIL_AYARLA', yil: hedefYil });
          // Açılış: uzaktan dünya küresinden bu kadraja yakınlaşılır (yakınlaştırmanın varlığını da gösterir).
          if (motorRef.current) motorRef.current.kadrajaGit(hedefKadraj, { acilis: true });
          else acilisKadrajiRef.current = hedefKadraj;
          return;
        }

        if (urlBaslangic.odak) {
          const odakKayit = kayitYaniti.kayitlar.find((k) => k.id === urlBaslangic.odak);
          if (odakKayit) {
            const odakYil = urlBaslangic.yil ?? kayitOdakYili(odakKayit);
            if (odakYil !== null) {
              animasyonIstegiRef.current = false;
              dispatch({ tur: 'KAYIT_SEC', id: odakKayit.id, yil: odakYil });
            }
            motorRef.current?.kaydaOdaklan(odakKayit.id, { bosluk: panelBoslugu() });
          }
        }
      })
      .catch((err: unknown) => {
        if (denetleyici.signal.aborted) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const mesaj =
          err instanceof ApiHatasi ? err.mesaj : 'Atlas kayıtları yüklenemedi.';
        setHata(mesaj);
        setYukleniyor(false);
      });

    return () => denetleyici.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projeId, denemeSayaci]);

  // Motor kurulumu ve sökümü (dizin hazır olunca bir kez kurulur)
  const motorHazirDizin = dizin !== null;
  useEffect(() => {
    if (!motorHazirDizin || !dizin || !haritaKabiRef.current) return;

    const motor = atlasMotoruOlustur({
      kap: haritaKabiRef.current,
      dizin,
      tema: cozulenTema,
      kip: 'tam',
      azaltilmisHareket,
      baslangic: {
        yil: durum.yil,
        kadraj: kadrajRef.current,
      },
    });
    motorRef.current = motor;
    setMotorHazir(motor);

    const abonelikBitir = motor.dinle((olay) => {
      switch (olay.tur) {
        case 'kayit-secildi':
          dispatch({ tur: 'KAYIT_SEC', id: olay.kayit });
          break;
        case 'bos-alan':
          dispatch({ tur: 'KAYIT_SEC', id: null });
          break;
        case 'kadraj-degisti':
          kadrajRef.current = olay.kadraj;
          break;
        case 'hata':
          setMotorUyari(olay.mesaj);
          break;
        default:
          break;
      }
    });

    motor.kayitlariAyarla(kayitlar);
    motor.yilAyarla(durum.yil, { animasyon: false });
    motor.secimAyarla({
      kayit: durum.seciliKayitId,
      vurgulananDonem: durum.vurgulananDonemId,
    });
    motor.katmanlariAyarla(durum.katmanlar);
    if (acilisKadrajiRef.current) {
      motor.kadrajaGit(acilisKadrajiRef.current, { acilis: true });
      acilisKadrajiRef.current = null;
    }

    return () => {
      abonelikBitir();
      motor.yokEt();
      motorRef.current = null;
      setMotorHazir(null);
    };
    // Motor yalnızca dizin ilk hazır olduğunda kurulur; diğer değişiklikler metotlarla iletilir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motorHazirDizin]);

  // Tema değişimini motora ilet
  useEffect(() => {
    motorRef.current?.temaAyarla(cozulenTema);
  }, [cozulenTema]);

  // Kayıt listesini motora ilet
  useEffect(() => {
    motorRef.current?.kayitlariAyarla(kayitlar);
  }, [kayitlar]);

  // Yıl değişimini motora ilet
  useEffect(() => {
    const animasyon = animasyonIstegiRef.current && !azaltilmisHareket;
    motorRef.current?.yilAyarla(durum.yil, { animasyon });
    animasyonIstegiRef.current = true;
  }, [durum.yil, azaltilmisHareket]);

  // Seçim değişimini motora ilet
  useEffect(() => {
    motorRef.current?.secimAyarla({
      kayit: durum.seciliKayitId,
      vurgulananDonem: durum.vurgulananDonemId,
    });
  }, [durum.seciliKayitId, durum.vurgulananDonemId]);

  // Katman görünürlüğünü motora ilet
  useEffect(() => {
    motorRef.current?.katmanlariAyarla(durum.katmanlar);
  }, [durum.katmanlar]);

  // Durumu URL ile eşle
  useEffect(() => {
    if (!ilkYuklemeTamamRef.current) return;
    // Başka sayfaya geçiş sürerken (yeni sayfa yüklenirken atlas hâlâ ekranda) adresi geri yazma;
    // yazarsak kullanıcı atlasa geri çekilir.
    if (window.location.pathname !== sayfaYolu) return;
    const sonraki = durumdanUrlParametreleri(durum, searchParams);
    if (sonraki.toString() !== searchParams.toString()) {
      setSearchParams(sonraki, { replace: true });
    }
  }, [durum, searchParams, setSearchParams, sayfaYolu]);

  // Klavye kısayolları ('/' arama, 'Escape' panel/seçim kapat)
  useEffect(() => {
    const dinle = (e: KeyboardEvent) => {
      if (e.altKey || e.metaKey || e.ctrlKey) return;
      const hedef = e.target as HTMLElement | null;
      const girdideMi =
        hedef?.tagName === 'INPUT' ||
        hedef?.tagName === 'TEXTAREA' ||
        hedef?.isContentEditable;

      if (e.key === '/' && !girdideMi) {
        e.preventDefault();
        dispatch({ tur: 'PANEL_AC', panel: 'arama' });
      } else if (e.key === 'Escape') {
        if (durum.acikPanel !== null) {
          dispatch({ tur: 'PANEL_AC', panel: null });
        } else if (durum.seciliKayitId !== null) {
          dispatch({ tur: 'KAYIT_SEC', id: null });
        }
      }
    };
    window.addEventListener('keydown', dinle);
    return () => window.removeEventListener('keydown', dinle);
  }, [durum.acikPanel, durum.seciliKayitId]);

  const handleYilDegisti = useCallback(
    (yeniYil: number, secenek?: { animasyon?: boolean }) => {
      animasyonIstegiRef.current = secenek?.animasyon ?? !azaltilmisHareket;
      dispatch({ tur: 'YIL_AYARLA', yil: yeniYil });
    },
    [azaltilmisHareket],
  );

  const handleOlcekDegisti = useCallback((yeniOlcek: ZamanOlcegi) => {
    dispatch({ tur: 'OLCEK_AYARLA', olcek: yeniOlcek });
  }, []);

  const handleKayitSec = useCallback((kayit: AtlasKaydi, yil?: number) => {
    const odakYil = yil ?? kayitOdakYili(kayit);
    dispatch({ tur: 'KAYIT_SEC', id: kayit.id, yil: odakYil });
    motorRef.current?.kaydaOdaklan(kayit.id, { bosluk: panelBoslugu() });
  }, []);

  const kimlikleSec = useCallback(
    (id: string, yil?: number) => {
      const kayit = kayitlar.find((k) => k.id === id);
      if (kayit) handleKayitSec(kayit, yil);
    },
    [kayitlar, handleKayitSec],
  );

  const handleTurDegistir = useCallback((tur: SeritTuru) => {
    dispatch({ tur: 'KATMAN_DEGISTIR', katman: tur });
  }, []);

  const handleDonemSec = useCallback((donemId: string | null) => {
    dispatch({ tur: 'DONEM_VURGULA', id: donemId });
  }, []);

  const handleYakinlastir = useCallback(
    (fark: number) => {
      const mevcut = kadrajRef.current;
      const yeni: Kadraj = {
        ...mevcut,
        yakinlik: sinirla(mevcut.yakinlik + fark, 2, 10),
      };
      kadrajRef.current = yeni;
      motorRef.current?.kadrajaGit(yeni, { ucus: !azaltilmisHareket });
    },
    [azaltilmisHareket],
  );

  const handleDunyaGorunumu = useCallback(() => {
    const dunya: Kadraj = { merkez: [25, 25], yakinlik: 2 };
    kadrajRef.current = dunya;
    dispatch({ tur: 'KAYIT_SEC', id: null });
    motorRef.current?.kadrajaGit(dunya, { ucus: !azaltilmisHareket });
  }, [azaltilmisHareket]);

  const handleSecimeDon = useCallback(() => {
    if (durum.seciliKayitId) {
      motorRef.current?.kaydaOdaklan(durum.seciliKayitId, { bosluk: panelBoslugu() });
    } else {
      motorRef.current?.kadrajaGit(kadrajRef.current, { ucus: !azaltilmisHareket });
    }
  }, [durum.seciliKayitId, azaltilmisHareket]);

  const handleYilFormGonder = (e: FormEvent) => {
    e.preventDefault();
    const sayi = kullaniciYiliniCoz(yilGirdisi);
    if (sayi !== null) {
      handleYilDegisti(yilSinirla(sayi), { animasyon: !azaltilmisHareket });
      dispatch({ tur: 'PANEL_AC', panel: null });
    }
  };

  const atifMetni = useMemo(
    () => (dizin?.atif?.trim() ? dizin.atif : VARSAYILAN_ATIF),
    [dizin],
  );

  const bosDurum = !yukleniyor && !hata && kayitlar.length === 0;

  return (
    <div
      className={`atlas-sayfasi ${cozulenTema === 'koyu' ? 'koyu' : ''} ${durum.acikPanel === 'karsilastir' ? 'bolunmus' : ''}`}
      data-testid="atlas-sayfasi"
    >
      <header className="atlas-ust">
        <div className="atlas-ust-sol">
          {projeId ? (
            <Link
              to={`/projeler/${encodeURIComponent(projeId)}`}
              className="atlas-proje-geri"
              aria-label="Projeye dön"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <path d="m15 6-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>{projeAdi ?? 'Projeye dön'}</span>
            </Link>
          ) : null}

          <div className="atlas-marka">
            <svg className="atlas-pusula" width="32" height="32" viewBox="0 0 40 40" fill="none" aria-hidden="true">
              <circle cx="20" cy="20" r="16" stroke="currentColor" strokeWidth="1.8" />
              <polygon points="20,7 24,20 20,18 16,20" fill="currentColor" />
              <polygon points="20,33 16,20 20,22 24,20" stroke="currentColor" strokeWidth="1.4" />
            </svg>
            <span>Tarih Atlası</span>
          </div>
        </div>

        <nav className="atlas-sekmeler" aria-label="Atlas bölümleri">
          <button
            type="button"
            className={`atlas-dugme ${durum.acikPanel === null ? 'secili' : ''}`}
            aria-current={durum.acikPanel === null ? 'page' : undefined}
            onClick={() => dispatch({ tur: 'PANEL_AC', panel: null })}
          >
            <span>Harita</span>
          </button>
          <button
            type="button"
            className={`atlas-dugme ${durum.acikPanel === 'karsilastir' ? 'secili' : ''}`}
            aria-pressed={durum.acikPanel === 'karsilastir'}
            onClick={() => dispatch({ tur: 'PANEL_DEGISTIR', panel: 'karsilastir' })}
          >
            <span>Karşılaştır</span>
          </button>
          <button
            type="button"
            className={`atlas-dugme ${durum.acikPanel === 'iz-sur' ? 'secili' : ''}`}
            aria-pressed={durum.acikPanel === 'iz-sur'}
            onClick={() => dispatch({ tur: 'PANEL_DEGISTIR', panel: 'iz-sur' })}
          >
            <span>İz sür</span>
          </button>
          <button
            type="button"
            className={`atlas-dugme ${durum.acikPanel === 'dizin' ? 'secili' : ''}`}
            aria-pressed={durum.acikPanel === 'dizin'}
            onClick={() => dispatch({ tur: 'PANEL_DEGISTIR', panel: 'dizin' })}
          >
            <span>Dizin</span>
          </button>
        </nav>

        <div className="atlas-araclar">
          <button
            type="button"
            className="atlas-dugme atlas-arama-dugme"
            aria-label="Atlasta ara"
            onClick={() => dispatch({ tur: 'PANEL_DEGISTIR', panel: 'arama' })}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" strokeLinecap="round" />
            </svg>
            <span>Atlasta ara</span>
            <kbd>/</kbd>
          </button>
          <SorularIsareti acikSoru={searchParams.get('soru') ?? undefined} />
        </div>
      </header>

      <div className="atlas-sahne">
        <div ref={haritaKabiRef} className="atlas-harita-kabi" />

        {/* Sol panel alanı */}
        <aside className="atlas-sol-panel" aria-label="Kayıt ayrıntısı">
          {durum.acikPanel === 'iz-sur' && durum.aktifAnlatiId ? (
            <IzSur
              motor={motorHazir}
              anlatiId={durum.aktifAnlatiId}
              onKapat={() => dispatch({ tur: 'ANLATI_SEC', id: null })}
              onKayitSec={kimlikleSec}
              onYil={(y) => handleYilDegisti(y)}
            />
          ) : null}
          {durum.acikPanel === 'iz-sur' && !durum.aktifAnlatiId ? (
            <section className="atlas-anlati-secimi" aria-label="İz sür">
              <h2>İz sür</h2>
              <AnlatiListesi
                projeId={projeId}
                onSec={(id) => dispatch({ tur: 'ANLATI_SEC', id })}
              />
            </section>
          ) : null}
          {durum.seciliKayitId ? (
            <KayitKarti
              kayit={kayitlar.find((k) => k.id === durum.seciliKayitId) ?? null}
              yil={durum.yil}
              tumKayitlar={kayitlar}
              onKapat={() => dispatch({ tur: 'KAYIT_SEC', id: null })}
              onKayitSec={kimlikleSec}
              onOdaklan={(id) => motorRef.current?.kaydaOdaklan(id, { bosluk: panelBoslugu() })}
            />
          ) : null}
        </aside>

        {/* Karşılaştır perdesi alanı */}
        <Karsilastir
          motor={motorHazir}
          yil={durum.yil}
          acik={durum.acikPanel === 'karsilastir'}
          onKapat={() => dispatch({ tur: 'PANEL_AC', panel: null })}
        />

        {mercekAcik ? (
          <ZamanMercegi
            motor={motorHazir}
            kap={haritaKabiRef.current}
            yil={durum.yil}
            onKapat={() => setMercekAcik(false)}
          />
        ) : null}

        {/* Sağ harita kontrolleri */}
        <div className="atlas-sag-araclar">
          <div className="atlas-katman-kutu">
            <button
              type="button"
              className="atlas-dugme"
              aria-expanded={durum.acikPanel === 'katmanlar'}
              aria-label="Katmanlar"
              onClick={() => dispatch({ tur: 'PANEL_DEGISTIR', panel: 'katmanlar' })}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="m12 3 9 4.5-9 4.5-9-4.5zM3 12l9 4.5 9-4.5M3 16.5l9 4.5 9-4.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>Katmanlar</span>
            </button>
          </div>

          <div className="atlas-yon-grubu">
            <button
              type="button"
              className={`atlas-dugme ${mercekAcik ? 'secili' : ''}`}
              aria-label="Zaman merceği"
              title="Zaman merceği: aynı yerin geçmişteki hâli"
              aria-pressed={mercekAcik}
              onClick={mercekDegistir}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="10.5" cy="10.5" r="7" />
                <path d="m20.5 20.5-4.9-4.9M10.5 7v3.5l2.3 1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>

          <div className="atlas-yon-grubu">
            <button
              type="button"
              className="atlas-dugme"
              aria-label="Yakınlaştır"
              onClick={() => handleYakinlastir(1)}
            >
              +
            </button>
            <button
              type="button"
              className="atlas-dugme"
              aria-label="Uzaklaştır"
              onClick={() => handleYakinlastir(-1)}
            >
              −
            </button>
          </div>

          <div className="atlas-yon-grubu">
            <button
              type="button"
              className="atlas-dugme"
              aria-label="Seçime dön"
              onClick={handleSecimeDon}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v3M12 19v3M2 12h3M19 12h3" strokeLinecap="round" />
              </svg>
            </button>
            <button
              type="button"
              className="atlas-dugme"
              aria-label="Tüm dünya"
              onClick={handleDunyaGorunumu}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18" />
              </svg>
            </button>
          </div>
        </div>

        {/* Katmanlar açılır paneli */}
        {durum.acikPanel === 'katmanlar' ? (
          <section className="atlas-acilir-panel atlas-katman-paneli" aria-label="Katman ayarları">
            <div className="atlas-panel-baslik">
              <h2>Katmanlar</h2>
              <button
                type="button"
                className="atlas-dugme atlas-panel-kapat"
                aria-label="Kapat"
                onClick={() => dispatch({ tur: 'PANEL_AC', panel: null })}
              >
                <KapatSimgesi />
              </button>
            </div>
            <div className="atlas-panel-icerik">
              {KATMAN_ETIKETLERI.map(({ anahtar, etiket }) => (
                <label key={anahtar} className="atlas-katman-satir">
                  <span>{etiket}</span>
                  <input
                    type="checkbox"
                    checked={durum.katmanlar[anahtar]}
                    onChange={(e) =>
                      dispatch({
                        tur: 'KATMAN_DEGISTIR',
                        katman: anahtar,
                        gorunur: e.target.checked,
                      })
                    }
                  />
                </label>
              ))}
            </div>
          </section>
        ) : null}

        {/* Yıla git açılır paneli */}
        {durum.acikPanel === 'yil-sec' ? (
          <section className="atlas-acilir-panel atlas-yil-paneli" aria-label="Yıla git">
            <div className="atlas-panel-baslik">
              <h2>Yıla git</h2>
              <button
                type="button"
                className="atlas-dugme atlas-panel-kapat"
                aria-label="Kapat"
                onClick={() => dispatch({ tur: 'PANEL_AC', panel: null })}
              >
                <KapatSimgesi />
              </button>
            </div>
            <form className="atlas-yil-form" onSubmit={handleYilFormGonder}>
              <input
                type="text"
                inputMode="text"
                aria-label="Yıl"
                placeholder="1453 ya da MÖ 330"
                value={yilGirdisi}
                onChange={(e) => setYilGirdisi(e.target.value)}
              />
              <button type="submit" className="atlas-dugme atlas-ana-dugme">
                Git
              </button>
            </form>
            <p className="atlas-yil-ipucu">
              Milattan önce için başına "MÖ" yazın (ör. MÖ 330).
            </p>
          </section>
        ) : null}

        {/* Dizin ve Arama panelleri */}
        {durum.acikPanel === 'dizin' ? (
          <section className="atlas-acilir-panel atlas-dizin-paneli" aria-label="Dizin">
            <div className="atlas-panel-baslik">
              <h2>Dizin</h2>
              <button
                type="button"
                className="atlas-dugme atlas-panel-kapat"
                aria-label="Kapat"
                onClick={() => dispatch({ tur: 'PANEL_AC', panel: null })}
              >
                <KapatSimgesi />
              </button>
            </div>
            <div className="atlas-panel-govde">
              <Dizin
                kayitlar={kayitlar}
                yil={durum.yil}
                onKayitSec={(id) => {
                  dispatch({ tur: 'PANEL_AC', panel: null });
                  kimlikleSec(id);
                }}
              />
            </div>
          </section>
        ) : null}
        {durum.acikPanel === 'arama' ? (
          <section className="atlas-acilir-panel atlas-arama-paneli" aria-label="Ara">
            <div className="atlas-panel-baslik">
              <h2>Ara</h2>
              <button
                type="button"
                className="atlas-dugme atlas-panel-kapat"
                aria-label="Kapat"
                onClick={() => dispatch({ tur: 'PANEL_AC', panel: null })}
              >
                <KapatSimgesi />
              </button>
            </div>
            <div className="atlas-panel-govde">
              <Arama
                kayitlar={kayitlar}
                onSec={(id) => {
                  dispatch({ tur: 'PANEL_AC', panel: null });
                  kimlikleSec(id);
                }}
              />
            </div>
          </section>
        ) : null}

        {/* Durum bildirimleri */}
        {yukleniyor ? (
          <div role="status" aria-live="polite" className="atlas-durum-kutusu">
            Atlas yükleniyor…
          </div>
        ) : null}

        {hata ? (
          <div role="alert" className="atlas-durum-kutusu atlas-hata-kutusu">
            <span>{hata}</span>
            <button
              type="button"
              className="atlas-dugme atlas-yenile-dugme"
              onClick={() => setDenemeSayaci((s) => s + 1)}
            >
              Yeniden dene
            </button>
          </div>
        ) : null}

        {bosDurum ? (
          <div role="status" aria-live="polite" className="atlas-durum-kutusu">
            Henüz haritada gösterilecek kayıt yok.
          </div>
        ) : null}

        {motorUyari && !hata ? (
          <div role="status" aria-live="polite" className="atlas-durum-kutusu">
            {motorUyari}
          </div>
        ) : null}

        <footer className="atlas-atif" data-testid="atlas-atif">
          {atifMetni}
        </footer>
      </div>

      <ZamanSeridi
        yil={durum.yil}
        olcek={durum.olcek}
        kayitlar={kayitlar}
        seciliKayitId={durum.seciliKayitId}
        vurgulananDonemId={durum.vurgulananDonemId}
        katmanlar={durum.katmanlar}
        azaltilmisHareket={azaltilmisHareket}
        onYilDegisti={handleYilDegisti}
        onOlcekDegisti={handleOlcekDegisti}
        onKayitSec={handleKayitSec}
        onDonemSec={handleDonemSec}
        onTurDegistir={handleTurDegistir}
        onYilSecAc={() => {
          setYilGirdisi(String(durum.yil));
          dispatch({ tur: 'PANEL_DEGISTIR', panel: 'yil-sec' });
        }}
      />
    </div>
  );
}

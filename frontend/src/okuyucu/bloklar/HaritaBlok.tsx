// src/atlas-motoru/veri.ts küresel GeoJSON ad alanını kullanıyor; bu paket dışına
// çıkamadığımız için @types/geojson'ı yalnızca derleme zamanında görünür tutuyoruz.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { atlasApi, type SinirVerisiDizini } from '../../api/atlas';
import type {
  AtlasMotoru,
  Kadraj,
  OkuyucuNoktasi,
  OkuyucuRotasi,
  Tema,
} from '../../atlas-motoru/arayuz';
import { SatirIciMetin } from '../SatirIciOgeler';
import type { HaritaBlokProps } from '../tipler';
import './HaritaBlok.css';

const VARSAYILAN_YAKINLIK = 5;
const EN_AZ_YAKINLIK = 2;
const EN_COK_YAKINLIK = 10;
const VARSAYILAN_YIL = 1500;

const BOS_SINIR_DIZINI: SinirVerisiDizini = {
  surum: '',
  atif: '',
  siyasi: '',
  etiketler: '',
  zemin: { kabartma: '', kara: '', sehirler: '' },
  glifler: '',
};

function sinirla(deger: number, enAz: number, enCok: number): number {
  return Math.min(enCok, Math.max(enAz, deger));
}

function azaltilmisHareketOku(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function temaOku(eleman: HTMLElement | null): Tema {
  const okumaKabi = eleman?.closest<HTMLElement>('[data-okuma-tema]');
  if (okumaKabi) {
    return okumaKabi.dataset.okumaTema === 'koyu' ? 'koyu' : 'acik';
  }
  if (typeof document !== 'undefined' && document.documentElement.dataset.tema === 'koyu') {
    return 'koyu';
  }
  return 'acik';
}

export function HaritaBlok({ veri, ...geriCagrilar }: HaritaBlokProps) {
  const temelYakinlik = sinirla(
    veri.yakinlik ?? VARSAYILAN_YAKINLIK,
    EN_AZ_YAKINLIK,
    EN_COK_YAKINLIK,
  );
  const merkezEnlem = veri.merkez[0];
  const merkezBoylam = veri.merkez[1];

  const [dizin, setDizin] = useState<SinirVerisiDizini | null>(null);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [motorHatasi, setMotorHatasi] = useState<string | null>(null);
  const [yakinlik, setYakinlik] = useState<number>(temelYakinlik);
  const [etkinAdim, setEtkinAdim] = useState<number | null>(null);
  const [azaltilmisHareket, setAzaltilmisHareket] = useState<boolean>(azaltilmisHareketOku);
  const [tema, setTema] = useState<Tema>(() => temaOku(null));
  const [motorHazir, setMotorHazir] = useState<AtlasMotoru | null>(null);

  const bolumRef = useRef<HTMLElement | null>(null);
  const motorKabiRef = useRef<HTMLDivElement | null>(null);
  const motorRef = useRef<AtlasMotoru | null>(null);
  const kadrajRef = useRef<Kadraj>({
    merkez: [merkezEnlem, merkezBoylam],
    yakinlik: temelYakinlik,
  });
  const temaRef = useRef<Tema>(tema);
  temaRef.current = tema;
  const azaltilmisHareketRef = useRef<boolean>(azaltilmisHareket);
  azaltilmisHareketRef.current = azaltilmisHareket;
  const donemRef = useRef<number | undefined>(veri.donem);
  donemRef.current = veri.donem;
  const onWikiBaglantiRef = useRef(geriCagrilar.onWikiBaglanti);
  onWikiBaglantiRef.current = geriCagrilar.onWikiBaglanti;
  const ilkKadrajUygulandiRef = useRef(false);

  const adimlar = veri.adimlar ?? [];
  const noktalar = veri.noktalar ?? [];
  const rotalar = veri.rotalar ?? [];

  const okuyucuNoktalari = useMemo<OkuyucuNoktasi[]>(
    () =>
      noktalar.map((n) => ({
        ad: n.ad,
        koordinat: n.konum,
        vurgu: n.vurgu,
        sayfa: n.sayfa,
      })),
    [noktalar],
  );

  const okuyucuRotalari = useMemo<OkuyucuRotasi[]>(
    () =>
      rotalar.map((r) => ({
        ad: r.ad,
        noktalar: r.noktalar,
      })),
    [rotalar],
  );

  const baglantiliNoktalar = useMemo(
    () => noktalar.filter((n) => Boolean(n.sayfa)),
    [noktalar],
  );

  // Azaltılmış hareket tercihini izle
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const sorgu = window.matchMedia('(prefers-reduced-motion: reduce)');
    setAzaltilmisHareket(sorgu.matches);
    if (typeof sorgu.addEventListener !== 'function') return;
    const dinle = (olay: MediaQueryListEvent) => setAzaltilmisHareket(olay.matches);
    sorgu.addEventListener('change', dinle);
    return () => sorgu.removeEventListener('change', dinle);
  }, []);

  // Okuyucu veya uygulama temasını izle
  useEffect(() => {
    const guncelle = () => setTema(temaOku(bolumRef.current));
    guncelle();

    if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') return;
    const gozlemci = new MutationObserver(guncelle);
    const okumaKabi = bolumRef.current?.closest<HTMLElement>('[data-okuma-tema]');
    if (okumaKabi) {
      gozlemci.observe(okumaKabi, { attributes: true, attributeFilter: ['data-okuma-tema'] });
    }
    gozlemci.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-tema'],
    });
    return () => gozlemci.disconnect();
  }, []);

  // Sınır dizinini yükle (hata olursa sınırsız zeminle devam)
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

  // Motoru dinamik yükle ve başlat
  useEffect(() => {
    if (!dizin || !motorKabiRef.current) return;
    const kap = motorKabiRef.current;
    let iptal = false;
    let kuruluMotor: AtlasMotoru | null = null;
    let abonelikBitir: (() => void) | null = null;

    setYukleniyor(true);
    setMotorHatasi(null);

    import('../../atlas-motoru')
      .then(({ atlasMotoruOlustur }) => {
        if (iptal) return;
        const motor = atlasMotoruOlustur({
          kap,
          dizin,
          tema: temaRef.current,
          kip: 'okuyucu',
          azaltilmisHareket: azaltilmisHareketRef.current,
          baslangic: {
            yil: donemRef.current ?? VARSAYILAN_YIL,
            kadraj: {
              merkez: kadrajRef.current.merkez,
              yakinlik: kadrajRef.current.yakinlik,
            },
          },
        });
        kuruluMotor = motor;
        motorRef.current = motor;

        abonelikBitir = motor.dinle((olay) => {
          if (iptal) return;
          switch (olay.tur) {
            case 'hazir':
              setYukleniyor(false);
              setMotorHatasi(null);
              break;
            case 'hata':
              setYukleniyor(false);
              setMotorHatasi(olay.mesaj || 'Harita yüklenemedi.');
              break;
            case 'kayit-secildi':
              onWikiBaglantiRef.current?.(olay.kayit);
              break;
            case 'kadraj-degisti':
              kadrajRef.current = olay.kadraj;
              setYakinlik(olay.kadraj.yakinlik);
              break;
            default:
              break;
          }
        });

        setMotorHazir(motor);
      })
      .catch(() => {
        if (!iptal) {
          setYukleniyor(false);
          setMotorHatasi('Harita yüklenemedi.');
        }
      });

    return () => {
      iptal = true;
      abonelikBitir?.();
      kuruluMotor?.yokEt();
      if (motorRef.current === kuruluMotor) {
        motorRef.current = null;
      }
      setMotorHazir(null);
    };
  }, [dizin]);

  // Okuyucu verisi ve dönem sınırları senkronizasyonu
  useEffect(() => {
    if (!motorHazir) return;
    motorHazir.katmanlariAyarla({ siyasi: veri.donem !== undefined });
    motorHazir.okuyucuVerisi({
      noktalar: okuyucuNoktalari,
      rotalar: okuyucuRotalari,
      ...(veri.donem !== undefined ? { donem: veri.donem } : {}),
    });
  }, [motorHazir, okuyucuNoktalari, okuyucuRotalari, veri.donem]);

  // Tema değişimini motora aktar
  useEffect(() => {
    motorRef.current?.temaAyarla(tema);
  }, [tema]);

  // Blok verisinin merkez/yakınlık değerleri değişirse görünümü sıfırla
  useEffect(() => {
    if (!ilkKadrajUygulandiRef.current) {
      ilkKadrajUygulandiRef.current = true;
      return;
    }
    const hedef: Kadraj = {
      merkez: [merkezEnlem, merkezBoylam],
      yakinlik: temelYakinlik,
    };
    kadrajRef.current = hedef;
    setYakinlik(temelYakinlik);
    setEtkinAdim(null);
    motorRef.current?.kadrajaGit(hedef, { ucus: false });
  }, [merkezEnlem, merkezBoylam, temelYakinlik]);

  const adimaGit = useCallback(
    (yeniIndeks: number) => {
      if (adimlar.length === 0) return;
      const sinirli = sinirla(yeniIndeks, 0, adimlar.length - 1);
      setEtkinAdim(sinirli);
      const hedef: Kadraj = {
        merkez: adimlar[sinirli].odak,
        yakinlik: kadrajRef.current.yakinlik,
      };
      kadrajRef.current = hedef;
      motorRef.current?.kadrajaGit(hedef, { ucus: !azaltilmisHareketRef.current });
    },
    [adimlar],
  );

  const seferiOynatTikla = () => {
    if (adimlar.length === 0) return;
    if (etkinAdim === null) {
      adimaGit(0);
    } else {
      setEtkinAdim(null);
      const hedef: Kadraj = {
        merkez: [merkezEnlem, merkezBoylam],
        yakinlik: temelYakinlik,
      };
      kadrajRef.current = hedef;
      setYakinlik(temelYakinlik);
      motorRef.current?.kadrajaGit(hedef, { ucus: !azaltilmisHareketRef.current });
    }
  };

  const gorunumuSifirla = () => {
    setEtkinAdim(null);
    setYakinlik(temelYakinlik);
    const hedef: Kadraj = {
      merkez: [merkezEnlem, merkezBoylam],
      yakinlik: temelYakinlik,
    };
    kadrajRef.current = hedef;
    motorRef.current?.kadrajaGit(hedef, { ucus: !azaltilmisHareketRef.current });
  };

  const yakinlastir = (fark: number) => {
    const yeniYakinlik = sinirla(
      Math.round((kadrajRef.current.yakinlik + fark) * 10) / 10,
      EN_AZ_YAKINLIK,
      EN_COK_YAKINLIK,
    );
    setYakinlik(yeniYakinlik);
    const hedef: Kadraj = {
      merkez: kadrajRef.current.merkez,
      yakinlik: yeniYakinlik,
    };
    kadrajRef.current = hedef;
    motorRef.current?.kadrajaGit(hedef, { ucus: !azaltilmisHareketRef.current });
  };

  const parcalar: string[] = [];
  if (noktalar.length > 0) parcalar.push(`${noktalar.length} nokta`);
  if (rotalar.length > 0) parcalar.push(`${rotalar.length} rota`);
  if (adimlar.length > 0) parcalar.push(`${adimlar.length} adım`);
  const ozet = parcalar.join(' · ');

  const ariaEtiketi = [
    veri.baslik ? `Harita: ${veri.baslik}` : 'Harita',
    veri.donem !== undefined ? `Sınırlar: ${veri.donem}` : null,
    ozet || null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <section
      ref={bolumRef}
      className="ib-blok-kart ib-harita"
      data-blok-tur="harita"
      aria-label={veri.baslik ?? 'Harita'}
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-2">
          {veri.baslik && (
            <h3 className="ib-blok-baslik" style={{ margin: 0 }}>
              {veri.baslik}
            </h3>
          )}
          {ozet && (
            <span className="text-xs font-semibold" style={{ color: 'var(--oku-ikincil)' }}>
              {ozet}
            </span>
          )}
        </div>
      </div>

      <div
        className="ib-harita-tuval"
        data-harita-tuval="true"
        role="region"
        aria-label={ariaEtiketi}
      >
        <div ref={motorKabiRef} className="ib-harita-motor-kap" />

        {yukleniyor && !motorHatasi && (
          <div className="ib-harita-durum" role="status" data-harita-yukleniyor="true">
            Harita yükleniyor…
          </div>
        )}

        {motorHatasi && (
          <div className="ib-harita-durum ib-harita-hata" role="alert" data-harita-hata="true">
            {motorHatasi}
          </div>
        )}

        {veri.donem !== undefined && (
          <span
            className="ib-harita-hap"
            data-harita-donem="true"
            style={{ position: 'absolute', left: 12, top: 12, zIndex: 2 }}
          >
            Sınırlar: {veri.donem}
          </span>
        )}

        {adimlar.length > 0 && (
          <button
            type="button"
            className="ib-harita-oynat-dugme"
            onClick={seferiOynatTikla}
            aria-pressed={etkinAdim !== null}
            style={{ position: 'absolute', right: 12, top: 12, zIndex: 2 }}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              {etkinAdim === null ? <path d="M7 4v16l13-8z" /> : <path d="M6 6h12v12H6z" />}
            </svg>
            {etkinAdim === null ? 'Seferi oynat' : 'Anlatımı kapat'}
          </button>
        )}

        <div
          role="group"
          aria-label="Harita yakınlaştırma"
          className="flex items-center gap-1.5"
          style={{ position: 'absolute', right: 12, bottom: 12, zIndex: 2 }}
        >
          <button
            type="button"
            className="ib-harita-yakinlik-dugme"
            aria-label="Uzaklaştır"
            disabled={yakinlik <= EN_AZ_YAKINLIK}
            onClick={() => yakinlastir(-1)}
          >
            −
          </button>
          <button
            type="button"
            className="ib-harita-yakinlik-dugme"
            aria-label="Yakınlaştır"
            disabled={yakinlik >= EN_COK_YAKINLIK}
            onClick={() => yakinlastir(1)}
          >
            +
          </button>
          <button
            type="button"
            className="ib-harita-yakinlik-dugme"
            aria-label="Görünümü sıfırla"
            onClick={gorunumuSifirla}
          >
            ↺
          </button>
        </div>
      </div>

      {baglantiliNoktalar.length > 0 && (
        <div
          className="ib-harita-baglantilar"
          role="group"
          aria-label="Haritadaki bağlantılı sayfalar"
        >
          {baglantiliNoktalar.map((nokta, i) => (
            <button
              key={`${nokta.ad}-${nokta.sayfa}-${i}`}
              type="button"
              className="ib-harita-baglanti-dugme"
              data-harita-nokta="true"
              data-nokta-ad={nokta.ad}
              data-vurgu={nokta.vurgu ? 'true' : undefined}
              aria-label={`${nokta.ad} sayfasını aç`}
              onClick={() => nokta.sayfa && onWikiBaglantiRef.current?.(nokta.sayfa)}
            >
              <span className="ib-harita-baglanti-nokta" aria-hidden="true" />
              {nokta.ad}
            </button>
          ))}
        </div>
      )}

      {etkinAdim !== null && adimlar[etkinAdim] && (
        <div className="ib-harita-adim-kutu" data-harita-adim-panel="true" aria-live="polite">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <span
              className="text-xs font-bold uppercase tracking-wide"
              style={{ color: 'var(--oku-vurgu)' }}
            >
              Adım {etkinAdim + 1} / {adimlar.length}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="ib-harita-adim-dugme"
                disabled={etkinAdim <= 0}
                onClick={() => adimaGit(etkinAdim - 1)}
              >
                Geri
              </button>
              <button
                type="button"
                className="ib-harita-adim-dugme"
                disabled={etkinAdim >= adimlar.length - 1}
                onClick={() => adimaGit(etkinAdim + 1)}
              >
                İleri
              </button>
            </div>
          </div>
          <div className="text-[15px]">
            <SatirIciMetin metin={adimlar[etkinAdim].metin} {...geriCagrilar} />
          </div>
        </div>
      )}

      {/* Ekran okuyucu için gizli metin özeti */}
      <div className="ib-harita-sr" data-harita-ozet="true">
        {veri.donem !== undefined && <p>Sınırlar: {veri.donem}.</p>}
        {noktalar.length > 0 && (
          <ul>
            {noktalar.map((n, i) => (
              <li key={i}>
                {n.ad}
                {n.vurgu ? ' (vurgulu)' : ''}
              </li>
            ))}
          </ul>
        )}
        {rotalar.length > 0 && (
          <ul>
            {rotalar.map((r, i) => (
              <li key={i}>
                Rota: {r.ad}
                {r.tarih ? ` (${r.tarih})` : ''}
              </li>
            ))}
          </ul>
        )}
      </div>

      {veri.kaynak && (
        <div className="ib-blok-kaynak">
          <SatirIciMetin metin={veri.kaynak} {...geriCagrilar} />
        </div>
      )}
    </section>
  );
}

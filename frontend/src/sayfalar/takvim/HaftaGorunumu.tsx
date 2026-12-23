import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import type { TakvimEtkinligi, TakvimGorevi } from '../../api';
import { CakismaPenceresi } from './CakismaPenceresi';
import { gunSaatliBloklari, gunYerlesimi, VARSAYILAN_GOREV_SURESI } from './haftaYerlesim';
import {
  cakismaBul,
  dakikaHesapla,
  suruklemeEtiketi,
  tasimaMesaji,
  useTakvimSurukleme,
  yerlesmeAnimasyonu,
  type CakismaIstegi,
} from './surukleme';
import { TakvimIkonu } from './takvimIkonlari';
import { kendiligindenTonu, projeAdi, projeTonu, tonStili } from './takvimRenk';
import {
  dakikaSaat,
  goreliGun,
  GUN_ADLARI,
  gunEkle,
  haftaGunleri,
  haftaninGunu,
  kendiligindenKisaEtiket,
  KISA_GUN_ADLARI,
  saatDakika,
  simdikiSaat,
  sureMetni,
} from './tarih';
import type { TakvimGorunumOzellikleri } from './tipler';
import './takvim-belirtec.css';
import './izgara.css';

const SAATLER = Array.from({ length: 23 }, (_, i) => i + 1);
const VARSAYILAN_SAAT_PX = 56;
const DAR_ESIK_PX = 580;

function tasimaMetni(gorev: TakvimGorevi): string {
  const hedefGun = gorev.oneri_gun ?? gorev.gun;
  const hedefSaat = gorev.oneri_saat ?? gorev.saat;
  if (hedefGun && hedefSaat) {
    return `${GUN_ADLARI[haftaninGunu(hedefGun)]} ${hedefSaat}'e taşı?`;
  }
  if (hedefGun) {
    return `${GUN_ADLARI[haftaninGunu(hedefGun)]} gününe taşı?`;
  }
  if (hedefSaat) {
    return `${hedefSaat}'e taşı?`;
  }
  return 'Taşı?';
}

export function HaftaGorunumu({
  veri,
  eylemler,
  projeler,
  ayarlar,
  tarih,
  yerlestirilecekGorevId = null,
  onYerlestirmeBitti,
  sikiGorunum = false,
}: TakvimGorunumOzellikleri) {
  const kokRef = useRef<HTMLDivElement | null>(null);
  const kaydirRef = useRef<HTMLDivElement | null>(null);

  const [darEkran, setDarEkran] = useState(false);
  const [saatPx, setSaatPx] = useState(VARSAYILAN_SAAT_PX);
  const [simdiDk, setSimdiDk] = useState(() => saatDakika(simdikiSaat()));
  const [gizliProjeler, setGizliProjeler] = useState<Set<string>>(() => new Set());
  const [cakismaIstegi, setCakismaIstegi] = useState<CakismaIstegi | null>(null);
  const [yerelBildirim, setYerelBildirim] = useState<string | null>(null);
  const bildirimZamanlayiciRef = useRef<number | null>(null);
  const kullaniciKaydirdiRef = useRef(false);
  const sonProgramliKaydirmaRef = useRef(0);

  const bildirimGoster = useCallback((mesaj: string) => {
    setYerelBildirim(mesaj);
    if (bildirimZamanlayiciRef.current !== null) {
      window.clearTimeout(bildirimZamanlayiciRef.current);
    }
    bildirimZamanlayiciRef.current = window.setTimeout(() => {
      setYerelBildirim(null);
      bildirimZamanlayiciRef.current = null;
    }, 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (bildirimZamanlayiciRef.current !== null) {
        window.clearTimeout(bildirimZamanlayiciRef.current);
      }
    };
  }, []);

  // Kök genişliği (<580 px: 3 günlük pencere) ve çizelge yüksekliği (--saat) ölçümü
  useLayoutEffect(() => {
    const kok = kokRef.current;
    const kaydir = kaydirRef.current;

    const olc = () => {
      if (kok) {
        const genislik = kok.getBoundingClientRect().width || kok.clientWidth;
        if (genislik > 0) {
          setDarEkran(genislik < DAR_ESIK_PX);
        }
      }
      if (kaydir) {
        const yukseklik = kaydir.clientHeight;
        if (yukseklik > 0) {
          const yeniSaat = sikiGorunum
            ? Math.max(34, Math.round(yukseklik / 13))
            : Math.max(53, Math.round(yukseklik / 8.6));
          setSaatPx(yeniSaat);
        }
      }
    };

    olc();
    if (typeof ResizeObserver !== 'function') return;
    const gozlemci = new ResizeObserver(olc);
    if (kok) gozlemci.observe(kok);
    if (kaydir) gozlemci.observe(kaydir);
    return () => gozlemci.disconnect();
  }, [sikiGorunum]);

  // Şimdiki saat çizgisini dakikada bir güncelle
  useEffect(() => {
    const aralik = window.setInterval(() => {
      setSimdiDk(saatDakika(simdikiSaat()));
    }, 60_000);
    return () => window.clearInterval(aralik);
  }, []);

  // Tarih, sıkı görünüm veya çalışma başlangıcı değişince otomatik kaydırmayı yeniden etkinleştir
  useEffect(() => {
    kullaniciKaydirdiRef.current = false;
  }, [tarih, sikiGorunum, ayarlar.calisma_baslangic]);

  // Çizelge açılışta ayarlar.calisma_baslangic saatine kaydırılmış olsun (demo 09:00 -> 8.77 * saatPx)
  useLayoutEffect(() => {
    const el = kaydirRef.current;
    if (!el || kullaniciKaydirdiRef.current) return;
    const basSaat = saatDakika(ayarlar.calisma_baslangic) / 60;
    const hedefSaat = Math.max(0, Math.min(18, basSaat - 0.23));
    const hedefTop = Math.round(hedefSaat * saatPx);
    sonProgramliKaydirmaRef.current = Date.now();
    el.scrollTop = hedefTop;
  }, [tarih, sikiGorunum, ayarlar.calisma_baslangic, saatPx]);

  // Saat seçme modunda Escape iptali
  useEffect(() => {
    if (!yerlestirilecekGorevId || cakismaIstegi) return;
    const tus = (olay: KeyboardEvent) => {
      if (olay.key === 'Escape') {
        olay.preventDefault();
        onYerlestirmeBitti?.();
      }
    };
    window.addEventListener('keydown', tus);
    return () => window.removeEventListener('keydown', tus);
  }, [yerlestirilecekGorevId, cakismaIstegi, onYerlestirmeBitti]);

  const tumHaftaGunleri = useMemo(() => haftaGunleri(tarih), [tarih]);
  const gorunenGunler = useMemo(
    () => (darEkran ? [tarih, gunEkle(tarih, 1), gunEkle(tarih, 2)] : tumHaftaGunleri),
    [darEkran, tarih, tumHaftaGunleri],
  );
  const haftaSet = useMemo(() => new Set(tumHaftaGunleri), [tumHaftaGunleri]);

  const gunOzetiHaritasi = useMemo(
    () => new Map(veri.gunler.map((g) => [g.gun, g])),
    [veri.gunler],
  );

  // Süzgeç satırında gösterilecek projeler (arşivsizler + veride geçenler)
  const suzgecProjeleri = useMemo(() => {
    const kullanilan = new Set<string>();
    for (const e of veri.etkinlikler) if (e.proje) kullanilan.add(e.proje);
    for (const g of veri.gorevler) if (g.proje) kullanilan.add(g.proje);
    for (const k of veri.kendiliginden) if (k.proje) kullanilan.add(k.proje);
    return [...projeler]
      .filter((p) => !p.arsivli || kullanilan.has(p.id))
      .sort((a, b) => a.olusturuldu - b.olusturuldu || a.id.localeCompare(b.id));
  }, [projeler, veri.etkinlikler, veri.gorevler, veri.kendiliginden]);

  const projeGizliMi = useCallback(
    (projeId: string | null) => Boolean(projeId && gizliProjeler.has(projeId)),
    [gizliProjeler],
  );

  const projeSuzgeciDegistir = useCallback((projeId: string) => {
    setGizliProjeler((onceki) => {
      const yeni = new Set(onceki);
      if (yeni.has(projeId)) yeni.delete(projeId);
      else yeni.add(projeId);
      return yeni;
    });
  }, []);

  const gorevProjesiniGoster = useCallback(
    (gorevId: string) => {
      const g = veri.gorevler.find((x) => x.id === gorevId);
      if (g?.proje && gizliProjeler.has(g.proje)) {
        setGizliProjeler((onceki) => {
          const yeni = new Set(onceki);
          if (g.proje) yeni.delete(g.proje);
          return yeni;
        });
      }
    },
    [gizliProjeler, veri.gorevler],
  );

  const { durum: surukleme, tiklamaYutulsunMu } = useTakvimSurukleme({
    veri,
    eylemler,
    kaydirRef,
    onCakisma: setCakismaIstegi,
    onBildirim: bildirimGoster,
    onBasariliTasima: gorevProjesiniGoster,
  });

  const yerlestirilecekGorev = useMemo(
    () => (yerlestirilecekGorevId ? veri.gorevler.find((g) => g.id === yerlestirilecekGorevId) ?? null : null),
    [yerlestirilecekGorevId, veri.gorevler],
  );

  const suzulenEtkinlikler = useMemo(
    () => veri.etkinlikler.filter((e) => !projeGizliMi(e.proje)),
    [veri.etkinlikler, projeGizliMi],
  );

  const suzulenGorevler = useMemo(
    () => veri.gorevler.filter((g) => !projeGizliMi(g.proje)),
    [veri.gorevler, projeGizliMi],
  );

  const suzulenKendiliginden = useMemo(
    () => veri.kendiliginden.filter((k) => !projeGizliMi(k.proje)),
    [veri.kendiliginden, projeGizliMi],
  );

  // Görünen günler için veriler
  const gunVerileri = useMemo(() => {
    return gorunenGunler.map((gun) => {
      const tumGunEtkinlikler = suzulenEtkinlikler.filter(
        (e) => e.tekrar_gunu === gun && e.baslangic === null && e.bitis === null,
      );
      const kendiliginden = suzulenKendiliginden.filter((k) => k.tarih === gun);
      const saatsizGorevler = suzulenGorevler.filter(
        (g) => g.durum !== 'iptal' && g.gun === gun && !g.saat,
      );
      const saatsizTasimaOnerileri = suzulenGorevler.filter(
        (g) =>
          g.durum !== 'iptal' &&
          (g.oneri_gun || g.oneri_saat) &&
          (g.oneri_gun ?? g.gun) === gun &&
          !(g.oneri_saat ?? g.saat),
      );
      const saatliYerlesim = gunYerlesimi(
        gunSaatliBloklari(gun, suzulenEtkinlikler, suzulenGorevler),
      );
      return {
        gun,
        tumGunEtkinlikler,
        kendiliginden,
        saatsizGorevler,
        saatsizTasimaOnerileri,
        saatliYerlesim,
      };
    });
  }, [gorunenGunler, suzulenEtkinlikler, suzulenGorevler, suzulenKendiliginden]);

  // Haftalık özet (7 gün üzerinden)
  const ozet = useMemo(() => {
    let planlananDk = 0;
    let calisilanDk = 0;
    for (const gun of tumHaftaGunleri) {
      const g = gunOzetiHaritasi.get(gun);
      if (g) {
        planlananDk += g.planlanan_dk;
        calisilanDk += g.calisilan_dk;
      }
    }
    const haftaGorevleri = veri.gorevler.filter(
      (g) => g.durum !== 'iptal' && g.gun !== null && haftaSet.has(g.gun),
    );
    const bitenGorev = haftaGorevleri.filter((g) => g.durum === 'tamam').length;

    const doluGunler = new Set<string>();
    for (const e of veri.etkinlikler) {
      if (haftaSet.has(e.tekrar_gunu)) doluGunler.add(e.tekrar_gunu);
    }
    for (const g of haftaGorevleri) {
      if (g.gun) doluGunler.add(g.gun);
    }
    const bosGun = tumHaftaGunleri.filter((gun) => !doluGunler.has(gun)).length;

    return {
      planlananDk,
      calisilanDk,
      toplamGorev: haftaGorevleri.length,
      bitenGorev,
      bosGun,
    };
  }, [tumHaftaGunleri, gunOzetiHaritasi, veri.etkinlikler, veri.gorevler, haftaSet]);

  const bosAlanaDokun = (gun: string, olay: MouseEvent<HTMLDivElement>) => {
    if (tiklamaYutulsunMu()) return;
    if (olay.target !== olay.currentTarget) return;
    const rect = olay.currentTarget.getBoundingClientRect();

    if (yerlestirilecekGorev) {
      const sureDk = yerlestirilecekGorev.sure ?? VARSAYILAN_GOREV_SURESI;
      const saatDk = dakikaHesapla(rect, olay.clientY, sureDk);
      const cakisan = cakismaBul(veri, yerlestirilecekGorev.id, gun, saatDk, sureDk);
      if (cakisan) {
        setCakismaIstegi({
          gorev: yerlestirilecekGorev,
          gun,
          saatDk,
          sureDk,
          sureDegisti: false,
          cakisan,
        });
        onYerlestirmeBitti?.();
        return;
      }
      const mesaj = tasimaMesaji(gun, veri.bugun, saatDk, sureDk);
      void eylemler
        .gorevTasi(
          yerlestirilecekGorev.id,
          { gun, saat: dakikaSaat(saatDk), sure: sureDk },
          mesaj,
        )
        .then((tamam) => {
          if (tamam) {
            gorevProjesiniGoster(yerlestirilecekGorev.id);
            yerlesmeAnimasyonu(yerlestirilecekGorev.id);
          }
          onYerlestirmeBitti?.();
        });
      return;
    }

    const saatDk = dakikaHesapla(rect, olay.clientY, VARSAYILAN_GOREV_SURESI);
    eylemler.yeniOge({ tur: 'gorev', gun, saat: dakikaSaat(saatDk) });
  };

  const tumGunBosAlanaDokun = (gun: string, olay: MouseEvent<HTMLDivElement>) => {
    if (tiklamaYutulsunMu()) return;
    if (olay.target !== olay.currentTarget) return;
    eylemler.yeniOge({ gun });
  };

  const yineDeYerlestir = useCallback(
    async (istek: CakismaIstegi) => {
      const mesaj = tasimaMesaji(istek.gun, veri.bugun, istek.saatDk, istek.sureDk);
      const tamam = await eylemler.gorevTasi(
        istek.gorev.id,
        {
          gun: istek.gun,
          saat: dakikaSaat(istek.saatDk),
          sure: istek.sureDk,
        },
        mesaj,
      );
      if (tamam) {
        gorevProjesiniGoster(istek.gorev.id);
        yerlesmeAnimasyonu(istek.gorev.id);
      }
    },
    [eylemler, gorevProjesiniGoster, veri.bugun],
  );

  const oneriDugmeleri = (tur: 'etkinlik' | 'gorev', id: string) => (
    <span
      className="takvim-oneri-dugmeler"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="takvim-oneri-dugme takvim-oneri-dugme--onayla"
        aria-label="Öneriyi onayla"
        title="Ekle"
        onClick={() => void eylemler.oneriOnayla([{ tur, id }])}
      >
        ✓
      </button>
      <button
        type="button"
        className="takvim-oneri-dugme takvim-oneri-dugme--reddet"
        aria-label="Öneriyi reddet"
        title="İstemiyorum"
        onClick={() => void eylemler.oneriReddet([{ tur, id }])}
      >
        ✕
      </button>
    </span>
  );

  const sinirDk = Math.max(1, ayarlar.gunluk_sinir_dk);
  const gorunenGunSayisi = gorunenGunler.length;

  return (
    <div
      ref={kokRef}
      className={`tk tk-hafta${darEkran ? ' tk-hafta--dar' : ''}`}
      data-gorunum="hafta"
      data-gun-sayisi={gorunenGunSayisi}
    >
      {/* Saat seçme modu bilgi bandı */}
      {yerlestirilecekGorev ? (
        <div className="tk-notice" role="status" data-saat-secme="true">
          <span>
            <strong>{yerlestirilecekGorev.baslik}</strong> için boş bir saate dokun.
          </span>
          <button
            type="button"
            className="tk-notice__kapat"
            aria-label="Saat seçmekten vazgeç"
            title="Vazgeç"
            onClick={() => onYerlestirmeBitti?.()}
          >
            <TakvimIkonu ad="x" />
          </button>
        </div>
      ) : null}

      {/* Proje süzgeci satırı (legend) */}
      {suzgecProjeleri.length > 0 ? (
        <div className="tk-legend" role="group" aria-label="Proje süzgeci">
          {suzgecProjeleri.map((proje) => {
            const gizli = gizliProjeler.has(proje.id);
            const ton = projeTonu(proje.id, projeler);
            return (
              <button
                key={proje.id}
                type="button"
                className={`tk-legend__oge${gizli ? ' tk-off' : ''}`}
                aria-pressed={gizli}
                onClick={() => projeSuzgeciDegistir(proje.id)}
              >
                <i className="tk-dot" style={tonStili(ton)} aria-hidden="true" />
                <span>{proje.ad}</span>
              </button>
            );
          })}
          {gizliProjeler.size > 0 ? (
            <button
              type="button"
              className="tk-legend__tumu"
              onClick={() => setGizliProjeler(new Set())}
            >
              Tümünü göster
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Gün başlıkları + yük çubukları */}
      <div className="tk-days" role="row">
        <div className="tk-days__kose" aria-hidden="true">
          <TakvimIkonu ad="clock-3" />
        </div>
        {gorunenGunler.map((gun) => {
          const bugunMu = gun === veri.bugun;
          const gunNo = Number(gun.slice(8, 10));
          const gunOzeti = gunOzetiHaritasi.get(gun);
          const planlanan = gunOzeti?.planlanan_dk ?? 0;
          const calisilan = gunOzeti?.calisilan_dk ?? 0;
          const asimi = planlanan > sinirDk;
          const planYuzde = Math.min(100, Math.round((planlanan / sinirDk) * 100));
          const calYuzde = Math.min(100, Math.round((calisilan / sinirDk) * 100));
          const kisaGun = KISA_GUN_ADLARI[haftaninGunu(gun)];

          return (
            <button
              key={gun}
              type="button"
              className={`tk-day${bugunMu ? ' tk-today' : ''}`}
              data-gun-baslik={gun}
              data-bugun={bugunMu ? 'true' : undefined}
              title={`${goreliGun(gun, veri.bugun)} · Planlı ${sureMetni(planlanan)} / sınır ${sureMetni(sinirDk)} · Çalışılan ${sureMetni(calisilan)}`}
              onClick={() => eylemler.tarihSec(gun, 'bugun')}
            >
              <span className="tk-day__ust">
                <small>{kisaGun}</small>
                <b>{gunNo}</b>
              </span>
              <span
                className={`tk-load${asimi ? ' tk-load--asimi' : ''}`}
                data-yuk-asimi={asimi ? 'true' : 'false'}
              >
                <span className="tk-load__yol">
                  <i className="tk-load__planlanan" style={{ width: `${planYuzde}%` }} />
                </span>
                {calisilan > 0 ? (
                  <span className="tk-load__calisilan-yol">
                    <i className="tk-load__calisilan" style={{ width: `${calYuzde}%` }} />
                  </span>
                ) : null}
              </span>
            </button>
          );
        })}
      </div>

      {/* Tüm gün şeridi (tüm gün etkinlikleri, saatsiz görevler ve kendiliğinden gelenler) */}
      <div className="tk-days tk-all" data-serit="tum-gun">
        <div className="tk-all__etiket">Tüm gün</div>
        {gunVerileri.map(
          ({ gun, kendiliginden, tumGunEtkinlikler, saatsizGorevler, saatsizTasimaOnerileri }) => (
            <div
              key={gun}
              className="tk-all__hucre"
              data-tum-gun={gun}
              onClick={(e) => tumGunBosAlanaDokun(gun, e)}
            >
              {kendiliginden.map((oge) => {
                const ton = kendiligindenTonu(oge.tur);
                return (
                  <Link
                    key={`${oge.tur}:${oge.tarih}:${oge.baslik}`}
                    to={oge.adres}
                    className="tk-all__cip tk-all__cip--baglanti"
                    style={tonStili(ton)}
                    aria-label={oge.baslik}
                    title={oge.baslik}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {kendiligindenKisaEtiket(oge.tur, oge.baslik)}
                  </Link>
                );
              })}

              {tumGunEtkinlikler.map((etk: TakvimEtkinligi) => {
                const ton = projeTonu(etk.proje, projeler);
                const pAd = projeAdi(etk.proje, projeler);
                return (
                  <div
                    key={`${etk.id}:${etk.tekrar_gunu}`}
                    role="button"
                    tabIndex={0}
                    className={`tk-all__cip${etk.oneri ? ' takvim-oneri' : ''}`}
                    style={tonStili(ton)}
                    title={pAd ? `${etk.baslik} · ${pAd}` : etk.baslik}
                    onClick={(e) => {
                      e.stopPropagation();
                      eylemler.ogeAc({
                        tur: 'etkinlik',
                        id: etk.id,
                        tekrarGunu: etk.tekrar_gunu,
                      });
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        eylemler.ogeAc({
                          tur: 'etkinlik',
                          id: etk.id,
                          tekrarGunu: etk.tekrar_gunu,
                        });
                      }
                    }}
                  >
                    <span className="tk-all__metin">{etk.baslik}</span>
                    {etk.oneri ? oneriDugmeleri('etkinlik', etk.id) : null}
                  </div>
                );
              })}

              {saatsizGorevler.map((gorev) => {
                const tamam = gorev.durum === 'tamam';
                const tasimaVar = Boolean(gorev.oneri_gun || gorev.oneri_saat);
                const ton = projeTonu(gorev.proje, projeler);
                const pAd = projeAdi(gorev.proje, projeler);
                const suruklenebilir = !tamam;
                return (
                  <div
                    key={gorev.id}
                    className={[
                      'tk-all__cip',
                      'tk-all__gorev',
                      tamam ? 'tk-done' : '',
                      gorev.oneri ? 'takvim-oneri' : '',
                      tasimaVar ? 'takvim-tasima-eski' : '',
                      surukleme?.gorev.id === gorev.id ? 'tk-fade' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    style={tonStili(ton)}
                    data-gorev-id={gorev.id}
                    data-takvim-surukle={suruklenebilir ? 'gorev' : undefined}
                    title={pAd ? `${gorev.baslik} · ${pAd}` : gorev.baslik}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={tamam}
                      className={`tk-all__kutu${tamam ? ' tk-all__kutu--tamam' : ''}`}
                      aria-label={`${gorev.baslik} tamamlandı`}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        void eylemler.gorevTamamla(gorev.id, !tamam);
                      }}
                    >
                      {tamam ? <TakvimIkonu ad="check" boyut={10} strokeWidth={2.6} /> : null}
                    </button>
                    <button
                      type="button"
                      className="tk-all__baslik"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => {
                        if (tiklamaYutulsunMu()) return;
                        eylemler.ogeAc({ tur: 'gorev', id: gorev.id });
                      }}
                    >
                      {gorev.baslik}
                    </button>
                    {gorev.oneri ? oneriDugmeleri('gorev', gorev.id) : null}
                  </div>
                );
              })}

              {saatsizTasimaOnerileri.map((gorev) => (
                <div
                  key={`tasima-saatsiz:${gorev.id}`}
                  className="tk-all__cip takvim-tasima-hayalet"
                  data-tasima-onerisi={gorev.id}
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className="tk-all__metin">
                    {gorev.baslik} · {tasimaMetni(gorev)}
                  </span>
                  {oneriDugmeleri('gorev', gorev.id)}
                </div>
              ))}
            </div>
          ),
        )}
      </div>

      {/* 24 saatlik çizelge */}
      <div
        ref={kaydirRef}
        className={`tk-timeline${yerlestirilecekGorev ? ' tk-placing' : ''}`}
        style={{ '--saat': `${saatPx}px` } as CSSProperties}
        onScroll={() => {
          if (Date.now() - sonProgramliKaydirmaRef.current > 150) {
            kullaniciKaydirdiRef.current = true;
          }
        }}
      >
        <div className="tk-week">
          <div className="tk-times" aria-hidden="true">
            {SAATLER.map((saat) => (
              <span key={saat} style={{ top: `${(saat / 24) * 100}%` }}>
                {dakikaSaat(saat * 60)}
              </span>
            ))}
          </div>

          {gunVerileri.map(({ gun, saatliYerlesim }) => {
            const bugunMu = gun === veri.bugun;
            const hayalet =
              surukleme?.hedef?.tur === 'saat' && surukleme.hedef.gun === gun
                ? surukleme.hedef
                : null;

            return (
              <div
                key={gun}
                className={`tk-col${bugunMu ? ' tk-today' : ''}${hayalet ? ' tk-col--hedef' : ''}`}
                data-gun={gun}
                data-hafta-gun={gun}
                onClick={(e) => bosAlanaDokun(gun, e)}
              >
                {saatliYerlesim.map((yer) => {
                  const blok = yer.oge;
                  const boyutSureDk =
                    surukleme?.mod === 'sure' &&
                    blok.tur === 'gorev' &&
                    surukleme.gorev.id === blok.gorev.id &&
                    surukleme.hedef?.tur === 'saat'
                      ? surukleme.hedef.sureDk
                      : yer.sureDk;

                  const kucukMu = boyutSureDk < 45;
                  const kisaMi = !kucukMu && (boyutSureDk < 75 || sikiGorunum);
                  const uzunMu = boyutSureDk >= 120 && !sikiGorunum;

                  const konumStili: CSSProperties = {
                    top: `calc(${yer.baslangicDk / 14.4}% + 2px)`,
                    height: `calc(${boyutSureDk / 14.4}% - 4px)`,
                    left: `calc(${(yer.sutun / yer.sutunSayisi) * 100}% + 3px)`,
                    width: `calc(${100 / yer.sutunSayisi}% - 6px)`,
                  };

                  if (blok.tur === 'etkinlik') {
                    const etk = blok.etkinlik;
                    const ton = projeTonu(etk.proje, projeler);
                    const pAd = projeAdi(etk.proje, projeler);
                    const saatMetni = `${dakikaSaat(yer.baslangicDk)} – ${dakikaSaat(yer.bitisDk)}`;
                    return (
                      <div
                        key={blok.id}
                        role="button"
                        tabIndex={0}
                        className={[
                          'tk-block',
                          'tk-block--etkinlik',
                          kucukMu ? 'tk-tiny' : '',
                          kisaMi ? 'tk-short' : '',
                          etk.oneri ? 'takvim-oneri' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        style={{ ...tonStili(ton), ...konumStili }}
                        data-blok-tur="etkinlik"
                        data-etkinlik-id={etk.id}
                        title={`${etk.baslik}${pAd ? ` · ${pAd}` : ''} · ${saatMetni}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (tiklamaYutulsunMu()) return;
                          eylemler.ogeAc({
                            tur: 'etkinlik',
                            id: etk.id,
                            tekrarGunu: etk.tekrar_gunu,
                          });
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            eylemler.ogeAc({
                              tur: 'etkinlik',
                              id: etk.id,
                              tekrarGunu: etk.tekrar_gunu,
                            });
                          }
                        }}
                      >
                        {kucukMu ? (
                          <span className="tk-block__tek">{etk.baslik}</span>
                        ) : (
                          <>
                            <small>
                              <TakvimIkonu ad="calendar" boyut={13} />
                              <span>
                                {dakikaSaat(yer.baslangicDk)}
                                <span className="tk-finish"> –{dakikaSaat(yer.bitisDk)}</span>
                              </span>
                            </small>
                            <strong>{etk.baslik}</strong>
                            {pAd && uzunMu ? <span className="tk-block__proje">{pAd}</span> : null}
                          </>
                        )}
                        {etk.oneri ? oneriDugmeleri('etkinlik', etk.id) : null}
                      </div>
                    );
                  }

                  if (blok.tur === 'tasima-onerisi') {
                    const gorev = blok.gorev;
                    return (
                      <div
                        key={blok.id}
                        className="tk-block takvim-tasima-hayalet"
                        style={konumStili}
                        data-tasima-onerisi={gorev.id}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <strong>{gorev.baslik}</strong>
                        <span className="tk-block__tasima-soru">{tasimaMetni(gorev)}</span>
                        {oneriDugmeleri('gorev', gorev.id)}
                      </div>
                    );
                  }

                  // Saatli görev
                  const gorev = blok.gorev;
                  const tamam = gorev.durum === 'tamam';
                  const tasimaVar = Boolean(gorev.oneri_gun || gorev.oneri_saat);
                  const surukleniyor =
                    surukleme?.mod === 'tasi' && surukleme.gorev.id === gorev.id;
                  const ton = projeTonu(gorev.proje, projeler);
                  const pAd = projeAdi(gorev.proje, projeler);
                  const saatMetni = `${dakikaSaat(yer.baslangicDk)} – ${dakikaSaat(yer.baslangicDk + boyutSureDk)}`;

                  return (
                    <div
                      key={blok.id}
                      role="button"
                      tabIndex={0}
                      className={[
                        'tk-block',
                        'tk-block--gorev',
                        tamam ? 'tk-done' : '',
                        kucukMu ? 'tk-tiny' : '',
                        kisaMi ? 'tk-short' : '',
                        gorev.oneri ? 'takvim-oneri' : '',
                        tasimaVar ? 'takvim-tasima-eski' : '',
                        surukleniyor ? 'tk-fade' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      style={{ ...tonStili(ton), ...konumStili }}
                      data-blok-tur="gorev"
                      data-gorev-id={gorev.id}
                      data-takvim-surukle={!tamam ? 'gorev' : undefined}
                      title={`${gorev.baslik}${pAd ? ` · ${pAd}` : ''} · ${saatMetni}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (tiklamaYutulsunMu()) return;
                        eylemler.ogeAc({ tur: 'gorev', id: gorev.id });
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          eylemler.ogeAc({ tur: 'gorev', id: gorev.id });
                        }
                      }}
                    >
                      {kucukMu ? (
                        <span className="tk-block__tek">{gorev.baslik}</span>
                      ) : (
                        <>
                          <small>
                            <TakvimIkonu ad={tamam ? 'circle-check' : 'square'} boyut={13} />
                            <span>
                              {dakikaSaat(yer.baslangicDk)}
                              <span className="tk-finish">
                                {' '}–{dakikaSaat(yer.baslangicDk + boyutSureDk)}
                              </span>
                            </span>
                          </small>
                          <strong>{gorev.baslik}</strong>
                          {pAd && uzunMu ? <span className="tk-block__proje">{pAd}</span> : null}
                        </>
                      )}
                      {gorev.oneri ? oneriDugmeleri('gorev', gorev.id) : null}
                      {!tamam && !kucukMu ? (
                        <span
                          className="tk-resize"
                          data-tutamac="sure"
                          aria-label={`${gorev.baslik} süresini değiştir`}
                          title="Süreyi değiştirmek için sürükle"
                          onClick={(e) => e.stopPropagation()}
                        />
                      ) : null}
                    </div>
                  );
                })}

                {/* Şimdiki saat çizgisi */}
                {bugunMu ? (
                  <div
                    className="tk-now"
                    data-simdiki-saat="true"
                    style={{ top: `${simdiDk / 14.4}%` }}
                  >
                    <span>{dakikaSaat(simdiDk)}</span>
                  </div>
                ) : null}

                {/* Sürükleme hayaleti */}
                {hayalet ? (
                  <div
                    className={`tk-ghost${hayalet.cakisma ? ' tk-ghost--kotu' : ''}`}
                    data-surukle-hayalet="true"
                    data-cakisma={hayalet.cakisma ? 'true' : 'false'}
                    style={{
                      top: `${hayalet.saatDk / 14.4}%`,
                      height: `${hayalet.sureDk / 14.4}%`,
                    }}
                  >
                    {surukleme?.gorev.baslik}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {/* Alttaki haftalık özet */}
      <div className="tk-stats" data-hafta-ozet="true">
        <span className="tk-stats__oge">
          <TakvimIkonu ad="clock" boyut={17} /> Planlı <b>{sureMetni(ozet.planlananDk)}</b>
        </span>
        <span className="tk-stats__oge">
          <TakvimIkonu ad="circle-check" boyut={17} /> Görev{' '}
          <b>
            {ozet.bitenGorev} / {ozet.toplamGorev}
          </b>
        </span>
        <span className="tk-stats__oge">
          <TakvimIkonu ad="timer" boyut={17} /> Tamamlanan <b>{sureMetni(ozet.calisilanDk)}</b>
        </span>
        <span className="tk-stats__oge">
          <TakvimIkonu ad="layers" boyut={17} /> Boş gün <b>{ozet.bosGun}</b>
        </span>
      </div>

      {/* Hedef dışı bırakma vb. kısa bildirim */}
      {yerelBildirim ? (
        <div className="tk-katman tk-hafta-bildirim" role="status" aria-live="polite">
          {yerelBildirim}
        </div>
      ) : null}

      {/* Sürükleme etiketi (parmağın 78 px üstünde, body'ye portal) */}
      {surukleme && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="tk-katman tk-draglabel"
              data-surukle-etiket="true"
              style={{
                left: `${Math.max(84, Math.min((window.innerWidth || 1024) - 84, surukleme.x))}px`,
                top: `${Math.max(4, surukleme.y - 78)}px`,
              }}
            >
              {suruklemeEtiketi(surukleme.hedef, veri.bugun)}
            </div>,
            document.body,
          )
        : null}

      {/* Çakışma çözüm penceresi */}
      <CakismaPenceresi
        istek={cakismaIstegi}
        bugunGun={veri.bugun}
        eylemler={eylemler}
        onYineDeYerlestir={yineDeYerlestir}
        onAlternatifYerlestirildi={(id) => {
          gorevProjesiniGoster(id);
          yerlesmeAnimasyonu(id);
        }}
        onKapat={() => setCakismaIstegi(null)}
      />
    </div>
  );
}

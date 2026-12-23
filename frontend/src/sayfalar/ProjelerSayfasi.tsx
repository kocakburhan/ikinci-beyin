import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { ApiHatasi, projeleriGetir, projeyiGuncelle, type Proje } from '../api';
import { Maskot } from '../bilesenler';
import { useCevrimdisi } from '../cevrimdisi/useCevrimdisi';
import { ProjeIkonu } from './projeler/projeIkonlari';
import type { ProjeBildirimi } from './projeler/ProjeMenusu';
import { PROJE_TURLERI, PROJE_TURU_ETIKETLERI } from './projeler/projeYardimcilari';
import { useProjeBildirimi } from './projeler/useProjeBildirimi';
import { YeniProjeDiyalogu } from './projeler/YeniProjeDiyalogu';
import { YeniSohbetDiyalogu } from './projeler/YeniSohbetDiyalogu';
import { GorevEkleDiyalogu, YaklasanIsler, useProjeGorevleri } from './projeler/takvim';
import { gorevTarihCipi } from './projeler/takvim/yardimcilar';
import { bugun as bugunAl } from './takvim/tarih';
import type { ProjeGorevOzeti } from './projeler/liste/ProjeKarti';
import { KaldiginYerSahnesi } from './projeler/liste/KaldiginYerSahnesi';
import { ProjeKarti } from './projeler/liste/ProjeKarti';
import {
  KAYDIRMA_ANAHTARI,
  SEKME_ETIKETLERI,
  SIRALAMA_SECENEKLERI,
  enSonSohbetliProje,
  gorunumuKaydet,
  gorunumuOku,
  onbellegeProjeleriYaz,
  onbellektenProjeleriOku,
  projeleriSuzVeSirala,
  urlDurumunuOku,
  urlParametreleriOlustur,
  type ListeGorunumu,
  type ListeSekmesi,
  type ListeSiralamasi,
  type ListeSuzgeci,
  type TurFiltresi,
} from './projeler/liste/listeYardimcilari';
import './projeler/proje-belirtec.css';
import './projeler/projeler-ortak.css';
import './projeler/liste/liste.css';

function yazmaAlanindaMi(hedef: EventTarget | null): boolean {
  if (!(hedef instanceof HTMLElement)) return false;
  return Boolean(hedef.closest('input, textarea, select, [contenteditable="true"]'));
}

export default function ProjelerSayfasi() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const cevrimdisi = useCevrimdisi();
  const [bildirimKutusu, bildir] = useProjeBildirimi();

  const [projeler, setProjeler] = useState<Proje[]>([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState<string | null>(null);
  const [gorunum, setGorunum] = useState<ListeGorunumu>(gorunumuOku);
  const [sabitlenenId, setSabitlenenId] = useState<string | null>(null);

  const [diyalogAcik, setDiyalogAcik] = useState(false);
  const [yeniSohbetProjeId, setYeniSohbetProjeId] = useState<string | null>(null);
  const [gorevEkleProjeId, setGorevEkleProjeId] = useState<string | null>(null);

  const aramaRef = useRef<HTMLInputElement>(null);
  const kaydirmaYuklendi = useRef(false);

  const durum = useMemo(() => urlDurumunuOku(searchParams), [searchParams]);

  const durumGuncelle = useCallback(
    (parca: Partial<ListeSuzgeci>) => {
      const sonraki: ListeSuzgeci = { ...durum, ...parca };
      setSearchParams(urlParametreleriOlustur(sonraki), { replace: true });
    },
    [durum, setSearchParams],
  );

  const filtreleriTemizle = useCallback(() => {
    setSearchParams(new URLSearchParams(), { replace: true });
  }, [setSearchParams]);

  const yukle = useCallback(async () => {
    setYukleniyor(true);
    setHata(null);
    try {
      const liste = await projeleriGetir();
      setProjeler(liste);
      onbellegeProjeleriYaz(liste);
    } catch (err) {
      if (cevrimdisi || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        const onbellek = onbellektenProjeleriOku();
        if (onbellek) {
          setProjeler(onbellek);
          setHata(null);
          return;
        }
      }
      setHata(err instanceof ApiHatasi ? err.mesaj : 'Projeler yüklenemedi.');
    } finally {
      setYukleniyor(false);
    }
  }, [cevrimdisi]);

  useEffect(() => {
    void yukle();
  }, [yukle]);

  // Detaydan dönüşte kaydırma konumunu geri yükle (uygulama pencere üzerinde kayar).
  useEffect(() => {
    if (yukleniyor || hata || kaydirmaYuklendi.current) return;
    kaydirmaYuklendi.current = true;
    try {
      const ham = window.sessionStorage.getItem(KAYDIRMA_ANAHTARI);
      if (!ham) return;
      window.sessionStorage.removeItem(KAYDIRMA_ANAHTARI);
      const y = Number(ham);
      if (Number.isFinite(y) && y > 0) {
        window.scrollTo(0, y);
      }
    } catch {
      // sessionStorage erişilemezse sessizce geç.
    }
  }, [yukleniyor, hata]);

  const kaydirmayiKaydet = useCallback(() => {
    try {
      window.sessionStorage.setItem(KAYDIRMA_ANAHTARI, String(window.scrollY));
    } catch {
      // sessionStorage erişilemezse sessizce geç.
    }
  }, []);

  // Klavye kısayolları: `/` aramaya odaklar, Escape aramayı temizler.
  useEffect(() => {
    function tusBasildi(olay: KeyboardEvent) {
      if (document.querySelector('dialog[open]')) return;
      if (
        olay.key === '/' &&
        !olay.ctrlKey &&
        !olay.metaKey &&
        !olay.altKey &&
        !yazmaAlanindaMi(olay.target)
      ) {
        olay.preventDefault();
        aramaRef.current?.focus();
      } else if (olay.key === 'Escape' && durum.arama) {
        olay.preventDefault();
        durumGuncelle({ arama: '' });
      }
    }
    window.addEventListener('keydown', tusBasildi);
    return () => window.removeEventListener('keydown', tusBasildi);
  }, [durum.arama, durumGuncelle]);

  const aktifSayisi = useMemo(() => projeler.filter((p) => !p.arsivli).length, [projeler]);
  const sabitSayisi = useMemo(
    () => projeler.filter((p) => !p.arsivli && Boolean(p.sabit)).length,
    [projeler],
  );
  const arsivSayisi = useMemo(() => projeler.filter((p) => p.arsivli).length, [projeler]);

  const sonSohbetli = useMemo(() => enSonSohbetliProje(projeler), [projeler]);

  // Kartlardaki görev işareti: bütün projelerin açık takvim görevleri tek istekle (Takvim bağı).
  const arsivliProjeler = useMemo(
    () => projeler.filter((p) => p.arsivli).map((p) => p.id),
    [projeler],
  );
  const { gorevler: takvimGorevleri } = useProjeGorevleri({ arsivliProjeler });
  const gorevOzetleri = useMemo(() => {
    const bugunGun = bugunAl();
    const harita = new Map<string, ProjeGorevOzeti>();
    for (const gorev of takvimGorevleri) {
      if (!gorev.proje || gorev.durum !== 'acik') continue;
      const onceki = harita.get(gorev.proje);
      // Görevler tarihe göre sıralı gelir; ilk açık görev en yakın olandır.
      harita.set(gorev.proje, onceki
        ? { ...onceki, acik: onceki.acik + 1 }
        : { acik: 1, cip: gorevTarihCipi(gorev, bugunGun) });
    }
    return harita;
  }, [takvimGorevleri]);
  const gorunenProjeler = useMemo(
    () => projeleriSuzVeSirala(projeler, durum),
    [projeler, durum],
  );

  const aramaVar = durum.arama.trim().length > 0;
  const filtreVar = aramaVar || durum.tur !== 'tumu';
  const sahneGoster =
    !yukleniyor &&
    !hata &&
    durum.sekme === 'aktif' &&
    !filtreVar &&
    sonSohbetli !== null;

  function gorunumDegistir(yeni: ListeGorunumu) {
    setGorunum(yeni);
    gorunumuKaydet(yeni);
  }

  const projeGuncellendi = useCallback(
    (guncel: Proje, bildirim?: ProjeBildirimi) => {
      setProjeler((onceki) => {
        const sonraki = onceki.map((p) => (p.id === guncel.id ? { ...p, ...guncel } : p));
        onbellegeProjeleriYaz(sonraki);
        return sonraki;
      });
      if (bildirim) bildir(bildirim);
    },
    [bildir],
  );

  const projeSilindi = useCallback(
    (proje: Proje) => {
      setProjeler((onceki) => {
        const sonraki = onceki.filter((p) => p.id !== proje.id);
        onbellegeProjeleriYaz(sonraki);
        return sonraki;
      });
      bildir({ mesaj: 'Proje silindi' });
    },
    [bildir],
  );

  const sabitlemeyiDegistir = useCallback(
    async (proje: Proje) => {
      if (cevrimdisi || sabitlenenId === proje.id) return;
      const yeniSabit = !proje.sabit;
      setSabitlenenId(proje.id);
      try {
        const guncel = await projeyiGuncelle(proje.id, { sabit: yeniSabit });
        projeGuncellendi(guncel, {
          mesaj: yeniSabit ? 'Sabitlenenlere eklendi' : 'Sabitleme kaldırıldı',
          geriAl: async () => {
            const eski = await projeyiGuncelle(proje.id, { sabit: !yeniSabit });
            projeGuncellendi(eski);
          },
        });
      } catch (err) {
        bildir({
          mesaj: err instanceof ApiHatasi ? err.mesaj : 'Sabitleme güncellenemedi.',
        });
      } finally {
        setSabitlenenId(null);
      }
    },
    [cevrimdisi, sabitlenenId, projeGuncellendi, bildir],
  );

  const projeyiAc = useCallback(
    (projeId: string) => {
      kaydirmayiKaydet();
      navigate(`/projeler/${projeId}`);
    },
    [kaydirmayiKaydet, navigate],
  );

  const sekmeSayilari: Record<ListeSekmesi, number> = {
    aktif: aktifSayisi,
    sabit: sabitSayisi,
    arsiv: arsivSayisi,
  };

  function bosDurumIcerigi() {
    if (filtreVar) {
      return {
        maskot: 'dusunceli' as const,
        baslik: 'Eşleşen proje yok',
        aciklama: 'Projelerin ve onlara bağlı sohbetlerin burada görünür.',
        dugmeMetni: 'Tüm projelere dön',
        onDugme: filtreleriTemizle,
        kapali: false,
      };
    }
    if (durum.sekme === 'sabit') {
      return {
        maskot: 'uyuyor' as const,
        baslik: 'Henüz sabitlenmiş projen yok',
        aciklama: 'Sık kullandığın projenin iğne simgesine dokun.',
        dugmeMetni: 'Tüm projelere dön',
        onDugme: filtreleriTemizle,
        kapali: false,
      };
    }
    if (durum.sekme === 'arsiv') {
      return {
        maskot: 'uyuyor' as const,
        baslik: 'Arşiv boş',
        aciklama: 'Arşivlediğin projeler burada görünür.',
        dugmeMetni: 'Tüm projelere dön',
        onDugme: filtreleriTemizle,
        kapali: false,
      };
    }
    return {
      maskot: 'uyuyor' as const,
      baslik: 'İlk projeni oluştur',
      aciklama: 'Projelerin ve onlara bağlı sohbetlerin burada görünür.',
      dugmeMetni: 'Yeni proje',
      onDugme: () => setDiyalogAcik(true),
      kapali: cevrimdisi,
    };
  }

  return (
    <section className="pj pj-liste" aria-labelledby="projeler-sayfa-baslik">
      <header className="pj-baslik">
        <ProjeIkonu ad="folders" boyut={33} className="pj-baslik__simge" />
        <h1 id="projeler-sayfa-baslik">Projeler</h1>
        <span className="pj-sayi">{aktifSayisi} aktif</span>
        <div className="pj-buyu" />
        <div className="pj-arama">
          <ProjeIkonu ad="search" />
          <input
            ref={aramaRef}
            type="search"
            aria-label="Proje veya sohbet ara"
            placeholder="Proje veya sohbet ara…"
            value={durum.arama}
            onChange={(e) => durumGuncelle({ arama: e.target.value })}
          />
        </div>
        <button
          type="button"
          className="pj-ana-dugme"
          disabled={cevrimdisi}
          onClick={() => setDiyalogAcik(true)}
        >
          <ProjeIkonu ad="plus" />
          <span>Yeni proje</span>
        </button>
      </header>

      {cevrimdisi ? (
        <div role="status" className="pj-cevrimdisi">
          <ProjeIkonu ad="wifi-off" />
          <span>Çevrimdışı görünüyorsun. Kayıtlı projeler gösteriliyor; değişiklik yapılamaz.</span>
        </div>
      ) : null}

      {sahneGoster ? (
        <div className="pj-one-cikan">
          <KaldiginYerSahnesi
            proje={sonSohbetli.proje}
            sohbet={sonSohbetli.sohbet}
            onGezinme={kaydirmayiKaydet}
          />
          <YaklasanIsler projeler={projeler} />
        </div>
      ) : null}

      <nav className="pj-cubuk" aria-label="Proje sekmeleri ve süzgeçler">
        {(['aktif', 'sabit', 'arsiv'] as const).map((sekme) => {
          const secili = durum.sekme === sekme;
          return (
            <button
              key={sekme}
              type="button"
              aria-pressed={secili}
              className={`pj-sekme${secili ? ' pj-sekme--acik' : ''}`}
              onClick={() => durumGuncelle({ sekme })}
            >
              {sekme === 'sabit' ? <ProjeIkonu ad="pin" /> : null}
              {sekme === 'arsiv' ? <ProjeIkonu ad="archive" /> : null}
              <span>{SEKME_ETIKETLERI[sekme]}</span>
              <span className="pj-sayi">{sekmeSayilari[sekme]}</span>
            </button>
          );
        })}

        <div className="pj-buyu" />

        <div className="pj-sirala">
          <select
            aria-label="Proje türü"
            value={durum.tur}
            onChange={(e) => durumGuncelle({ tur: e.target.value as TurFiltresi })}
          >
            <option value="tumu">Tüm türler</option>
            {PROJE_TURLERI.map((tur) => (
              <option key={tur} value={tur}>
                {PROJE_TURU_ETIKETLERI[tur]}
              </option>
            ))}
          </select>
          <ProjeIkonu ad="arrow-down-up" />
          <select
            aria-label="Sıralama"
            value={durum.siralama}
            onChange={(e) => durumGuncelle({ siralama: e.target.value as ListeSiralamasi })}
          >
            {SIRALAMA_SECENEKLERI.map((secenek) => (
              <option key={secenek.deger} value={secenek.deger}>
                {secenek.etiket}
              </option>
            ))}
          </select>
        </div>

        <div className="pj-gorunum" role="group" aria-label="Görünüm biçimi">
          <button
            type="button"
            className={`pj-kare ${gorunum === 'kart' ? 'pj-aktif' : 'pj-soluk'}`}
            aria-label="Kartlar"
            aria-pressed={gorunum === 'kart'}
            title="Kartlar"
            onClick={() => gorunumDegistir('kart')}
          >
            <ProjeIkonu ad="layout-grid" />
          </button>
          <button
            type="button"
            className={`pj-kare ${gorunum === 'liste' ? 'pj-aktif' : 'pj-soluk'}`}
            aria-label="Liste"
            aria-pressed={gorunum === 'liste'}
            title="Liste"
            onClick={() => gorunumDegistir('liste')}
          >
            <ProjeIkonu ad="list" />
          </button>
        </div>
      </nav>

      {!yukleniyor && !hata && filtreVar ? (
        <div className="pj-sonuc-satiri">
          <span>
            {gorunenProjeler.length} proje · {SEKME_ETIKETLERI[durum.sekme]}
          </span>
          <button type="button" className="pj-vurgu-dugme" onClick={filtreleriTemizle}>
            Temizle
          </button>
        </div>
      ) : null}

      {yukleniyor ? (
        <div
          role="status"
          aria-label="Projeler yükleniyor"
          className="pj-izgara"
        >
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="pj-kutu pj-iskelet" aria-hidden="true">
              <div className="pj-iskelet__satir pj-iskelet__satir--klasor" />
              <div className="pj-iskelet__satir pj-iskelet__satir--baslik" />
              <div className="pj-iskelet__satir pj-iskelet__satir--orta" />
              <div className="pj-iskelet__satir pj-iskelet__satir--alt" />
            </div>
          ))}
        </div>
      ) : hata ? (
        <div className="pj-kutu pj-bos">
          <Maskot hal="sasirmis" boyut={92} dekoratif />
          <h2>Projeler yüklenemedi</h2>
          <p role="alert" className="pj-bos__hata">
            {hata}
          </p>
          <button type="button" className="pj-dugme" onClick={() => void yukle()}>
            Tekrar dene
          </button>
        </div>
      ) : gorunenProjeler.length === 0 ? (
        (() => {
          const bos = bosDurumIcerigi();
          return (
            <div className="pj-kutu pj-bos">
              <Maskot hal={bos.maskot} boyut={92} dekoratif />
              <h2>{bos.baslik}</h2>
              <p>{bos.aciklama}</p>
              <button
                type="button"
                className="pj-dugme"
                disabled={bos.kapali}
                onClick={bos.onDugme}
              >
                {bos.dugmeMetni}
              </button>
            </div>
          );
        })()
      ) : (
        <section
          aria-label="Proje listesi"
          className={`pj-izgara${gorunum === 'liste' ? ' pj-izgara--liste' : ''}`}
        >
          {gorunenProjeler.map((proje, sira) => (
            <ProjeKarti
              key={proje.id}
              proje={proje}
              sira={sira}
              arama={durum.arama}
              cevrimdisi={cevrimdisi}
              sabitleniyor={sabitlenenId === proje.id}
              gorevOzeti={gorevOzetleri.get(proje.id)}
              onAc={projeyiAc}
              onGezinme={kaydirmayiKaydet}
              onSabitle={(p) => void sabitlemeyiDegistir(p)}
              onGuncellendi={projeGuncellendi}
              onSilindi={projeSilindi}
              onYeniSohbet={(projeId) => setYeniSohbetProjeId(projeId)}
              onGorevEkle={(projeId) => setGorevEkleProjeId(projeId)}
            />
          ))}
        </section>
      )}

      <YeniProjeDiyalogu
        acik={diyalogAcik}
        onKapat={() => setDiyalogAcik(false)}
        onOlusturuldu={(yeni) => {
          setProjeler((onceki) => {
            const sonraki = [yeni, ...onceki];
            onbellegeProjeleriYaz(sonraki);
            return sonraki;
          });
          setDiyalogAcik(false);
          navigate(`/projeler/${yeni.id}`);
        }}
      />

      {yeniSohbetProjeId ? (
        <YeniSohbetDiyalogu
          projeId={yeniSohbetProjeId}
          onKapat={() => setYeniSohbetProjeId(null)}
        />
      ) : null}

      {gorevEkleProjeId ? (
        <GorevEkleDiyalogu
          projeId={gorevEkleProjeId}
          projeler={projeler}
          onKapat={() => setGorevEkleProjeId(null)}
        />
      ) : null}

      {bildirimKutusu}
    </section>
  );
}

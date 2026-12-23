import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import {
  ApiHatasi,
  projeleriGetir,
  projeyiGetir,
  projeyiGuncelle,
  sohbetleriGetir,
  type Proje,
  type Sohbet,
} from '../api';
import { Maskot } from '../bilesenler';
import { BAGLANTI_GEREKLI, useCevrimdisi } from '../cevrimdisi/useCevrimdisi';
import { goreliZaman } from './genel/genelYardimcilari';
import { ProjeAnlatilari } from './proje/ProjeAnlatilari';
import { ProjeDosyalari } from './proje/ProjeDosyalari';
import { ProjeHafizasi } from './proje/ProjeHafizasi';
import { ProjeHaritalari } from './proje/ProjeHaritalari';
import { ProjeIlkAdimlar } from './proje/ProjeIlkAdimlar';
import { ProjeIkonu } from './projeler/projeIkonlari';
import { sohbetAdresi } from './projeler/liste/listeYardimcilari';
import { ProjeMenusu } from './projeler/ProjeMenusu';
import {
  aramaAnahtari,
  PROJE_OZEL_ARACI,
  PROJE_TURU_ETIKETLERI,
  PROJE_TURU_SIMGESI,
} from './projeler/projeYardimcilari';
import { GorevEkleDiyalogu, ProjeGorevleri } from './projeler/takvim';
import { useProjeBildirimi } from './projeler/useProjeBildirimi';
import { YeniSohbetDiyalogu } from './projeler/YeniSohbetDiyalogu';
import './projeler/proje-belirtec.css';
import './projeler/projeler-ortak.css';
import './proje/detay.css';

export default function ProjeDetaySayfasi() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const cevrimdisi = useCevrimdisi();
  const [bildirimKutusu, bildir] = useProjeBildirimi();

  const [proje, setProje] = useState<Proje | null>(null);
  const [sohbetler, setSohbetler] = useState<Sohbet[]>([]);
  const [dosyaSayisi, setDosyaSayisi] = useState<number | null>(null);
  const [haritaSayisi, setHaritaSayisi] = useState<number | null>(null);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState<string | null>(null);

  const [sabitYukleniyor, setSabitYukleniyor] = useState(false);
  const [arsivYukleniyor, setArsivYukleniyor] = useState(false);
  const [yeniSohbetAcik, setYeniSohbetAcik] = useState(false);
  const [gorevEkleAcik, setGorevEkleAcik] = useState(false);
  const [tumProjeler, setTumProjeler] = useState<Proje[] | null>(null);
  const [sohbetArama, setSohbetArama] = useState('');
  const [tumSohbetlerAcik, setTumSohbetlerAcik] = useState(false);

  const dosyalarRef = useRef<HTMLDivElement>(null);
  const haritalarRef = useRef<HTMLDivElement>(null);
  const atlasRef = useRef<HTMLDivElement>(null);

  const yukle = useCallback(async () => {
    if (!id) return;
    setYukleniyor(true);
    setHata(null);
    setDosyaSayisi(null);
    setHaritaSayisi(null);
    setSohbetArama('');
    setTumSohbetlerAcik(false);
    try {
      const [projeVeri, sohbetVeri] = await Promise.all([
        projeyiGetir(id),
        sohbetleriGetir(id),
      ]);
      setProje(projeVeri);
      setSohbetler(sohbetVeri);
    } catch (err) {
      setHata(err instanceof ApiHatasi ? err.mesaj : 'Proje bilgileri alınamadı.');
    } finally {
      setYukleniyor(false);
    }
  }, [id]);

  useEffect(() => {
    void yukle();
  }, [yukle]);

  useEffect(() => {
    if (!gorevEkleAcik || tumProjeler !== null || !proje) return;
    let aktif = true;
    void projeleriGetir()
      .then((liste) => {
        if (aktif) setTumProjeler(liste.filter((p) => !p.arsivli));
      })
      .catch(() => {
        if (aktif) setTumProjeler(proje.arsivli ? [] : [proje]);
      });
    return () => {
      aktif = false;
    };
  }, [gorevEkleAcik, tumProjeler, proje]);

  const siraliSohbetler = useMemo(
    () => [...sohbetler].sort((a, b) => b.son_etkinlik - a.son_etkinlik || b.id - a.id),
    [sohbetler],
  );

  function projelereDon() {
    if (location.key !== 'default') {
      navigate(-1);
    } else {
      navigate('/projeler');
    }
  }

  async function sabitDurumunuDegistir() {
    if (!proje || sabitYukleniyor || cevrimdisi) return;
    const onceki = Boolean(proje.sabit);
    const yeni = !onceki;
    setSabitYukleniyor(true);
    try {
      const guncel = await projeyiGuncelle(proje.id, { sabit: yeni });
      setProje(guncel);
      bildir({
        mesaj: yeni ? 'Sabitlenenlere eklendi' : 'Sabitleme kaldırıldı',
        geriAl: async () => {
          setProje(await projeyiGuncelle(proje.id, { sabit: onceki }));
        },
      });
    } catch (err) {
      bildir({
        mesaj: err instanceof ApiHatasi ? err.mesaj : 'Sabitleme güncellenemedi.',
      });
    } finally {
      setSabitYukleniyor(false);
    }
  }

  async function arsivdenCikar() {
    if (!proje || arsivYukleniyor || cevrimdisi) return;
    setArsivYukleniyor(true);
    try {
      const guncel = await projeyiGuncelle(proje.id, { arsivli: false });
      setProje(guncel);
      bildir({
        mesaj: 'Arşivden çıkarıldı',
        geriAl: async () => {
          setProje(await projeyiGuncelle(proje.id, { arsivli: true }));
        },
      });
    } catch (err) {
      bildir({
        mesaj: err instanceof ApiHatasi ? err.mesaj : 'Arşiv durumu güncellenemedi.',
      });
    } finally {
      setArsivYukleniyor(false);
    }
  }

  if (yukleniyor) {
    return (
      <section className="pj pj-detay">
        <p role="status" className="pj-detay__soluk">
          Proje yükleniyor…
        </p>
      </section>
    );
  }

  if (hata || !proje) {
    return (
      <section className="pj pj-detay">
        <header className="pj-detay__ust">
          <Link to="/projeler" className="pj-detay__dugme">
            <ProjeIkonu ad="arrow-left" />
            <span>Projeler</span>
          </Link>
        </header>
        <div className="pj-bolum pj-detay__durum">
          <Maskot hal="sasirmis" boyut={112} dekoratif />
          <p role="alert" className="pj-detay__hata-metin">
            {hata ?? 'Proje bulunamadı.'}
          </p>
        </div>
      </section>
    );
  }

  const ozelArac = PROJE_OZEL_ARACI[proje.tur];
  const turSimge = PROJE_TURU_SIMGESI[proje.tur];
  const etkinDosyaSayisi = dosyaSayisi ?? proje.dosya_sayisi ?? null;
  const ilkAdimlarGorunur = !proje.arsivli && sohbetler.length === 0 && etkinDosyaSayisi === 0;
  const arananSohbetAnahtari = aramaAnahtari(sohbetArama);
  const suzulenSohbetler = arananSohbetAnahtari
    ? siraliSohbetler.filter((sohbet) => aramaAnahtari(sohbet.ad).includes(arananSohbetAnahtari))
    : siraliSohbetler;
  const gorunenSohbetler =
    arananSohbetAnahtari || tumSohbetlerAcik ? suzulenSohbetler : suzulenSohbetler.slice(0, 8);
  const sohbetSiniriVar =
    !arananSohbetAnahtari && !tumSohbetlerAcik && suzulenSohbetler.length > 8;
  const enSonSohbetId = siraliSohbetler[0]?.id;
  const ozetParcalari = [`${sohbetler.length} sohbet`];
  if (etkinDosyaSayisi !== null) ozetParcalari.push(`${etkinDosyaSayisi} dosya`);
  if (haritaSayisi !== null) ozetParcalari.push(`${haritaSayisi} zihin haritası`);

  return (
    <section className="pj pj-detay" aria-labelledby="proje-baslik">
      <header className="pj-detay__ust">
        <button type="button" className="pj-detay__dugme" onClick={projelereDon}>
          <ProjeIkonu ad="arrow-left" />
          <span>Projeler</span>
        </button>
        <div className="pj-detay__bosluk" />
        <button
          type="button"
          className={`pj-kare pj-detay__ust-dugme${proje.sabit ? ' pj-detay__sabit' : ''}`}
          aria-label={proje.sabit ? 'Sabitlemeyi kaldır' : 'Sabitle'}
          aria-pressed={Boolean(proje.sabit)}
          title={cevrimdisi ? BAGLANTI_GEREKLI : proje.sabit ? 'Sabitlemeyi kaldır' : 'Sabitle'}
          disabled={cevrimdisi || sabitYukleniyor}
          onClick={() => void sabitDurumunuDegistir()}
        >
          <ProjeIkonu ad="pin" />
        </button>
        <ProjeMenusu
          key={proje.id}
          proje={proje}
          dugmeSinifi="pj-detay__ust-dugme"
          onGuncellendi={(guncel, bildirim) => {
            setProje(guncel);
            if (bildirim) bildir(bildirim);
          }}
          onSilindi={() => navigate('/projeler', { replace: true })}
          onYeniSohbet={() => setYeniSohbetAcik(true)}
          onGorevEkle={() => setGorevEkleAcik(true)}
          mesgul={sabitYukleniyor || arsivYukleniyor}
        />
      </header>

      <div className="pj-sahne">
        <div className="pj-sahne__ust">
          <ProjeIkonu ad={turSimge} boyut={16} />
          <span>
            {PROJE_TURU_ETIKETLERI[proje.tur].toLocaleUpperCase('tr-TR')}
            {proje.arsivli ? ' · ARŞİV' : ''}
          </span>
        </div>
        <h1 id="proje-baslik" className="pj-sahne__baslik">
          {proje.ad}
        </h1>
        <div className="pj-sahne__alt">
          <span>{ozetParcalari.join(' · ')}</span>
        </div>
        <div className="pj-sahne__eylemler">
          {proje.arsivli ? (
            <button
              type="button"
              className="pj-sahne__eylem pj-sahne__eylem--ana"
              disabled={cevrimdisi || arsivYukleniyor}
              title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
              onClick={() => void arsivdenCikar()}
            >
              <ProjeIkonu ad="archive-restore" />
              <span>Arşivden çıkar</span>
            </button>
          ) : (
            <button
              type="button"
              className="pj-sahne__eylem pj-sahne__eylem--ana"
              disabled={cevrimdisi}
              title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
              onClick={() => setYeniSohbetAcik(true)}
            >
              <ProjeIkonu ad="plus" />
              <span>Yeni sohbet</span>
            </button>
          )}

          {ozelArac ? (
            <Link
              to={`/projeler/${encodeURIComponent(proje.id)}/${ozelArac.yol}`}
              className="pj-sahne__eylem"
            >
              <ProjeIkonu ad={turSimge} />
              <span>{ozelArac.ad}</span>
            </Link>
          ) : null}

          {!proje.arsivli ? (
            <button
              type="button"
              className="pj-sahne__eylem"
              disabled={cevrimdisi}
              title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
              onClick={() => setGorevEkleAcik(true)}
            >
              <ProjeIkonu ad="list-plus" />
              <span>Görev ekle</span>
            </button>
          ) : null}
        </div>
      </div>

      {ilkAdimlarGorunur ? (
        <ProjeIlkAdimlar
          cevrimdisi={cevrimdisi}
          onYeniSohbet={() => setYeniSohbetAcik(true)}
          onNotEkle={() => dosyalarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          onGorevEkle={() => setGorevEkleAcik(true)}
        />
      ) : null}

      <div className="pj-detay__izgara">
        <div className="pj-detay__yigin">
          <section className="pj-bolum" aria-labelledby="sohbetler-baslik">
            <div className="pj-bolum__bas">
              <h2 id="sohbetler-baslik" className="pj-bolum__baslik">
                Sohbetler · {sohbetler.length}
              </h2>
              {!proje.arsivli ? (
                <button
                  type="button"
                  className="pj-kare pj-detay__ust-dugme"
                  aria-label="Yeni sohbet ekle"
                  title={cevrimdisi ? BAGLANTI_GEREKLI : 'Yeni sohbet'}
                  disabled={cevrimdisi}
                  onClick={() => setYeniSohbetAcik(true)}
                >
                  <ProjeIkonu ad="plus" />
                </button>
              ) : null}
            </div>

            {sohbetler.length > 6 ? (
              <div className="pj-detay__sohbet-arama">
                <ProjeIkonu ad="search" boyut={15} className="pj-detay__sohbet-arama-simge" />
                <input
                  type="search"
                  value={sohbetArama}
                  onChange={(e) => setSohbetArama(e.target.value)}
                  placeholder="Sohbetlerde ara"
                  aria-label="Sohbetlerde ara"
                  className="pj-detay__sohbet-arama-girdi"
                />
                {sohbetArama ? (
                  <button
                    type="button"
                    className="pj-kare pj-detay__sohbet-arama-temizle"
                    aria-label="Aramayı temizle"
                    onClick={() => setSohbetArama('')}
                  >
                    <ProjeIkonu ad="x" boyut={15} />
                  </button>
                ) : null}
              </div>
            ) : null}

            {siraliSohbetler.length === 0 ? (
              ilkAdimlarGorunur ? (
                <p className="pj-detay__soluk">Henüz sohbet yok.</p>
              ) : (
                <button
                  type="button"
                  className="pj-detay__ilk-sohbet"
                  disabled={cevrimdisi || proje.arsivli}
                  title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
                  onClick={() => setYeniSohbetAcik(true)}
                >
                  İlk sohbeti başlat
                </button>
              )
            ) : suzulenSohbetler.length === 0 ? (
              <p className="pj-detay__soluk">Eşleşen sohbet yok</p>
            ) : (
              <>
                <div className="pj-bolum__liste">
                  {gorunenSohbetler.map((sohbet) => (
                    <Link key={sohbet.id} to={sohbetAdresi(proje.id, sohbet)} className="pj-oge">
                      <ProjeIkonu ad="message-circle" className="pj-oge__simge" />
                      <span className="pj-oge__govde">
                        <span className="pj-oge__ad">{sohbet.ad}</span>
                        {sohbet.id === enSonSohbetId ? (
                          <small className="pj-oge__alt">Son sohbet</small>
                        ) : null}
                      </span>
                      <span className="pj-oge__zaman">{goreliZaman(sohbet.son_etkinlik)}</span>
                      <ProjeIkonu ad="chevron-right" className="pj-oge__ok" />
                    </Link>
                  ))}
                </div>
                {sohbetSiniriVar ? (
                  <button
                    type="button"
                    className="pj-bolum__dugme pj-detay__tumunu-goster"
                    onClick={() => setTumSohbetlerAcik(true)}
                  >
                    Tümünü göster ({suzulenSohbetler.length})
                  </button>
                ) : null}
              </>
            )}
          </section>

          <div ref={dosyalarRef}>
            <ProjeDosyalari key={proje.id} id={proje.id} onDosyaSayisi={setDosyaSayisi} />
          </div>

          <div ref={haritalarRef}>
            <ProjeHaritalari
              key={`harita-${proje.id}`}
              projeId={proje.id}
              arsivli={proje.arsivli}
              onHaritaSayisi={setHaritaSayisi}
            />
          </div>

          <div ref={atlasRef}>
            <ProjeAnlatilari key={`atlas-${proje.id}`} projeId={proje.id} />
          </div>
        </div>

        <div className="pj-detay__yigin">
          <ProjeGorevleri proje={proje} className="pj-bolum" />

          <section className="pj-bolum" aria-labelledby="araclar-baslik">
            <div className="pj-bolum__bas">
              <h2 id="araclar-baslik" className="pj-bolum__baslik">
                Çalışma araçları
              </h2>
            </div>
            <div className="pj-bolum__liste">
              {ozelArac ? (
                <Link
                  to={`/projeler/${encodeURIComponent(proje.id)}/${ozelArac.yol}`}
                  className="pj-oge"
                >
                  <ProjeIkonu ad={turSimge} className="pj-oge__simge" />
                  <span className="pj-oge__govde">
                    <span className="pj-oge__ad">{ozelArac.ad}</span>
                  </span>
                  <ProjeIkonu ad="chevron-right" className="pj-oge__ok" />
                </Link>
              ) : null}

              {proje.tur === 'ders' ? (
                <Link
                  to={`/projeler/${encodeURIComponent(proje.id)}/haftalar`}
                  className="pj-oge"
                >
                  <ProjeIkonu ad="calendar-days" className="pj-oge__simge" />
                  <span className="pj-oge__govde">
                    <span className="pj-oge__ad">Haftalar</span>
                    <small className="pj-oge__alt">
                      Her hafta için konu, kaynak ve kartlar
                    </small>
                  </span>
                  <ProjeIkonu ad="chevron-right" className="pj-oge__ok" />
                </Link>
              ) : null}

              <button
                type="button"
                className="pj-oge"
                onClick={() => haritalarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              >
                <ProjeIkonu ad="network" className="pj-oge__simge" />
                <span className="pj-oge__govde">
                  <span className="pj-oge__ad">Zihin haritaları</span>
                  {haritaSayisi !== null ? (
                    <small className="pj-oge__alt">{haritaSayisi} harita</small>
                  ) : null}
                </span>
                <ProjeIkonu ad="chevron-right" className="pj-oge__ok" />
              </button>

              <button
                type="button"
                className="pj-oge"
                onClick={() => atlasRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              >
                <ProjeIkonu ad="globe-2" className="pj-oge__simge" />
                <span className="pj-oge__govde">
                  <span className="pj-oge__ad">Atlas</span>
                  <small className="pj-oge__alt">Projeye bağlı anlatılar</small>
                </span>
                <ProjeIkonu ad="chevron-right" className="pj-oge__ok" />
              </button>
            </div>
          </section>

          <ProjeHafizasi
            key={`hafiza-${proje.id}`}
            proje={proje}
            onBildir={(mesaj) => bildir({ mesaj })}
          />
        </div>
      </div>

      {yeniSohbetAcik ? (
        <YeniSohbetDiyalogu
          projeId={proje.id}
          onKapat={() => setYeniSohbetAcik(false)}
        />
      ) : null}

      {gorevEkleAcik ? (
        <GorevEkleDiyalogu
          projeId={proje.id}
          projeler={tumProjeler ?? (proje.arsivli ? [] : [proje])}
          onKapat={() => setGorevEkleAcik(false)}
        />
      ) : null}

      {bildirimKutusu}
    </section>
  );
}

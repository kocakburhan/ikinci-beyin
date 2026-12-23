import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { mesajlariGetir, sohbetleriGetir } from '../api/projeler';
import type { Sohbet } from '../api/tipler';
import { useGeciciMaskot } from '../bilesenler';
import { AtifStiliDialogu } from './yazim/AtifStiliDialogu';
import { BolumEditoru } from './yazim/BolumEditoru';
import { BelgePaneli } from './yazim/BelgePaneli';
import { KaynakcaPaneli } from './yazim/KaynakcaPaneli';
import { SurumPaneli } from './yazim/SurumPaneli';
import { Metin } from './yazim/Metin';
import { bolumYolu, denetimiGetir, hataMetni, yazimIstek, type Bolum, type Denetim, type YazimProjesi } from './yazim/api';
import './yazim/yazim.css';

const ASAMALAR = ['Keşif', 'Soru ve kapsam', 'Literatür', 'Argüman', 'Yapı', 'Yazım', 'Revizyon', 'Eleştiri', 'Son kontrol'];
const SEKMELER = ['Yazım', 'Proje planı', 'Kaynakça', 'Sürümler', 'Çıktı al'] as const;
type Sekme = typeof SEKMELER[number];
const n = new Intl.NumberFormat('tr-TR');
const PLAN_ALANLARI = ['Ana fikir', 'Kanıt', 'Bağlantı'] as const;
type ParagrafPlani = Record<typeof PLAN_ALANLARI[number], string>;

function paragrafPlaniniOku(metin: string): ParagrafPlani | null {
  const satirlar = metin.split('\n').map((satir) => satir.trim().replace(/^[-*]\s+/, '').replace(/\*\*/g, ''));
  const alanlar = PLAN_ALANLARI.map((alan) => (
    satirlar.find((satir) => satir.toLocaleLowerCase('tr').startsWith(alan.toLocaleLowerCase('tr') + ':'))
      ?.slice(alan.length + 1).trim()
  ));
  const [fikir, kanit, baglanti] = alanlar;
  return fikir && kanit && baglanti ? { 'Ana fikir': fikir, Kanıt: kanit, Bağlantı: baglanti } : null;
}

export default function YazimSayfasi() {
  const { id } = useParams();
  return id ? <YazimMasasi key={id} id={id} /> : null;
}

function YazimMasasi({ id }: { id: string }) {
  const [proje, setProje] = useState<YazimProjesi>();
  const [stilSorusu, setStilSorusu] = useState(false);
  const [sohbetler, setSohbetler] = useState<Sohbet[]>([]);
  const [paragrafPlani, setParagrafPlani] = useState<ParagrafPlani | null>(null);
  const [secili, setSecili] = useState('');
  const [sekme, setSekme] = useState<Sekme>('Yazım');
  const [taslak, setTaslak] = useState('');
  const [hata, setHata] = useState('');
  const [kayitHata, setKayitHata] = useState('');
  const [mesaj, setMesaj] = useState('');
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [denetim, setDenetim] = useState<(Denetim & { bolumId: string }) | null>(null);
  const [kayitHali, kaydiKutla] = useGeciciMaskot('standart');
  const [yenileme, setYenileme] = useState(0);
  const asamaCubugu = useRef<HTMLOListElement>(null);
  const bolum = proje?.bolumler.find((b) => b.id === secili);
  const kirli = bolum !== undefined && bolum.metin !== taslak;
  const projeYolu = `/projeler/${encodeURIComponent(id)}`;
  const sohbetId = sohbetler[0]?.id;
  const sohbetYolu = sohbetId ? `/sohbet/${sohbetId}` : projeYolu;

  useEffect(() => {
    const iptal = new AbortController();
    void yazimIstek<YazimProjesi>(id, '', { signal: iptal.signal }).then((veri) => {
      setProje(veri);
      if (!veri.atif_stili) setStilSorusu(true);
      setSecili(veri.bolumler[0]?.id ?? '');
      setTaslak(veri.bolumler[0]?.metin ?? '');
      setKayitHata('');
      setHata('');
    }).catch((hata) => {
      if (!iptal.signal.aborted) setHata(hataMetni(hata));
    });
    void sohbetleriGetir(id).then((veri) => {
      if (!iptal.signal.aborted) setSohbetler(veri);
    }).catch(() => { if (!iptal.signal.aborted) setSohbetler([]); });
    return () => iptal.abort();
  }, [id, yenileme]);

  useEffect(() => {
    if (!sohbetId) return;
    let guncel = true;
    void mesajlariGetir(sohbetId, { limit: 1 }).then(({ mesajlar }) => {
      const mesaj = mesajlar[0];
      if (guncel) setParagrafPlani(mesaj?.rol === 'asistan' ? paragrafPlaniniOku(mesaj.icerik) : null);
    }).catch(() => { if (guncel) setParagrafPlani(null); });
    return () => { guncel = false; };
  }, [sohbetId, yenileme]);

  useEffect(() => {
    if (!kirli) return;
    const uyar = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener('beforeunload', uyar);
    return () => window.removeEventListener('beforeunload', uyar);
  }, [kirli]);

  useEffect(() => {
    const cubuk = asamaCubugu.current;
    const asama = cubuk?.querySelector<HTMLElement>('[aria-current="step"]');
    if (cubuk && asama && cubuk.scrollWidth > cubuk.clientWidth) {
      const baslangic = asama.getBoundingClientRect().left - cubuk.getBoundingClientRect().left;
      cubuk.scrollLeft += baslangic - (cubuk.clientWidth - asama.offsetWidth) / 2;
    }
  }, [proje?.asama]);

  function guncelBolum(guncel: Bolum, bildirim = 'Bölüm kaydedildi.') {
    setProje((onceki) => onceki && {
      ...onceki,
      kelime: onceki.kelime + guncel.kelime - (onceki.bolumler.find((b) => b.id === guncel.id)?.kelime ?? 0),
      bolumler: onceki.bolumler.map((b) => b.id === guncel.id ? guncel : b),
    });
    setTaslak(guncel.metin);
    setMesaj(bildirim);
    setDenetim(null);
    void denetimiGetir(id, guncel.id)
      .then((veri) => {
        if (veri) setDenetim({ ...veri, bolumId: guncel.id });
      })
      .catch(() => setDenetim(null));
  }

  async function kaydet() {
    if (!bolum || !kirli || kaydediliyor) return;
    setKaydediliyor(true);
    setKayitHata('');
    setMesaj('');
    try {
      guncelBolum(await yazimIstek<Bolum>(id, bolumYolu(bolum.id), {
        yontem: 'PUT', govde: { metin: taslak, surum: bolum.surum },
      }));
      kaydiKutla('mutlu');
    } catch (hata) {
      setKayitHata(hataMetni(hata));
    } finally {
      setKaydediliyor(false);
    }
  }

  function degisikligiBirak() {
    return !kirli || window.confirm('Bu bölümde kaydedilmemiş düzenlemeler var. Devam edilsin mi?');
  }

  if (!proje) return (
    <main className="yazim-bekleme">
      <Link to={projeYolu}>← Projeye dön</Link>
      {hata ? <p role="alert">{hata}</p> : <p role="status">Yazım masası açılıyor…</p>}
    </main>
  );

  return (
    <div className="yazim-masasi" onClickCapture={(e) => {
      if (e.target instanceof Element && e.target.closest('a[href]:not([href^="#"])') && !degisikligiBirak()) {
        e.preventDefault();
        e.stopPropagation();
      }
    }}>
      {stilSorusu && <AtifStiliDialogu id={id} mevcut={proje.atif_stili}
        kapat={() => setStilSorusu(false)} kaydedildi={(stil) => {
          setProje((onceki) => onceki && { ...onceki, atif_stili: stil });
          setStilSorusu(false);
        }} />}
      <aside className="yazim-sol" aria-label="Proje aşamaları ve karar defteri">
        <Link className="yazim-geri" to={projeYolu}>← {proje.ad}</Link>
        <ol ref={asamaCubugu} className="yazim-asamalar" aria-label="Aşamalar">
          {ASAMALAR.map((asama, i) => (
            <li key={asama} aria-current={proje.asama === i ? 'step' : undefined} data-tamam={i < proje.asama}>
              {i < proje.asama ? '✓ ' : i === proje.asama ? `${i} · ` : ''}{asama}
            </li>
          ))}
        </ol>
        <section className="yazim-kararlar">
          <h2>Karar defteri · {proje.kararlar.kayitlar.length}</h2>
          {proje.kararlar.kayitlar.slice(-2).reverse().map((karar, i) => (
            <p key={i}>{karar.baslik}</p>
          ))}
          {proje.kararlar.metin ? <details>
            <summary>Tümünü aç</summary>
            <Metin metin={proje.kararlar.metin} wiki={proje.wiki} />
          </details> : <p>Henüz kaydedilmiş bir karar yok.</p>}
        </section>
        {proje.bolumler.length > 0 && <label>Bölümler
          <select value={secili} disabled={kaydediliyor} onChange={(e) => {
            if (!degisikligiBirak()) return;
            const bolum = proje.bolumler.find((b) => b.id === e.target.value);
            if (!bolum) return;
            setSecili(bolum.id);
            setTaslak(bolum.metin);
            setDenetim(null);
            setKayitHata('');
            setMesaj('');
          }}>
            {proje.bolumler.map((b) => <option key={b.id} value={b.id}>{b.sira} · {b.baslik}</option>)}
          </select>
        </label>}
        <div className="yazim-hedef">
          <span>{n.format(proje.kelime)}{proje.hedef_kelime ? ` / ${n.format(proje.hedef_kelime)}` : ''} kelime</span>
          {proje.hedef_kelime ? <progress aria-label="Projenin kelime hedefi" value={proje.kelime} max={proje.hedef_kelime} /> : null}
        </div>
      </aside>

      <main className="yazim-orta">
        <nav className="yazim-sekmeler" aria-label="Yazım masası bölümleri">
          {SEKMELER.map((ad) => (
            <button key={ad} type="button" aria-pressed={sekme === ad} onClick={() => setSekme(ad)}>{ad}</button>
          ))}
        </nav>
        {sekme === 'Yazım' && (bolum ? (
          <BolumEditoru key={bolum.id} bolum={bolum} proje={proje} taslak={taslak}
            denetim={denetim && denetim.bolumId === bolum.id ? denetim : null}
            sohbetYolu={sohbetYolu} plan={paragrafPlani && (
            <section className="yazim-kart yazim-paragraf-plani">
              <h2>Sohbetteki paragraf planı</h2>
              <dl>{PLAN_ALANLARI.map((alan) => (
                <div key={alan}><dt>{alan}</dt><dd><Metin metin={paragrafPlani[alan]} wiki={proje.wiki} /></dd></div>
              ))}</dl>
              <div className="yazim-satir yazim-editor-alt">
                <Link className="yazim-dugme" to={sohbetYolu}>Planı değiştir</Link>
                <a className="yazim-dugme" href="#yazim-bolum-metni">Ben yazacağım</a>
                <Link className="yazim-dugme yazim-birincil" to={sohbetYolu}>Planı sohbette onayla</Link>
              </div>
            </section>
          )}
            degistir={(metin) => { setTaslak(metin); setMesaj(''); }}
            kaydet={() => void kaydet()}
            durum={{ bekliyor: kaydediliyor, hata: kayitHata, mesaj, mutlu: kayitHali === 'mutlu', yenile: () => {
              if (degisikligiBirak()) setYenileme((sayi) => sayi + 1);
            } }} />
        ) : <section className="yazim-kart">
          <h1>{proje.ad}</h1>
          <p>Yazım projesinin planını ve ilk bölümü oluşturmak için proje sohbetini aç.</p>
          <Link className="yazim-dugme yazim-birincil" to={sohbetYolu}>Proje sohbetine git</Link>
        </section>)}
        {sekme === 'Proje planı' && <section className="yazim-kart">
          <h1>Proje planı</h1>
          {proje.arastirma_sorusu && <><h2>Araştırma sorusu</h2><p>{proje.arastirma_sorusu}</p></>}
          {proje.tez_cumlesi && <><h2>Tez cümlesi</h2><p>{proje.tez_cumlesi}</p></>}
          {proje.plan ? <Metin metin={proje.plan} wiki={proje.wiki} /> : <p>Proje planını sohbetinde oluşturabilirsin.</p>}
        </section>}
        {sekme === 'Kaynakça' && <KaynakcaPaneli proje={proje} ekle={(kayitlar) => {
          const kaynaklar = new Map(proje.kaynaklar.map((k) => [k.citekey, k]));
          kayitlar.forEach((k) => kaynaklar.set(k.citekey, { ...k, projede: true }));
          setProje((onceki) => onceki && { ...onceki, kaynaklar: [...kaynaklar.values()] });
        }} />}
        {sekme === 'Sürümler' && (bolum ?
          <SurumPaneli key={bolum.id} id={id} bolum={bolum} kirli={kirli}
            kaydet={(guncel) => guncelBolum(guncel, 'Önceki sürüme dönüldü.')} /> :
          <p>Sürüm geçmişini görmek için bir bölüm oluştur.</p>)}
        <div hidden={sekme !== 'Çıktı al'}>
          <BelgePaneli id={id} stil={proje.atif_stili} bos={!proje.bolumler.some((b) => b.metin.trim())}
            kaydedilmemis={kirli} sablonDurumu={proje.sablon_durumu}
            sablonGuncelle={(durum) => setProje((onceki) => onceki && { ...onceki, sablon_durumu: durum })}
            stilSor={(eksik) => {
              if (eksik) setProje((onceki) => onceki && { ...onceki, atif_stili: null });
              setStilSorusu(true);
            }} />
        </div>
      </main>

      <aside className="yazim-sag" aria-label="Yazım yardımcıları">
        <section className="yazim-kart">
          <h2>Karar radarı</h2>
          {proje.acik_sorular ? (
            <div className="yazim-radar"><Metin metin={proje.acik_sorular} wiki={proje.wiki} /></div>
          ) : <p>Proje kartında bekleyen bir karar yok.</p>}
          <Link to={sohbetYolu}>Kararları konuş</Link>
        </section>
        <section className="yazim-kart">
          <h2>Beyin fırtınası</h2>
          <p>Yazı üzerinde değişiklik yapmadan fikirleri proje sohbetinde tartış.</p>
          <Link className="yazim-dugme" to={sohbetYolu}>Proje sohbetini aç</Link>
          {sohbetler.length > 1 && <details><summary>Diğer sohbetler</summary>
            <ul>{sohbetler.slice(1).map((sohbet) => (
              <li key={sohbet.id}><Link to={`/sohbet/${sohbet.id}`}>{sohbet.ad}</Link></li>
            ))}</ul>
          </details>}
          <details>
            <summary>Eleştiri ve atıf denetimi</summary>
            <p>Danışman, hakem veya jüri gözüyle inceleme isteyebilir ya da atıfların kaynaklarla uyumunu denetletebilirsin.</p>
            <Link to={sohbetYolu}>Sohbette inceleme iste</Link>
          </details>
        </section>
        <section className="yazim-kart">
          <h2>İlgili ansiklopedi sayfaları ve notlar</h2>
          {proje.wiki.map((sayfa) => (
            <Link key={sayfa.id} to={`/ansiklopedi/${sayfa.tip}/${encodeURIComponent(sayfa.id)}`}>{sayfa.baslik}</Link>
          ))}
          {proje.notlar.map((not, i) => (
            <details key={i}><summary>{not.baslik}</summary><Metin metin={not.metin} wiki={proje.wiki} /></details>
          ))}
          {!proje.wiki.length && !proje.notlar.length && <p>Bu projeye henüz sayfa veya not bağlanmamış.</p>}
        </section>
      </aside>
    </div>
  );
}

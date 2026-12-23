import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { sohbetOlustur } from '../api';
import { ApiHatasi } from '../api/istemci';
import { Cip, Dugme, Kart, Maskot } from '../bilesenler';
import {
  isSuruyor, PLATFORMLAR, seriyiGetir, takvimiGetir, taslaklariGetir, YAYIN_DURUMLARI,
  type Platform, type Seri, type Taslak, type TaslakListesi, type YayinDurumu,
} from './icerik/api';
import { SeriMetni } from './icerik/SeriMetni';
import { TaslakKartlari } from './icerik/TaslakKartlari';
import { TaslakOkuyucu } from './icerik/TaslakOkuyucu';
import { YayinTakvimi } from './icerik/YayinTakvimi';

const SECIM = 'min-h-11 rounded-xl border border-cizgi bg-zemin px-3 text-metin';
const BELGELER = [
  ['alan', 'Seri planı', 'Bu seri için henüz bir plan kaydedilmedi.'],
  ['uslup', 'Üslup profili', 'Bu seri için henüz bir üslup profili kaydedilmedi.'],
  ['kararlar', 'Karar defteri', 'Bu seri için henüz bir karar kaydedilmedi.'],
] as const;

function SohbetteBasla({ proje }: { proje: string }) {
  const navigate = useNavigate();
  const [bekliyor, setBekliyor] = useState(false);
  const [hata, setHata] = useState('');
  async function basla() {
    setBekliyor(true);
    setHata('');
    try {
      const sohbet = await sohbetOlustur(proje, { ad: 'İlk içerik', harness: 'codex' });
      navigate(`/sohbet/${sohbet.id}`);
    } catch (err) {
      setHata(err instanceof ApiHatasi ? err.mesaj : 'Sohbet açılamadı.');
      setBekliyor(false);
    }
  }
  return (
    <div className="grid justify-items-start gap-2">
      <Dugme onClick={() => void basla()} disabled={bekliyor}>{bekliyor ? 'Sohbet açılıyor…' : 'Sohbette başla'}</Dugme>
      {hata && <p role="alert" className="m-0 text-hata">{hata}</p>}
    </div>
  );
}

function TaslakPanosu({ proje }: { proje: string }) {
  const [platform, setPlatform] = useState<Platform | ''>('');
  const [durum, setDurum] = useState<YayinDurumu | ''>('');
  const [liste, setListe] = useState<TaslakListesi | null>(null);
  const [takvim, setTakvim] = useState<Taslak[] | null>(null);
  const [listeHatasi, setListeHatasi] = useState('');
  const [takvimHatasi, setTakvimHatasi] = useState('');
  const [yenileme, setYenileme] = useState(0);

  useEffect(() => {
    const denetleyici = new AbortController();
    let zamanlayici: number;
    async function yukle() {
      try {
        const veri = await taslaklariGetir(proje, platform, durum, denetleyici.signal);
        if (denetleyici.signal.aborted) return;
        setListe(veri);
        setListeHatasi('');
        if (veri.taslaklar.some((taslak) => isSuruyor(taslak.is))) {
          zamanlayici = window.setTimeout(() => void yukle(), 2500);
        }
      } catch (err) {
        if (!denetleyici.signal.aborted) setListeHatasi(err instanceof ApiHatasi ? err.mesaj : 'Taslaklar alınamadı.');
      }
    }
    void yukle();
    return () => {
      denetleyici.abort();
      window.clearTimeout(zamanlayici);
    };
  }, [proje, platform, durum, yenileme]);

  useEffect(() => {
    const denetleyici = new AbortController();
    void takvimiGetir(proje, denetleyici.signal).then((veri) => {
      if (!denetleyici.signal.aborted) {
        setTakvim(veri);
        setTakvimHatasi('');
      }
    }).catch((err: unknown) => {
      if (!denetleyici.signal.aborted) setTakvimHatasi(err instanceof ApiHatasi ? err.mesaj : 'Yayın takvimi alınamadı.');
    });
    return () => denetleyici.abort();
  }, [proje, yenileme]);

  const hata = listeHatasi || takvimHatasi;

  return (
    <>
      <section aria-labelledby="taslaklar-baslik" className="grid gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="taslaklar-baslik" className="m-0 self-center text-lg font-bold">Taslaklar</h2>
          <div className="flex flex-wrap gap-2">
            <label className="grid gap-1 text-sm font-semibold">
              Platform
              <select className={SECIM} value={platform} onChange={(olay) => { setListe(null); setListeHatasi(''); setPlatform(olay.target.value as Platform | ''); }}>
                <option value="">Tümü</option>
                {Object.entries(PLATFORMLAR).map(([deger, etiket]) => <option key={deger} value={deger}>{etiket}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              Yayın durumu
              <select className={SECIM} value={durum} onChange={(olay) => { setListe(null); setListeHatasi(''); setDurum(olay.target.value as YayinDurumu | ''); }}>
                <option value="">Tümü</option>
                {Object.entries(YAYIN_DURUMLARI).map(([deger, etiket]) => <option key={deger} value={deger}>{etiket}</option>)}
              </select>
            </label>
          </div>
        </div>
        {!liste && !listeHatasi && <p role="status" className="text-ikincil">Taslaklar yükleniyor…</p>}
        {liste && (liste.taslaklar.length > 0
          ? <TaslakKartlari taslaklar={liste.taslaklar} />
          : <Kart className="grid gap-3">
            <Maskot hal="uyuyor" boyut={104} dekoratif />
            <p className="m-0 text-ikincil">
              {platform || durum
                ? 'Bu seçimlere uyan taslak yok.'
                : 'Bu seride henüz taslak yok. Proje sohbetinde ilk içeriğini birlikte hazırlayabilirsiniz.'}
            </p>
            {!(platform || durum) && <SohbetteBasla proje={proje} />}
          </Kart>)}
        {Boolean(liste?.okunamayan) && <p role="status" className="text-sm text-ikincil">{liste?.okunamayan} taslak okunamadı.</p>}
      </section>
      {takvim && <YayinTakvimi taslaklar={takvim} />}
      {!takvim && !takvimHatasi && <p role="status" className="text-ikincil">Yayın takvimi yükleniyor…</p>}
      {hata && (
        <Kart>
          {listeHatasi && <p role="alert" className="text-hata">{listeHatasi}</p>}
          {takvimHatasi && <p role="alert" className="text-hata">{takvimHatasi}</p>}
          <Dugme tur="sade" onClick={() => setYenileme((n) => n + 1)}>Tekrar dene</Dugme>
        </Kart>
      )}
    </>
  );
}

function IcerikSerisi({ id }: { id: string }) {
  const [sorgu] = useSearchParams();
  const seciliTaslak = sorgu.get('taslak');
  const [seri, setSeri] = useState<Seri | null>(null);
  const [hata, setHata] = useState('');
  const [yenileme, setYenileme] = useState(0);
  const adres = `/projeler/${encodeURIComponent(id)}`;

  useEffect(() => {
    const denetleyici = new AbortController();
    void seriyiGetir(id, denetleyici.signal)
      .then((veri) => { if (!denetleyici.signal.aborted) setSeri(veri); })
      .catch((err: unknown) => {
        if (!denetleyici.signal.aborted) setHata(err instanceof ApiHatasi ? err.mesaj : 'İçerik serisi yüklenemedi.');
      });
    return () => denetleyici.abort();
  }, [id, yenileme]);

  return (
    <section className="mx-auto grid max-w-5xl gap-5" aria-labelledby="seri-baslik">
      <header className="flex flex-wrap items-center gap-3 rounded-[18px] border border-cizgi bg-yuzey p-4 md:p-5">
        <Link className="flex min-h-11 items-center gap-1 font-semibold" to={seciliTaslak ? `${adres}/icerik` : adres}>
          ← {seciliTaslak ? 'Taslaklara dön' : 'Projeye dön'}
        </Link>
        <Cip ton="seftali">İçerik</Cip>
        <h1 id="seri-baslik" className="m-0 min-w-0 basis-full break-words text-2xl font-extrabold md:flex-1">{seri?.ad ?? 'İçerik serisi'}</h1>
      </header>
      {!seri && !hata && <p role="status" className="text-ikincil">İçerik serisi yükleniyor…</p>}
      {hata && (
        <Kart>
          <p role="alert" className="text-hata">{hata}</p>
          <Dugme tur="sade" onClick={() => { setHata(''); setYenileme((n) => n + 1); }}>Tekrar dene</Dugme>
        </Kart>
      )}
      {seri && (seciliTaslak ? (
        <TaslakOkuyucu key={seciliTaslak} proje={id} id={seciliTaslak} />
      ) : (
        <>
          <TaslakPanosu proje={id} />
          <div className="grid gap-3">
            {BELGELER.map(([alan, baslik, bos]) => (
              <details key={alan} className="min-w-0 rounded-[18px] border border-cizgi bg-yuzey px-4">
                <summary className="min-h-11 cursor-pointer py-3 font-bold">{baslik}</summary>
                {seri[alan] ? <SeriMetni metin={seri[alan]} /> : <p className="mt-0 text-ikincil">{bos}</p>}
              </details>
            ))}
          </div>
        </>
      ))}
    </section>
  );
}

export default function IcerikSayfasi() {
  const { id } = useParams();
  return id ? <IcerikSerisi key={id} id={id} /> : <p role="alert">İçerik projesi bulunamadı.</p>;
}

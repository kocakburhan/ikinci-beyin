import { useEffect, useRef, useState } from 'react';
import { ApiHatasi, istek } from '../api/istemci';
import { Maskot, useGeciciMaskot, useGecis } from '../bilesenler';
import { BOLUMLER, SiteOnizleme, type Bolum } from './sitem/SiteOnizleme';
import './sitem/sitem.css';

interface Surum { surum: string; zaman: number }
type SiteIslemi = 'onizleme' | 'yayinla' | 'geri-al';
interface SiteDurumu {
  canli: Surum | null;
  son_onizleme: Surum | null;
  son_is: { durum: 'bekliyor' | 'calisiyor' | 'bitti' | 'hata' } | null;
  bekleyen_degisiklik: boolean;
  onizleme_guncel: boolean;
}

const tarih = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });
const siteTarihi = (zaman: number) => tarih.format(new Date(zaman * 1000));
const hataMetni = (hata: unknown) => hata instanceof ApiHatasi ? hata.mesaj : 'İşlem tamamlanamadı.';

export default function SitemSayfasi() {
  const [durum, durumuAyarla] = useState<SiteDurumu>();
  const [surumler, surumleriAyarla] = useState<Surum[]>([]);
  const [bolum, bolumuSec] = useState<Bolum>('');
  const [yenileme, yenile] = useState(0);
  const [mesgul, mesguluAyarla] = useState<SiteIslemi | null>(null);
  const [hata, hatayiAyarla] = useState('');
  const [bildirim, bildirimiAyarla] = useState('');
  const [onaySurumu, onaySurumunuAyarla] = useState<string>();
  const diyalog = useRef<HTMLDialogElement>(null);
  const [hal, goster] = useGeciciMaskot('standart');

  useEffect(() => {
    const iptal = new AbortController();
    let zamanlayici: ReturnType<typeof setTimeout>;

    async function getir() {
      try {
        const [site, liste] = await Promise.all([
          istek<SiteDurumu>('/api/site/durum', { signal: iptal.signal }),
          istek<Surum[]>('/api/site/surumler', { signal: iptal.signal }),
        ]);
        if (iptal.signal.aborted) return;
        durumuAyarla(site);
        surumleriAyarla(liste);
        if (site.son_is?.durum === 'bekliyor' || site.son_is?.durum === 'calisiyor') {
          zamanlayici = setTimeout(() => void getir(), 1500);
        }
      } catch (neden) {
        if (!iptal.signal.aborted) hatayiAyarla(hataMetni(neden));
      }
    }

    void getir();
    return () => {
      iptal.abort();
      clearTimeout(zamanlayici);
    };
  }, [yenileme]);

  async function uygula(islem: SiteIslemi, surum?: string) {
    mesguluAyarla(islem);
    hatayiAyarla('');
    bildirimiAyarla('');
    goster('standart', 0);
    try {
      await istek(`/api/site/${islem}`, { yontem: 'POST', govde: surum ? { surum } : undefined });
      if (islem === 'onizleme') {
        durumuAyarla((eski) => eski && { ...eski, son_is: { durum: 'bekliyor' } });
      } else {
        bildirimiAyarla(islem === 'yayinla' ? 'Site yayımlandı.' : 'Önceki sürüm yayına alındı.');
        if (islem === 'yayinla') goster('alkis');
      }
      yenile((sayi) => sayi + 1);
    } catch (neden) {
      hatayiAyarla(hataMetni(neden));
    } finally {
      mesguluAyarla(null);
    }
  }

  const canli = durum?.canli;
  const sonOnizleme = durum?.son_onizleme;
  const hazirlaniyor = mesgul === 'onizleme' || durum?.son_is?.durum === 'bekliyor' || durum?.son_is?.durum === 'calisiyor';
  useGecis(hazirlaniyor, (onceki, simdi) => {
    if (onceki && !simdi && !hata && durum?.son_is?.durum === 'bitti' && sonOnizleme) goster('mutlu');
  });
  const onizlemeHatasi = durum?.son_is?.durum === 'hata';
  const yayinlanabilir = sonOnizleme && durum.onizleme_guncel && sonOnizleme.surum !== canli?.surum && !hazirlaniyor;
  const durumMetni = hazirlaniyor ? 'Önizleme hazırlanıyor…'
    : onizlemeHatasi ? 'Son önizleme hazırlanamadı.'
    : yayinlanabilir ? 'Yayın onayı bekliyor.'
    : durum?.bekleyen_degisiklik ? 'Yayımlanmamış değişiklikler var.'
    : durum ? 'Bekleyen değişiklik yok.' : 'Site durumu alınıyor…';

  return (
    <div className="site-yonetimi">
      <aside className="site-panel" aria-label="Site yönetimi">
        <header className="site-baslik">
          <h1>example.com</h1>
          <p>{canli ? <><span className="site-canli-nokta" /> Yayında · {siteTarihi(canli.zaman)}</> : durum && 'Henüz yayında değil'}</p>
          {canli && <a href="https://example.com/" target="_blank" rel="noreferrer">Canlı siteyi aç</a>}
        </header>
        <section className="site-islem-karti" aria-labelledby="site-yayin-baslik">
          <h2 id="site-yayin-baslik">Yayın durumu</h2>
          <div className="flex items-center gap-2">
            {!hata && <Maskot hal={hazirlaniyor ? 'dusunceli' : onizlemeHatasi ? 'sasirmis' : hal} boyut={44} dekoratif />}
            <p role="status">{durumMetni}</p>
          </div>
          <div className="site-eylemler">
            <button type="button" disabled={!durum || Boolean(mesgul) || hazirlaniyor} onClick={() => void uygula('onizleme')}>
              Önizleme hazırla
            </button>
            {yayinlanabilir && <button type="button" className="site-birincil" disabled={Boolean(mesgul)} onClick={() => {
              onaySurumunuAyarla(sonOnizleme.surum);
              diyalog.current?.showModal();
            }}>Yayınla</button>}
          </div>
        </section>
        {hata && <div className="site-hata" role="alert">
          <div className="flex items-center gap-2">
            <Maskot hal="sasirmis" boyut={44} dekoratif />
            <p>{hata}</p>
          </div>
          <button type="button" onClick={() => { hatayiAyarla(''); yenile((sayi) => sayi + 1); }}>Yeniden dene</button>
        </div>}
        {bildirim && <p role="status" className="site-bildirim">{bildirim}</p>}

        <nav className="site-bolumler" aria-label="Site bölümleri">
          {BOLUMLER.map(([id, ad]) => (
            <button type="button" key={id} aria-pressed={bolum === id} onClick={() => bolumuSec(id)}>{ad}</button>
          ))}
        </nav>

        <details className="site-gecmis">
          <summary>Sürüm geçmişi{surumler.length > 0 && ` · ${surumler.length}`}</summary>
          {surumler.length ? <ul>
            {surumler.map((surum) => <li key={surum.surum}>
              <span>{siteTarihi(surum.zaman)}</span>
              {surum.surum === canli?.surum ? <span className="site-bildirim">Yayında</span>
                : <button type="button" disabled={Boolean(mesgul)} onClick={() => void uygula('geri-al', surum.surum)}>Bu sürüme dön</button>}
            </li>)}
          </ul> : <p>Henüz yayımlanmış sürüm yok.</p>}
        </details>
      </aside>

      <SiteOnizleme surum={sonOnizleme?.surum} bolum={bolum} guncel={durum?.onizleme_guncel ?? false} />

      <dialog ref={diyalog} className="site-diyalog" aria-labelledby="site-onay-baslik">
        <h2 id="site-onay-baslik">Site yayımlansın mı?</h2>
        <p>Önizlediğin sürüm example.com adresinde herkese açık olacak.</p>
        <p className="site-uyari">Dergiye gönderilecek bir makalenin tam metni varsa önce derginin ön baskı kurallarını kontrol et.</p>
        <form method="dialog" className="site-eylemler">
          <button type="submit" autoFocus>Vazgeç</button>
          <button type="button" className="site-birincil" disabled={!onaySurumu || Boolean(mesgul)} onClick={() => {
            diyalog.current?.close();
            if (onaySurumu) void uygula('yayinla', onaySurumu);
          }}>Siteyi yayınla</button>
        </form>
      </dialog>
    </div>
  );
}

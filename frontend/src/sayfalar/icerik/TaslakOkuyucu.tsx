import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ApiHatasi } from '../../api/istemci';
import { Cip, Dugme, Kart, Maskot, useGeciciMaskot, useGecis } from '../../bilesenler';
import {
  BICIMLER, dogrulamaIste, dogrulamaIsiniGetir, isSuruyor, PLATFORMLAR, taslagiGetir,
  YAYIN_DURUMLARI, yayiniGuncelle, type TaslakAyrinti, type YayinDurumu,
} from './api';
import { kopyalanacakMetin, Onizleme, yayinParcalari } from './Onizleme';
import { SeriMetni } from './SeriMetni';
import { DogrulamaRozeti } from './TaslakKartlari';

const ALAN = 'min-h-11 rounded-xl border border-cizgi bg-zemin px-3 text-metin';

export function TaslakOkuyucu({ proje, id }: { proje: string; id: string }) {
  const [taslak, setTaslak] = useState<TaslakAyrinti | null>(null);
  const [durum, setDurum] = useState<YayinDurumu>('taslak');
  const [tarih, setTarih] = useState('');
  const [yukleniyor, setYukleniyor] = useState(true);
  const [islem, setIslem] = useState(false);
  const [dogrulamaIsteniyor, setDogrulamaIsteniyor] = useState(false);
  const [hata, setHata] = useState('');
  const [izlemeHatasi, setIzlemeHatasi] = useState('');
  const [bildirim, setBildirim] = useState('');
  const [yenileme, setYenileme] = useState(0);
  const parcalar = useMemo(() => taslak ? yayinParcalari(taslak) : [], [taslak]);

  useEffect(() => {
    const denetleyici = new AbortController();
    void taslagiGetir(proje, id, denetleyici.signal).then((veri) => {
      if (denetleyici.signal.aborted) return;
      setTaslak(veri);
      setDurum(veri.yayin_durumu);
      setTarih(veri.yayin_tarihi ?? '');
    }).catch((err: unknown) => {
      if (!denetleyici.signal.aborted) setHata(err instanceof ApiHatasi ? err.mesaj : 'Taslak açılamadı.');
    }).finally(() => {
      if (!denetleyici.signal.aborted) setYukleniyor(false);
    });
    return () => denetleyici.abort();
  }, [proje, id, yenileme]);

  const isId = taslak?.is?.id;
  const suruyor = isSuruyor(taslak?.is ?? null);
  const dogrulaniyor = dogrulamaIsteniyor || suruyor;
  const dogrulamaHatasi = taslak?.is?.durum === 'hata';
  const [hal, goster] = useGeciciMaskot('standart');
  useGecis(dogrulaniyor, (onceki, simdi) => {
    if (onceki && !simdi && !hata && taslak?.dogrulama === 'tamam' && taslak.is?.durum === 'bitti') goster('alkis');
  });
  useEffect(() => {
    if (!isId || !suruyor) return;
    const denetleyici = new AbortController();
    let zamanlayici: number;
    async function izle(guncelIsId: number) {
      try {
        const is = await dogrulamaIsiniGetir(guncelIsId, denetleyici.signal);
        if (denetleyici.signal.aborted) return;
        if (isSuruyor(is)) {
          setTaslak((onceki) => onceki && { ...onceki, is });
        } else {
          const veri = await taslagiGetir(proje, id, denetleyici.signal);
          if (!denetleyici.signal.aborted) setTaslak(veri);
        }
        setIzlemeHatasi('');
        if (!isSuruyor(is)) return;
      } catch (err) {
        if (denetleyici.signal.aborted) return;
        setIzlemeHatasi(err instanceof ApiHatasi ? err.mesaj : 'Doğrulamanın durumu alınamadı.');
      }
      zamanlayici = window.setTimeout(() => void izle(guncelIsId), 2000);
    }
    void izle(isId);
    return () => {
      denetleyici.abort();
      window.clearTimeout(zamanlayici);
    };
  }, [proje, id, isId, suruyor]);

  if (yukleniyor) return <p role="status" className="text-ikincil">Taslak yükleniyor…</p>;
  if (!taslak) return (
    <Kart>
      <p role="alert" className="text-hata">{hata}</p>
      <Dugme tur="sade" onClick={() => { setYukleniyor(true); setHata(''); setYenileme((n) => n + 1); }}>Tekrar dene</Dugme>
    </Kart>
  );
  const okunan = taslak;
  const degisti = durum !== taslak.yayin_durumu || tarih !== (taslak.yayin_tarihi ?? '');
  const yayinEngeli = durum === 'yayinlandi' && durum !== taslak.yayin_durumu && (suruyor || taslak.dogrulama !== 'tamam');

  async function kaydet(olay: FormEvent) {
    olay.preventDefault();
    if (!degisti || yayinEngeli) return;
    setIslem(true);
    setHata('');
    setBildirim('');
    try {
      const guncel = await yayiniGuncelle(proje, id, {
        ...(durum !== okunan.yayin_durumu ? { yayin_durumu: durum } : {}),
        ...(tarih !== (okunan.yayin_tarihi ?? '') ? { yayin_tarihi: tarih || null } : {}),
      });
      setTaslak(guncel);
      setDurum(guncel.yayin_durumu);
      setTarih(guncel.yayin_tarihi ?? '');
      setBildirim('Yayın bilgisi kaydedildi.');
    } catch (err) {
      setHata(err instanceof ApiHatasi ? err.mesaj : 'Yayın bilgisi kaydedilemedi.');
    } finally {
      setIslem(false);
    }
  }

  async function dogrula() {
    setDogrulamaIsteniyor(true);
    setIslem(true);
    setHata('');
    setBildirim('');
    try {
      const { is_id } = await dogrulamaIste(proje, id);
      setTaslak((onceki) => onceki && {
        ...onceki,
        is: { id: is_id, durum: 'bekliyor', ilerleme: 0, ilerleme_metni: null, hata_mesaji: null },
      });
    } catch (err) {
      setHata(err instanceof ApiHatasi ? err.mesaj : 'Doğrulama başlatılamadı.');
    } finally {
      setDogrulamaIsteniyor(false);
      setIslem(false);
    }
  }

  async function kopyala() {
    setHata('');
    setBildirim('');
    try {
      await navigator.clipboard.writeText(kopyalanacakMetin(okunan, parcalar));
      setBildirim('Metin kopyalandı.');
    } catch {
      setHata('Metin kopyalanamadı.');
    }
  }

  return (
    <div className="grid min-w-0 gap-4">
      <Kart className="grid gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {taslak.platform && <Cip ton="seftali">{PLATFORMLAR[taslak.platform]}</Cip>}
          {taslak.bicim && <Cip ton="sade">{BICIMLER[taslak.bicim]}</Cip>}
          <Maskot
            hal={hata || izlemeHatasi ? 'sasirmis' : dogrulaniyor ? 'okuyor'
              : dogrulamaHatasi || taslak.dogrulama === 'eksik' ? 'sasirmis' : hal}
            boyut={44}
            dekoratif
          />
          <DogrulamaRozeti taslak={taslak} />
        </div>
        <h2 className="m-0 break-words text-xl font-extrabold">{taslak.baslik}</h2>
        <form onSubmit={(olay) => void kaydet(olay)} className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm font-semibold">
            Yayın durumu
            <select className={ALAN} value={durum} disabled={islem || suruyor} onChange={(olay) => setDurum(olay.target.value as YayinDurumu)}>
              {Object.entries(YAYIN_DURUMLARI).map(([deger, etiket]) => <option key={deger} value={deger}>{etiket}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            Yayın tarihi
            <input type="date" className={ALAN} value={tarih} disabled={islem || suruyor} onChange={(olay) => setTarih(olay.target.value)} />
          </label>
          <Dugme type="submit" disabled={!degisti || yayinEngeli || islem || suruyor}>Kaydet</Dugme>
        </form>
        {yayinEngeli && <p className="m-0 text-sm text-ikincil">Yayınlandı olarak işaretlemek için önce taslağı doğrula.</p>}
        <div className="flex flex-wrap gap-2">
          <Dugme tur="onay" disabled={islem || suruyor} onClick={() => void dogrula()}>Doğrula</Dugme>
          <Dugme tur="sade" disabled={!taslak.govde && !taslak.kaynaklar} onClick={() => void kopyala()}>Metni kopyala</Dugme>
        </div>
        {suruyor && (
          <div role="status" className="grid gap-1 text-sm text-ikincil">
            <span>{taslak.is?.ilerleme_metni ?? 'Doğrulama sırada'}</span>
            <progress aria-label="Doğrulama ilerlemesi" value={taslak.is?.ilerleme ?? 0} max={100} className="w-full accent-bordo" />
          </div>
        )}
        {taslak.is?.durum === 'hata' && <p role="alert" className="m-0 text-sm text-hata">{taslak.is.hata_mesaji ?? 'Doğrulama tamamlanamadı.'}</p>}
        {izlemeHatasi && <p role="alert" className="m-0 text-sm text-hata">{izlemeHatasi}</p>}
        {hata && <p role="alert" className="m-0 text-sm text-hata">{hata}</p>}
        {bildirim && <p role="status" className="m-0 text-sm text-ikincil">{bildirim}</p>}
      </Kart>
      <Kart className="min-w-0">
        <h3 className="m-0 text-lg font-bold">Taslak metni</h3>
        {taslak.govde ? <SeriMetni metin={taslak.govde} /> : <p className="text-ikincil">Taslak metni boş.</p>}
        {taslak.kaynaklar && (
          <section className="border-t border-cizgi pt-4">
            <h3 className="m-0 text-lg font-bold">Kaynaklar</h3>
            <SeriMetni metin={taslak.kaynaklar} />
          </section>
        )}
      </Kart>
      <Kart className="min-w-0">
        <h3 className="m-0 text-lg font-bold">Doğrulama notları</h3>
        {taslak.dogrulama_notlari
          ? <SeriMetni metin={taslak.dogrulama_notlari} />
          : <p className="mb-0 text-ikincil">Henüz doğrulama notu yok.</p>}
      </Kart>
      <Kart className="grid min-w-0 gap-4">
        <h3 className="m-0 text-lg font-bold">{taslak.platform ? `${PLATFORMLAR[taslak.platform]} önizlemesi` : 'Yayın önizlemesi'}</h3>
        <Onizleme taslak={taslak} parcalar={parcalar} />
      </Kart>
    </div>
  );
}

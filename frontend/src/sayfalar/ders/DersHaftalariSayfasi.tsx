import { useCallback, useEffect, useId, useState } from 'react';
import { Link, useParams } from 'react-router';
import { projeyiGetir, type Proje } from '../../api';
import { ApiHatasi } from '../../api/istemci';
import { kaynakBasligi, kaynaklariGetir, type KaynakGorunumu } from '../../api/kaynaklar';
import { Cip, Dugme, Kart } from '../../bilesenler';
import { BAGLANTI_GEREKLI, useCevrimdisi } from '../../cevrimdisi/useCevrimdisi';
import { wikiListesiGetir } from '../ansiklopedi/api';
import type { WikiSayfaOzeti } from '../ansiklopedi/tipler';
import { atifAdresiniOlustur, kullaniciDostuHataMesaji, wikiYolundanAdrese } from '../ansiklopedi/yardimcilar';
import { dersHaftalariniGetir, dersHaftalariniKaydet } from './api';
import type {
  DersHaftalariYaniti,
  DersHaftasi,
  DersHaftasiGirdisi,
} from './tipler';
import { haftadanGirdiye, hizliGirisHaftalari, konuDurumuBilgisi, sinavSatiri } from './yardimcilar';

const dugmeSinifi =
  'inline-flex min-h-[44px] items-center justify-center rounded-[14px] border border-cizgi bg-yuzey px-4 text-[14px] font-semibold text-metin no-underline transition-colors hover:border-baglanti';

const girdiSinifi =
  'min-h-[44px] w-full rounded-[12px] border border-cizgi bg-zemin px-3.5 text-[15px] font-normal text-metin';

/** Satır silinince arama metni ve adlar başka haftaya kaymasın diye her satırın kimliği var. */
type TaslakHafta = DersHaftasiGirdisi & { kimlik: number };
let siradakiKimlik = 1;

function taslakYap(girdi: DersHaftasiGirdisi): TaslakHafta {
  return { ...girdi, kimlik: siradakiKimlik++ };
}

function hataMetni(err: unknown, varsayilan: string): string {
  return err instanceof ApiHatasi
    ? kullaniciDostuHataMesaji(err.mesaj, varsayilan)
    : varsayilan;
}

function kaynakAdlari(veri: DersHaftalariYaniti | null): Record<string, string> {
  const harita: Record<string, string> = {};
  for (const hafta of veri?.haftalar ?? []) {
    for (const kaynak of hafta.kaynaklar) {
      harita[kaynak.citekey] = kaynak.baslik ?? kaynak.citekey;
    }
  }
  return harita;
}

function konuAdlari(veri: DersHaftalariYaniti | null): Record<string, string> {
  const harita: Record<string, string> = {};
  for (const hafta of veri?.haftalar ?? []) {
    for (const konu of hafta.konular) {
      harita[konu.id] = konu.baslik ?? konu.id;
    }
  }
  return harita;
}

interface HaftaDuzenlemeSatiriOzellikleri {
  girdi: DersHaftasiGirdisi;
  projeId: string;
  ilkKaynakAdlari: Record<string, string>;
  ilkKonuAdlari: Record<string, string>;
  onDegistir: (girdi: DersHaftasiGirdisi) => void;
  onSil: () => void;
}

function HaftaDuzenlemeSatiri({
  girdi,
  projeId,
  ilkKaynakAdlari,
  ilkKonuAdlari,
  onDegistir,
  onSil,
}: HaftaDuzenlemeSatiriOzellikleri) {
  const haftaId = useId();
  const konuId = useId();
  const kaynakId = useId();
  const ansiklopediId = useId();

  const [kaynakAdiHaritasi, setKaynakAdiHaritasi] = useState(ilkKaynakAdlari);
  const [konuAdiHaritasi, setKonuAdiHaritasi] = useState(ilkKonuAdlari);

  const [kaynakSorgu, setKaynakSorgu] = useState('');
  const [kaynakSonuclar, setKaynakSonuclar] = useState<KaynakGorunumu[]>([]);
  const [kaynakAraniyor, setKaynakAraniyor] = useState(false);
  const [kaynakHata, setKaynakHata] = useState<string | null>(null);

  const [wikiSorgu, setWikiSorgu] = useState('');
  const [wikiSonuclar, setWikiSonuclar] = useState<WikiSayfaOzeti[]>([]);
  const [wikiAraniyor, setWikiAraniyor] = useState(false);
  const [wikiHata, setWikiHata] = useState<string | null>(null);

  useEffect(() => {
    const q = kaynakSorgu.trim();
    if (!q) {
      setKaynakSonuclar([]);
      setKaynakAraniyor(false);
      setKaynakHata(null);
      return;
    }
    const iptal = new AbortController();
    setKaynakAraniyor(true);
    setKaynakHata(null);
    const zamanlayici = setTimeout(() => {
      kaynaklariGetir({ q, projeId }, iptal.signal)
        .then((yanit) => {
          setKaynakSonuclar(yanit.slice(0, 8));
          setKaynakAraniyor(false);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setKaynakSonuclar([]);
          setKaynakHata('Kaynak araması yapılamadı.');
          setKaynakAraniyor(false);
        });
    }, 200);
    return () => {
      clearTimeout(zamanlayici);
      iptal.abort();
    };
  }, [kaynakSorgu, projeId]);

  useEffect(() => {
    const q = wikiSorgu.trim();
    if (!q) {
      setWikiSonuclar([]);
      setWikiAraniyor(false);
      setWikiHata(null);
      return;
    }
    const iptal = new AbortController();
    setWikiAraniyor(true);
    setWikiHata(null);
    const zamanlayici = setTimeout(() => {
      wikiListesiGetir({ q, proje_id: projeId, limit: 8 }, iptal.signal)
        .then((yanit) => {
          setWikiSonuclar(yanit.sayfalar);
          setWikiAraniyor(false);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setWikiSonuclar([]);
          setWikiHata('Ansiklopedi araması yapılamadı.');
          setWikiAraniyor(false);
        });
    }, 200);
    return () => {
      clearTimeout(zamanlayici);
      iptal.abort();
    };
  }, [wikiSorgu, projeId]);

  function kaynakEkle(kaynak: KaynakGorunumu) {
    const baslik = kaynakBasligi(kaynak.kunye.baslik);
    setKaynakAdiHaritasi((onceki) => ({ ...onceki, [kaynak.citekey]: baslik }));
    if (!girdi.kaynaklar.includes(kaynak.citekey)) {
      onDegistir({ ...girdi, kaynaklar: [...girdi.kaynaklar, kaynak.citekey] });
    }
    setKaynakSorgu('');
    setKaynakSonuclar([]);
  }

  function konuEkle(sayfa: WikiSayfaOzeti) {
    setKonuAdiHaritasi((onceki) => ({ ...onceki, [sayfa.id]: sayfa.baslik }));
    if (!girdi.konular.includes(sayfa.id)) {
      onDegistir({ ...girdi, konular: [...girdi.konular, sayfa.id] });
    }
    setWikiSorgu('');
    setWikiSonuclar([]);
  }

  const baslikEtiketi = girdi.hafta > 0 ? `${girdi.hafta}. hafta` : 'Yeni hafta';

  return (
    <Kart className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="m-0 text-[16px] font-bold text-metin">{baslikEtiketi}</h3>
        <Dugme type="button" tur="sade" aria-label={`${baslikEtiketi} haftasını sil`} onClick={onSil}>
          Haftayı sil
        </Dugme>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[140px_1fr]">
        <label className="flex flex-col gap-1.5 text-[14px] font-semibold text-metin" htmlFor={haftaId}>
          Hafta numarası
          <input
            id={haftaId}
            type="number"
            min={1}
            value={girdi.hafta > 0 ? girdi.hafta : ''}
            onChange={(e) => {
              const sayi = Number.parseInt(e.target.value, 10);
              onDegistir({ ...girdi, hafta: Number.isFinite(sayi) ? sayi : 0 });
            }}
            className={girdiSinifi}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-[14px] font-semibold text-metin" htmlFor={konuId}>
          Konu
          <input
            id={konuId}
            type="text"
            value={girdi.konu}
            placeholder="Bu hafta işlenen konu"
            onChange={(e) => onDegistir({ ...girdi, konu: e.target.value })}
            className={girdiSinifi}
          />
        </label>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-[14px] font-semibold text-metin" id={`${kaynakId}-etiket`}>
          Kaynaklar
        </span>
        {girdi.kaynaklar.length > 0 ? (
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label="Seçili kaynaklar">
            {girdi.kaynaklar.map((citekey) => {
              const ad = kaynakAdiHaritasi[citekey] ?? citekey;
              return (
                <li
                  key={citekey}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-cizgi bg-yuzey px-2.5 text-[13px] font-semibold text-metin"
                >
                  <span>{ad}</span>
                  <button
                    type="button"
                    aria-label={`${ad} kaynağını kaldır`}
                    onClick={() =>
                      onDegistir({
                        ...girdi,
                        kaynaklar: girdi.kaynaklar.filter((k) => k !== citekey),
                      })
                    }
                    className="inline-flex min-h-[32px] min-w-[32px] cursor-pointer items-center justify-center rounded-full border-none bg-transparent px-1 text-[15px] text-ikincil hover:text-metin"
                  >
                    ×
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
        <input
          id={kaynakId}
          type="search"
          aria-labelledby={`${kaynakId}-etiket`}
          aria-label={`${baslikEtiketi} için kaynak ara`}
          value={kaynakSorgu}
          placeholder="Kaynak ara…"
          onChange={(e) => setKaynakSorgu(e.target.value)}
          className={girdiSinifi}
        />
        {kaynakAraniyor ? (
          <p className="m-0 text-[13px] text-ikincil" role="status">
            Aranıyor…
          </p>
        ) : null}
        {kaynakHata ? (
          <p className="m-0 text-[13px] font-medium text-hata" role="alert">
            {kaynakHata}
          </p>
        ) : null}
        {kaynakSonuclar.length > 0 ? (
          <ul className="m-0 flex list-none flex-col rounded-[12px] border border-cizgi bg-yuzey p-1" aria-label="Kaynak arama sonuçları">
            {kaynakSonuclar.map((kaynak) => (
              <li key={kaynak.citekey}>
                <button
                  type="button"
                  onClick={() => kaynakEkle(kaynak)}
                  className="flex min-h-[44px] w-full cursor-pointer items-center rounded-[10px] border-none bg-transparent px-3 text-left text-[14px] font-medium text-metin hover:bg-zemin"
                >
                  {kaynakBasligi(kaynak.kunye.baslik)}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-[14px] font-semibold text-metin" id={`${ansiklopediId}-etiket`}>
          Ansiklopedi maddeleri
        </span>
        {girdi.konular.length > 0 ? (
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label="Seçili ansiklopedi maddeleri">
            {girdi.konular.map((id) => {
              const ad = konuAdiHaritasi[id] ?? id;
              return (
                <li
                  key={id}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-cizgi bg-yuzey px-2.5 text-[13px] font-semibold text-metin"
                >
                  <span>{ad}</span>
                  <button
                    type="button"
                    aria-label={`${ad} konusunu kaldır`}
                    onClick={() =>
                      onDegistir({
                        ...girdi,
                        konular: girdi.konular.filter((k) => k !== id),
                      })
                    }
                    className="inline-flex min-h-[32px] min-w-[32px] cursor-pointer items-center justify-center rounded-full border-none bg-transparent px-1 text-[15px] text-ikincil hover:text-metin"
                  >
                    ×
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
        <input
          id={ansiklopediId}
          type="search"
          aria-labelledby={`${ansiklopediId}-etiket`}
          aria-label={`${baslikEtiketi} için ansiklopedi maddesi ara`}
          value={wikiSorgu}
          placeholder="Ansiklopedide ara…"
          onChange={(e) => setWikiSorgu(e.target.value)}
          className={girdiSinifi}
        />
        {wikiAraniyor ? (
          <p className="m-0 text-[13px] text-ikincil" role="status">
            Aranıyor…
          </p>
        ) : null}
        {wikiHata ? (
          <p className="m-0 text-[13px] font-medium text-hata" role="alert">
            {wikiHata}
          </p>
        ) : null}
        {wikiSonuclar.length > 0 ? (
          <ul className="m-0 flex list-none flex-col rounded-[12px] border border-cizgi bg-yuzey p-1" aria-label="Ansiklopedi arama sonuçları">
            {wikiSonuclar.map((sayfa) => (
              <li key={sayfa.id}>
                <button
                  type="button"
                  onClick={() => konuEkle(sayfa)}
                  className="flex min-h-[44px] w-full cursor-pointer items-center rounded-[10px] border-none bg-transparent px-3 text-left text-[14px] font-medium text-metin hover:bg-zemin"
                >
                  {sayfa.baslik}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Kart>
  );
}

function HaftaKarti({ hafta, projeId, buHafta }: { hafta: DersHaftasi; projeId: string; buHafta: boolean }) {
  const durum = konuDurumuBilgisi(hafta.durum);

  return (
    <Kart className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="m-0 text-[17px] font-bold text-metin">{hafta.hafta}. hafta</h3>
        <Cip ton={durum.ton}>{durum.etiket}</Cip>
        {buHafta ? <Cip ton="pembe">Bu hafta</Cip> : null}
      </div>

      <p className="m-0 text-[15px] font-medium text-metin">
        {hafta.konu.trim() ? hafta.konu : 'Konu belirtilmemiş'}
      </p>

      {hafta.konular.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-[12.5px] font-bold uppercase tracking-wide text-ikincil">Konular</span>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {hafta.konular.map((konu) => {
              const konuDurumu = konuDurumuBilgisi(konu.durum);
              const adres = konu.yol ? wikiYolundanAdrese(konu.yol) : null;
              const ad = konu.baslik ?? konu.id;
              return (
                <li key={konu.id} className="flex flex-wrap items-center gap-2">
                  {adres ? (
                    <Link
                      to={adres}
                      className="inline-flex min-h-[36px] items-center text-[14.5px] font-semibold text-baglanti hover:text-baglanti-hover"
                    >
                      {ad}
                    </Link>
                  ) : (
                    <span className="text-[14.5px] font-semibold text-metin">{ad}</span>
                  )}
                  <Cip ton={konuDurumu.ton}>{konuDurumu.etiket}</Cip>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {hafta.kaynaklar.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-[12.5px] font-bold uppercase tracking-wide text-ikincil">Kaynaklar</span>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {hafta.kaynaklar.map((kaynak) => (
              <li key={kaynak.citekey}>
                <Link
                  to={atifAdresiniOlustur({ citekey: kaynak.citekey })}
                  className="inline-flex min-h-[36px] items-center text-[14.5px] font-semibold text-baglanti hover:text-baglanti-hover"
                >
                  {kaynak.baslik ?? kaynak.citekey}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13.5px] text-ikincil">
          {hafta.kart.toplam} kart
          {hafta.kart.calisilan > 0 ? ` · ${hafta.kart.calisilan} çalışıldı` : ''}
        </span>
        <Link
          to={`/tekrar?proje=${encodeURIComponent(projeId)}&hafta=${hafta.hafta}`}
          className={dugmeSinifi}
        >
          Bu haftayı çalış
        </Link>
      </div>
    </Kart>
  );
}

export default function DersHaftalariSayfasi() {
  const { id } = useParams<{ id: string }>();
  const cevrimdisi = useCevrimdisi();

  const [proje, setProje] = useState<Proje | null>(null);
  const [veri, setVeri] = useState<DersHaftalariYaniti | null>(null);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState<string | null>(null);
  const [bildirim, setBildirim] = useState<string | null>(null);
  const [islemHatasi, setIslemHatasi] = useState<string | null>(null);

  const [duzenlemede, setDuzenlemede] = useState(false);
  const [taslak, setTaslak] = useState<TaslakHafta[]>([]);
  const [hizliMetin, setHizliMetin] = useState('');
  const [kaydediliyor, setKaydediliyor] = useState(false);

  const yukle = useCallback(async () => {
    if (!id) return null;
    setYukleniyor(true);
    setHata(null);
    try {
      const projeVeri = await projeyiGetir(id);
      setProje(projeVeri);
      if (projeVeri.tur !== 'ders') {
        setVeri(null);
        return null;
      }
      const haftalar = await dersHaftalariniGetir(id);
      setVeri(haftalar);
      return haftalar;
    } catch (err) {
      setHata(hataMetni(err, 'Haftalar yüklenemedi.'));
      return null;
    } finally {
      setYukleniyor(false);
    }
  }, [id]);

  useEffect(() => {
    void yukle();
  }, [yukle]);

  async function kaydet(haftalar: DersHaftasiGirdisi[]) {
    if (!id || !veri || kaydediliyor) return;
    if (haftalar.some((h) => !Number.isInteger(h.hafta) || h.hafta < 1)) {
      setIslemHatasi('Hafta numarası sayı olmalı.');
      return;
    }
    const numaralar = haftalar.map((h) => h.hafta);
    if (new Set(numaralar).size !== numaralar.length) {
      setIslemHatasi('Hafta numaraları birbirinden farklı olmalı.');
      return;
    }

    const sirali = [...haftalar]
      .sort((a, b) => a.hafta - b.hafta)
      .map(({ hafta, konu, kaynaklar, konular }) => ({ hafta, konu: konu.trim(), kaynaklar, konular }));

    setKaydediliyor(true);
    setIslemHatasi(null);
    setBildirim(null);
    try {
      await dersHaftalariniKaydet(id, { surum: veri.surum, haftalar: sirali });
      setDuzenlemede(false);
      setHizliMetin('');
      await yukle();
    } catch (err) {
      if (err instanceof ApiHatasi && (err.durum === 409 || err.kod === 'ders_degismis' || err.kod === 'proje_arsivli')) {
        if (err.kod === 'proje_arsivli') {
          setDuzenlemede(false);
          await yukle();
          setBildirim('Bu proje arşivli olduğu için değişiklik kaydedilemedi. Liste yenilendi.');
        } else {
          // Kullanıcının yazdıkları kaybolmaz: taslak açık kalır, yalnızca dersin güncel hâli alınır.
          setTaslak((onceki) => (duzenlemede ? onceki : haftalar.map(taslakYap)));
          setDuzenlemede(true);
          setVeri(await dersHaftalariniGetir(id));
          setBildirim('Ders başka bir yerde değişti. Yazdıkların duruyor; gözden geçirip yeniden kaydedebilirsin.');
        }
      } else {
        setIslemHatasi(hataMetni(err, 'Haftalar kaydedilemedi. Lütfen tekrar dene.'));
      }
    } finally {
      setKaydediliyor(false);
    }
  }

  if (yukleniyor) {
    return (
      <p role="status" className="mx-auto max-w-5xl py-6 text-[15px] text-ikincil">
        Haftalar yükleniyor…
      </p>
    );
  }

  if (hata && !veri && !proje) {
    return (
      <section className="mx-auto flex max-w-5xl flex-col gap-4">
        <Link
          to="/projeler"
          className="inline-flex min-h-[44px] items-center text-[14px] font-semibold"
        >
          ← Projelere dön
        </Link>
        <Kart className="flex flex-col gap-3">
          <p role="alert" className="m-0 text-[15px] font-medium text-hata">
            {hata}
          </p>
          <div>
            <Dugme tur="sade" onClick={() => void yukle()}>
              Tekrar dene
            </Dugme>
          </div>
        </Kart>
      </section>
    );
  }

  if (proje && proje.tur !== 'ders') {
    return (
      <section className="mx-auto flex max-w-4xl flex-col gap-4">
        <Link
          to={`/projeler/${encodeURIComponent(proje.id)}`}
          className="inline-flex min-h-[44px] items-center text-[14px] font-semibold"
        >
          ← {proje.ad} sayfasına dön
        </Link>
        <Kart className="flex flex-col gap-2">
          <h1 className="m-0 text-[20px] font-bold text-metin">
            Haftalar yalnızca ders projelerinde kullanılır
          </h1>
          <p className="m-0 text-[15px] text-ikincil">
            Dersinin haftalarını eklemek için bir ders projesi açabilirsin.
          </p>
        </Kart>
      </section>
    );
  }

  if (!id || !veri) {
    return (
      <section className="mx-auto flex max-w-5xl flex-col gap-4">
        <Kart className="flex flex-col gap-3">
          <p role="alert" className="m-0 text-[15px] font-medium text-hata">
            {hata ?? 'Haftalar yüklenemedi.'}
          </p>
          <div>
            <Dugme tur="sade" onClick={() => void yukle()}>
              Tekrar dene
            </Dugme>
          </div>
        </Kart>
      </section>
    );
  }

  const projeBaslik = proje?.ad ?? id;
  const arsivli = Boolean(proje?.arsivli);
  const bos = veri.haftalar.length === 0;

  function duzenlemeyiAc() {
    setTaslak(veri!.haftalar.map((h) => taslakYap(haftadanGirdiye(h))));
    setIslemHatasi(null);
    setBildirim(null);
    setDuzenlemede(true);
  }

  function haftaEkle() {
    setTaslak((onceki) => {
      const sonraki = onceki.length > 0 ? Math.max(...onceki.map((h) => h.hafta)) + 1 : 1;
      return [...onceki, taslakYap({ hafta: sonraki, konu: '', kaynaklar: [], konular: [] })];
    });
  }

  return (
    <section aria-labelledby="ders-haftalari-baslik" className="mx-auto flex max-w-5xl flex-col gap-5">
      <header className="flex flex-wrap items-center gap-3 rounded-[18px] border border-cizgi bg-yuzey p-4 md:p-5">
        <Link
          to={`/projeler/${encodeURIComponent(id)}`}
          aria-label={`${projeBaslik} projesine dön`}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border border-cizgi text-metin no-underline hover:border-baglanti"
        >
          ←
        </Link>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[13px] font-semibold text-ikincil">{projeBaslik}</span>
          <h1 id="ders-haftalari-baslik" className="m-0 text-[22px] font-bold text-metin sm:text-[26px]">
            Haftalar
          </h1>
        </div>
        {!duzenlemede ? (
          <Dugme
            type="button"
            tur="sade"
            disabled={arsivli}
            title={arsivli ? 'Arşivli projede değişiklik yapılamaz' : undefined}
            onClick={duzenlemeyiAc}
          >
            Haftaları düzenle
          </Dugme>
        ) : null}
      </header>

      {bildirim ? (
        <Kart role="status" className="border-hata/30 bg-hata-zemin">
          <p className="m-0 text-[14px] font-medium text-hata">{bildirim}</p>
        </Kart>
      ) : null}

      {islemHatasi ? (
        <Kart role="alert" className="border-hata/30 bg-hata-zemin">
          <p className="m-0 text-[14px] font-medium text-hata">{islemHatasi}</p>
        </Kart>
      ) : null}

      {veri.sinavlar.length > 0 ? (
        <section aria-labelledby="sinav-kapsamlari-baslik" className="flex flex-col gap-2.5">
          <h2 id="sinav-kapsamlari-baslik" className="m-0 text-[17px] font-bold text-metin">
            Sınavlar ve kapsamları
          </h2>
          <div className="flex flex-col gap-2">
            {veri.sinavlar.map((sinav, i) => (
              <Kart key={`${sinav.tur}-${sinav.tarih}-${i}`} className="flex flex-col gap-0.5">
                <span className="text-[15px] font-semibold text-metin">{sinavSatiri(sinav)}</span>
                <span className="text-[13.5px] text-ikincil">
                  {sinav.kapsam?.trim() ? `Kapsam: ${sinav.kapsam}` : 'Kapsam belirtilmemiş'}
                </span>
              </Kart>
            ))}
          </div>
        </section>
      ) : null}

      {!duzenlemede ? (
        bos ? (
          <Kart className="flex flex-col gap-3.5">
            <p className="m-0 text-[15px] leading-relaxed text-metin">
              Haftaları eklersen bu dersteki kartları haftana ve sınav kapsamına göre daha doğru sıralayabilirim.
            </p>
            <label className="flex flex-col gap-1.5 text-[14px] font-semibold text-metin" htmlFor="hizli-hafta-metni">
              Haftaları hızlıca ekle
              <textarea
                id="hizli-hafta-metni"
                rows={5}
                value={hizliMetin}
                placeholder={'Her satıra bir hafta yaz\nÖrn. Kuruluş dönemi\nTımar sistemi'}
                onChange={(e) => setHizliMetin(e.target.value)}
                className="w-full rounded-[12px] border border-cizgi bg-zemin px-3.5 py-2.5 text-[15px] font-normal text-metin"
              />
              <span className="text-[12.5px] font-normal text-ikincil">
                Her satır bir hafta olacak; yapıştırıp ekleyebilirsin.
              </span>
            </label>
            <div className="flex flex-wrap gap-2">
              <Dugme
                type="button"
                disabled={cevrimdisi || kaydediliyor || arsivli}
                title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
                onClick={() => {
                  const haftalar = hizliGirisHaftalari(hizliMetin);
                  if (haftalar.length === 0) {
                    setIslemHatasi('Eklenecek hafta yok. Her satıra bir hafta yaz.');
                    return;
                  }
                  void kaydet(haftalar);
                }}
              >
                {kaydediliyor ? 'Kaydediliyor…' : 'Haftaları ekle'}
              </Dugme>
              <Dugme type="button" tur="sade" disabled={arsivli} onClick={duzenlemeyiAc}>
                Tek tek düzenle
              </Dugme>
            </div>
          </Kart>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {veri.haftalar.map((hafta) => (
              <HaftaKarti
                key={hafta.hafta}
                hafta={hafta}
                projeId={id}
                buHafta={veri.bu_hafta !== null && veri.bu_hafta === hafta.hafta}
              />
            ))}
          </div>
        )
      ) : (
        <div className="flex flex-col gap-3">
          {taslak.length === 0 ? (
            <p className="m-0 text-[14px] text-ikincil">Henüz hafta yok. Aşağıdan ilk haftayı ekleyebilirsin.</p>
          ) : (
            taslak.map((girdi) => (
              <HaftaDuzenlemeSatiri
                key={girdi.kimlik}
                girdi={girdi}
                projeId={id}
                ilkKaynakAdlari={kaynakAdlari(veri)}
                ilkKonuAdlari={konuAdlari(veri)}
                onDegistir={(yeni) =>
                  setTaslak((onceki) => onceki.map((h) => (h.kimlik === girdi.kimlik ? { ...yeni, kimlik: h.kimlik } : h)))
                }
                onSil={() => setTaslak((onceki) => onceki.filter((h) => h.kimlik !== girdi.kimlik))}
              />
            ))
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Dugme type="button" tur="sade" onClick={haftaEkle}>
              Hafta ekle
            </Dugme>
            <Dugme
              type="button"
              tur="sade"
              onClick={() => {
                setDuzenlemede(false);
                setIslemHatasi(null);
              }}
            >
              Vazgeç
            </Dugme>
            <Dugme
              type="button"
              disabled={cevrimdisi || kaydediliyor}
              title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
              onClick={() => void kaydet(taslak)}
            >
              {kaydediliyor ? 'Kaydediliyor…' : 'Kaydet'}
            </Dugme>
          </div>
        </div>
      )}
    </section>
  );
}

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ApiHatasi, type Proje } from '../../api';
import {
  KAYNAK_TURLERI,
  kaynagiGetir,
  kaynagiSil,
  kaynakAtifSayisiniGetir,
  kaynagiGuncelle,
  kaynagiYenidenIsle,
  kaynakDosyaAdresi,
  type KaynakDili,
  type KaynakGorunumu,
  type KaynakTuru,
  type KunyeGuncelleme,
  kaynakBasligi,
} from '../../api/kaynaklar';
import { Cip, Dugme, Maskot, OnayDiyalogu, useGeciciMaskot, useGecis } from '../../bilesenler';
import { BAGLANTI_GEREKLI, useCevrimdisi } from '../../cevrimdisi/useCevrimdisi';
import { KaynakKapagi } from './KaynakKapagi';
import { KaynakBilgisi } from './KaynakBilgisi';
import {
  KAYNAK_DILI_ETIKETLERI,
  KAYNAK_TURU_ETIKETLERI,
  cslMetinAlani,
  kaynakDurumOzeti,
  kismiIslemeAciklamasi,
  kunyeOzetiOlustur,
  teknikTerimleriSadelestir,
  yazarlarMetni,
} from './kutuphaneYardimcilari';
import './KaynakAyrintiPaneli.css';

export interface KaynakAyrintiPaneliOzellikleri {
  kaynak: KaynakGorunumu;
  projeler: Proje[];
  onGuncellendi: (guncel: KaynakGorunumu) => void;
  onGeri?: () => void;
  onSilindi: () => void;
}

type BirincilSecimi = '' | 'evet' | 'hayir';

function TurSimgesi({ tur }: { tur: KaynakTuru }) {
  if (tur === 'video') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 5h18v14H3zM10 9l5 3-5 3Z" />
      </svg>
    );
  }
  if (tur === 'kitap' || tur === 'bolum' || tur === 'tez') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14" />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 2h9l5 5v15H5ZM14 2v6h5M8 12h8m-8 4h6" />
    </svg>
  );
}

function DurumSimgesi({ ton }: { ton: 'yesil' | 'seftali' | 'hata' | 'sade' | 'pembe' }) {
  if (ton === 'hata' || ton === 'seftali') {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 7v6m0 4h.1" />
      </svg>
    );
  }
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7 12l3 3 7-7" />
    </svg>
  );
}

export function KaynakAyrintiPaneli({
  kaynak,
  projeler,
  onGuncellendi,
  onGeri,
  onSilindi,
}: KaynakAyrintiPaneliOzellikleri) {
  const cevrimdisi = useCevrimdisi();
  const [silmeAcik, setSilmeAcik] = useState(false);
  const [belgeSayisi, setBelgeSayisi] = useState<number | null | undefined>();
  const [duzenlemeAcik, setDuzenlemeAcik] = useState(false);
  const [baslik, setBaslik] = useState(kaynak.kunye.baslik);
  const [yazarlarGirdisi, setYazarlarGirdisi] = useState(
    (kaynak.kunye.yazarlar ?? []).join(', '),
  );
  const [yilGirdisi, setYilGirdisi] = useState(
    kaynak.kunye.yil !== null && kaynak.kunye.yil !== undefined
      ? String(kaynak.kunye.yil)
      : '',
  );
  const [tur, setTur] = useState<KaynakTuru>(kaynak.tur);
  const [dil, setDil] = useState<KaynakDili | ''>(kaynak.kunye.dil ?? '');
  const [birincil, setBirincil] = useState<BirincilSecimi>(
    kaynak.kunye.birincil === true
      ? 'evet'
      : kaynak.kunye.birincil === false
        ? 'hayir'
        : '',
  );
  const [yayinevi, setYayinevi] = useState(cslMetinAlani(kaynak.kunye.csl, 'publisher'));
  const [dergi, setDergi] = useState(cslMetinAlani(kaynak.kunye.csl, 'container-title'));
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [formHatasi, setFormHatasi] = useState<string | null>(null);

  const [yenidenIsleniyor, setYenidenIsleniyor] = useState(false);
  const [islemeHatasi, setIslemeHatasi] = useState<string | null>(null);

  const [secilenProjeId, setSecilenProjeId] = useState('');
  const [projeIslemde, setProjeIslemde] = useState(false);
  const [projeHatasi, setProjeHatasi] = useState<string | null>(null);

  const [atifKopyalandi, setAtifKopyalandi] = useState(false);
  const atifZamanlayiciRef = useRef<number | null>(null);

  useEffect(() => {
    // Liste arka planda yenilenirken açık formun üzerine yazma.
    if (duzenlemeAcik) return;
    setBaslik(kaynak.kunye.baslik);
    setYazarlarGirdisi((kaynak.kunye.yazarlar ?? []).join(', '));
    setYilGirdisi(
      kaynak.kunye.yil !== null && kaynak.kunye.yil !== undefined
        ? String(kaynak.kunye.yil)
        : '',
    );
    setTur(kaynak.tur);
    setDil(kaynak.kunye.dil ?? '');
    setBirincil(
      kaynak.kunye.birincil === true
        ? 'evet'
        : kaynak.kunye.birincil === false
          ? 'hayir'
          : '',
    );
    setYayinevi(cslMetinAlani(kaynak.kunye.csl, 'publisher'));
    setDergi(cslMetinAlani(kaynak.kunye.csl, 'container-title'));
    setFormHatasi(null);
    setProjeHatasi(null);
    setSecilenProjeId('');
    setAtifKopyalandi(false);
  }, [kaynak, duzenlemeAcik]);

  useEffect(() => {
    return () => {
      if (atifZamanlayiciRef.current !== null) {
        window.clearTimeout(atifZamanlayiciRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!silmeAcik) return;
    const denetleyici = new AbortController();
    kaynakAtifSayisiniGetir(kaynak.citekey, denetleyici.signal)
      .then(({ belge_sayisi }) => {
        if (!denetleyici.signal.aborted) setBelgeSayisi(belge_sayisi);
      })
      .catch(() => {
        if (!denetleyici.signal.aborted) setBelgeSayisi(null);
      });
    return () => denetleyici.abort();
  }, [kaynak.citekey, silmeAcik]);

  const [izlenen, setIzlenen] = useState<{ ilk: KaynakGorunumu; guncel: KaynakGorunumu }>();
  const durumOzeti = kaynakDurumOzeti(izlenen?.ilk === kaynak ? izlenen.guncel : kaynak);
  const suruyor = durumOzeti.yuzde !== undefined;
  const kismiAciklama = kismiIslemeAciklamasi(kaynak.kunye);
  const hatali = durumOzeti.ton === 'hata';
  const [hal, goster] = useGeciciMaskot('standart');
  useGecis(suruyor, (onceki, simdi) => {
    if (onceki && !simdi && !hatali) goster('alkis');
  });

  const guncellendiRef = useRef(onGuncellendi);
  useEffect(() => {
    guncellendiRef.current = onGuncellendi;
  });

  useEffect(() => {
    if (!suruyor) return;
    const denetleyici = new AbortController();
    let zaman: number;
    async function izle() {
      try {
        const guncel = await kaynagiGetir(kaynak.citekey, denetleyici.signal);
        if (denetleyici.signal.aborted) return;
        setIzlenen({ ilk: kaynak, guncel });
        if (kaynakDurumOzeti(guncel).yuzde === undefined) {
          guncellendiRef.current(guncel);
          return;
        }
      } catch {
        // Geçici bağlantı sorunlarında bir sonraki yoklamayı bekle.
      }
      if (!denetleyici.signal.aborted) zaman = window.setTimeout(izle, 1500);
    }
    zaman = window.setTimeout(izle, 1500);
    return () => {
      denetleyici.abort();
      window.clearTimeout(zaman);
    };
  }, [kaynak, suruyor]);

  const projeAdlari = new Map(projeler.map((proje) => [proje.id, proje.ad]));
  const baglanabilirProjeler = projeler.filter(
    (proje) => !proje.arsivli && !kaynak.alanlar.includes(proje.id),
  );
  const kunyeSatiri = kunyeOzetiOlustur(kaynak.kunye);
  const atifMetni = kunyeSatiri || kaynakBasligi(kaynak.kunye.baslik);
  const yayineviDegeri = cslMetinAlani(kaynak.kunye.csl, 'publisher');
  const dergiDegeri = cslMetinAlani(kaynak.kunye.csl, 'container-title');
  const yayinYeri = cslMetinAlani(kaynak.kunye.csl, 'publisher-place');
  const icindekiler = kaynak.icindekiler ?? [];

  async function atfiKopyala() {
    if (!atifMetni || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(atifMetni);
      setAtifKopyalandi(true);
      if (atifZamanlayiciRef.current !== null) {
        window.clearTimeout(atifZamanlayiciRef.current);
      }
      atifZamanlayiciRef.current = window.setTimeout(() => {
        setAtifKopyalandi(false);
        atifZamanlayiciRef.current = null;
      }, 2200);
    } catch {
      // Pano erişimi reddedilirse sessizce geç.
    }
  }

  async function kunyeKaydet(olay: FormEvent) {
    olay.preventDefault();
    const temizBaslik = baslik.trim();
    if (!temizBaslik) {
      setFormHatasi('Başlık boş bırakılamaz.');
      return;
    }

    let yil: number | null = null;
    const temizYil = yilGirdisi.trim();
    if (temizYil) {
      const sayi = Number.parseInt(temizYil, 10);
      if (!Number.isFinite(sayi) || String(sayi) !== temizYil || sayi < -9999 || sayi > 9999) {
        setFormHatasi('Geçerli bir yıl gir (ör. 1973).');
        return;
      }
      yil = sayi;
    }

    const yazarlar = yazarlarGirdisi
      .split(/[\n,;]/)
      .map((parca) => parca.trim())
      .filter(Boolean);

    const yeniCsl: Record<string, unknown> = { ...(kaynak.kunye.csl ?? {}) };
    if (yayinevi.trim()) {
      yeniCsl.publisher = yayinevi.trim();
    } else {
      delete yeniCsl.publisher;
    }
    if (dergi.trim()) {
      yeniCsl['container-title'] = dergi.trim();
    } else {
      delete yeniCsl['container-title'];
    }

    const guncelleme: KunyeGuncelleme = {
      baslik: temizBaslik,
      yazarlar,
      yil,
      tur,
      dil: dil || null,
      birincil: birincil === 'evet' ? true : birincil === 'hayir' ? false : null,
      csl: yeniCsl,
      kunye_eksik: false,
    };

    setKaydediliyor(true);
    setFormHatasi(null);
    try {
      const guncel = await kaynagiGuncelle(kaynak.citekey, guncelleme);
      onGuncellendi(guncel);
      setDuzenlemeAcik(false);
    } catch (err) {
      setFormHatasi(
        err instanceof ApiHatasi
          ? teknikTerimleriSadelestir(err.mesaj)
          : 'Künye güncellenemedi.',
      );
    } finally {
      setKaydediliyor(false);
    }
  }

  async function yenidenIsle() {
    setYenidenIsleniyor(true);
    setIslemeHatasi(null);
    try {
      await kaynagiYenidenIsle(kaynak.citekey);
      onGuncellendi(await kaynagiGetir(kaynak.citekey));
    } catch (err) {
      setIslemeHatasi(
        err instanceof ApiHatasi
          ? teknikTerimleriSadelestir(err.mesaj)
          : 'Kaynak yeniden işlenemedi.',
      );
    } finally {
      setYenidenIsleniyor(false);
    }
  }

  async function projeBagla() {
    if (!secilenProjeId) return;
    setProjeIslemde(true);
    setProjeHatasi(null);
    try {
      const yeniAlanlar = Array.from(new Set([...kaynak.alanlar, secilenProjeId]));
      const guncel = await kaynagiGuncelle(kaynak.citekey, { alanlar: yeniAlanlar });
      onGuncellendi(guncel);
      setSecilenProjeId('');
    } catch (err) {
      setProjeHatasi(
        err instanceof ApiHatasi
          ? teknikTerimleriSadelestir(err.mesaj)
          : 'Proje bağlanamadı.',
      );
    } finally {
      setProjeIslemde(false);
    }
  }

  async function projeCikar(projeId: string) {
    setProjeIslemde(true);
    setProjeHatasi(null);
    try {
      const yeniAlanlar = kaynak.alanlar.filter((id) => id !== projeId);
      const guncel = await kaynagiGuncelle(kaynak.citekey, { alanlar: yeniAlanlar });
      onGuncellendi(guncel);
    } catch (err) {
      setProjeHatasi(
        err instanceof ApiHatasi
          ? teknikTerimleriSadelestir(err.mesaj)
          : 'Proje bağlantısı kaldırılamadı.',
      );
    } finally {
      setProjeIslemde(false);
    }
  }

  return (
    <aside
      aria-labelledby="kaynak-ayrinti-baslik"
      className="kaynak-ayrinti-panel"
    >
      <div className="kaynak-ayrinti-kart">
        <KaynakKapagi kaynak={kaynak} buyuk onGeri={onGeri} />

        <div className="kaynak-ayrinti-govde">
          <div className="kaynak-ayrinti-ust-bilgi">
            <span className="kaynak-ayrinti-tur">
              <TurSimgesi tur={kaynak.tur} />
              <span>{KAYNAK_TURU_ETIKETLERI[kaynak.tur]}</span>
            </span>

            <div className="kaynak-ayrinti-durum-grup">
              <span className="kaynak-ayrinti-durum" data-ton={durumOzeti.ton}>
                <DurumSimgesi ton={durumOzeti.ton} />
                <span>{durumOzeti.etiket}</span>
              </span>
              <Maskot hal={hatali ? 'sasirmis' : suruyor ? 'okuyor' : hal} boyut={32} dekoratif />
            </div>
          </div>

          <div className="kaynak-ayrinti-baslik-blok">
            <h2 id="kaynak-ayrinti-baslik" className="kaynak-ayrinti-baslik">
              {kaynakBasligi(kaynak.kunye.baslik)}
            </h2>
            <p className="kaynak-ayrinti-yazar">
              {[yazarlarMetni(kaynak.kunye.yazarlar), kaynak.kunye.yil]
                .filter(Boolean)
                .join(' · ') || 'Yazar veya yıl bilgisi yok'}
            </p>
            {kaynak.kunye.birincil === true || kaynak.kunye.birincil === false ? (
              <div className="kaynak-ayrinti-etiketler">
                {kaynak.kunye.birincil === true ? <Cip ton="yesil">Birincil</Cip> : null}
                {kaynak.kunye.birincil === false ? <Cip ton="sade">İkincil</Cip> : null}
              </div>
            ) : null}
          </div>

          <div className="kaynak-ayrinti-eylemler">
            <Link
              to={`/okuyucu/kaynak/${encodeURIComponent(kaynak.citekey)}`}
              className="kaynak-ayrinti-oku"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14" />
              </svg>
              <span>Oku</span>
            </Link>

            <button
              type="button"
              className="kaynak-ayrinti-atif"
              onClick={() => void atfiKopyala()}
              disabled={!atifMetni}
              title="Künye atfını kopyala"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M9 9h12v12H9zM15 6V3H3v12h3" />
              </svg>
              <span>{atifKopyalandi ? 'Kopyalandı' : 'Atıf'}</span>
            </button>
          </div>

          {kaynak.kunye.kunye_eksik ? (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-[var(--renk-seftali-kart-cizgi)] bg-[var(--renk-seftali-kart-zemin)] px-3.5 py-2.5"
            >
              <span className="text-[13px] font-semibold text-seftali-metin">
                Künye eksik — başlık, yazar veya yıl bilgilerini tamamlayabilirsin.
              </span>
              {!duzenlemeAcik ? (
                <Dugme
                  type="button"
                  tur="sade"
                  onClick={() => setDuzenlemeAcik(true)}
                  className="min-h-[44px] px-3 text-[13px]"
                >
                  Künyeyi düzelt
                </Dugme>
              ) : null}
            </div>
          ) : null}

          {kismiAciklama ? (
            <div
              role="note"
              aria-label="Neden kısmen işlendi"
              className="flex flex-col gap-1 rounded-[12px] border border-cizgi bg-zemin p-3 text-[13px] leading-relaxed"
            >
              <span className="font-semibold text-metin">Neden kısmen işlendi?</span>
              <span className="text-metin">{kismiAciklama.neden}</span>
              <span className="text-ikincil">{kismiAciklama.oneri}</span>
            </div>
          ) : null}

          {durumOzeti.yuzde !== undefined || durumOzeti.aciklama ? (
            <div className="flex flex-col gap-1.5 rounded-[12px] border border-cizgi bg-zemin p-3">
              <div className="flex items-center justify-between gap-2 text-[13px]">
                <span className="font-semibold text-metin">
                  {durumOzeti.aciklama ?? durumOzeti.etiket}
                </span>
                {durumOzeti.yuzde !== undefined ? (
                  <span className="font-bold text-yesil-metin">%{durumOzeti.yuzde}</span>
                ) : null}
              </div>
              {hatali ? (
                <Dugme
                  type="button"
                  tur="sade"
                  onClick={() => void yenidenIsle()}
                  disabled={cevrimdisi || yenidenIsleniyor}
                  title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
                  className="min-h-[44px] self-start px-3 text-[13px]"
                >
                  {yenidenIsleniyor ? 'Başlatılıyor…' : 'Yeniden işle'}
                </Dugme>
              ) : null}
              {islemeHatasi ? (
                <p role="alert" className="m-0 text-[13px] font-semibold text-hata">
                  {islemeHatasi}
                </p>
              ) : null}
              {durumOzeti.yuzde !== undefined ? (
                <div
                  role="progressbar"
                  aria-label="Kaynak işleme ilerlemesi"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={durumOzeti.yuzde}
                  className="h-2 w-full overflow-hidden rounded-full bg-yuzey"
                >
                  <div
                    className="h-full rounded-full bg-fistik transition-all"
                    style={{ width: `${durumOzeti.yuzde}%` }}
                  />
                </div>
              ) : null}
            </div>
          ) : null}

          <div hidden={duzenlemeAcik}>
            <KaynakBilgisi key={kaynak.citekey} kaynak={kaynak} />
          </div>
          {!duzenlemeAcik ? (
            <section aria-label="Künye bilgileri" className="kaynak-ayrinti-bolum">
              <h3 className="kaynak-ayrinti-bolum-baslik">Künye</h3>

              {kunyeSatiri ? (
                <p className="kaynak-ayrinti-kunye-ozet">{kunyeSatiri}</p>
              ) : null}

              <dl className="kaynak-ayrinti-dl">
                <dt>Tür</dt>
                <dd>{KAYNAK_TURU_ETIKETLERI[kaynak.tur]}</dd>

                {kaynak.kunye.dil ? (
                  <>
                    <dt>Dil</dt>
                    <dd>{KAYNAK_DILI_ETIKETLERI[kaynak.kunye.dil]}</dd>
                  </>
                ) : null}

                {yayineviDegeri ? (
                  <>
                    <dt>Yayınevi</dt>
                    <dd>{yayineviDegeri}</dd>
                  </>
                ) : null}

                {dergiDegeri ? (
                  <>
                    <dt>Yayın / Dergi</dt>
                    <dd>{dergiDegeri}</dd>
                  </>
                ) : null}

                {yayinYeri ? (
                  <>
                    <dt>Yayın yeri</dt>
                    <dd>{yayinYeri}</dd>
                  </>
                ) : null}

                {kaynak.kunye.url ? (
                  <>
                    <dt>Bağlantı</dt>
                    <dd className="truncate">
                      <a
                        href={kaynak.kunye.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline"
                      >
                        {kaynak.kunye.url}
                      </a>
                    </dd>
                  </>
                ) : null}
              </dl>
            </section>
          ) : (
            <form onSubmit={kunyeKaydet} className="kaynak-ayrinti-bolum">
              <h3 className="m-0 text-[15px] font-bold text-metin">Künyeyi düzelt</h3>

              <label className="flex flex-col gap-1 text-[13px] font-semibold text-metin">
                Başlık
                <input
                  type="text"
                  value={baslik}
                  onChange={(e) => setBaslik(e.target.value)}
                  maxLength={500}
                  className="min-h-[44px] rounded-[12px] border border-cizgi bg-zemin px-3 text-[14px] font-normal text-metin"
                />
              </label>

              <label className="flex flex-col gap-1 text-[13px] font-semibold text-metin">
                Yazarlar (virgülle ayır)
                <input
                  type="text"
                  value={yazarlarGirdisi}
                  onChange={(e) => setYazarlarGirdisi(e.target.value)}
                  placeholder="Örn. Halil İnalcık, Ömer Lütfi Barkan"
                  className="min-h-[44px] rounded-[12px] border border-cizgi bg-zemin px-3 text-[14px] font-normal text-metin"
                />
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-[13px] font-semibold text-metin">
                  Yıl
                  <input
                    type="text"
                    inputMode="numeric"
                    value={yilGirdisi}
                    onChange={(e) => setYilGirdisi(e.target.value)}
                    placeholder="1973"
                    className="min-h-[44px] rounded-[12px] border border-cizgi bg-zemin px-3 text-[14px] font-normal text-metin"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[13px] font-semibold text-metin">
                  Tür
                  <select
                    value={tur}
                    onChange={(e) => setTur(e.target.value as KaynakTuru)}
                    className="min-h-[44px] rounded-[12px] border border-cizgi bg-zemin px-3 text-[14px] font-normal text-metin"
                  >
                    {KAYNAK_TURLERI.map((secenek) => (
                      <option key={secenek} value={secenek}>
                        {KAYNAK_TURU_ETIKETLERI[secenek]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-[13px] font-semibold text-metin">
                  Dil
                  <select
                    value={dil}
                    onChange={(e) => setDil(e.target.value as KaynakDili | '')}
                    className="min-h-[44px] rounded-[12px] border border-cizgi bg-zemin px-3 text-[14px] font-normal text-metin"
                  >
                    <option value="">Belirtilmedi</option>
                    <option value="tr">Türkçe</option>
                    <option value="en">İngilizce</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-[13px] font-semibold text-metin">
                  Kaynak niteliği
                  <select
                    value={birincil}
                    onChange={(e) => setBirincil(e.target.value as BirincilSecimi)}
                    className="min-h-[44px] rounded-[12px] border border-cizgi bg-zemin px-3 text-[14px] font-normal text-metin"
                  >
                    <option value="">Belirtilmedi</option>
                    <option value="evet">Birincil kaynak</option>
                    <option value="hayir">İkincil kaynak</option>
                  </select>
                </label>
              </div>

              <label className="flex flex-col gap-1 text-[13px] font-semibold text-metin">
                Yayınevi
                <input
                  type="text"
                  value={yayinevi}
                  onChange={(e) => setYayinevi(e.target.value)}
                  placeholder="Örn. Türk Tarih Kurumu"
                  className="min-h-[44px] rounded-[12px] border border-cizgi bg-zemin px-3 text-[14px] font-normal text-metin"
                />
              </label>

              <label className="flex flex-col gap-1 text-[13px] font-semibold text-metin">
                Dergi veya derleme kitap
                <input
                  type="text"
                  value={dergi}
                  onChange={(e) => setDergi(e.target.value)}
                  placeholder="İsteğe bağlı"
                  className="min-h-[44px] rounded-[12px] border border-cizgi bg-zemin px-3 text-[14px] font-normal text-metin"
                />
              </label>

              {formHatasi ? (
                <div
                  role="alert"
                  className="rounded-[12px] bg-hata-zemin px-3 py-2 text-[13px] font-medium text-hata"
                >
                  {formHatasi}
                </div>
              ) : null}

              <div className="flex justify-end gap-2">
                <Dugme
                  type="button"
                  tur="sade"
                  onClick={() => {
                    setDuzenlemeAcik(false);
                    setFormHatasi(null);
                  }}
                  disabled={kaydediliyor}
                >
                  Vazgeç
                </Dugme>
                <Dugme
                  type="submit"
                  disabled={cevrimdisi || kaydediliyor}
                  aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined}
                  title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
                >
                  {kaydediliyor ? 'Kaydediliyor…' : 'Kaydet'}
                </Dugme>
              </div>
            </form>
          )}

          {icindekiler.length > 0 ? (
            <section aria-label="İçindekiler" className="kaynak-ayrinti-bolum">
              <h3 className="kaynak-ayrinti-bolum-baslik">İçindekiler</h3>
              <ul className="kaynak-ayrinti-icindekiler">
                {icindekiler.slice(0, 8).map((oge, indeks) => (
                  <li key={`${oge.baslik}-${indeks}`}>
                    <span>{oge.baslik}</span>
                    {oge.sayfa ? (
                      <span className="kaynak-ayrinti-icindekiler-sayfa">s. {oge.sayfa}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section aria-label="Bağlı projeler" className="kaynak-ayrinti-bolum">
            <h3 className="kaynak-ayrinti-bolum-baslik">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M2 6q0-2 2-2h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2Z" />
              </svg>
              <span>Bağlı projeler</span>
            </h3>
            {kaynak.alanlar.length === 0 ? (
              <p className="m-0 text-[13px] text-ikincil">Henüz bir projeye bağlı değil.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {kaynak.alanlar.map((projeId) => {
                  const projeAdi = projeAdlari.get(projeId) ?? projeId;
                  return (
                    <span
                      key={projeId}
                      className="inline-flex items-center gap-1 rounded-full bg-toz-pembe py-1 pl-3 pr-1.5 text-[12px] font-semibold text-toz-pembe-metin"
                    >
                      <span>{projeAdi}</span>
                      <button
                        type="button"
                        disabled={cevrimdisi || projeIslemde}
                        aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined}
                        title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
                        onClick={() => void projeCikar(projeId)}
                        aria-label={`${projeAdi} projesinden çıkar`}
                        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border-none bg-transparent text-[14px] text-toz-pembe-metin hover:bg-black/10 disabled:opacity-50"
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            {baglanabilirProjeler.length > 0 ? (
              <div className="flex items-center gap-2">
                <select
                  aria-label="Projeye bağla"
                  value={secilenProjeId}
                  onChange={(e) => setSecilenProjeId(e.target.value)}
                  disabled={projeIslemde}
                  className="min-h-[44px] min-w-0 flex-1 rounded-[12px] border border-cizgi bg-zemin px-3 text-[13px] text-metin"
                >
                  <option value="">Proje seç…</option>
                  {baglanabilirProjeler.map((proje) => (
                    <option key={proje.id} value={proje.id}>
                      {proje.ad}
                    </option>
                  ))}
                </select>
                <Dugme
                  type="button"
                  tur="sade"
                  disabled={cevrimdisi || projeIslemde || !secilenProjeId}
                  aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined}
                  title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
                  onClick={() => void projeBagla()}
                  className="min-h-[44px] px-3.5 text-[13px]"
                >
                  Bağla
                </Dugme>
              </div>
            ) : null}

            {projeHatasi ? (
              <p role="alert" className="m-0 text-[13px] font-medium text-hata">
                {projeHatasi}
              </p>
            ) : null}
          </section>

          <div className="kaynak-ayrinti-alt-eylemler">
            <div className="kaynak-ayrinti-ikincil-satir">
              {kaynak.kunye.dosya ? (
                <a
                  href={kaynakDosyaAdresi(kaynak.citekey)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-[12px] border border-cizgi bg-zemin px-4 text-[14px] font-semibold text-metin no-underline transition-colors hover:border-baglanti hover:text-metin"
                >
                  Özgün dosyayı aç
                </a>
              ) : null}

              {!duzenlemeAcik ? (
                <Dugme
                  type="button"
                  tur="sade"
                  onClick={() => setDuzenlemeAcik(true)}
                  className="flex-1 px-4 text-[14px]"
                >
                  Künyeyi düzelt
                </Dugme>
              ) : null}
            </div>

            <Dugme
              tur="sade"
              disabled={cevrimdisi || yenidenIsleniyor || kaydediliyor || projeIslemde}
              onClick={() => {
                setBelgeSayisi(undefined);
                setSilmeAcik(true);
              }}
            >
              Kaynağı sil
            </Dugme>
          </div>
        </div>
      </div>

      {silmeAcik ? (
        <OnayDiyalogu
          baslik="Kaynağı sil"
          aciklama={
            <>
              <p className="m-0">“{kaynakBasligi(kaynak.kunye.baslik)}”, kaynak notu ve bu kaynağa ait dosyalar silinecek.</p>
              <p className="my-2">Notlarındaki atıflar kalır ama artık açılmaz.</p>
              <p className="m-0" role="status">
                {belgeSayisi === undefined
                  ? 'Atıflar sayılıyor…'
                  : belgeSayisi === null
                    ? 'Atıf sayısı alınamadı.'
                    : `Bu kaynağa ${belgeSayisi} belgede atıf var.`}
              </p>
            </>
          }
          onayMetni="Kaynağı sil"
          onayEngelli={belgeSayisi === undefined}
          onKapat={() => setSilmeAcik(false)}
          onOnay={async () => {
            await kaynagiSil(kaynak.citekey);
            onSilindi();
          }}
        />
      ) : null}
    </aside>
  );
}

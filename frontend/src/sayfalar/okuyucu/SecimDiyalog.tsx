import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { ApiHatasi, projeleriGetir, type Proje } from '../../api';
import { Dugme } from '../../bilesenler';
import { dersHaftalariniGetir } from './api';
import type { SecimTaslagi } from './VurguCubugu';
import type { DersKonuSecenegi } from './tipler';

function hataMesaji(err: unknown, varsayilan: string): string {
  if (err instanceof ApiHatasi) return err.mesaj;
  if (err instanceof Error && err.message) return err.message;
  return varsayilan;
}

function SecimDiyalogCercesi({
  baslik,
  sayfa,
  alinti,
  mesgul,
  onKapat,
  children,
}: {
  baslik: string;
  sayfa: string | null;
  alinti: string;
  mesgul: boolean;
  onKapat: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const tusDinle = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !mesgul) onKapat();
    };
    window.addEventListener('keydown', tusDinle);
    return () => window.removeEventListener('keydown', tusDinle);
  }, [mesgul, onKapat]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !mesgul) onKapat();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={baslik}
        className="flex max-h-[88dvh] w-full max-w-lg flex-col gap-3 overflow-auto rounded-t-[22px] border border-cizgi bg-yuzey p-5 text-metin shadow-xl sm:rounded-[var(--yaricap-kart)]"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="m-0 text-base font-extrabold text-metin">{baslik}</h2>
            {sayfa ? (
              <span className="mt-0.5 block text-xs font-semibold text-ikincil">{sayfa}</span>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onKapat}
            disabled={mesgul}
            aria-label="Kapat"
            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[var(--yaricap-dugme-kucuk)] border border-cizgi bg-zemin text-sm font-bold text-metin hover:border-bordo disabled:opacity-50"
          >
            ✕
          </button>
        </div>

        <blockquote className="m-0 rounded-[var(--yaricap-dugme-kucuk)] border-l-4 border-bordo bg-zemin px-3.5 py-2.5 text-sm italic text-metin">
          {alinti.length > 260 ? `${alinti.slice(0, 260)}…` : alinti}
        </blockquote>

        {children}
      </div>
    </div>
  );
}

const alanSinifi =
  'w-full rounded-[var(--yaricap-dugme-kucuk)] border border-cizgi bg-zemin px-3 py-2.5 text-sm text-metin placeholder:text-ikincil focus:border-bordo focus:outline-none';
const etiketSinifi = 'mb-1 block text-xs font-bold text-ikincil';

export interface KartaCevirDiyaloguOzellikleri {
  secim: SecimTaslagi;
  onKapat: () => void;
  onKaydet: (veri: {
    projeId: string;
    soru: string;
    cevap: string;
    konuId: string | null;
  }) => Promise<void>;
}

/**
 * Seçimi tekrar kartına çevirir: cevap alanı alıntıyla dolu gelir, soru elle
 * yazılır; ders ve isteğe bağlı konu seçilir (sözleşme §3, görev F4).
 */
export function KartaCevirDiyalogu({ secim, onKapat, onKaydet }: KartaCevirDiyaloguOzellikleri) {
  const [dersler, setDersler] = useState<Proje[]>([]);
  const [dersYukleniyor, setDersYukleniyor] = useState(true);
  const [projeHatasi, setProjeHatasi] = useState<string | null>(null);
  const [dersId, setDersId] = useState('');
  const [konular, setKonular] = useState<DersKonuSecenegi[]>([]);
  const [konuId, setKonuId] = useState('');
  const [soru, setSoru] = useState('');
  const [cevap, setCevap] = useState(secim.alinti);
  const [mesgul, setMesgul] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  useEffect(() => {
    let iptal = false;
    projeleriGetir()
      .then((liste) => {
        if (!iptal) {
          setDersler((Array.isArray(liste) ? liste : []).filter((p) => p.tur === 'ders' && !p.arsivli));
        }
      })
      .catch((err: unknown) => {
        if (!iptal) setProjeHatasi(hataMesaji(err, 'Dersler alınamadı.'));
      })
      .finally(() => {
        if (!iptal) setDersYukleniyor(false);
      });
    return () => {
      iptal = true;
    };
  }, []);

  useEffect(() => {
    setKonuId('');
    setKonular([]);
    if (!dersId) return;
    const denetleyici = new AbortController();
    dersHaftalariniGetir(dersId, denetleyici.signal)
      .then((yanit) => {
        if (denetleyici.signal.aborted) return;
        const gorulen = new Map<string, DersKonuSecenegi>();
        for (const hafta of yanit?.haftalar ?? []) {
          for (const konu of hafta?.konular ?? []) {
            if (konu?.id && !gorulen.has(konu.id)) {
              gorulen.set(konu.id, { id: konu.id, baslik: konu.baslik?.trim() || konu.id });
            }
          }
        }
        setKonular(Array.from(gorulen.values()));
      })
      .catch(() => {
        // Konu seçimi isteğe bağlıdır; konu listesi alınamazsa kartsız devam edilir.
        if (!denetleyici.signal.aborted) setKonular([]);
      });
    return () => denetleyici.abort();
  }, [dersId]);

  const gonderilebilir =
    dersId !== '' && soru.trim() !== '' && cevap.trim() !== '' && !mesgul;

  const formuGonder = async (e: FormEvent) => {
    e.preventDefault();
    if (!gonderilebilir) return;
    setMesgul(true);
    setHata(null);
    try {
      await onKaydet({
        projeId: dersId,
        soru: soru.trim(),
        cevap: cevap.trim(),
        konuId: konuId || null,
      });
      onKapat();
    } catch (err) {
      setHata(hataMesaji(err, 'Kart kaydedilemedi.'));
    } finally {
      setMesgul(false);
    }
  };

  return (
    <SecimDiyalogCercesi
      baslik="Karta çevir"
      sayfa={secim.sayfa}
      alinti={secim.alinti}
      mesgul={mesgul}
      onKapat={onKapat}
    >
      <form onSubmit={(e) => void formuGonder(e)} className="flex flex-col gap-3">
        <div>
          <label htmlFor="kart-cevir-soru" className={etiketSinifi}>
            Soru
          </label>
          <textarea
            id="kart-cevir-soru"
            rows={2}
            autoFocus
            value={soru}
            disabled={mesgul}
            onChange={(e) => setSoru(e.target.value)}
            placeholder="Bu alıntıdan ne sorulacak?"
            className={alanSinifi}
          />
        </div>

        <div>
          <label htmlFor="kart-cevir-cevap" className={etiketSinifi}>
            Cevap
          </label>
          <textarea
            id="kart-cevir-cevap"
            rows={4}
            value={cevap}
            disabled={mesgul}
            onChange={(e) => setCevap(e.target.value)}
            className={alanSinifi}
          />
        </div>

        <div>
          <label htmlFor="kart-cevir-ders" className={etiketSinifi}>
            Ders
          </label>
          <select
            id="kart-cevir-ders"
            value={dersId}
            disabled={mesgul || dersYukleniyor}
            onChange={(e) => setDersId(e.target.value)}
            className={`${alanSinifi} min-h-[44px]`}
          >
            <option value="">{dersYukleniyor ? 'Dersler yükleniyor…' : 'Ders seç'}</option>
            {dersler.map((ders) => (
              <option key={ders.id} value={ders.id}>
                {ders.ad}
              </option>
            ))}
          </select>
          {!dersYukleniyor && !projeHatasi && dersler.length === 0 ? (
            <p className="mt-1 text-xs text-ikincil">
              Kart eklemek için önce bir ders projesi aç.
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor="kart-cevir-konu" className={etiketSinifi}>
            Konu (isteğe bağlı)
          </label>
          <select
            id="kart-cevir-konu"
            value={konuId}
            disabled={mesgul || !dersId}
            onChange={(e) => setKonuId(e.target.value)}
            className={`${alanSinifi} min-h-[44px]`}
          >
            <option value="">Konusuz</option>
            {konular.map((konu) => (
              <option key={konu.id} value={konu.id}>
                {konu.baslik}
              </option>
            ))}
          </select>
        </div>

        {projeHatasi ? (
          <p role="alert" className="m-0 text-sm font-medium text-hata">
            {projeHatasi}
          </p>
        ) : null}
        {hata ? (
          <p role="alert" className="m-0 text-sm font-medium text-hata">
            {hata}
          </p>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Dugme tur="sade" disabled={mesgul} onClick={onKapat}>
            Vazgeç
          </Dugme>
          <Dugme type="submit" disabled={!gonderilebilir}>
            {mesgul ? 'Kaydediliyor…' : 'Kartı ekle'}
          </Dugme>
        </div>
      </form>
    </SecimDiyalogCercesi>
  );
}

export interface KanitaEkleDiyaloguOzellikleri {
  secim: SecimTaslagi;
  onKapat: () => void;
  onEkle: (projeId: string, aciklama: string) => Promise<{ zaten_var?: boolean } | void>;
}

/** Seçimi (vurguyu) bir yazım projesinin kanıtlarına ekler (sözleşme §6). */
export function KanitaEkleDiyalogu({ secim, onKapat, onEkle }: KanitaEkleDiyaloguOzellikleri) {
  const [projeler, setProjeler] = useState<Proje[]>([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [projeHatasi, setProjeHatasi] = useState<string | null>(null);
  const [projeId, setProjeId] = useState('');
  const [aciklama, setAciklama] = useState('');
  const [mesgul, setMesgul] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  useEffect(() => {
    let iptal = false;
    projeleriGetir()
      .then((liste) => {
        if (!iptal) {
          setProjeler(
            (Array.isArray(liste) ? liste : []).filter((p) => p.tur === 'yazim' && !p.arsivli),
          );
        }
      })
      .catch((err: unknown) => {
        if (!iptal) setProjeHatasi(hataMesaji(err, 'Yazım projeleri alınamadı.'));
      })
      .finally(() => {
        if (!iptal) setYukleniyor(false);
      });
    return () => {
      iptal = true;
    };
  }, []);

  const gonderilebilir = projeId !== '' && !mesgul;

  const formuGonder = async (e: FormEvent) => {
    e.preventDefault();
    if (!gonderilebilir) return;
    setMesgul(true);
    setHata(null);
    try {
      await onEkle(projeId, aciklama.trim());
      onKapat();
    } catch (err) {
      setHata(hataMesaji(err, 'Kanıt eklenemedi.'));
    } finally {
      setMesgul(false);
    }
  };

  return (
    <SecimDiyalogCercesi
      baslik="Yazıma kanıt ekle"
      sayfa={secim.sayfa}
      alinti={secim.alinti}
      mesgul={mesgul}
      onKapat={onKapat}
    >
      <form onSubmit={(e) => void formuGonder(e)} className="flex flex-col gap-3">
        <div>
          <label htmlFor="kanit-yazim-projesi" className={etiketSinifi}>
            Yazım projesi
          </label>
          <select
            id="kanit-yazim-projesi"
            autoFocus
            value={projeId}
            disabled={mesgul || yukleniyor}
            onChange={(e) => setProjeId(e.target.value)}
            className={`${alanSinifi} min-h-[44px]`}
          >
            <option value="">{yukleniyor ? 'Yazım projeleri yükleniyor…' : 'Yazım projesi seç'}</option>
            {projeler.map((proje) => (
              <option key={proje.id} value={proje.id}>
                {proje.ad}
              </option>
            ))}
          </select>
          {!yukleniyor && !projeHatasi && projeler.length === 0 ? (
            <p className="mt-1 text-xs text-ikincil">
              Kanıt eklemek için önce bir yazım projesi aç.
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor="kanit-aciklama" className={etiketSinifi}>
            Açıklama (isteğe bağlı)
          </label>
          <input
            id="kanit-aciklama"
            type="text"
            value={aciklama}
            disabled={mesgul}
            onChange={(e) => setAciklama(e.target.value)}
            placeholder="Bu kanıt neyi destekliyor?"
            className={`${alanSinifi} min-h-[44px]`}
          />
        </div>

        {projeHatasi ? (
          <p role="alert" className="m-0 text-sm font-medium text-hata">
            {projeHatasi}
          </p>
        ) : null}
        {hata ? (
          <p role="alert" className="m-0 text-sm font-medium text-hata">
            {hata}
          </p>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Dugme tur="sade" disabled={mesgul} onClick={onKapat}>
            Vazgeç
          </Dugme>
          <Dugme type="submit" disabled={!gonderilebilir}>
            {mesgul ? 'Ekleniyor…' : 'Kanıtı ekle'}
          </Dugme>
        </div>
      </form>
    </SecimDiyalogCercesi>
  );
}

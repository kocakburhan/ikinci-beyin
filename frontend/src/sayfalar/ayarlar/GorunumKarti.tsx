import { useEffect, useState, type FormEvent } from 'react';
import { ApiHatasi } from '../../api/istemci';
import { Dugme, Kart, useKullaniciAdi, useMaskotAdi } from '../../bilesenler';
import { useTema, type TemaSecimi } from '../../tema/tema';
import {
  kayitliYaziBoyutunuOku,
  yaziBoyutunuKaydet,
  type YaziBoyutu,
} from '../../tema/yaziBoyutu';

const YAZI_BOYUTU_SECENEKLERI: Array<{ deger: YaziBoyutu; etiket: string }> = [
  { deger: 'normal', etiket: 'Normal' },
  { deger: 'buyuk', etiket: 'Büyük' },
  { deger: 'cok-buyuk', etiket: 'Çok büyük' },
];

const TEMA_SECENEKLERI: Array<{ deger: TemaSecimi; etiket: string }> = [
  { deger: 'acik', etiket: 'Açık' },
  { deger: 'koyu', etiket: 'Koyu' },
  { deger: 'cihaza-uy', etiket: 'Cihaza uy' },
];

function TemaOnizleme({ tur }: { tur: TemaSecimi }) {
  if (tur === 'acik') {
    return (
      <svg width="100%" height="58" viewBox="0 0 120 58" preserveAspectRatio="none" aria-hidden="true">
        <rect width="120" height="58" rx="8" fill="#FBF4F1" />
        <rect x="8" y="8" width="104" height="14" rx="4" fill="#FFFFFF" />
        <rect x="8" y="28" width="60" height="8" rx="4" fill="#8E2C48" />
        <rect x="8" y="42" width="80" height="6" rx="3" fill="#F4C2CE" />
      </svg>
    );
  }
  if (tur === 'koyu') {
    return (
      <svg width="100%" height="58" viewBox="0 0 120 58" preserveAspectRatio="none" aria-hidden="true">
        <rect width="120" height="58" rx="8" fill="#1E1719" />
        <rect x="8" y="8" width="104" height="14" rx="4" fill="#2A2024" />
        <rect x="8" y="28" width="60" height="8" rx="4" fill="#B0405F" />
        <rect x="8" y="42" width="80" height="6" rx="3" fill="#4A2733" />
      </svg>
    );
  }
  return (
    <svg width="100%" height="58" viewBox="0 0 120 58" preserveAspectRatio="none" aria-hidden="true">
      <rect width="120" height="58" rx="8" fill="#FBF4F1" />
      <path d="M60 0H112a8 8 0 0 1 8 8V50a8 8 0 0 1-8 8H60z" fill="#1E1719" />
      <rect x="8" y="8" width="52" height="14" rx="4" fill="#FFFFFF" />
      <rect x="60" y="8" width="52" height="14" rx="4" fill="#2A2024" />
      <rect x="8" y="28" width="52" height="8" rx="4" fill="#8E2C48" />
      <rect x="60" y="28" width="8" height="8" rx="4" fill="#B0405F" />
    </svg>
  );
}

/**
 * Ayarlar ekranındaki gerçek tema bağlamına bağlı Görünüm kartı.
 */
export function GorunumKarti() {
  const { secim, secimiAyarla } = useTema();
  const { ad, kaydet } = useMaskotAdi();
  const [yaziBoyutu, setYaziBoyutu] = useState<YaziBoyutu>(kayitliYaziBoyutunuOku);
  const [adDegeri, setAdDegeri] = useState(ad ?? '');
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [onayMesaji, setOnayMesaji] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  useEffect(() => {
    setAdDegeri(ad ?? '');
  }, [ad]);

  async function maskotAdiniGonder(olay: FormEvent) {
    olay.preventDefault();
    if (kaydediliyor) return;
    setKaydediliyor(true);
    setOnayMesaji(null);
    setHata(null);
    const temiz = adDegeri.trim();
    try {
      await kaydet(temiz.length > 0 ? temiz : null);
      setOnayMesaji(temiz.length > 0 ? 'Maskotun adı kaydedildi.' : 'Maskotun adı kaldırıldı.');
    } catch (err) {
      setHata(err instanceof ApiHatasi ? err.mesaj : 'Ad kaydedilemedi.');
    } finally {
      setKaydediliyor(false);
    }
  }

  async function adiKaldir() {
    if (kaydediliyor) return;
    setKaydediliyor(true);
    setOnayMesaji(null);
    setHata(null);
    try {
      await kaydet(null);
      setAdDegeri('');
      setOnayMesaji('Maskotun adı kaldırıldı.');
    } catch (err) {
      setHata(err instanceof ApiHatasi ? err.mesaj : 'Ad kaldırılamadı.');
    } finally {
      setKaydediliyor(false);
    }
  }

  return (
    <Kart aria-labelledby="gorunum-baslik" className="flex flex-col gap-3">
      <h2 id="gorunum-baslik" className="m-0 text-[18px] font-extrabold text-metin">
        Görünüm
      </h2>
      <span className="text-[14px] font-semibold text-metin">Tema</span>
      <div role="radiogroup" aria-label="Tema" className="flex gap-2.5">
        {TEMA_SECENEKLERI.map((secenek) => {
          const secili = secim === secenek.deger;
          return (
            <button
              key={secenek.deger}
              type="button"
              role="radio"
              aria-checked={secili}
              onClick={() => secimiAyarla(secenek.deger)}
              className={`flex min-h-[44px] flex-1 cursor-pointer flex-col items-stretch gap-2 rounded-[14px] bg-yuzey p-2.5 text-[14px] text-metin transition-colors ${
                secili
                  ? 'border-2 border-bordo font-bold'
                  : 'border border-cizgi font-semibold hover:border-baglanti'
              }`}
            >
              <TemaOnizleme tur={secenek.deger} />
              <span className="whitespace-nowrap">
                {secenek.etiket}
                {secili ? ' ✓' : ''}
              </span>
            </button>
          );
        })}
      </div>
      <p className="m-0 text-[13px] text-ikincil">
        Tablet ya da telefon gece moduna geçince uygulama da koyulaşır.
      </p>

      <div className="flex flex-col gap-2">
        <span id="yazi-boyutu-baslik" className="text-[14px] font-bold text-metin">
          Yazı boyutu
        </span>
        <div role="radiogroup" aria-labelledby="yazi-boyutu-baslik" className="flex flex-wrap gap-2">
          {YAZI_BOYUTU_SECENEKLERI.map((secenek) => {
            const secili = yaziBoyutu === secenek.deger;
            return (
              <button
                key={secenek.deger}
                type="button"
                role="radio"
                aria-checked={secili}
                onClick={() => {
                  setYaziBoyutu(secenek.deger);
                  yaziBoyutunuKaydet(secenek.deger);
                }}
                className={`min-h-[44px] cursor-pointer rounded-full px-4 text-[14px] transition-colors ${
                  secili
                    ? 'border-2 border-bordo bg-toz-pembe font-bold text-metin'
                    : 'border border-cizgi bg-yuzey font-semibold text-metin hover:border-baglanti'
                }`}
              >
                {secenek.etiket}
              </button>
            );
          })}
        </div>
        <p className="m-0 text-[13px] text-ikincil">Bütün ekranlardaki yazıları ve düğmeleri büyütür.</p>
      </div>

      <KullaniciAdiAlani />

      <div className="flex flex-col gap-2.5 border-t border-ince-cizgi pt-3">
        <label htmlFor="ayarlar-maskot-adi" className="text-[14px] font-semibold text-metin">
          Maskotun adı
        </label>
        <form onSubmit={maskotAdiniGonder} className="flex flex-wrap items-center gap-2">
          <input
            id="ayarlar-maskot-adi"
            type="text"
            maxLength={20}
            value={adDegeri}
            onChange={(e) => {
              setAdDegeri(e.target.value);
              setOnayMesaji(null);
              setHata(null);
            }}
            placeholder="Civciv"
            className="min-h-[44px] min-w-[140px] flex-1 basis-[180px] rounded-[12px] border border-cizgi bg-zemin px-3 text-[15px] font-normal text-metin"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Dugme type="submit" disabled={kaydediliyor}>
              Kaydet
            </Dugme>
            {ad ? (
              <Dugme type="button" tur="sade" onClick={adiKaldir} disabled={kaydediliyor}>
                Adı kaldır
              </Dugme>
            ) : null}
          </div>
        </form>
        {onayMesaji ? (
          <p role="status" className="m-0 text-[13px] font-semibold text-[var(--renk-yesil-metin)]">
            {onayMesaji}
          </p>
        ) : null}
        {hata ? (
          <p role="alert" className="m-0 text-[13px] font-semibold text-hata">
            {hata}
          </p>
        ) : null}
      </div>
    </Kart>
  );
}

function KullaniciAdiAlani() {
  const { ad, kaydet } = useKullaniciAdi();
  const [deger, setDeger] = useState<string | null>(null);
  const [mesaj, setMesaj] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const gorunen = deger ?? ad ?? '';

  async function gonder(olay: FormEvent<HTMLFormElement>) {
    olay.preventDefault();
    if (kaydediliyor) return;
    const temiz = gorunen.trim();
    if (!temiz) {
      setHata('Adını boş bırakma.');
      return;
    }
    setKaydediliyor(true);
    setMesaj(null);
    setHata(null);
    try {
      await kaydet(temiz);
      setDeger(null);
      setMesaj('Adın kaydedildi. Beyin sana bu adla seslenecek.');
    } catch (err) {
      setHata(err instanceof ApiHatasi ? err.mesaj : 'Ad kaydedilemedi.');
    } finally {
      setKaydediliyor(false);
    }
  }

  return (
    <div className="flex flex-col gap-2.5 border-t border-ince-cizgi pt-3">
      <label htmlFor="ayarlar-kullanici-adi" className="text-[14px] font-semibold text-metin">
        Adın
      </label>
      <form onSubmit={gonder} className="flex flex-wrap items-center gap-2">
        <input
          id="ayarlar-kullanici-adi"
          type="text"
          maxLength={40}
          value={gorunen}
          onChange={(e) => {
            setDeger(e.target.value);
            setMesaj(null);
            setHata(null);
          }}
          className="min-h-[44px] min-w-0 flex-1 rounded-[12px] border border-cizgi bg-zemin px-3.5 text-[15px] text-metin"
        />
        <Dugme type="submit" disabled={kaydediliyor} aria-label="Adını kaydet">
          {kaydediliyor ? 'Kaydediliyor…' : 'Kaydet'}
        </Dugme>
      </form>
      <p className="m-0 text-[13px] text-ikincil">Uygulama ve beyin sana bu adla seslenir.</p>
      {mesaj ? (
        <p role="status" className="m-0 text-[13px] font-semibold text-[var(--renk-yesil-metin)]">
          {mesaj}
        </p>
      ) : null}
      {hata ? (
        <p role="alert" className="m-0 text-[13px] font-medium text-hata">
          {hata}
        </p>
      ) : null}
    </div>
  );
}

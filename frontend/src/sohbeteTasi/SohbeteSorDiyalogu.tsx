import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  ApiHatasi,
  genelSohbetOlustur,
  genelSohbetleriGetir,
  sohbetOlustur,
  sohbetleriGetir,
  type Sohbet,
} from '../api';
import { Dugme } from '../bilesenler';
import { sohbetTaslagiOlustur, taslagiKaydet } from './taslak';

export interface SohbetteSorIstegi {
  metin: string;
  etiket: string;
  projeId?: string | null;
}

export interface SohbeteSorDiyaloguOzellikleri extends SohbetteSorIstegi {
  acik?: boolean;
  onKapat: () => void;
}

function yeniSohbetAdiOlustur(istek: SohbetteSorIstegi): string {
  const aday = (istek.etiket.trim() || istek.metin.trim().split('\n')[0]?.trim() || '').replace(
    /\s+/g,
    ' ',
  );
  if (!aday) return 'Yeni sohbet';
  return aday.length > 80 ? `${aday.slice(0, 79)}…` : aday;
}

/**
 * "Sohbette sor" ortak diyaloğu (sözleşme §9): yeni sohbet ya da projenin
 * (proje yoksa genel) son sohbetleri. Seçim, sohbet kutusuna taslak olarak düşer.
 */
export function SohbeteSorDiyalogu({
  metin,
  etiket,
  projeId = null,
  acik = true,
  onKapat,
}: SohbeteSorDiyaloguOzellikleri) {
  const navigate = useNavigate();
  const [sohbetler, setSohbetler] = useState<Sohbet[]>([]);
  const [yukleniyor, setYukleniyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [islemHatasi, setIslemHatasi] = useState<string | null>(null);
  const [yeniAciliyor, setYeniAciliyor] = useState(false);
  const [yenileSayaci, setYenileSayaci] = useState(0);
  const secimYapildiRef = useRef(false);

  useEffect(() => {
    if (!acik) return;
    let iptal = false;
    setYukleniyor(true);
    setHata(null);
    const getir = projeId ? sohbetleriGetir(projeId) : genelSohbetleriGetir();
    getir
      .then((liste) => {
        if (!iptal) setSohbetler(Array.isArray(liste) ? liste.slice(0, 5) : []);
      })
      .catch((err: unknown) => {
        if (iptal) return;
        setHata(err instanceof ApiHatasi ? err.mesaj : 'Sohbetler alınamadı.');
      })
      .finally(() => {
        if (!iptal) setYukleniyor(false);
      });
    return () => {
      iptal = true;
    };
  }, [acik, projeId, yenileSayaci]);

  useEffect(() => {
    if (!acik) return;
    const tusDinle = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onKapat();
    };
    window.addEventListener('keydown', tusDinle);
    return () => window.removeEventListener('keydown', tusDinle);
  }, [acik, onKapat]);

  if (!acik) return null;

  const taslagiBirakVeGit = (sohbetId: number) => {
    if (secimYapildiRef.current) return;
    secimYapildiRef.current = true;
    taslagiKaydet(sohbetId, sohbetTaslagiOlustur({ metin, etiket }));
    onKapat();
    navigate(`/sohbet/${sohbetId}`);
  };

  const yeniSohbetAc = async () => {
    if (yeniAciliyor) return;
    setYeniAciliyor(true);
    setIslemHatasi(null);
    try {
      const ad = yeniSohbetAdiOlustur({ metin, etiket });
      const yeni = projeId
        ? await sohbetOlustur(projeId, { ad, harness: 'codex' })
        : await genelSohbetOlustur({ ad });
      taslagiBirakVeGit(yeni.id);
    } catch (err) {
      secimYapildiRef.current = false;
      setIslemHatasi(err instanceof ApiHatasi ? err.mesaj : 'Yeni sohbet açılamadı.');
    } finally {
      setYeniAciliyor(false);
    }
  };

  const onizleme = metin.length > 300 ? `${metin.slice(0, 300)}…` : metin;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !yeniAciliyor) onKapat();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Sohbette sor"
        className="flex max-h-[85dvh] w-full max-w-lg flex-col gap-3 overflow-auto rounded-t-[22px] border border-cizgi bg-yuzey p-5 text-metin shadow-xl sm:rounded-[var(--yaricap-kart)]"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 className="m-0 text-base font-extrabold text-metin">Sohbette sor</h2>
          <button
            type="button"
            onClick={onKapat}
            disabled={yeniAciliyor}
            aria-label="Kapat"
            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[var(--yaricap-dugme-kucuk)] border border-cizgi bg-zemin text-sm font-bold text-metin hover:border-bordo disabled:opacity-50"
          >
            ✕
          </button>
        </div>

        <blockquote className="m-0 rounded-[var(--yaricap-dugme-kucuk)] border-l-4 border-bordo bg-zemin px-3.5 py-2.5 text-sm italic text-metin">
          {onizleme}
        </blockquote>
        {etiket ? <p className="m-0 text-xs font-semibold text-ikincil">{etiket}</p> : null}

        {hata ? (
          <div role="alert" className="flex flex-col gap-2">
            <p className="m-0 text-sm font-medium text-hata">{hata}</p>
            <div>
              <Dugme tur="sade" onClick={() => setYenileSayaci((s) => s + 1)}>
                Tekrar dene
              </Dugme>
            </div>
          </div>
        ) : null}
        {islemHatasi ? (
          <p role="alert" className="m-0 text-sm font-medium text-hata">
            {islemHatasi}
          </p>
        ) : null}

        <button
          type="button"
          disabled={yeniAciliyor}
          onClick={() => void yeniSohbetAc()}
          className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-[var(--yaricap-dugme)] bg-bordo px-4 py-2 text-sm font-bold text-bordo-uzeri transition-colors hover:bg-bordo-hover disabled:opacity-50"
        >
          {yeniAciliyor ? 'Yeni sohbet açılıyor…' : 'Yeni sohbet'}
        </button>

        <div>
          <h3 className="m-0 mb-2 text-xs font-extrabold tracking-wide text-ikincil uppercase">
            Son sohbetler
          </h3>
          {yukleniyor ? (
            <p role="status" className="m-0 text-sm text-ikincil">
              Sohbetler yükleniyor…
            </p>
          ) : hata ? null : sohbetler.length === 0 ? (
            <p className="m-0 text-sm text-ikincil">Henüz sohbet yok.</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
              {sohbetler.map((sohbet) => (
                <li key={sohbet.id}>
                  <button
                    type="button"
                    disabled={yeniAciliyor}
                    onClick={() => taslagiBirakVeGit(sohbet.id)}
                    className="flex min-h-[44px] w-full cursor-pointer items-center rounded-[var(--yaricap-dugme-kucuk)] border border-cizgi bg-zemin px-3.5 py-2 text-left text-sm font-semibold text-metin transition-colors hover:border-bordo disabled:opacity-50"
                  >
                    <span className="min-w-0 truncate">{sohbet.ad}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex justify-end">
          <Dugme tur="sade" disabled={yeniAciliyor} onClick={onKapat}>
            Vazgeç
          </Dugme>
        </div>
      </div>
    </div>
  );
}

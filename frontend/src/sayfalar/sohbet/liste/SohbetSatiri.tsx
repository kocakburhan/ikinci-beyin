import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ApiHatasi, sohbetiGuncelle, sohbetiSil, type Sohbet } from '../../../api';
import { Dugme, OnayDiyalogu } from '../../../bilesenler';
import { BAGLANTI_GEREKLI, useCevrimdisi } from '../../../cevrimdisi/useCevrimdisi';
import { goreliZaman } from '../../genel/genelYardimcilari';

export interface SohbetSatiriOzellikleri {
  sohbet: Sohbet;
  aktif: boolean;
  onAdGuncellendi: (guncel: Sohbet) => void;
  onSilindi: (id: number) => void;
  onSecildi?: (id: number) => void;
  simdi?: Date;
}

export function SohbetSatiri({
  sohbet,
  aktif,
  onAdGuncellendi,
  onSilindi,
  onSecildi,
  simdi,
}: SohbetSatiriOzellikleri) {
  const cevrimdisi = useCevrimdisi();
  const [silmeAcik, setSilmeAcik] = useState(false);
  const [duzenleniyor, setDuzenleniyor] = useState(false);
  const [taslakAd, setTaslakAd] = useState(sohbet.ad);
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const girisRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setTaslakAd(sohbet.ad);
  }, [sohbet.ad]);

  useEffect(() => {
    if (duzenleniyor) {
      girisRef.current?.focus();
      girisRef.current?.select();
    }
  }, [duzenleniyor]);

  function duzenlemeyiAc() {
    setTaslakAd(sohbet.ad);
    setHata(null);
    setDuzenleniyor(true);
  }

  function duzenlemeyiKapat() {
    setDuzenleniyor(false);
    setTaslakAd(sohbet.ad);
    setHata(null);
  }

  async function kaydet(olay: FormEvent) {
    olay.preventDefault();
    if (cevrimdisi) return;
    const temiz = taslakAd.trim();
    if (!temiz) {
      setHata('Sohbet adı boş olamaz.');
      return;
    }
    if (temiz === sohbet.ad) {
      setDuzenleniyor(false);
      return;
    }
    setKaydediliyor(true);
    setHata(null);
    try {
      const guncel = await sohbetiGuncelle(sohbet.id, temiz);
      onAdGuncellendi(guncel);
      setDuzenleniyor(false);
    } catch (err) {
      setHata(err instanceof ApiHatasi ? err.mesaj : 'Sohbet adı güncellenemedi.');
    } finally {
      setKaydediliyor(false);
    }
  }

  const cerceveSinifi = aktif
    ? 'border-bordo bg-toz-pembe'
    : 'border-cizgi bg-yuzey hover:border-baglanti hover:bg-toz-pembe';

  if (duzenleniyor) {
    return (
      <li className="min-w-0">
        <div
          className={`flex flex-col gap-2 rounded-[12px] border px-3 py-2.5 ${cerceveSinifi}`}
        >
          <form onSubmit={(e) => void kaydet(e)} className="flex flex-wrap items-center gap-2">
            <input
              ref={girisRef}
              type="text"
              value={taslakAd}
              onChange={(e) => setTaslakAd(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && !kaydediliyor) {
                  e.preventDefault();
                  duzenlemeyiKapat();
                }
              }}
              maxLength={160}
              aria-label="Sohbet adı"
              disabled={kaydediliyor}
              className="min-h-[44px] min-w-0 flex-1 basis-[140px] rounded-[12px] border border-cizgi bg-zemin px-3 text-[15px] text-metin"
            />
            <div className="flex flex-wrap gap-2">
              <Dugme type="submit" disabled={kaydediliyor || cevrimdisi}>
                {kaydediliyor ? 'Kaydediliyor…' : 'Kaydet'}
              </Dugme>
              <Dugme
                type="button"
                tur="sade"
                onClick={duzenlemeyiKapat}
                disabled={kaydediliyor}
              >
                Vazgeç
              </Dugme>
            </div>
          </form>
          {hata ? (
            <p role="alert" className="m-0 text-[13px] font-medium text-hata">
              {hata}
            </p>
          ) : null}
        </div>
      </li>
    );
  }

  return (
    <li className="min-w-0">
      <div
        className={`group flex items-center gap-1 rounded-[12px] border px-2.5 py-1.5 transition-colors ${cerceveSinifi}`}
      >
        <Link
          to={`/sohbet/${sohbet.id}`}
          aria-current={aktif ? 'page' : undefined}
          onClick={() => onSecildi?.(sohbet.id)}
          className="flex min-h-[44px] min-w-0 flex-1 flex-col justify-center gap-0.5 rounded-[8px] px-1 py-0.5 text-metin no-underline hover:text-metin"
        >
          <span className="line-clamp-2 break-words text-[15px] font-bold leading-snug text-metin">
            {sohbet.ad}
          </span>
          <span className="flex flex-wrap items-center gap-1.5 text-[12px] text-ikincil">
            <span>{goreliZaman(sohbet.son_etkinlik, simdi)}</span>
            {sohbet.ozel === 'takvim' ? (
              <span
                className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold leading-tight text-toz-pembe-metin ${
                  aktif ? 'border border-cizgi bg-yuzey' : 'bg-toz-pembe'
                }`}
              >
                Takvim
              </span>
            ) : null}
          </span>
        </Link>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={duzenlemeyiAc}
            disabled={cevrimdisi}
            aria-label={`${sohbet.ad} adını değiştir`}
            title={cevrimdisi ? BAGLANTI_GEREKLI : 'Adını değiştir'}
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-[12px] text-ikincil transition-colors hover:bg-zemin hover:text-metin focus-visible:text-metin group-hover:text-metin disabled:cursor-not-allowed disabled:opacity-45"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 20h9" />
              <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
            </svg>
          </button>

          {sohbet.ozel !== 'takvim' ? (
            <button
              type="button"
              onClick={() => setSilmeAcik(true)}
              disabled={cevrimdisi}
              aria-label={`${sohbet.ad} sohbetini sil`}
              title={cevrimdisi ? BAGLANTI_GEREKLI : 'Sil'}
              className="inline-flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-[12px] text-ikincil transition-colors hover:bg-hata-zemin hover:text-hata focus-visible:text-hata group-hover:text-metin disabled:cursor-not-allowed disabled:opacity-45"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 6h18" />
                <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                <path d="M10 11v6" />
                <path d="M14 11v6" />
              </svg>
            </button>
          ) : null}
        </div>
      </div>

      {silmeAcik ? (
        <OnayDiyalogu
          baslik="Sohbeti sil"
          aciklama={<>“{sohbet.ad}” sohbeti ve tüm mesajları kalıcı olarak silinecek.</>}
          onayMetni="Sil"
          onKapat={() => setSilmeAcik(false)}
          onOnay={async () => {
            await sohbetiSil(sohbet.id);
            onSilindi(sohbet.id);
          }}
        />
      ) : null}
    </li>
  );
}

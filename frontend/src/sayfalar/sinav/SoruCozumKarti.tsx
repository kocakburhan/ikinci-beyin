import { useCallback } from 'react';
import { Dugme } from '../../bilesenler';
import { BAGLANTI_GEREKLI, useCevrimdisi } from '../../cevrimdisi/useCevrimdisi';
import { MarkdownGoster, type AtifBilgisi } from '../../okuyucu';
import type { SinavSorusu } from './tipler';
import { useKonusmaTanima } from './useKonusmaTanima';
import { kelimeSayisi } from './yardimcilar';

export type TaslakKayitDurumu = 'bosta' | 'kaydediliyor' | 'kaydedildi' | 'hata';

export interface SoruCozumKartiOzellikleri {
  soru: SinavSorusu;
  toplamSoru: number;
  cevap: string;
  kayitDurumu: TaslakKayitDurumu;
  kayitHatasi: string | null;
  oncekiVar: boolean;
  sonrakiVar: boolean;
  onCevapDegisti: (yeniMetin: string, hemenKaydet?: boolean) => void;
  onYenidenDene: () => void;
  onOnceki: () => void;
  onSonraki: () => void;
  onGonderAc: () => void;
  onAtif: (atif: AtifBilgisi) => void;
  onWikiBaglanti: (id: string) => void;
}

export function SoruCozumKarti({
  soru,
  toplamSoru,
  cevap,
  kayitDurumu,
  kayitHatasi,
  oncekiVar,
  sonrakiVar,
  onCevapDegisti,
  onYenidenDene,
  onOnceki,
  onSonraki,
  onGonderAc,
  onAtif,
  onWikiBaglanti,
}: SoruCozumKartiOzellikleri) {
  const cevrimdisi = useCevrimdisi();
  const testSorusu = Array.isArray(soru.siklar) && soru.siklar.length > 0;

  const sesMetniEkle = useCallback(
    (eklenen: string) => {
      const mevcut = cevap;
      const birlesik = mevcut.trim().length > 0 ? `${mevcut.trimEnd()} ${eklenen}` : eklenen;
      onCevapDegisti(birlesik, false);
    },
    [cevap, onCevapDegisti],
  );

  const konusma = useKonusmaTanima(sesMetniEkle);
  const kelime = kelimeSayisi(cevap);

  return (
    <section
      aria-labelledby={`soru-baslik-${soru.no}`}
      className="flex flex-col gap-4 rounded-[20px] border border-cizgi bg-yuzey p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            id={`soru-baslik-${soru.no}`}
            className="text-[13px] font-bold tracking-wide text-baglanti"
          >
            SORU {soru.no} / {toplamSoru}
          </span>
          {soru.puan !== null ? (
            <span className="text-[13px] text-ikincil">· {soru.puan} puan</span>
          ) : null}
        </div>

        <div className="flex items-center gap-2 text-[13px]">
          {kayitDurumu === 'kaydediliyor' ? (
            <span role="status" className="text-ikincil">
              Kaydediliyor…
            </span>
          ) : null}
          {kayitDurumu === 'kaydedildi' ? (
            <span role="status" className="font-semibold text-yesil-metin">
              Kaydedildi
            </span>
          ) : null}
          {kayitDurumu === 'hata' ? (
            <span role="alert" className="flex items-center gap-2 font-semibold text-hata">
              <span>{kayitHatasi ?? 'Kaydedilemedi'}</span>
              <button
                type="button"
                onClick={onYenidenDene}
                disabled={cevrimdisi}
                aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined} title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
                className="min-h-[44px] cursor-pointer rounded-[10px] border border-hata/40 bg-hata-zemin px-2.5 text-[12.5px] font-bold text-hata"
              >
                Tekrar dene
              </button>
            </span>
          ) : null}
        </div>
      </div>

      <div className="font-okuma text-[19px] font-semibold leading-snug text-metin sm:text-[21px]">
        <MarkdownGoster gomulu
          metin={soru.metin}
          onAtif={onAtif}
          onWikiBaglanti={onWikiBaglanti}
        />
      </div>

      {testSorusu && soru.siklar ? (
        <fieldset className="m-0 flex flex-col gap-2.5 border-none p-0">
          <legend className="mb-1 text-[14px] font-semibold text-ikincil">
            Bir şık seç
          </legend>
          {soru.siklar.map((sik) => {
            const secili = cevap.trim().toUpperCase() === sik.harf.trim().toUpperCase();
            return (
              <button
                key={sik.harf}
                type="button"
                role="radio"
                aria-checked={secili}
                onClick={() => onCevapDegisti(sik.harf, true)}
                className={`flex min-h-[48px] w-full cursor-pointer items-start gap-3 rounded-[14px] border px-4 py-3 text-left text-[15px] leading-relaxed transition-colors ${
                  secili
                    ? 'border-2 border-bordo bg-toz-pembe text-metin'
                    : 'border-cizgi bg-zemin/40 text-metin hover:border-baglanti'
                }`}
              >
                <span
                  className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-bold ${
                    secili
                      ? 'bg-bordo text-bordo-uzeri'
                      : 'border border-cizgi bg-yuzey text-ikincil'
                  }`}
                >
                  {sik.harf}
                </span>
                <span className="min-w-0 flex-1">{sik.metin}</span>
              </button>
            );
          })}
        </fieldset>
      ) : (
        <label className="flex flex-col gap-2">
          <span className="text-[14px] font-semibold text-ikincil">Cevabın</span>
          <textarea
            value={cevap}
            onChange={(e) => onCevapDegisti(e.target.value, false)}
            rows={7}
            maxLength={20000}
            placeholder="Cevabını buraya yaz…"
            className="min-h-[180px] w-full resize-y rounded-[14px] border border-cizgi bg-yuzey px-4 py-3.5 text-[16px] leading-relaxed text-metin focus:border-bordo focus:outline-none"
          />
        </label>
      )}

      {konusma.hata ? (
        <p role="alert" className="m-0 text-[13px] font-medium text-hata">
          {konusma.hata}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        {!testSorusu && konusma.destekli ? (
          <Dugme
            type="button"
            tur="sade"
            onClick={konusma.degistir}
            aria-pressed={konusma.dinliyor}
            className={
              konusma.dinliyor
                ? 'border-bordo bg-toz-pembe text-toz-pembe-metin'
                : ''
            }
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
            </svg>
            {konusma.dinliyor ? 'Dinlemeyi durdur' : 'Sesle cevapla'}
          </Dugme>
        ) : null}

        {!testSorusu ? (
          <span className="text-[13px] text-ikincil">{kelime} kelime</span>
        ) : null}

        <div className="flex-1" />

        <div className="flex flex-wrap items-center gap-2">
          <Dugme type="button" tur="sade" onClick={onOnceki} disabled={!oncekiVar}>
            Önceki
          </Dugme>
          {sonrakiVar ? (
            <Dugme type="button" tur="sade" onClick={onSonraki}>
              Sonraki
            </Dugme>
          ) : null}
          <Dugme type="button" onClick={onGonderAc} disabled={cevrimdisi} aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined} title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}>
            Cevaplarımı gönder
          </Dugme>
        </div>
      </div>
    </section>
  );
}

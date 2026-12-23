import { useEffect } from 'react';
import { Dugme } from '../../bilesenler';
import type { SeciciBaglanti } from './sohbetYardimcilari';

export interface ModelDegisimDiyaloguOzellikleri {
  acik: boolean;
  tur?: 'model' | 'baglanti';
  hedefHarness?: SeciciBaglanti;
  islemSuruyor: boolean;
  hata: string | null;
  /** Verilmezse "Yeni sohbet aç" seçeneği gösterilmez (ör. harita sohbeti). */
  onYeniSohbetAc?: () => void;
  onYineDeDegistir: () => void;
  onVazgec: () => void;
}

export function ModelDegisimDiyalogu({
  acik,
  tur = 'model',
  hedefHarness = 'codex',
  islemSuruyor,
  hata,
  onYeniSohbetAc,
  onYineDeDegistir,
  onVazgec,
}: ModelDegisimDiyaloguOzellikleri) {
  useEffect(() => {
    if (!acik) return;
    function tusaBasildi(olay: KeyboardEvent) {
      if (olay.key === 'Escape' && !islemSuruyor) {
        onVazgec();
      }
    }
    document.addEventListener('keydown', tusaBasildi);
    return () => document.removeEventListener('keydown', tusaBasildi);
  }, [acik, islemSuruyor, onVazgec]);

  if (!acik) return null;

  const baglantiDegisimi = tur === 'baglanti';
  const baslik = baglantiDegisimi ? 'Bağlantı değiştirilsin mi?' : 'Model değiştirilsin mi?';
  const aciklama = baglantiDegisimi
    ? hedefHarness === 'opencode'
      ? "OpenCode'a geçince bu sohbetin önceki kısmı yeni modele özet olarak aktarılır; ayrıntıların bir kısmı kaybolabilir. Aynı projede OpenCode ile yeni bir sohbet açmak daha temiz olur."
      : "ChatGPT'ye geçince bu sohbetin önceki kısmı yeni modele özet olarak aktarılır; ayrıntıların bir kısmı kaybolabilir. Aynı projede ChatGPT ile yeni bir sohbet açmak daha temiz olur."
    : 'Sohbetin ortasında model değiştirmek kotadan daha çok yer: yeni model bu sohbetteki her şeyi baştan okumak zorunda kalır. Gerçekten gerekmiyorsa, aynı projede istediğin modelle yeni bir sohbet açmak daha iyi.';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-metin/35 p-4 backdrop-blur-[1px]"
      onMouseDown={(olay) => {
        if (olay.target === olay.currentTarget && !islemSuruyor) {
          onVazgec();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="model-degisim-baslik"
        aria-describedby="model-degisim-aciklama"
        className="w-full max-w-md rounded-[18px] border border-cizgi bg-yuzey p-5 shadow-xl"
      >
        <h2 id="model-degisim-baslik" className="m-0 text-[18px] font-bold text-metin">
          {baslik}
        </h2>
        <p
          id="model-degisim-aciklama"
          className="mt-2.5 mb-0 text-[14px] leading-relaxed text-ikincil"
        >
          {aciklama}
        </p>

        {hata ? (
          <p role="alert" className="mt-3 mb-0 text-[13px] font-medium text-hata">
            {hata}
          </p>
        ) : null}

        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
          {onYeniSohbetAc ? (
            <Dugme
              type="button"
              tur="birincil"
              disabled={islemSuruyor}
              onClick={onYeniSohbetAc}
              className="w-full px-4 text-[14px] sm:w-auto"
            >
              Yeni sohbet aç
            </Dugme>
          ) : null}
          <Dugme
            type="button"
            tur="sade"
            disabled={islemSuruyor}
            onClick={onYineDeDegistir}
            className="w-full px-4 text-[14px] sm:w-auto"
          >
            Yine de değiştir
          </Dugme>
          <Dugme
            type="button"
            tur="sade"
            disabled={islemSuruyor}
            onClick={onVazgec}
            className="w-full px-4 text-[14px] sm:w-auto"
          >
            Vazgeç
          </Dugme>
        </div>
      </div>
    </div>
  );
}

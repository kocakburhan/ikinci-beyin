import { Dugme } from '../../bilesenler';
import { kotaDolduMetni, type SeciciBaglanti } from './sohbetYardimcilari';

export interface KotaDolduBandiOzellikleri {
  harness: SeciciBaglanti;
  yenilenme: number | null;
  opencodeHazir: boolean;
  islemSuruyor: boolean;
  hata: string | null;
  onOpencodeSohbetAc: () => void;
  onKapat: () => void;
}

export function KotaDolduBandi({
  harness,
  yenilenme,
  opencodeHazir,
  islemSuruyor,
  hata,
  onOpencodeSohbetAc,
  onKapat,
}: KotaDolduBandiOzellikleri) {
  const metin = kotaDolduMetni(harness, yenilenme);
  const opencodeSecenegiVar = harness === 'codex' && opencodeHazir;

  return (
    <div
      role="alert"
      className="shrink-0 border-t border-[var(--renk-seftali-kart-cizgi)] bg-seftali px-3 py-2.5 text-seftali-metin md:px-6"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="m-0 text-[14px] leading-snug font-semibold">{metin}</p>
          {hata ? (
            <p role="alert" className="mt-1 mb-0 text-[13px] font-medium text-hata">
              {hata}
            </p>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {opencodeSecenegiVar ? (
            <>
              <Dugme
                type="button"
                tur="birincil"
                disabled={islemSuruyor}
                onClick={onOpencodeSohbetAc}
                className="min-h-[44px] px-3.5 text-[13px]"
              >
                OpenCode ile yeni sohbet aç
              </Dugme>
              <Dugme
                type="button"
                tur="sade"
                disabled={islemSuruyor}
                onClick={onKapat}
                className="min-h-[44px] px-3.5 text-[13px]"
              >
                Bekle
              </Dugme>
            </>
          ) : (
            <Dugme
              type="button"
              tur="sade"
              onClick={onKapat}
              className="min-h-[44px] px-3.5 text-[13px]"
            >
              Tamam
            </Dugme>
          )}
        </div>
      </div>
    </div>
  );
}

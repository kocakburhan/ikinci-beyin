import { Cip } from '../../bilesenler';
import { TurIkonu } from './TurIkonu';
import type { Yakalama } from './tipler';
import { baslikOlustur, goreliZaman, ilerlemeOzeti, turEtiketi } from './yardimcilar';

interface YakalamaListesiOzellikleri {
  kayitlar: Yakalama[];
  seciliId: string | null;
  projeAdlari: Record<string, string>;
  onSec: (id: string) => void;
}

export function YakalamaListesi({
  kayitlar,
  seciliId,
  projeAdlari,
  onSec,
}: YakalamaListesiOzellikleri) {
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Yakalamalar">
      {kayitlar.map((kayit) => {
        const ilerleme = ilerlemeOzeti(kayit);
        const secili = kayit.id === seciliId;
        return (
          <li key={kayit.id}>
            <button
              type="button"
              onClick={() => onSec(kayit.id)}
              aria-pressed={secili}
              className={`flex w-full cursor-pointer items-start gap-3 rounded-[16px] border p-3 text-left text-metin ${
                secili ? 'border-baglanti bg-toz-pembe' : 'border-cizgi bg-yuzey'
              }`}
            >
              <span className="mt-0.5 shrink-0 text-bordo" title={turEtiketi(kayit.yakalama_turu)}>
                <TurIkonu tur={kayit.yakalama_turu} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="break-words text-[15px] font-semibold [overflow-wrap:anywhere]">
                  {baslikOlustur(kayit)}
                </span>
                <span className="text-[13px] text-ikincil">
                  {turEtiketi(kayit.yakalama_turu)} · {goreliZaman(kayit.yakalandi)}
                </span>
                <span className="flex flex-wrap items-center gap-1.5">
                  {kayit.alan && (
                    <Cip ton="yesil">{projeAdlari[kayit.alan] ?? 'Proje'}</Cip>
                  )}
                  {ilerleme && (
                    <Cip ton={ilerleme.ton === 'hata' ? 'hata' : 'seftali'}>{ilerleme.metin}</Cip>
                  )}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

import { dosyaAdiniBicimle } from '../sohbet/sohbetYardimcilari';

export type FarkSatirTuru = 'eklendi' | 'silindi' | 'ayni' | 'ara';

export interface FarkDosyasi {
  yol: string;
  durum: 'yeni' | 'silindi' | 'guncellendi';
  satirlar: { tur: FarkSatirTuru; metin: string }[];
}

const DURUM_ETIKETI: Record<FarkDosyasi['durum'], string> = {
  yeni: 'Yeni',
  silindi: 'Silindi',
  guncellendi: 'Güncellendi',
};

/** Birleşik fark metnini dosya dosya, teknik başlıklar olmadan satırlara ayırır. */
export function farkiAyristir(metin: string): FarkDosyasi[] {
  const dosyalar: FarkDosyasi[] = [];
  let gecerli: FarkDosyasi | null = null;
  let govdede = false;

  const ac = (yol: string): FarkDosyasi => {
    const dosya: FarkDosyasi = { yol, durum: 'guncellendi', satirlar: [] };
    dosyalar.push(dosya);
    govdede = false;
    return dosya;
  };

  for (const satir of metin.split('\n')) {
    const baslik = /^diff --git a\/(.+?) b\/(.+)$/.exec(satir);
    if (baslik) {
      gecerli = ac(baslik[2]);
      continue;
    }
    if (!govdede) {
      if (satir.startsWith('new file mode')) {
        if (gecerli) gecerli.durum = 'yeni';
        continue;
      }
      if (satir.startsWith('deleted file mode')) {
        if (gecerli) gecerli.durum = 'silindi';
        continue;
      }
      if (satir.startsWith('--- ')) {
        gecerli ??= ac(satir.replace(/^--- (a\/)?/, ''));
        if (satir === '--- /dev/null') gecerli.durum = 'yeni';
        continue;
      }
      if (satir.startsWith('+++ ')) {
        const yol = satir.replace(/^\+\+\+ (b\/)?/, '');
        gecerli ??= ac(yol);
        if (yol === '/dev/null') gecerli.durum = 'silindi';
        else gecerli.yol = yol;
        govdede = true;
        continue;
      }
      if (/^(index |similarity |rename |old mode|new mode|Binary )/.test(satir)) continue;
    }
    if (satir.startsWith('@@')) {
      govdede = true;
      if (gecerli && gecerli.satirlar.length > 0) gecerli.satirlar.push({ tur: 'ara', metin: '' });
      continue;
    }
    if (satir.startsWith('\\ ')) continue;
    if (!/^[+\- ]/.test(satir)) continue;
    gecerli ??= ac('');
    govdede = true;
    const tur: FarkSatirTuru = satir[0] === '+' ? 'eklendi' : satir[0] === '-' ? 'silindi' : 'ayni';
    gecerli.satirlar.push({ tur, metin: satir.slice(1) });
  }
  return dosyalar;
}

const SATIR_SINIFI: Record<FarkSatirTuru, string> = {
  eklendi: 'bg-[color-mix(in_srgb,var(--renk-onay-zemin)_16%,transparent)] text-metin',
  silindi: 'bg-[color-mix(in_srgb,var(--renk-hata)_14%,transparent)] text-ikincil line-through decoration-1',
  ayni: 'text-ikincil',
  ara: 'text-ikincil',
};

const SATIR_ISARETI: Record<FarkSatirTuru, string> = {
  eklendi: '+',
  silindi: '−',
  ayni: ' ',
  ara: '',
};

export function FarkGorunumu({ metin }: { metin: string }) {
  const dosyalar = farkiAyristir(metin);
  return (
    <div
      className="flex max-h-80 flex-col gap-3 overflow-y-auto rounded-[12px] border border-cizgi bg-zemin p-3"
      aria-label="Değişikliğin ayrıntısı"
    >
      {dosyalar.map((dosya, i) => {
        const { ad, bolum } = dosyaAdiniBicimle(dosya.yol || 'Sayfa');
        return (
          <section key={`${dosya.yol}-${i}`} className="flex flex-col gap-1">
            <h4 className="m-0 flex flex-wrap items-center gap-2 text-[13px] font-bold text-metin">
              {bolum ? <span className="font-semibold text-ikincil">{bolum}</span> : null}
              <span>{ad}</span>
              <span className="text-[12px] font-semibold text-ikincil">· {DURUM_ETIKETI[dosya.durum]}</span>
            </h4>
            <ol className="m-0 list-none p-0 text-[12.5px] leading-relaxed">
              {dosya.satirlar.map((satir, j) =>
                satir.tur === 'ara' ? (
                  <li key={j} aria-hidden="true" className="px-2 text-ikincil">
                    ⋯
                  </li>
                ) : (
                  <li
                    key={j}
                    data-tur={satir.tur}
                    className={`flex gap-2 whitespace-pre-wrap break-words rounded-[6px] px-2 ${SATIR_SINIFI[satir.tur]}`}
                  >
                    <span aria-hidden="true" className="w-3 shrink-0 select-none text-center font-bold text-ikincil">
                      {SATIR_ISARETI[satir.tur]}
                    </span>
                    <span className="sr-only">
                      {satir.tur === 'eklendi' ? 'Eklendi: ' : satir.tur === 'silindi' ? 'Çıkarıldı: ' : ''}
                    </span>
                    <span className="min-w-0">{satir.metin || ' '}</span>
                  </li>
                ),
              )}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

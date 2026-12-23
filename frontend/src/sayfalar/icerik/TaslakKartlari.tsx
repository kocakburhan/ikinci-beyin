import { Link } from 'react-router';
import { Cip, Maskot, type CipTonu } from '../../bilesenler';
import { isSuruyor, PLATFORMLAR, YAYIN_DURUMLARI, type Taslak } from './api';

const DOGRULAMA: Record<Taslak['dogrulama'], [string, CipTonu]> = {
  bekliyor: ['Doğrulama bekliyor', 'sade'],
  eksik: ['Eksik var', 'seftali'],
  tamam: ['Doğrulandı', 'yesil'],
};

export function DogrulamaRozeti({ taslak }: { taslak: Taslak }) {
  const [etiket, ton] = isSuruyor(taslak.is)
    ? ['Doğrulanıyor', 'pembe'] as const
    : DOGRULAMA[taslak.dogrulama];
  return <Cip ton={ton}>{etiket}</Cip>;
}

export function taslakAdresi(taslak: Taslak) {
  return `?taslak=${encodeURIComponent(taslak.id)}`;
}

export function yayinTarihi(tarih: string) {
  return new Intl.DateTimeFormat('tr-TR', { dateStyle: 'long', timeZone: 'UTC' })
    .format(new Date(`${tarih}T00:00:00Z`));
}

export function TaslakKartlari({ taslaklar }: { taslaklar: Taslak[] }) {
  return (
    <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-2">
      {taslaklar.map((taslak) => (
        <li key={taslak.id} className="min-w-0">
          <Link
            to={taslakAdresi(taslak)}
            className="flex h-full min-h-11 flex-col gap-3 rounded-[18px] border border-cizgi border-t-[5px] border-t-toz-pembe bg-yuzey p-4 text-metin no-underline hover:border-baglanti"
          >
            <div className="flex flex-wrap items-center gap-2">
              {taslak.platform && <Cip ton="seftali">{PLATFORMLAR[taslak.platform]}</Cip>}
              {(isSuruyor(taslak.is) || taslak.is?.durum === 'hata' || taslak.dogrulama === 'eksik') && (
                <Maskot hal={isSuruyor(taslak.is) ? 'okuyor' : 'sasirmis'} boyut={44} dekoratif />
              )}
              <DogrulamaRozeti taslak={taslak} />
            </div>
            <span className="font-bold break-words">{taslak.baslik}</span>
            <span className="flex flex-wrap gap-2 text-sm text-ikincil">
              {YAYIN_DURUMLARI[taslak.yayin_durumu]}
              {taslak.yayin_tarihi && <time dateTime={taslak.yayin_tarihi}>{yayinTarihi(taslak.yayin_tarihi)}</time>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

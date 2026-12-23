import { useState } from 'react';
import { Link } from 'react-router';
import { Cip, Dugme, Kart } from '../../bilesenler';
import { PLATFORMLAR, YAYIN_DURUMLARI, type Taslak } from './api';
import { taslakAdresi, yayinTarihi } from './TaslakKartlari';

const GUNLER = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
const AY_BICIMI = new Intl.DateTimeFormat('tr-TR', { month: 'long', year: 'numeric' });

function Liste({ taslaklar }: { taslaklar: Taslak[] }) {
  if (!taslaklar.length) return <p className="m-0 text-ikincil">Bu görünümde planlanmış yayın yok.</p>;
  return (
    <ul className="m-0 grid list-none gap-2 p-0">
      {taslaklar.map((taslak) => (
        <li key={taslak.id}>
          <Link to={taslakAdresi(taslak)} className="flex min-h-11 flex-wrap items-center gap-2 rounded-xl border border-cizgi px-3 py-2 text-metin no-underline hover:border-baglanti">
            <strong className="min-w-0 grow break-words">{taslak.baslik}</strong>
            {taslak.yayin_tarihi && (
              <time dateTime={taslak.yayin_tarihi} className="text-sm text-ikincil">{yayinTarihi(taslak.yayin_tarihi)}</time>
            )}
            {taslak.platform && <Cip ton="seftali">{PLATFORMLAR[taslak.platform]}</Cip>}
            <Cip ton="sade">{YAYIN_DURUMLARI[taslak.yayin_durumu]}</Cip>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function YayinTakvimi({ taslaklar }: { taslaklar: Taslak[] }) {
  const [ay, setAy] = useState(() => {
    const bugun = new Date();
    return new Date(bugun.getFullYear(), bugun.getMonth(), 1);
  });
  const [seciliGun, setSeciliGun] = useState<number | null>(null);
  const [liste, setListe] = useState(false);

  const yil = ay.getFullYear();
  const ayNo = ay.getMonth();
  const ayKoku = `${String(yil).padStart(4, '0')}-${String(ayNo + 1).padStart(2, '0')}-`;
  const ayTaslaklari = taslaklar.filter((taslak) => taslak.yayin_tarihi?.startsWith(ayKoku));
  const gunler = new Map<number, Taslak[]>();
  for (const taslak of ayTaslaklari) {
    const gun = Number(taslak.yayin_tarihi?.slice(-2));
    const gunTaslaklari = gunler.get(gun) ?? [];
    gunTaslaklari.push(taslak);
    gunler.set(gun, gunTaslaklari);
  }
  const baslangic = (ay.getDay() + 6) % 7;
  const sonGun = new Date(yil, ayNo + 1, 0).getDate();

  function ayiDegistir(fark: number) {
    setAy(new Date(yil, ayNo + fark, 1));
    setSeciliGun(null);
  }

  return (
    <Kart className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="m-0 text-lg font-bold">Yayın takvimi</h2>
        <div className="flex gap-2">
          <Dugme tur={liste ? 'sade' : 'birincil'} aria-pressed={!liste} onClick={() => setListe(false)}>Ay</Dugme>
          <Dugme tur={liste ? 'birincil' : 'sade'} aria-pressed={liste} onClick={() => setListe(true)}>Liste</Dugme>
        </div>
      </div>
      {liste ? <Liste taslaklar={taslaklar} /> : (
        <>
          <div className="flex items-center justify-between gap-2">
            <Dugme tur="sade" className="min-w-11 !px-3" aria-label="Önceki ay" onClick={() => ayiDegistir(-1)}>←</Dugme>
            <h3 className="m-0 text-base font-bold" aria-live="polite">{AY_BICIMI.format(ay)}</h3>
            <Dugme tur="sade" className="min-w-11 !px-3" aria-label="Sonraki ay" onClick={() => ayiDegistir(1)}>→</Dugme>
          </div>
          <div className="grid grid-cols-7 gap-y-1 text-center md:gap-2">
            {GUNLER.map((gun) => <span key={gun} className="py-2 text-xs font-semibold text-ikincil">{gun}</span>)}
            {Array.from({ length: baslangic }, (_, indeks) => <span key={`bos-${indeks}`} />)}
            {Array.from({ length: sonGun }, (_, indeks) => {
              const gun = indeks + 1;
              const adet = gunler.get(gun)?.length ?? 0;
              const secili = gun === seciliGun;
              return adet ? (
                <button
                  type="button"
                  key={gun}
                  aria-label={`${gun} ${AY_BICIMI.format(ay)}, ${adet} yayın`}
                  aria-pressed={secili}
                  onClick={() => setSeciliGun(secili ? null : gun)}
                  className={`min-h-11 cursor-pointer rounded-lg font-bold ${secili ? 'bg-bordo text-bordo-uzeri' : 'bg-toz-pembe text-toz-pembe-metin hover:underline'}`}
                >
                  {gun}<span className="block text-[10px] leading-none">{adet} yayın</span>
                </button>
              ) : (
                <span key={gun} className="grid min-h-11 place-items-center text-sm text-ikincil">{gun}</span>
              );
            })}
          </div>
          <Liste taslaklar={seciliGun === null ? ayTaslaklari : gunler.get(seciliGun) ?? []} />
        </>
      )}
    </Kart>
  );
}

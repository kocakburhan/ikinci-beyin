import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { takvimBugunuGetir } from '../../api/takvim';
import type { TakvimBugun, TakvimEtkinligi } from '../../api/tipler';
import { Kart } from '../../bilesenler';

/** Bugünün şimdiden sonraki ilk saatli etkinliği (öneriler sayılmaz). */
export function siradakiEtkinlik(veri: TakvimBugun, simdiSaat: string): TakvimEtkinligi | null {
  return (
    veri.etkinlikler
      .filter((e) => !e.oneri && e.baslangic !== null && e.baslangic >= simdiSaat)
      .sort((a, b) => (a.baslangic ?? '').localeCompare(b.baslangic ?? ''))[0] ?? null
  );
}

function simdikiSaat(): string {
  const t = new Date();
  return `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
}

/**
 * Ana sayfadaki takvim kartı: sıradaki etkinlik, bugünkü açık görevler ve gecikenler,
 * varsa açık davet. Yüklenemezse hiçbir şey çizmez.
 */
export function TakvimKarti({ className = '' }: { className?: string }) {
  const [veri, setVeri] = useState<TakvimBugun | null>(null);

  useEffect(() => {
    const denetleyici = new AbortController();
    takvimBugunuGetir(denetleyici.signal)
      .then((yanit) => {
        const gecerli =
          yanit && Array.isArray(yanit.etkinlikler) && Array.isArray(yanit.gorevler)
          && typeof yanit.bugun === 'string';
        if (!denetleyici.signal.aborted && gecerli) setVeri(yanit);
      })
      .catch(() => {
        // Yüklenemezse kart sessizce gizli kalır.
      });
    return () => denetleyici.abort();
  }, []);

  if (!veri) return null;

  const siradaki = siradakiEtkinlik(veri, simdikiSaat());
  const acik = veri.gorevler.filter((g) => g.durum === 'acik' && !g.oneri);
  const geciken = acik.filter((g) => g.gun !== null && g.gun < veri.bugun).length;
  const bugunku = acik.length - geciken;
  const davet = Array.isArray(veri.davetler) ? veri.davetler[0] : undefined;

  let gorevMetni = bugunku > 0 ? `${bugunku} görev` : geciken > 0 ? '' : 'Bugün açık görev yok';
  if (geciken > 0) gorevMetni = gorevMetni ? `${gorevMetni} · ${geciken} geciken` : `${geciken} geciken görev`;

  return (
    <Link to="/takvim" className={`block text-inherit no-underline ${className}`}>
      <Kart className="flex h-full flex-col gap-1.5 transition-colors hover:border-baglanti">
        <span className="text-[13px] font-semibold text-ikincil">Takvim</span>
        <span className="min-w-0 break-words text-[18px] font-bold text-metin">
          {siradaki ? `${siradaki.baslangic} · ${siradaki.baslik}` : 'Bugün etkinlik yok'}
        </span>
        <span className="text-[14px] text-ikincil">{gorevMetni}</span>
        {davet ? (
          <span className="min-w-0 break-words text-[14px] font-semibold text-toz-pembe-metin">
            {davet.baslik}
          </span>
        ) : null}
      </Kart>
    </Link>
  );
}

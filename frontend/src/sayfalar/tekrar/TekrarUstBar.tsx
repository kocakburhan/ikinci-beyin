import { useRef, type KeyboardEvent } from 'react';
import { TekrarIkonu, type TekrarIkonAdi } from './tekrarIkonlari';

export type TekrarSekme = 'calis' | 'istatistik' | 'kaydedilenler';

export interface TekrarUstBarProps {
  sekme: TekrarSekme;
  onSekme: (s: TekrarSekme) => void;
  kayitliSayisi?: number;
}

const SEKMELER: { kimlik: TekrarSekme; ad: string; simge: TekrarIkonAdi }[] = [
  { kimlik: 'calis', ad: 'Çalış', simge: 'gallery-vertical-end' },
  { kimlik: 'istatistik', ad: 'İstatistikler', simge: 'chart-no-axes-column' },
  { kimlik: 'kaydedilenler', ad: 'Kaydedilenler', simge: 'bookmark' },
];

export function TekrarUstBar({ sekme, onSekme, kayitliSayisi }: TekrarUstBarProps) {
  const dugmeRefleri = useRef<(HTMLButtonElement | null)[]>([]);

  const tusBasildi = (indeks: number, olay: KeyboardEvent<HTMLButtonElement>) => {
    let yeniIndeks: number | null = null;
    if (olay.key === 'ArrowRight') {
      yeniIndeks = (indeks + 1) % SEKMELER.length;
    } else if (olay.key === 'ArrowLeft') {
      yeniIndeks = (indeks - 1 + SEKMELER.length) % SEKMELER.length;
    } else if (olay.key === 'Home') {
      yeniIndeks = 0;
    } else if (olay.key === 'End') {
      yeniIndeks = SEKMELER.length - 1;
    }
    if (yeniIndeks === null) return;
    olay.preventDefault();
    onSekme(SEKMELER[yeniIndeks].kimlik);
    dugmeRefleri.current[yeniIndeks]?.focus();
  };

  return (
    <header className="tekrar-ust">
      <div className="tekrar-logo">
        <TekrarIkonu ad="layers" boyut={33} className="tekrar-logo-ikon" />
        <h1 className="tekrar-logo-baslik">Tekrar</h1>
      </div>

      <nav className="tekrar-sekmeler" role="tablist" aria-label="Tekrar bölümleri">
        {SEKMELER.map((oge, indeks) => {
          const secili = sekme === oge.kimlik;
          const sayiGoster =
            oge.kimlik === 'kaydedilenler' &&
            typeof kayitliSayisi === 'number' &&
            kayitliSayisi > 0;
          return (
            <button
              key={oge.kimlik}
              ref={(el) => {
                dugmeRefleri.current[indeks] = el;
              }}
              type="button"
              role="tab"
              aria-selected={secili}
              tabIndex={secili ? 0 : -1}
              className={`tekrar-sekme${secili ? ' tekrar-sekme--aktif' : ''}`}
              onClick={() => onSekme(oge.kimlik)}
              onKeyDown={(olay) => tusBasildi(indeks, olay)}
            >
              <TekrarIkonu ad={oge.simge} boyut={20} className="tekrar-sekme-ikon" />
              <span>{oge.ad}</span>
              {sayiGoster ? <span className="tekrar-sekme-sayi">{kayitliSayisi}</span> : null}
            </button>
          );
        })}
      </nav>

      <div className="tekrar-ust-bosluk" aria-hidden="true" />
    </header>
  );
}

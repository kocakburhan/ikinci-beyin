import { useEffect, useState, type FormEvent } from 'react';
import { atlasApi, type AtlasSorusu } from '../../api/atlas';
import { ATLAS_SIMGE_YOLLARI, dayanakBicimle } from './yardimcilar-kart';
import './Sorular.css';

export interface SoruPaneliOzellikleri {
  sorular: AtlasSorusu[];
  acikSoru?: string;
  onCevaplandi: (id: string) => void;
  onKapat: () => void;
}

function SoruKarti({
  soru,
  odakli,
  onCevaplandi,
}: {
  soru: AtlasSorusu;
  odakli: boolean;
  onCevaplandi: (id: string) => void;
}) {
  const [cevap, setCevap] = useState('');
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  const cevapGonder = async (e: FormEvent) => {
    e.preventDefault();
    const temiz = cevap.trim();
    if (!temiz || gonderiliyor) return;
    setGonderiliyor(true);
    setHata(null);
    try {
      await atlasApi.soruyuCevapla(soru.id, { cevap: temiz });
      onCevaplandi(soru.id);
    } catch {
      setHata('Cevap kaydedilemedi, lütfen tekrar deneyin.');
      setGonderiliyor(false);
    }
  };

  const onemsizIsaretle = async () => {
    if (gonderiliyor) return;
    setGonderiliyor(true);
    setHata(null);
    try {
      await atlasApi.soruyuCevapla(soru.id, { onemsiz: true });
      onCevaplandi(soru.id);
    } catch {
      setHata('İşlem kaydedilemedi, lütfen tekrar deneyin.');
      setGonderiliyor(false);
    }
  };

  const tamMetinFarkli =
    soru.soru.trim().length > 0 && soru.soru.trim() !== soru.ozet.trim();

  return (
    <article
      className={`atlas-soru-kart ${odakli ? 'odakli' : ''}`}
      data-soru-id={soru.id}
      data-odakli={odakli ? 'true' : undefined}
    >
      <h3 className="atlas-soru-ozet">{soru.ozet}</h3>
      {tamMetinFarkli ? <p className="atlas-soru-metin">{soru.soru}</p> : null}

      {soru.denenen_kaynaklar.length > 0 ? (
        <details className="atlas-soru-kaynaklar">
          <summary className="atlas-soru-kaynaklar-baslik">
            Denenen kaynaklar ({soru.denenen_kaynaklar.length})
          </summary>
          <ul className="atlas-soru-kaynaklar-liste">
            {soru.denenen_kaynaklar.map((ham) => {
              const oge = dayanakBicimle(ham);
              return (
                <li key={oge.ham}>
                  {oge.url ? (
                    <a
                      href={oge.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="atlas-soru-kaynak-bag"
                    >
                      {oge.metin}
                    </a>
                  ) : (
                    <span>{oge.metin}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </details>
      ) : null}

      <form className="atlas-soru-form" onSubmit={cevapGonder}>
        <label className="atlas-soru-etiket" htmlFor={`atlas-soru-girdi-${soru.id}`}>
          Cevabınız
        </label>
        <textarea
          id={`atlas-soru-girdi-${soru.id}`}
          className="atlas-soru-girdi"
          rows={2}
          placeholder="Doğru bilgiyi yazın…"
          value={cevap}
          onChange={(e) => setCevap(e.target.value)}
          disabled={gonderiliyor}
          autoFocus={odakli}
        />

        {hata ? (
          <p className="atlas-soru-hata" role="alert">
            {hata}
          </p>
        ) : null}

        <div className="atlas-soru-islemler">
          <button
            type="submit"
            className="atlas-soru-gonder"
            disabled={gonderiliyor || cevap.trim().length === 0}
          >
            Gönder
          </button>
          <button
            type="button"
            className="atlas-soru-onemsiz"
            onClick={onemsizIsaretle}
            disabled={gonderiliyor}
          >
            Önemli değil
          </button>
        </div>
      </form>
    </article>
  );
}

export function SoruPaneli({
  sorular,
  acikSoru,
  onCevaplandi,
  onKapat,
}: SoruPaneliOzellikleri) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onKapat();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onKapat]);

  if (sorular.length === 0) {
    return null;
  }

  // URL'den gelen soru varsa en üste al
  const siraliSorular = acikSoru
    ? [...sorular].sort((a, b) => (a.id === acikSoru ? -1 : b.id === acikSoru ? 1 : 0))
    : sorular;

  return (
    <section
      className="atlas-soru-panel"
      role="dialog"
      aria-label="Cevap bekleyen sorular"
    >
      <header className="atlas-soru-panel-ust">
        <div>
          <h2 className="atlas-soru-panel-baslik">Cevap bekleyen sorular</h2>
          <p className="atlas-soru-panel-alt">
            Kaynaklarda doğrulanamayan bilgiler için yardım gerekiyor.
          </p>
        </div>
        <button
          type="button"
          className="atlas-soru-panel-kapat"
          onClick={onKapat}
          aria-label="Sorular panelini kapat"
        >
          <svg
            aria-hidden="true"
            width={18}
            height={18}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d={ATLAS_SIMGE_YOLLARI.kapat} />
          </svg>
        </button>
      </header>

      <div className="atlas-soru-panel-liste">
        {siraliSorular.map((soru) => (
          <SoruKarti
            key={soru.id}
            soru={soru}
            odakli={acikSoru === soru.id}
            onCevaplandi={onCevaplandi}
          />
        ))}
      </div>
    </section>
  );
}

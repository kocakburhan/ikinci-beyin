import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { Proje, TakvimGorevi } from '../../api';
import { TakvimIkonu } from './takvimIkonlari';
import { projeAdi, projeTonu, tonStili } from './takvimRenk';
import { gunEkle, kisaTarih, sureMetni } from './tarih';
import type { OgeSecimi, TasimaHedefi } from './tipler';

/** Gecikme kuralı (docs/TAKVIM.md §4): açık, öneri olmayan ve gun < bugün ya da son_gun < bugün. */
export function gecikenGorevleriBul(
  gorevler: readonly TakvimGorevi[],
  bugun: string,
): TakvimGorevi[] {
  return gorevler.filter(
    (g) =>
      g.durum === 'acik' &&
      !g.oneri &&
      ((g.gun !== null && g.gun < bugun) || (g.son_gun !== null && g.son_gun < bugun)),
  );
}

export interface GecikenlerPenceresiOzellikleri {
  acik: boolean;
  gorevler: readonly TakvimGorevi[];
  projeler: readonly Proje[];
  bugun: string;
  onOgeAc: (secim: OgeSecimi) => void;
  onTasi: (id: string, hedef: TasimaHedefi, mesaj?: string) => Promise<boolean>;
  onUygunSaatlerOner: (gorevIdler: string[]) => void;
  onKapat: () => void;
}

export function GecikenlerPenceresi({
  acik,
  gorevler,
  projeler,
  bugun,
  onOgeAc,
  onTasi,
  onUygunSaatlerOner,
  onKapat,
}: GecikenlerPenceresiOzellikleri) {
  useEffect(() => {
    if (!acik) return;
    const tusDinle = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onKapat();
    };
    window.addEventListener('keydown', tusDinle);
    return () => window.removeEventListener('keydown', tusDinle);
  }, [acik, onKapat]);

  if (!acik) return null;

  const gecikenler = gecikenGorevleriBul(gorevler, bugun);
  const yarin = gunEkle(bugun, 1);

  return createPortal(
    <div
      className="tk-katman tk-diyalog-arka"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onKapat();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Geciken görevler"
        className="tk-diyalog"
      >
        <div className="tk-diyalog-ust">
          <h2>Geciken görevler</h2>
          <button
            type="button"
            className="tk-dugme tk-dugme--kare"
            aria-label="Kapat"
            onClick={onKapat}
          >
            <TakvimIkonu ad="x" />
          </button>
        </div>

        {gecikenler.length === 0 ? (
          <p className="tk-bos">Geciken görev yok.</p>
        ) : (
          <>
            {gecikenler.map((g) => {
              const pAd = projeAdi(g.proje, projeler);
              const tarihBilgisi = g.gun
                ? kisaTarih(g.gun, bugun)
                : g.son_gun
                  ? `Son gün ${kisaTarih(g.son_gun, bugun)}`
                  : '';
              return (
                <div
                  key={g.id}
                  className="tk-satir-liste tk-satir--sar"
                  style={tonStili(projeTonu(g.proje, projeler))}
                >
                  <div className="tk-esne">
                    <button
                      type="button"
                      className="tk-dugme tk-ad"
                      onClick={() => {
                        onKapat();
                        onOgeAc({ tur: 'gorev', id: g.id });
                      }}
                    >
                      {g.baslik}
                    </button>
                    <div className="tk-meta">
                      <i className="tk-nokta" aria-hidden="true" />
                      <span>{pAd ?? 'Genel'}</span>
                      {tarihBilgisi ? <span>· {tarihBilgisi}</span> : null}
                      {g.sure ? <span>· {sureMetni(g.sure)}</span> : null}
                    </div>
                  </div>
                  <div className="tk-satir">
                    <button
                      type="button"
                      className="tk-dugme tk-dugme--vurgu tk-dugme--kucuk"
                      onClick={() =>
                        void onTasi(g.id, { gun: bugun, saat: null }, 'Bugüne taşındı')
                      }
                    >
                      Bugüne al
                    </button>
                    <button
                      type="button"
                      className="tk-dugme tk-dugme--kucuk"
                      onClick={() =>
                        void onTasi(g.id, { gun: yarin, saat: null }, 'Yarına taşındı')
                      }
                    >
                      Yarına taşı
                    </button>
                  </div>
                </div>
              );
            })}

            <button
              type="button"
              className="tk-dugme tk-dugme--akilli"
              onClick={() => {
                onKapat();
                onUygunSaatlerOner(gecikenler.map((g) => g.id));
              }}
            >
              <TakvimIkonu ad="sparkles" />
              <span>Uygun saatler öner</span>
            </button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

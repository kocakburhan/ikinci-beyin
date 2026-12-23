import { memo, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import type { HaritaDugumu, Koken } from '../../api';
import { yaziRengi } from './haritaRenkleri';
import type { TuvalKipi } from './tipler';

export const SINA_GIZLI_GENISLIK = 160;
export const SINA_GIZLI_YUKSEKLIK = 64;

const KOKEN_ETIKETI: Record<Koken, string> = {
  kullanici: 'Sen',
  ai: 'YZ',
  karma: 'Karma',
};

export interface HaritaKutusuOzellikleri {
  dugum: HaritaDugumu;
  kokMu: boolean;
  /** gorunenRenkler çıktısından bu kutunun rengi (kökte null olabilir). */
  zeminRengi: string | null;
  kip: TuvalKipi;
  secili: boolean;
  okKaynagiMi: boolean;
  tasiniyorMu: boolean;
  birakmaHedefiMi: boolean;
  ustOneriMi: boolean;
  katliMi: boolean;
  gizliCocukSayisi: number;
  /** sina kipinde henüz açılmamış "?" kutusu mu. */
  sinaGizli: boolean;
  x: number;
  y: number;
  onRef: (id: string, el: HTMLDivElement | null) => void;
  onDokun: (id: string) => void;
  onPointerDownKutu: (id: string, olay: PointerEvent<HTMLDivElement>) => void;
  onOneriOnayla: (id: string) => void;
  onOneriReddet: (id: string) => void;
  onSinaAc: (id: string) => void;
  onAnsiklopediAc: (sayfaId: string) => void;
  onKaynakAc: (atif: string) => void;
}

function kaynakEtiketi(atif: string): string {
  const temiz = atif.trim();
  if (temiz.startsWith('[') && temiz.endsWith(']')) {
    return temiz.slice(1, -1);
  }
  return temiz;
}

function aciklamaUzunOlabilirMi(aciklama: string): boolean {
  if (!aciklama) return false;
  const satirlar = aciklama.split('\n');
  if (satirlar.length > 6) return true;
  let tahminiSatir = 0;
  for (const s of satirlar) {
    tahminiSatir += Math.max(1, Math.ceil(s.length / 36));
  }
  return tahminiSatir > 6;
}

export const HaritaKutusu = memo(function HaritaKutusu({
  dugum,
  kokMu,
  zeminRengi,
  kip,
  secili,
  okKaynagiMi,
  tasiniyorMu,
  birakmaHedefiMi,
  ustOneriMi,
  katliMi,
  gizliCocukSayisi,
  sinaGizli,
  x,
  y,
  onRef,
  onDokun,
  onPointerDownKutu,
  onOneriOnayla,
  onOneriReddet,
  onSinaAc,
  onAnsiklopediAc,
  onKaynakAc,
}: HaritaKutusuOzellikleri) {
  const [tamAcik, setTamAcik] = useState(false);
  const [kirpilmis, setKirpilmis] = useState(false);
  const aciklamaRef = useRef<HTMLParagraphElement | null>(null);

  useLayoutEffect(() => {
    if (sinaGizli || !dugum.aciklama) {
      setKirpilmis(false);
      return;
    }
    if (tamAcik) return;
    const el = aciklamaRef.current;
    if (!el) return;
    if (el.clientHeight > 0) {
      setKirpilmis(el.scrollHeight > el.clientHeight + 2);
    } else {
      // jsdom gibi düzen ölçümü olmayan ortamlarda satır tahmini kullan
      setKirpilmis(aciklamaUzunOlabilirMi(dugum.aciklama));
    }
  }, [dugum.aciklama, sinaGizli, tamAcik]);

  const stil: CSSProperties & Record<string, string | number | undefined> = {
    left: `${x}px`,
    top: `${y}px`,
  };

  if (zeminRengi) {
    stil['--kutu-renk'] = zeminRengi;
    stil['--kutu-yazi'] = yaziRengi(zeminRengi);
  }

  const siniflar = [
    'harita-kutu',
    kokMu ? 'harita-kutu--kok' : '',
    zeminRengi ? 'harita-kutu--renkli' : 'harita-kutu--yuzey',
    dugum.oneri ? 'harita-kutu--oneri' : '',
    secili ? 'harita-kutu--secili' : '',
    okKaynagiMi ? 'harita-kutu--ok-kaynagi' : '',
    tasiniyorMu ? 'harita-kutu--tasiniyor' : '',
    birakmaHedefiMi ? 'harita-kutu--birakma-hedefi' : '',
    sinaGizli ? 'harita-kutu--sina-gizli' : '',
  ]
    .filter(Boolean)
    .join(' ');

  if (sinaGizli) {
    return (
      <div
        ref={(el) => onRef(dugum.id, el)}
        className={siniflar}
        style={stil}
        data-dugum-id={dugum.id}
        data-sina-gizli="true"
        role="button"
        tabIndex={0}
        aria-label="Gizli kutuyu aç"
        onClick={(olay) => {
          olay.stopPropagation();
          onSinaAc(dugum.id);
        }}
        onKeyDown={(olay) => {
          if (olay.key === 'Enter' || olay.key === ' ') {
            olay.preventDefault();
            onSinaAc(dugum.id);
          }
        }}
      >
        <span className="harita-kutu__soru" aria-hidden="true">
          ?
        </span>
      </div>
    );
  }

  const oneriDugmeleriGoster = dugum.oneri && kip === 'duzenle';

  return (
    <div
      ref={(el) => onRef(dugum.id, el)}
      className={siniflar}
      style={stil}
      data-dugum-id={dugum.id}
      data-kok={kokMu ? 'true' : undefined}
      data-oneri={dugum.oneri ? 'true' : undefined}
      onPointerDown={(olay) => onPointerDownKutu(dugum.id, olay)}
      onClick={(olay) => {
        olay.stopPropagation();
        onDokun(dugum.id);
      }}
    >
      <div className="harita-kutu__ust">
        <span className="harita-kutu__koken" data-koken={dugum.yazan}>
          {KOKEN_ETIKETI[dugum.yazan]}
        </span>
        {katliMi && gizliCocukSayisi > 0 ? (
          <span
            className="harita-kutu__katli-rozet"
            title={`${gizliCocukSayisi} gizli alt dal`}
          >
            +{gizliCocukSayisi}
          </span>
        ) : null}
      </div>

      <div className={kokMu ? 'harita-kutu__baslik harita-kutu__baslik--kok' : 'harita-kutu__baslik'}>
        {dugum.baslik || 'Başlıksız'}
      </div>

      {dugum.aciklama ? (
        <div className="harita-kutu__aciklama-sarici">
          <p
            ref={aciklamaRef}
            className={
              tamAcik
                ? 'harita-kutu__aciklama'
                : 'harita-kutu__aciklama harita-kutu__aciklama--kirp'
            }
          >
            {dugum.aciklama}
          </p>
          {kirpilmis && !tamAcik ? (
            <button
              type="button"
              className="harita-kutu__devami"
              onPointerDown={(olay) => olay.stopPropagation()}
              onClick={(olay) => {
                olay.stopPropagation();
                setTamAcik(true);
              }}
            >
              devamı
            </button>
          ) : null}
          {tamAcik ? (
            <button
              type="button"
              className="harita-kutu__devami"
              onPointerDown={(olay) => olay.stopPropagation()}
              onClick={(olay) => {
                olay.stopPropagation();
                setTamAcik(false);
              }}
            >
              kısalt
            </button>
          ) : null}
        </div>
      ) : null}

      {dugum.ansiklopedi.length > 0 || dugum.kaynaklar.length > 0 ? (
        <div className="harita-kutu__cipler">
          {dugum.ansiklopedi.map((sayfaId) => (
            <button
              key={`ans-${sayfaId}`}
              type="button"
              className="harita-kutu__cip harita-kutu__cip--ansiklopedi"
              onPointerDown={(olay) => olay.stopPropagation()}
              onClick={(olay) => {
                olay.stopPropagation();
                onAnsiklopediAc(sayfaId);
              }}
            >
              {sayfaId}
            </button>
          ))}
          {dugum.kaynaklar.map((atif) => (
            <button
              key={`kay-${atif}`}
              type="button"
              className="harita-kutu__cip harita-kutu__cip--kaynak"
              onPointerDown={(olay) => olay.stopPropagation()}
              onClick={(olay) => {
                olay.stopPropagation();
                onKaynakAc(atif);
              }}
            >
              {kaynakEtiketi(atif)}
            </button>
          ))}
        </div>
      ) : null}

      {oneriDugmeleriGoster ? (
        <div
          className="harita-kutu__oneri-cubuk"
          onPointerDown={(olay) => olay.stopPropagation()}
          onClick={(olay) => olay.stopPropagation()}
        >
          {ustOneriMi ? (
            <span className="harita-kutu__ust-oneri-notu">Önce üst dalı ekle</span>
          ) : (
            <>
              <button
                type="button"
                className="harita-kutu__oneri-dugme harita-kutu__oneri-dugme--ekle"
                onClick={() => onOneriOnayla(dugum.id)}
              >
                ✓ Ekle
              </button>
              <button
                type="button"
                className="harita-kutu__oneri-dugme harita-kutu__oneri-dugme--reddet"
                onClick={() => onOneriReddet(dugum.id)}
              >
                ✕ İstemiyorum
              </button>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
});

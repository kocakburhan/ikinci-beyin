import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { GunOzeti, TakvimAyarlari } from '../../api';
import { TakvimIkonu } from './takvimIkonlari';
import { haftaGunleri, haftaninGunu, KISA_GUN_ADLARI, sureMetni } from './tarih';

export interface HaftalikYukPenceresiOzellikleri {
  acik: boolean;
  tarih: string;
  gunler: readonly GunOzeti[];
  ayarlar: TakvimAyarlari;
  onGunSec: (gun: string) => void;
  onPlanOnerisiAc: () => void;
  onKapat: () => void;
}

export function HaftalikYukPenceresi({
  acik,
  tarih,
  gunler,
  ayarlar,
  onGunSec,
  onPlanOnerisiAc,
  onKapat,
}: HaftalikYukPenceresiOzellikleri) {
  useEffect(() => {
    if (!acik) return;
    const tusDinle = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onKapat();
    };
    window.addEventListener('keydown', tusDinle);
    return () => window.removeEventListener('keydown', tusDinle);
  }, [acik, onKapat]);

  if (!acik) return null;

  const hafta = haftaGunleri(tarih);
  const sinir = Math.max(1, ayarlar.gunluk_sinir_dk);
  const ozetHarita = new Map(gunler.map((g) => [g.gun, g]));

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
        aria-label="Haftalık yük"
        className="tk-diyalog"
      >
        <div className="tk-diyalog-ust">
          <h2>Haftalık yük</h2>
          <button
            type="button"
            className="tk-dugme tk-dugme--kare"
            aria-label="Kapat"
            onClick={onKapat}
          >
            <TakvimIkonu ad="x" />
          </button>
        </div>

        <p className="tk-diyalog-metin">
          Her çubuk günlük {sureMetni(ayarlar.gunluk_sinir_dk)} sınırına göre planlanan
          süreyi gösterir. Bir güne dokunarak o günün akışını aç.
        </p>

        <div>
          {hafta.map((gun) => {
            const dk = ozetHarita.get(gun)?.planlanan_dk ?? 0;
            const yuzde = Math.min(100, (dk / sinir) * 100);
            const asildi = dk > sinir;
            return (
              <button
                key={gun}
                type="button"
                className="tk-dugme tk-yuk-satir"
                onClick={() => {
                  onKapat();
                  onGunSec(gun);
                }}
              >
                <span className="tk-yuk-gun">{KISA_GUN_ADLARI[haftaninGunu(gun)]}</span>
                <div className="tk-yuk tk-esne">
                  <i
                    className={`tk-yuk-dolgu ${asildi ? 'tk-yuk-dolgu--asildi' : ''}`}
                    style={{ width: `${yuzde}%` }}
                  />
                </div>
                <span className={`tk-yuk-sure ${asildi ? 'tk-uyari-metin' : 'tk-soluk'}`}>
                  {sureMetni(dk)}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="tk-dugme tk-dugme--akilli"
          onClick={() => {
            onKapat();
            onPlanOnerisiAc();
          }}
        >
          <TakvimIkonu ad="sparkles" />
          <span>Boşluklara yerleştir</span>
        </button>
      </div>
    </div>,
    document.body,
  );
}

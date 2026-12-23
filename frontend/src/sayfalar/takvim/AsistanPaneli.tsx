import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Maskot } from '../../bilesenler';
import { YanSohbetPaneli, type HazirSohbetCipi } from '../sohbet/YanSohbetPaneli';
import { TakvimIkonu } from './takvimIkonlari';

export const TAKVIM_SOHBET_CIPLERI: ReadonlyArray<HazirSohbetCipi> = [
  {
    etiket: 'Bu haftayı planla',
    metin: 'Bu haftayı birlikte planlayalım. Önce önceliklerimi sor.',
  },
  {
    etiket: 'Gecikenleri dağıt',
    metin: 'Geciken görevlerimi boş zamanlara yeniden dağıtmayı öner.',
  },
  {
    etiket: 'Sınav planı',
    metin: 'Yaklaşan sınavım için çalışma planı çıkar; önce bana sor.',
  },
  {
    etiket: 'Bugün ne yapsam?',
    metin: 'Takvimime bakarak bugün neye odaklanmamı önerirsin?',
  },
];

export interface AsistanPaneliOzellikleri {
  acik: boolean;
  /** Kullanılabilir genişlik ≥ 1000 px ise sağda yan panel, değilse alttan açılan sayfa. */
  yanPanel: boolean;
  sohbetId: number | null;
  yukleniyor: boolean;
  hata: string | null;
  yenilemeAnahtari: number;
  onTurDurumu: (suruyor: boolean) => void;
  onTekrarDene: () => void;
  onKapat: () => void;
}

export function AsistanPaneli({
  acik,
  yanPanel,
  sohbetId,
  yukleniyor,
  hata,
  yenilemeAnahtari,
  onTurDurumu,
  onTekrarDene,
  onKapat,
}: AsistanPaneliOzellikleri) {
  useEffect(() => {
    if (!acik || yanPanel) return;
    const tusDinle = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onKapat();
    };
    window.addEventListener('keydown', tusDinle);
    return () => window.removeEventListener('keydown', tusDinle);
  }, [acik, onKapat, yanPanel]);

  if (!acik) return null;

  const icerik = (
    <>
      <div className="tk-asistan-ust">
        <div className="tk-asistan-kimlik">
          <Maskot hal="standart" boyut="kucuk" bicim="yuz" dekoratif />
          <h2 className="tk-asistan-baslik">Takvim asistanı</h2>
        </div>
        <button
          type="button"
          className="tk-dugme tk-dugme--kare"
          aria-label="Asistanı kapat"
          onClick={onKapat}
        >
          <TakvimIkonu ad="x" />
        </button>
      </div>
      <div className="tk-asistan-govde">
        {sohbetId !== null ? (
          <YanSohbetPaneli
            sohbetId={sohbetId}
            cipler={TAKVIM_SOHBET_CIPLERI}
            onTurDurumu={onTurDurumu}
            bosBaslik="Takvimini birlikte planlayalım"
            bosMetin="Hazır önerilerden birine dokunabilir ya da bu hafta neler yapmak istediğini yazabilirsin."
            etiket="Takvim asistanı"
            baslik="Takvim asistanı"
            yenilemeAnahtari={yenilemeAnahtari}
          />
        ) : yukleniyor ? (
          <div className="tk-durum">
            <p role="status" className="tk-diyalog-metin">
              Takvim asistanı hazırlanıyor…
            </p>
          </div>
        ) : hata ? (
          <div className="tk-durum">
            <p role="alert" className="tk-uyari-metin">
              {hata}
            </p>
            <button
              type="button"
              className="tk-dugme tk-dugme--cerceve"
              onClick={onTekrarDene}
            >
              Tekrar dene
            </button>
          </div>
        ) : null}
      </div>
    </>
  );

  if (yanPanel) {
    return (
      <aside className="tk-asistan-yan" aria-label="Takvim asistanı">
        {icerik}
      </aside>
    );
  }

  return createPortal(
    <div
      className="tk-katman tk-asistan-alt-arka"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onKapat();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Takvim asistanı"
        className="tk-asistan-alt-sayfa"
      >
        {icerik}
      </div>
    </div>,
    document.body,
  );
}

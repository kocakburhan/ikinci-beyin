import { useEffect, useRef, useState } from 'react';
import type { PlanOnerisiOgesi } from '../../api';
import { TakvimIkonu } from './takvimIkonlari';
import { dakikaSaat, goreliGun, saatDakika } from './tarih';
import type { CakismaIstegi } from './surukleme';
import type { TakvimEylemleri } from './tipler';

export interface CakismaPenceresiOzellikleri {
  istek: CakismaIstegi | null;
  bugunGun: string;
  eylemler: Pick<TakvimEylemleri, 'planOnerisiAl' | 'planUygula'>;
  onYineDeYerlestir: (istek: CakismaIstegi) => Promise<void> | void;
  onAlternatifYerlestirildi?: (gorevId: string) => void;
  onKapat: () => void;
}

type PencereDurumu =
  | { asama: 'cakisma' }
  | { asama: 'araniyor' }
  | { asama: 'oneri'; oneri: PlanOnerisiOgesi }
  | { asama: 'bulunamadi' };

export function CakismaPenceresi({
  istek,
  bugunGun,
  eylemler,
  onYineDeYerlestir,
  onAlternatifYerlestirildi,
  onKapat,
}: CakismaPenceresiOzellikleri) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [durum, setDurum] = useState<PencereDurumu>({ asama: 'cakisma' });
  const [islemde, setIslemde] = useState(false);

  // Yeni istek geldiğinde aşamayı sıfırla ve dialog'u aç/kapat
  useEffect(() => {
    setDurum({ asama: 'cakisma' });
    setIslemde(false);
    const el = dialogRef.current;
    if (!el) return;
    if (istek) {
      if (!el.open) {
        if (typeof el.showModal === 'function') {
          el.showModal();
        } else {
          el.setAttribute('open', '');
        }
      }
    } else if (el.open) {
      if (typeof el.close === 'function') {
        el.close();
      } else {
        el.removeAttribute('open');
      }
    }
  }, [istek]);

  // Escape tuşu (jsdom'da native cancel olayı tetiklenmeyebilir)
  useEffect(() => {
    if (!istek) return;
    const tus = (olay: KeyboardEvent) => {
      if (olay.key === 'Escape') {
        olay.preventDefault();
        onKapat();
      }
    };
    window.addEventListener('keydown', tus);
    return () => window.removeEventListener('keydown', tus);
  }, [istek, onKapat]);

  if (!istek) return null;

  const baskaBoslukBul = async () => {
    setDurum({ asama: 'araniyor' });
    const sonuc = await eylemler.planOnerisiAl({
      gorevler: [istek.gorev.id],
      baslangic: istek.gun,
      sureler: { [istek.gorev.id]: istek.sureDk },
    });
    const ilk = sonuc?.oneriler[0];
    if (ilk) {
      setDurum({ asama: 'oneri', oneri: ilk });
    } else {
      setDurum({ asama: 'bulunamadi' });
    }
  };

  const oneriyiYerlestir = async (oneri: PlanOnerisiOgesi) => {
    setIslemde(true);
    try {
      const tamam = await eylemler.planUygula([oneri]);
      if (tamam) {
        onAlternatifYerlestirildi?.(oneri.id);
        onKapat();
      }
    } finally {
      setIslemde(false);
    }
  };

  const yineDe = async () => {
    setIslemde(true);
    try {
      await onYineDeYerlestir(istek);
      onKapat();
    } finally {
      setIslemde(false);
    }
  };

  const baslik =
    durum.asama === 'oneri'
      ? 'İlk uygun boşluk'
      : durum.asama === 'bulunamadi'
        ? 'Boşluk bulunamadı'
        : 'Saatler çakışıyor';

  return (
    <dialog
      ref={dialogRef}
      className="tk-katman tk-dialog"
      aria-labelledby="tk-cakisma-baslik"
      onCancel={(e) => {
        e.preventDefault();
        onKapat();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onKapat();
      }}
    >
      <div className="tk-dialog__ust">
        <h2 id="tk-cakisma-baslik" className="tk-dialog__baslik">
          {baslik}
        </h2>
        <button
          type="button"
          className="tk-dialog__kapat"
          aria-label="Kapat"
          title="Kapat"
          onClick={onKapat}
        >
          <TakvimIkonu ad="x" />
        </button>
      </div>

      {durum.asama === 'oneri' ? (
        <>
          <p className="tk-dialog__metin">
            {durum.oneri.baslik} · {goreliGun(durum.oneri.gun, bugunGun)} · {durum.oneri.saat} –{' '}
            {dakikaSaat(saatDakika(durum.oneri.saat) + durum.oneri.sure)}
          </p>
          <div className="tk-dialog__eylemler">
            <button
              type="button"
              className="tk-dialog__dugme tk-dialog__dugme--akilli"
              disabled={islemde}
              onClick={() => void oneriyiYerlestir(durum.oneri)}
            >
              Yerleştir
            </button>
            <button
              type="button"
              className="tk-dialog__dugme"
              disabled={islemde}
              onClick={onKapat}
            >
              Vazgeç
            </button>
          </div>
        </>
      ) : durum.asama === 'bulunamadi' ? (
        <>
          <p className="tk-dialog__metin">
            Boşluk bulunamadı. Görev süresini kısaltarak tekrar dene.
          </p>
          <div className="tk-dialog__eylemler">
            <button
              type="button"
              className="tk-dialog__dugme tk-dialog__dugme--akilli"
              disabled={islemde}
              onClick={() => void yineDe()}
            >
              Yine de yerleştir
            </button>
            <button
              type="button"
              className="tk-dialog__dugme"
              disabled={islemde}
              onClick={onKapat}
            >
              Vazgeç
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="tk-dialog__metin">
            {istek.gorev.baslik} ile {istek.cakisan.baslik} aynı saate denk geliyor.
          </p>
          <div className="tk-dialog__eylemler">
            <button
              type="button"
              className="tk-dialog__dugme tk-dialog__dugme--akilli"
              disabled={durum.asama === 'araniyor' || islemde}
              onClick={() => void baskaBoslukBul()}
            >
              {durum.asama === 'araniyor' ? 'Boşluk aranıyor…' : 'Başka boşluk bul'}
            </button>
            <button
              type="button"
              className="tk-dialog__dugme tk-dialog__dugme--akilli"
              disabled={durum.asama === 'araniyor' || islemde}
              onClick={() => void yineDe()}
            >
              Yine de yerleştir
            </button>
            <button
              type="button"
              className="tk-dialog__dugme"
              disabled={islemde}
              onClick={onKapat}
            >
              Vazgeç
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}

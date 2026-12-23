import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ApiHatasi,
  calismaBitir,
  calismaDegistiBildir,
  calismayaDevamEt,
  calismayiDuraklat,
  type CalismaOturumu,
  type TakvimGorevi,
} from '../../api';
import { oturumSaniyesi, sayacMetni } from './SiradakiKart';
import { TakvimIkonu } from './takvimIkonlari';
import { sureMetni } from './tarih';

function hataMesaji(err: unknown, varsayilan: string): string {
  return err instanceof ApiHatasi ? err.mesaj : varsayilan;
}

export interface OdakPenceresiOzellikleri {
  acik: boolean;
  oturum: CalismaOturumu | null;
  gorev?: TakvimGorevi | null;
  onGuncellendi: (oturum: CalismaOturumu | null) => void;
  onGorevTamamla: (gorevId: string) => Promise<void>;
  onKapat: () => void;
}

export function OdakPenceresi({
  acik,
  oturum,
  gorev,
  onGuncellendi,
  onGorevTamamla,
  onKapat,
}: OdakPenceresiOzellikleri) {
  const [simdiMs, setSimdiMs] = useState(() => Date.now());
  const [mesgul, setMesgul] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  useEffect(() => {
    if (!acik) return;
    setHata(null);
    const tusDinle = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onKapat();
    };
    window.addEventListener('keydown', tusDinle);
    return () => window.removeEventListener('keydown', tusDinle);
  }, [acik, onKapat]);

  useEffect(() => {
    if (!acik || !oturum || oturum.duraklatildi_an != null) return;
    setSimdiMs(Date.now());
    const id = window.setInterval(() => setSimdiMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [acik, oturum]);

  if (!acik || !oturum) return null;

  const durakli = oturum.duraklatildi_an != null;
  const sure = sayacMetni(oturumSaniyesi(oturum, simdiMs));
  const baslik = oturum.gorev_basligi || gorev?.baslik || 'Serbest çalışma';

  async function duraklatVeyaDevam() {
    if (mesgul) return;
    setMesgul(true);
    setHata(null);
    try {
      const guncel = durakli ? await calismayaDevamEt() : await calismayiDuraklat();
      onGuncellendi(guncel);
      setSimdiMs(Date.now());
      calismaDegistiBildir();
    } catch (err) {
      setHata(
        hataMesaji(
          err,
          durakli ? 'Odak oturumu devam ettirilemedi.' : 'Odak oturumu duraklatılamadı.',
        ),
      );
    } finally {
      setMesgul(false);
    }
  }

  async function bitir(tamamla: boolean) {
    if (!oturum || mesgul) return;
    const gorevId = oturum.gorev_id;
    setMesgul(true);
    setHata(null);
    try {
      await calismaBitir();
      if (tamamla && gorevId) {
        await onGorevTamamla(gorevId);
      }
      onGuncellendi(null);
      calismaDegistiBildir();
      onKapat();
    } catch (err) {
      setHata(hataMesaji(err, 'Odak oturumu kapatılamadı.'));
    } finally {
      setMesgul(false);
    }
  }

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
        aria-label="Odak oturumu"
        className="tk-diyalog"
      >
        <div className="tk-diyalog-ust">
          <h2>Odak oturumu</h2>
          <button
            type="button"
            className="tk-dugme tk-dugme--kare"
            aria-label="Kapat"
            onClick={onKapat}
          >
            <TakvimIkonu ad="x" />
          </button>
        </div>

        <div className="tk-odak-icerik">
          <div className="tk-odak-sure" aria-live="off">
            {sure}
          </div>
          <h3>{baslik}</h3>
          <p className="tk-diyalog-metin">
            {durakli
              ? 'Duraklatıldı'
              : gorev?.sure
                ? `Planlanan süre · ${sureMetni(gorev.sure)}`
                : 'Odak oturumu sürüyor'}
          </p>

          {hata ? (
            <p role="alert" className="tk-uyari-metin">
              {hata}
            </p>
          ) : null}

          <div className="tk-odak-eylemler">
            <button
              type="button"
              className="tk-dugme tk-dugme--cerceve"
              disabled={mesgul}
              onClick={() => void duraklatVeyaDevam()}
            >
              <TakvimIkonu ad={durakli ? 'play' : 'pause'} boyut={16} />
              <span>{durakli ? 'Devam et' : 'Duraklat'}</span>
            </button>

            {oturum.gorev_id ? (
              <button
                type="button"
                className="tk-dugme tk-dugme--ana"
                disabled={mesgul}
                onClick={() => void bitir(true)}
              >
                <TakvimIkonu ad="circle-check" boyut={16} />
                <span>Bitir ve tamamla</span>
              </button>
            ) : null}

            <button
              type="button"
              className="tk-dugme"
              disabled={mesgul}
              onClick={() => void bitir(false)}
            >
              <span>Bitir</span>
            </button>
          </div>

          <p className="tk-diyalog-metin">Bu pencereyi kapatsan da sayaç çalışır.</p>
        </div>
      </div>
    </div>,
    document.body,
  );
}

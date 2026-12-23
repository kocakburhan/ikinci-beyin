import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { hatirlatmayiErtele } from '../api/takvim';
import { TakvimIkonu } from '../sayfalar/takvim/takvimIkonlari';
import '../sayfalar/takvim/takvim-belirtec.css';
import { bildirimSesiAcikMi, bildirimSesiCal } from './bildirimSesi';
import './uygulamaIciBildirim.css';

interface GelenBildirim {
  id: number;
  tur: string | null;
  baslik: string;
  metin: string;
  hedef: string;
  anahtar: string | null;
  eylemler: string[];
}

const EN_COK_KART = 3;
let siradakiKimlik = 1;

function goreceliHedef(hedef: string): string {
  try {
    const adres = new URL(hedef, window.location.origin);
    if (adres.origin === window.location.origin) {
      return `${adres.pathname}${adres.search}${adres.hash}`;
    }
  } catch {
    // Geçersiz adreste ana ekrana gidilir.
  }
  return '/';
}

/**
 * Servis çalışanından gelen `beyin-bildirim` iletilerini uygulama içinde
 * sağ üstte kart olarak gösterir ve hatırlatma sesini çalar.
 */
export function UygulamaIciBildirim() {
  const [kartlar, setKartlar] = useState<GelenBildirim[]>([]);
  const navigate = useNavigate();

  const kapat = useCallback((id: number) => {
    setKartlar((onceki) => onceki.filter((k) => k.id !== id));
  }, []);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !navigator.serviceWorker) {
      return undefined;
    }

    const dinleyici = (olay: MessageEvent) => {
      const veri = olay.data;
      if (!veri || typeof veri !== 'object' || veri.tip !== 'beyin-bildirim') return;

      const yeni: GelenBildirim = {
        id: siradakiKimlik++,
        tur: typeof veri.tur === 'string' ? veri.tur : null,
        baslik: typeof veri.baslik === 'string' && veri.baslik ? veri.baslik : 'İkinci Beyin',
        metin: typeof veri.metin === 'string' ? veri.metin : '',
        hedef: typeof veri.hedef === 'string' ? veri.hedef : '/',
        anahtar: typeof veri.anahtar === 'string' ? veri.anahtar : null,
        eylemler: Array.isArray(veri.eylemler) ? veri.eylemler : [],
      };

      setKartlar((onceki) => [yeni, ...onceki].slice(0, EN_COK_KART));
      if (bildirimSesiAcikMi()) {
        bildirimSesiCal();
      }
    };

    navigator.serviceWorker.addEventListener('message', dinleyici);
    return () => navigator.serviceWorker.removeEventListener('message', dinleyici);
  }, []);

  useEffect(() => {
    if (kartlar.length === 0) return undefined;
    const tusDinleyici = (olay: KeyboardEvent) => {
      if (olay.key === 'Escape') {
        setKartlar((onceki) => onceki.slice(1));
      }
    };
    window.addEventListener('keydown', tusDinleyici);
    return () => window.removeEventListener('keydown', tusDinleyici);
  }, [kartlar.length]);

  if (kartlar.length === 0) return null;

  const ertele = (kart: GelenBildirim) => {
    kapat(kart.id);
    if (kart.anahtar) {
      void hatirlatmayiErtele(kart.anahtar).catch(() => {});
    }
  };

  const ac = (kart: GelenBildirim) => {
    kapat(kart.id);
    navigate(goreceliHedef(kart.hedef));
  };

  return (
    <div className="tk-katman tk-bildirim-kapsayici" aria-live="polite">
      {kartlar.map((kart) => {
        const takvim = kart.tur === 'takvim';
        const erteleGoster = takvim && !!kart.anahtar && (kart.eylemler.length === 0 || kart.eylemler.includes('ertele'));
        const acGoster = takvim && !!kart.hedef && (kart.eylemler.length === 0 || kart.eylemler.includes('ac'));

        return (
          <div key={kart.id} role="status" className="tk-bildirim-karti">
            <div className="tk-bildirim-satir tk-bildirim-yay">
              <b className="tk-bildirim-ust">
                <TakvimIkonu ad={takvim ? 'bell-ring' : 'bell'} />
                <span>{takvim ? 'Hatırlatıcı' : kart.baslik}</span>
              </b>
              <button
                type="button"
                className="tk-bildirim-dugme tk-bildirim-kare"
                aria-label="Bildirimi kapat"
                onClick={() => kapat(kart.id)}
              >
                <TakvimIkonu ad="x" />
              </button>
            </div>
            {takvim ? <h3>{kart.baslik}</h3> : null}
            {kart.metin ? <p className="tk-bildirim-metin">{kart.metin}</p> : null}
            {takvim && (erteleGoster || acGoster) ? (
              <div className="tk-bildirim-eylemler">
                {erteleGoster ? (
                  <button
                    type="button"
                    className="tk-bildirim-dugme tk-bildirim-cerceve"
                    onClick={() => ertele(kart)}
                  >
                    10 dk ertele
                  </button>
                ) : null}
                {acGoster ? (
                  <button
                    type="button"
                    className="tk-bildirim-dugme tk-bildirim-ana"
                    onClick={() => ac(kart)}
                  >
                    Aç
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

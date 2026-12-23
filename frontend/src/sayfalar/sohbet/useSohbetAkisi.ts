import { useCallback, useEffect, useRef, useState } from 'react';
import { sohbetAkisAdresi, type SohbetAkisOlayi } from '../../api';

export type SohbetAkisBaglamOlayi = {
  tur: 'baglam';
  tur_id?: number;
  yuzde: number | null;
};

export type GenisSohbetAkisOlayi = SohbetAkisOlayi | SohbetAkisBaglamOlayi;

export type AkisBaglantiDurumu = 'baglaniyor' | 'acik' | 'kapali';

const ILK_BEKLEME_MS = 1000;
const EN_FAZLA_BEKLEME_MS = 15000;
// Bağlantı sessizce kopabilir (ağ değişimi, ekran kilidi); tarayıcı bunu çoğu zaman bildirmez.
// Sayfa düzenli yoklar; bu süre boyunca sunucudan hiçbir şey gelmezse bağlantı ölü sayılır.
export const YOKLAMA_ARALIGI_MS = 20000;
export const SESSIZLIK_SINIRI_MS = 45000;
// Sayfa bu süreden uzun arka planda kaldıysa geri dönünce bağlantı tazelenir.
export const ARKA_PLAN_SINIRI_MS = 10000;

export function useSohbetAkisi(
  sohbetId: number | null,
  etkin: boolean,
  onOlay: (olay: GenisSohbetAkisOlayi) => void,
): { baglantiDurumu: AkisBaglantiDurumu; yenidenBaglan: () => void } {
  const [baglantiDurumu, setBaglantiDurumu] = useState<AkisBaglantiDurumu>('kapali');
  const onOlayRef = useRef(onOlay);
  onOlayRef.current = onOlay;

  const soketRef = useRef<WebSocket | null>(null);
  const zamanlayiciRef = useRef<number | null>(null);
  const beklemeRef = useRef(ILK_BEKLEME_MS);
  const kapandiRef = useRef(false);
  const sonVeriRef = useRef(0);
  const yoklamaRef = useRef<number | null>(null);
  const gizlendiRef = useRef<number | null>(null);

  const zamanlayiciyiTemizle = useCallback(() => {
    if (zamanlayiciRef.current !== null) {
      window.clearTimeout(zamanlayiciRef.current);
      zamanlayiciRef.current = null;
    }
  }, []);

  const yoklamayiDurdur = useCallback(() => {
    if (yoklamaRef.current !== null) {
      window.clearInterval(yoklamaRef.current);
      yoklamaRef.current = null;
    }
  }, []);

  // Soketi bırakır; kapanış olayını beklemez (ölü soket onu çok geç verir).
  const soketiBirak = useCallback(() => {
    yoklamayiDurdur();
    const ws = soketRef.current;
    soketRef.current = null;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      ws.close();
    }
  }, [yoklamayiDurdur]);

  const baglan = useCallback(() => {
    if (!etkin || sohbetId === null || kapandiRef.current) return;
    if (typeof WebSocket === 'undefined') return;

    const mevcut = soketRef.current;
    if (
      mevcut &&
      (mevcut.readyState === WebSocket.OPEN || mevcut.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    zamanlayiciyiTemizle();
    setBaglantiDurumu('baglaniyor');

    const ws = new WebSocket(sohbetAkisAdresi(sohbetId));
    soketRef.current = ws;

    ws.addEventListener('open', () => {
      if (soketRef.current !== ws || kapandiRef.current) return;
      beklemeRef.current = ILK_BEKLEME_MS;
      sonVeriRef.current = Date.now();
      setBaglantiDurumu('acik');
      yoklamayiDurdur();
      yoklamaRef.current = window.setInterval(() => {
        if (soketRef.current !== ws) return;
        if (Date.now() - sonVeriRef.current > SESSIZLIK_SINIRI_MS) {
          // Ölü bağlantı: hemen yeniden bağlan; sunucu güncel tur durumunu baştan gönderir.
          soketiBirak();
          setBaglantiDurumu('kapali');
          baglan();
          return;
        }
        try {
          ws.send('ping');
        } catch {
          // Gönderilemezse sessizlik sınırı bağlantıyı yeniler.
        }
      }, YOKLAMA_ARALIGI_MS);
    });

    ws.addEventListener('message', (olay) => {
      if (soketRef.current !== ws || kapandiRef.current) return;
      sonVeriRef.current = Date.now();
      if (typeof olay.data !== 'string') return;
      try {
        const veri = JSON.parse(olay.data) as GenisSohbetAkisOlayi | { tur: 'pong' };
        if (veri.tur === 'pong') return;
        if (veri && typeof veri === 'object' && typeof veri.tur === 'string') {
          onOlayRef.current(veri);
        }
      } catch {
        // Geçersiz mesaj yoksayılır.
      }
    });

    ws.addEventListener('close', (olay) => {
      if (soketRef.current !== ws) return;
      yoklamayiDurdur();
      soketRef.current = null;
      setBaglantiDurumu('kapali');

      if (kapandiRef.current) return;
      // 1008: oturum geçersiz veya sohbet bulunamadı — otomatik döngüye girme.
      if (olay.code === 1008) return;

      const bekleme = beklemeRef.current;
      beklemeRef.current = Math.min(bekleme * 2, EN_FAZLA_BEKLEME_MS);
      zamanlayiciRef.current = window.setTimeout(() => {
        zamanlayiciRef.current = null;
        baglan();
      }, bekleme);
    });

    ws.addEventListener('error', () => {
      // Kapanış olayı yeniden bağlanmayı yönetir.
    });
  }, [etkin, sohbetId, soketiBirak, yoklamayiDurdur, zamanlayiciyiTemizle]);

  const yenidenBaglan = useCallback(() => {
    beklemeRef.current = ILK_BEKLEME_MS;
    zamanlayiciyiTemizle();
    baglan();
  }, [baglan, zamanlayiciyiTemizle]);

  useEffect(() => {
    if (!etkin || sohbetId === null) {
      setBaglantiDurumu('kapali');
      return;
    }

    kapandiRef.current = false;
    beklemeRef.current = ILK_BEKLEME_MS;
    baglan();

    function gorunurlukDegisti() {
      if (document.visibilityState !== 'visible') {
        gizlendiRef.current = Date.now();
        return;
      }
      const gizlendi = gizlendiRef.current;
      gizlendiRef.current = null;
      // Uzun süre arka planda kalan sayfanın bağlantısı açık görünse de ölü olabilir.
      if (gizlendi !== null && Date.now() - gizlendi > ARKA_PLAN_SINIRI_MS) {
        soketiBirak();
      }
      yenidenBaglan();
    }

    function cevrimiciOldu() {
      yenidenBaglan();
    }

    document.addEventListener('visibilitychange', gorunurlukDegisti);
    window.addEventListener('online', cevrimiciOldu);

    return () => {
      kapandiRef.current = true;
      document.removeEventListener('visibilitychange', gorunurlukDegisti);
      window.removeEventListener('online', cevrimiciOldu);
      zamanlayiciyiTemizle();
      soketiBirak();
    };
  }, [baglan, etkin, sohbetId, soketiBirak, yenidenBaglan, zamanlayiciyiTemizle]);

  return { baglantiDurumu, yenidenBaglan };
}

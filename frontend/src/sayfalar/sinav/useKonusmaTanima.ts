import { useCallback, useEffect, useRef, useState } from 'react';

export interface KonusmaTanimaSonucOgesi {
  transcript: string;
}

export interface KonusmaTanimaSonucu {
  isFinal: boolean;
  length: number;
  [index: number]: KonusmaTanimaSonucOgesi;
}

export interface KonusmaTanimaOlayi {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: KonusmaTanimaSonucu;
  };
}

export interface KonusmaTanimaHataOlayi {
  error: string;
}

export interface TarayiciKonusmaTanima {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((olay: KonusmaTanimaOlayi) => void) | null;
  onerror: ((olay: KonusmaTanimaHataOlayi) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

type KonusmaTanimaKurucusu = new () => TarayiciKonusmaTanima;

function konusmaTanimaKurucusunuBul(): KonusmaTanimaKurucusu | null {
  if (typeof window === 'undefined') return null;
  const pencere = window as unknown as {
    SpeechRecognition?: KonusmaTanimaKurucusu;
    webkitSpeechRecognition?: KonusmaTanimaKurucusu;
  };
  return pencere.SpeechRecognition ?? pencere.webkitSpeechRecognition ?? null;
}

export interface UseKonusmaTanimaSonucu {
  destekli: boolean;
  dinliyor: boolean;
  hata: string | null;
  baslat: () => void;
  durdur: () => void;
  degistir: () => void;
}

/**
 * Tarayıcının SpeechRecognition / webkitSpeechRecognition arayüzünü
 * Türkçe sürekli modda yönetir. Desteklenmiyorsa `destekli: false` döner.
 */
export function useKonusmaTanima(
  onMetin: (metin: string) => void,
): UseKonusmaTanimaSonucu {
  const kurucu = konusmaTanimaKurucusunuBul();
  const destekli = kurucu !== null;

  const [dinliyor, setDinliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  const ornekRef = useRef<TarayiciKonusmaTanima | null>(null);
  const onMetinRef = useRef(onMetin);
  onMetinRef.current = onMetin;

  const durdur = useCallback(() => {
    const ornek = ornekRef.current;
    if (ornek) {
      try {
        ornek.stop();
      } catch {
        // Zaten durmuş olabilir.
      }
      ornekRef.current = null;
    }
    setDinliyor(false);
  }, []);

  const baslat = useCallback(() => {
    const Kurucu = konusmaTanimaKurucusunuBul();
    if (!Kurucu) return;

    setHata(null);
    if (ornekRef.current) {
      durdur();
    }

    try {
      const ornek = new Kurucu();
      ornek.lang = 'tr-TR';
      ornek.continuous = true;
      ornek.interimResults = false;

      ornek.onresult = (olay: KonusmaTanimaOlayi) => {
        const parcalar: string[] = [];
        for (let i = olay.resultIndex; i < olay.results.length; i += 1) {
          const sonuc = olay.results[i];
          if (sonuc && sonuc.isFinal && sonuc[0]?.transcript) {
            const temiz = sonuc[0].transcript.trim();
            if (temiz) parcalar.push(temiz);
          }
        }
        if (parcalar.length > 0) {
          onMetinRef.current(parcalar.join(' '));
        }
      };

      ornek.onerror = (olay: KonusmaTanimaHataOlayi) => {
        if (olay.error === 'not-allowed' || olay.error === 'service-not-allowed') {
          setHata('Mikrofon izni verilmedi. Tarayıcı ayarlarından izin verebilirsin.');
        } else if (olay.error === 'no-speech') {
          setHata('Ses algılanamadı. Tekrar deneyebilirsin.');
        } else if (olay.error !== 'aborted') {
          setHata('Sesle yazma sırasında bir sorun oluştu.');
        }
        setDinliyor(false);
        ornekRef.current = null;
      };

      ornek.onend = () => {
        setDinliyor(false);
        ornekRef.current = null;
      };

      ornekRef.current = ornek;
      ornek.start();
      setDinliyor(true);
    } catch {
      setHata('Sesle yazma başlatılamadı.');
      setDinliyor(false);
      ornekRef.current = null;
    }
  }, [durdur]);

  const degistir = useCallback(() => {
    if (dinliyor) {
      durdur();
    } else {
      baslat();
    }
  }, [dinliyor, baslat, durdur]);

  useEffect(() => {
    return () => {
      const ornek = ornekRef.current;
      if (ornek) {
        try {
          if (ornek.abort) {
            ornek.abort();
          } else {
            ornek.stop();
          }
        } catch {
          // Sessizce kapat.
        }
        ornekRef.current = null;
      }
    };
  }, []);

  return { destekli, dinliyor, hata, baslat, durdur, degistir };
}

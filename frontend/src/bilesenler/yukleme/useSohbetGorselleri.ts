import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiHatasi, sohbetGorseliYukle, type SohbetGorseli } from '../../api';

export const EN_FAZLA_SOHBET_GORSELI = 10;

const SOHBET_GORSEL_TURLERI = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/tiff',
]);

const SOHBET_GORSEL_UZANTILARI = ['.png', '.jpg', '.jpeg', '.webp', '.tif', '.tiff'];

export interface SohbetGorselEki {
  id: string;
  gorselId: number | null;
  ad: string;
  onizlemeAdresi: string | null;
  gorsel: SohbetGorseli | null;
  durum: 'yukleniyor' | 'hazir' | 'hata';
  durumMetni: string;
  hataMesaji: string | null;
}

/**
 * Seçilen dosyanın sohbette doğrudan modele gönderilecek bir görsel olup olmadığını belirler.
 */
export function sohbetGorseliMi(dosya: Pick<File, 'name' | 'type'>): boolean {
  const tur = dosya.type.trim().toLowerCase();
  if (SOHBET_GORSEL_TURLERI.has(tur)) {
    return true;
  }
  const ad = dosya.name.trim().toLowerCase();
  return SOHBET_GORSEL_UZANTILARI.some((uzanti) => ad.endsWith(uzanti));
}

function yerelOnizlemeOlustur(dosya: File): string | null {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return null;
  }
  try {
    return URL.createObjectURL(dosya);
  } catch {
    return null;
  }
}

function yerelOnizlemeSil(url: string | undefined) {
  if (!url) return;
  if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Yok sayılır.
    }
  }
}

export function useSohbetGorselleri(sohbetId?: number | null) {
  const [gorseller, setGorseller] = useState<SohbetGorselEki[]>([]);
  const [hata, setHata] = useState<string | null>(null);

  const gorsellerRef = useRef<SohbetGorselEki[]>([]);
  const sayacRef = useRef(0);
  const iptalHaritasiRef = useRef<Map<string, AbortController>>(new Map());
  const onizlemeHaritasiRef = useRef<Map<string, string>>(new Map());
  const oncekiSohbetIdRef = useRef<number | null | undefined>(sohbetId);

  gorsellerRef.current = gorseller;

  const tumunuIptalEtVeTemizle = useCallback(() => {
    for (const denetleyici of iptalHaritasiRef.current.values()) {
      denetleyici.abort();
    }
    iptalHaritasiRef.current.clear();

    for (const url of onizlemeHaritasiRef.current.values()) {
      yerelOnizlemeSil(url);
    }
    onizlemeHaritasiRef.current.clear();
  }, []);

  useEffect(() => {
    if (oncekiSohbetIdRef.current !== sohbetId) {
      oncekiSohbetIdRef.current = sohbetId;
      tumunuIptalEtVeTemizle();
      setGorseller([]);
      setHata(null);
    }
  }, [sohbetId, tumunuIptalEtVeTemizle]);

  useEffect(() => {
    return () => {
      tumunuIptalEtVeTemizle();
    };
  }, [tumunuIptalEtVeTemizle]);

  const gorselleriEkle = useCallback(
    async (dosyalar: File[]) => {
      if (dosyalar.length === 0) return;
      if (sohbetId == null) {
        setHata('Görsel eklemek için sohbet hazır olmalı.');
        return;
      }

      const etkinAdet = gorsellerRef.current.filter((g) => g.durum !== 'hata').length;
      const kalanHak = Math.max(0, EN_FAZLA_SOHBET_GORSELI - etkinAdet);

      if (kalanHak === 0) {
        setHata(`Bir mesaja en fazla ${EN_FAZLA_SOHBET_GORSELI} görsel eklenebilir.`);
        return;
      }

      const kabulEdilenler = dosyalar.slice(0, kalanHak);
      if (dosyalar.length > kalanHak) {
        setHata(`Bir mesaja en fazla ${EN_FAZLA_SOHBET_GORSELI} görsel eklenebilir.`);
      } else {
        setHata(null);
      }

      const yeniKayitlar: Array<{ id: string; dosya: File; oge: SohbetGorselEki }> =
        kabulEdilenler.map((dosya) => {
          const id = `gorsel-${++sayacRef.current}`;
          const onizleme = yerelOnizlemeOlustur(dosya);
          if (onizleme) {
            onizlemeHaritasiRef.current.set(id, onizleme);
          }
          return {
            id,
            dosya,
            oge: {
              id,
              gorselId: null,
              ad: dosya.name || 'Görsel',
              onizlemeAdresi: onizleme,
              gorsel: null,
              durum: 'yukleniyor',
              durumMetni: 'Yükleniyor…',
              hataMesaji: null,
            },
          };
        });

      setGorseller((onceki) => [...onceki, ...yeniKayitlar.map((k) => k.oge)]);

      await Promise.all(
        yeniKayitlar.map(async ({ id, dosya }) => {
          const denetleyici = new AbortController();
          iptalHaritasiRef.current.set(id, denetleyici);

          try {
            const sonuc = await sohbetGorseliYukle(sohbetId, dosya, {
              signal: denetleyici.signal,
              onIlerleme: (bilgi) => {
                setGorseller((onceki) =>
                  onceki.map((g) =>
                    g.id === id && g.durum === 'yukleniyor'
                      ? {
                          ...g,
                          durumMetni:
                            bilgi.yuzde > 0 ? `Yükleniyor · %${bilgi.yuzde}` : 'Yükleniyor…',
                        }
                      : g,
                  ),
                );
              },
            });

            if (denetleyici.signal.aborted) return;
            setGorseller((onceki) =>
              onceki.map((g) =>
                g.id === id
                  ? {
                      ...g,
                      gorselId: sonuc.id,
                      ad: sonuc.ad,
                      gorsel: sonuc,
                      onizlemeAdresi: g.onizlemeAdresi ?? sonuc.adres,
                      durum: 'hazir',
                      durumMetni: 'Hazır',
                      hataMesaji: null,
                    }
                  : g,
              ),
            );
          } catch (err) {
            if (
              denetleyici.signal.aborted ||
              (err instanceof DOMException && err.name === 'AbortError')
            ) {
              return;
            }
            const mesaj = err instanceof ApiHatasi ? err.mesaj : 'Görsel yüklenemedi.';
            setGorseller((onceki) =>
              onceki.map((g) =>
                g.id === id
                  ? {
                      ...g,
                      durum: 'hata',
                      durumMetni: 'Yüklenemedi',
                      hataMesaji: mesaj,
                    }
                  : g,
              ),
            );
          } finally {
            iptalHaritasiRef.current.delete(id);
          }
        }),
      );
    },
    [sohbetId],
  );

  const gorselKaldir = useCallback((id: string) => {
    const denetleyici = iptalHaritasiRef.current.get(id);
    if (denetleyici) {
      denetleyici.abort();
      iptalHaritasiRef.current.delete(id);
    }
    const url = onizlemeHaritasiRef.current.get(id);
    if (url) {
      yerelOnizlemeSil(url);
      onizlemeHaritasiRef.current.delete(id);
    }
    setGorseller((onceki) => onceki.filter((g) => g.id !== id));
    setHata(null);
  }, []);

  const gorselleriTemizle = useCallback(() => {
    tumunuIptalEtVeTemizle();
    setGorseller([]);
    setHata(null);
  }, [tumunuIptalEtVeTemizle]);

  const gorselYukleniyor = useMemo(
    () => gorseller.some((g) => g.durum === 'yukleniyor'),
    [gorseller],
  );

  const hazirGorseller = useMemo<SohbetGorseli[]>(
    () =>
      gorseller
        .filter((g) => g.durum === 'hazir' && g.gorsel !== null)
        .map((g) => g.gorsel as SohbetGorseli),
    [gorseller],
  );

  const hazirGorselIdleri = useMemo(
    () => hazirGorseller.map((g) => g.id),
    [hazirGorseller],
  );

  return {
    gorselEkleri: gorseller,
    hazirGorseller,
    gorselIdleri: hazirGorselIdleri,
    gorselYukleniyor,
    gorselHata: hata,
    gorselleriEkle,
    gorselKaldir,
    gorselleriTemizle,
  };
}

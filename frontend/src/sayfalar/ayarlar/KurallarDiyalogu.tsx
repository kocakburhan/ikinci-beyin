import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react';
import { ApiHatasi } from '../../api/istemci';
import { Dugme, Kart } from '../../bilesenler';
import { kurallariKaydet, type KurallarYaniti } from './api';

const EN_FAZLA_UZUNLUK = 20_000;

export interface KurallarDiyaloguOzellikleri {
  acik: boolean;
  baslangicMaddeler: string[];
  onKapat: () => void;
  onKaydedildi: (yanit: KurallarYaniti) => void;
}

/**
 * Kalıcı kuralları madde madde ekleme, düzenleme ve silme diyaloğu.
 */
export function KurallarDiyalogu({
  acik,
  baslangicMaddeler,
  onKapat,
  onKaydedildi,
}: KurallarDiyaloguOzellikleri) {
  const [maddeler, setMaddeler] = useState<string[]>(baslangicMaddeler);
  const [yeniKural, setYeniKural] = useState('');
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  useEffect(() => {
    if (acik) {
      setMaddeler(baslangicMaddeler);
      setYeniKural('');
      setHata(null);
    }
  }, [acik, baslangicMaddeler]);

  useEffect(() => {
    if (!acik) return;
    function tusaBasildi(olay: globalThis.KeyboardEvent) {
      if (olay.key === 'Escape' && !kaydediliyor) {
        onKapat();
      }
    }
    window.addEventListener('keydown', tusaBasildi);
    return () => window.removeEventListener('keydown', tusaBasildi);
  }, [acik, kaydediliyor, onKapat]);

  if (!acik) return null;

  function maddeEkle() {
    const temiz = yeniKural.trim();
    if (!temiz) return;
    setMaddeler((onceki) => [...onceki, temiz]);
    setYeniKural('');
    setHata(null);
  }

  function yeniKuralTusu(olay: KeyboardEvent<HTMLInputElement>) {
    if (olay.key === 'Enter') {
      olay.preventDefault();
      maddeEkle();
    }
  }

  function maddeDegistir(indeks: number, deger: string) {
    setMaddeler((onceki) => onceki.map((eski, i) => (i === indeks ? deger : eski)));
    setHata(null);
  }

  function maddeSil(indeks: number) {
    setMaddeler((onceki) => onceki.filter((_, i) => i !== indeks));
    setHata(null);
  }

  async function kaydet(olay: FormEvent) {
    olay.preventDefault();
    const tumMaddeler = [...maddeler];
    const bekleyen = yeniKural.trim();
    if (bekleyen) {
      tumMaddeler.push(bekleyen);
    }
    const temizMaddeler = tumMaddeler.map((m) => m.trim()).filter(Boolean);
    const metin = temizMaddeler.map((m) => `- ${m}`).join('\n');

    if (metin.length > EN_FAZLA_UZUNLUK) {
      setHata('Kurallar toplamda çok uzun oldu. Lütfen birkaç maddeyi kısalt.');
      return;
    }

    setKaydediliyor(true);
    setHata(null);
    try {
      const yanit = await kurallariKaydet(metin);
      setYeniKural('');
      onKaydedildi(yanit);
    } catch (err) {
      setHata(err instanceof ApiHatasi ? err.mesaj : 'Kurallar kaydedilemedi.');
    } finally {
      setKaydediliyor(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="kurallar-diyalog-baslik"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
    >
      <Kart className="flex max-h-[85vh] w-full max-w-lg flex-col gap-4 overflow-y-auto shadow-xl">
        <div className="flex items-center justify-between gap-2">
          <h2 id="kurallar-diyalog-baslik" className="m-0 text-[20px] font-bold text-metin">
            Kalıcı kurallarım
          </h2>
          <button
            type="button"
            onClick={onKapat}
            disabled={kaydediliyor}
            aria-label="Kapat"
            className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[12px] bg-transparent text-[20px] text-ikincil hover:text-metin disabled:opacity-55"
          >
            ×
          </button>
        </div>

        <p className="m-0 text-[13px] leading-relaxed text-ikincil">
          Buraya yazdığın kurallar her sohbette ve çalışmada geçerli olur.
        </p>

        <form onSubmit={kaydet} className="flex flex-col gap-3.5">
          {maddeler.length === 0 ? (
            <p className="m-0 rounded-[14px] border border-ince-cizgi bg-zemin px-3.5 py-3 text-[14px] text-ikincil">
              Henüz bir kuralın yok. Aşağıdan yeni bir kural ekleyebilirsin.
            </p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {maddeler.map((madde, indeks) => (
                <li key={indeks} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={madde}
                    onChange={(e) => maddeDegistir(indeks, e.target.value)}
                    aria-label={`Kural ${indeks + 1}`}
                    className="min-h-[44px] min-w-0 flex-1 rounded-[12px] border border-cizgi bg-zemin px-3 text-[15px] text-metin"
                  />
                  <Dugme
                    type="button"
                    tur="sade"
                    onClick={() => maddeSil(indeks)}
                    disabled={kaydediliyor}
                    aria-label={`Kural ${indeks + 1} sil`}
                    className="shrink-0 px-3.5"
                  >
                    Sil
                  </Dugme>
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-col gap-1.5 border-t border-ince-cizgi pt-3">
            <label
              htmlFor="yeni-kural-girdi"
              className="text-[13px] font-semibold text-metin"
            >
              Yeni kural ekle
            </label>
            <div className="flex items-center gap-2">
              <input
                id="yeni-kural-girdi"
                type="text"
                value={yeniKural}
                onChange={(e) => setYeniKural(e.target.value)}
                onKeyDown={yeniKuralTusu}
                placeholder="Örn. Karusellerde kancayı ben seçerim"
                className="min-h-[44px] min-w-0 flex-1 rounded-[12px] border border-cizgi bg-zemin px-3 text-[15px] text-metin"
              />
              <Dugme
                type="button"
                tur="sade"
                onClick={maddeEkle}
                disabled={kaydediliyor || !yeniKural.trim()}
                className="shrink-0 px-4"
              >
                Ekle
              </Dugme>
            </div>
          </div>

          {hata ? (
            <div
              role="alert"
              className="rounded-[12px] bg-hata-zemin px-3.5 py-2.5 text-[14px] font-medium text-hata"
            >
              {hata}
            </div>
          ) : null}

          <div className="flex justify-end gap-2 pt-1">
            <Dugme type="button" tur="sade" onClick={onKapat} disabled={kaydediliyor}>
              Vazgeç
            </Dugme>
            <Dugme type="submit" disabled={kaydediliyor}>
              {kaydediliyor ? 'Kaydediliyor…' : 'Kaydet'}
            </Dugme>
          </div>
        </form>
      </Kart>
    </div>
  );
}

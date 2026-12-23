import { useState, type FormEvent } from 'react';
import { Dugme, Kart } from '../../bilesenler';
import { BAGLANTI_GEREKLI, useCevrimdisi } from '../../cevrimdisi/useCevrimdisi';
import { yeniDenemeOlustur } from './api';
import type { SinavCesidi } from './tipler';
import { SINAV_CESITLERI, sinavHataMesaji } from './yardimcilar';

export interface YeniDenemeDiyaloguOzellikleri {
  acik: boolean;
  projeId: string;
  onKapat: () => void;
  onBasladi: (isId: number) => void;
}

export function YeniDenemeDiyalogu({
  acik,
  projeId,
  onKapat,
  onBasladi,
}: YeniDenemeDiyaloguOzellikleri) {
  const cevrimdisi = useCevrimdisi();
  const [sinav, setSinav] = useState<SinavCesidi | ''>('vize');
  const [soruSayisi, setSoruSayisi] = useState('5');
  const [sureDakika, setSureDakika] = useState('45');
  const [notMetni, setNotMetni] = useState('');
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  if (!acik) return null;

  function sifirlaVeKapat() {
    setHata(null);
    onKapat();
  }

  async function gonder(olay: FormEvent) {
    olay.preventDefault();
    setHata(null);

    let parsedSoru: number | null = null;
    if (soruSayisi.trim() !== '') {
      const sayi = Number.parseInt(soruSayisi.trim(), 10);
      if (!Number.isFinite(sayi) || sayi < 1 || sayi > 20) {
        setHata('Soru sayısı 1 ile 20 arasında olmalı.');
        return;
      }
      parsedSoru = sayi;
    }

    let parsedSure: number | null = null;
    if (sureDakika.trim() !== '') {
      const sayi = Number.parseInt(sureDakika.trim(), 10);
      if (!Number.isFinite(sayi) || sayi < 10 || sayi > 240) {
        setHata('Süre 10 ile 240 dakika arasında olmalı.');
        return;
      }
      parsedSure = sayi;
    }

    const temizNot = notMetni.trim();
    if (temizNot.length > 500) {
      setHata('Not en fazla 500 karakter olabilir.');
      return;
    }

    setGonderiliyor(true);
    try {
      const yanit = await yeniDenemeOlustur({
        proje_id: projeId,
        sinav: sinav === '' ? null : sinav,
        soru_sayisi: parsedSoru,
        sure_dakika: parsedSure,
        not: temizNot === '' ? null : temizNot,
      });
      setNotMetni('');
      setHata(null);
      onBasladi(yanit.is_id);
    } catch (err) {
      setHata(sinavHataMesaji(err, 'Deneme sınavı başlatılamadı. Lütfen tekrar dene.'));
    } finally {
      setGonderiliyor(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="yeni-deneme-baslik"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
    >
      <Kart className="flex max-h-[90vh] w-full max-w-md flex-col gap-4 overflow-y-auto shadow-xl">
        <div className="flex items-center justify-between gap-2">
          <h2 id="yeni-deneme-baslik" className="m-0 text-[20px] font-bold text-metin">
            Yeni deneme sınavı
          </h2>
          <button
            type="button"
            onClick={sifirlaVeKapat}
            aria-label="Kapat"
            className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[12px] border-none bg-transparent text-[22px] text-ikincil hover:text-metin"
          >
            ×
          </button>
        </div>

        <form onSubmit={gonder} className="flex flex-col gap-3.5">
          <label className="flex flex-col gap-1.5 text-[14px] font-semibold text-metin">
            Hangi sınav?
            <select
              value={sinav}
              onChange={(e) => setSinav(e.target.value as SinavCesidi | '')}
              className="min-h-[44px] rounded-[12px] border border-cizgi bg-zemin px-3.5 text-[15px] font-normal text-metin"
            >
              {SINAV_CESITLERI.map((secenek) => (
                <option key={secenek.deger} value={secenek.deger}>
                  {secenek.etiket}
                </option>
              ))}
              <option value="">Genel deneme</option>
            </select>
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-[14px] font-semibold text-metin">
              Soru sayısı
              <input
                type="number"
                min={1}
                max={20}
                value={soruSayisi}
                onChange={(e) => setSoruSayisi(e.target.value)}
                placeholder="Örn. 5"
                className="min-h-[44px] rounded-[12px] border border-cizgi bg-zemin px-3.5 text-[15px] font-normal text-metin"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-[14px] font-semibold text-metin">
              Süre (dakika)
              <input
                type="number"
                min={10}
                max={240}
                value={sureDakika}
                onChange={(e) => setSureDakika(e.target.value)}
                placeholder="Örn. 45"
                className="min-h-[44px] rounded-[12px] border border-cizgi bg-zemin px-3.5 text-[15px] font-normal text-metin"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1.5 text-[14px] font-semibold text-metin">
            İsteğe bağlı not
            <textarea
              value={notMetni}
              onChange={(e) => setNotMetni(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder="Örn. İlk 4 hafta ve tımar sistemine ağırlık verilsin"
              className="rounded-[12px] border border-cizgi bg-zemin px-3.5 py-2.5 text-[15px] font-normal text-metin"
            />
          </label>

          {hata ? (
            <div
              role="alert"
              className="rounded-[12px] bg-hata-zemin px-3.5 py-2.5 text-[14px] font-medium text-hata"
            >
              {hata}
            </div>
          ) : null}

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Dugme type="button" tur="sade" onClick={sifirlaVeKapat} disabled={gonderiliyor}>
              Vazgeç
            </Dugme>
            <Dugme type="submit" disabled={cevrimdisi || gonderiliyor} aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined} title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}>
              {gonderiliyor ? 'Hazırlanıyor…' : 'Sınavı hazırla'}
            </Dugme>
          </div>
        </form>
      </Kart>
    </div>
  );
}

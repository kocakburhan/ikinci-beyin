import { useState } from 'react';
import {
  ApiHatasi,
  degisikligiGeriAl,
  degisikligiOnayla,
  karariBekle,
  type DegisiklikDurumu,
  type DegisiklikKartiVerisi,
} from '../../api';
import { Cip, Dugme } from '../../bilesenler';
import { BAGLANTI_GEREKLI, useCevrimdisi } from '../../cevrimdisi/useCevrimdisi';
import { dosyaAdiniBicimle } from './sohbetYardimcilari';

export interface DegisiklikKartiOzellikleri {
  kart: DegisiklikKartiVerisi;
  onDurumDegisti: (kimlik: string, yeniDurum: DegisiklikDurumu) => void;
}

export function DegisiklikKarti({ kart, onDurumDegisti }: DegisiklikKartiOzellikleri) {
  const cevrimdisi = useCevrimdisi();
  const [geriAlOnayiAcik, setGeriAlOnayiAcik] = useState(false);
  const [farkAcik, setFarkAcik] = useState(false);
  const [islemde, setIslemde] = useState<'onayla' | 'geri_al' | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [sirada, setSirada] = useState(false);

  const sayfaSayisi = kart.dosyalar.length;
  const tumuMarkdown = kart.dosyalar.length > 0 && kart.dosyalar.every((d) => d.yol.endsWith('.md'));
  const birim = tumuMarkdown ? 'sayfa' : 'dosya';

  async function onayla() {
    if (cevrimdisi || islemde !== null) return;
    setIslemde('onayla');
    setHata(null);
    try {
      let sonuc = await degisikligiOnayla(kart.commit);
      if (sonuc.sirada) {
        // Beyin şu an başka bir işte; karar sırada, kasa boşalınca uygulanır.
        setSirada(true);
        sonuc = { ...sonuc, durum: await karariBekle(kart.commit, 'onaylandi') };
      }
      onDurumDegisti(kart.commit, sonuc.durum);
    } catch (err) {
      setHata(
        err instanceof ApiHatasi
          ? err.mesaj
          : err instanceof Error && err.message === 'karar_zaman_asimi'
            ? 'Kararın sırada; beyin işini bitirince uygulanacak.'
            : 'Değişiklik onaylanamadı.',
      );
    } finally {
      setSirada(false);
      setIslemde(null);
    }
  }

  async function geriAl() {
    if (cevrimdisi || islemde !== null) return;
    setIslemde('geri_al');
    setHata(null);
    try {
      let sonuc = await degisikligiGeriAl(kart.commit);
      if (sonuc.sirada) {
        // Beyin şu an başka bir işte; karar sırada, kasa boşalınca uygulanır.
        setSirada(true);
        sonuc = { ...sonuc, durum: await karariBekle(kart.commit, 'geri_alindi') };
      }
      setGeriAlOnayiAcik(false);
      onDurumDegisti(kart.commit, sonuc.durum);
    } catch (err) {
      setHata(
        err instanceof ApiHatasi
          ? err.mesaj
          : err instanceof Error && err.message === 'karar_zaman_asimi'
            ? 'Kararın sırada; beyin işini bitirince uygulanacak.'
            : 'Değişiklik geri alınamadı.',
      );
    } finally {
      setSirada(false);
      setIslemde(null);
    }
  }

  return (
    <section
      aria-label="Değişiklik kartı"
      className="flex flex-col gap-3 rounded-[16px] border border-cizgi bg-yuzey p-3.5 md:p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-[var(--renk-yesil-kart-zemin)] text-yesil-metin"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" />
              <path d="M9 9h6M9 13h4" />
            </svg>
          </span>
          <div className="flex flex-col">
            <span className="text-[14px] font-bold text-metin md:text-[15px]">
              Değişiklik kartı · {sayfaSayisi} {birim}
            </span>
            <span className="text-[12px] text-ikincil">
              {kart.durum === 'bekliyor'
                ? 'Onayını bekliyor'
                : kart.durum === 'onaylandi'
                  ? 'Değişiklikler onaylandı'
                  : 'Değişiklikler geri alındı'}
            </span>
          </div>
        </div>

        {kart.durum === 'onaylandi' ? (
          <Cip ton="yesil">Onaylandı</Cip>
        ) : kart.durum === 'geri_alindi' ? (
          <Cip ton="seftali">Geri alındı</Cip>
        ) : null}
      </div>

      {kart.dosyalar.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {kart.dosyalar.map((dosya) => {
            const { ad, bolum } = dosyaAdiniBicimle(dosya.yol, dosya.baslik);
            return (
              <li
                key={dosya.yol}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] bg-zemin px-3 py-2 text-[13px]"
              >
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  {bolum ? (
                    <span className="text-[11px] font-semibold text-ikincil">{bolum} ·</span>
                  ) : null}
                  <span className="break-words font-semibold text-metin">{ad}</span>
                  {dosya.yeni_sayfa ? (
                    <span className="rounded-full bg-toz-pembe px-2 py-0.5 text-[11px] font-semibold text-toz-pembe-metin">
                      Yeni sayfa
                    </span>
                  ) : dosya.yeni ? (
                    <span className="rounded-full bg-toz-pembe px-2 py-0.5 text-[11px] font-semibold text-toz-pembe-metin">
                      Yeni
                    </span>
                  ) : null}
                </div>

                {dosya.ekleme !== null || dosya.silme !== null ? (
                  <span className="flex shrink-0 items-center gap-2 text-[12px] font-semibold">
                    {dosya.ekleme !== null && dosya.ekleme > 0 ? (
                      <span className="text-yesil-metin">+{dosya.ekleme}</span>
                    ) : null}
                    {dosya.silme !== null && dosya.silme > 0 ? (
                      <span className="text-hata">−{dosya.silme}</span>
                    ) : null}
                    {dosya.ekleme === 0 && dosya.silme === 0 ? (
                      <span className="text-ikincil">0</span>
                    ) : null}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      {farkAcik && kart.diff.trim() ? (
        <pre className="m-0 max-h-56 overflow-x-auto overflow-y-auto rounded-[12px] border border-cizgi bg-zemin p-3 text-[12px] leading-relaxed text-metin">
          {kart.diff}
        </pre>
      ) : null}

      {hata ? (
        <p role="alert" className="m-0 rounded-[10px] bg-hata-zemin px-3 py-2 text-[13px] font-medium text-hata">
          {hata}
        </p>
      ) : null}

      {kart.durum === 'bekliyor' ? (
        geriAlOnayiAcik ? (
          <div className="flex flex-col gap-2 rounded-[12px] border border-cizgi bg-zemin p-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-[13px] font-semibold text-metin">
              Bu değişiklikler geri alınsın mı?
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Dugme
                tur="sade"
                disabled={islemde !== null}
                onClick={() => setGeriAlOnayiAcik(false)}
                className="min-h-[44px] px-3.5 text-[13px]"
              >
                Vazgeç
              </Dugme>
              <Dugme
                tur="sade"
                disabled={cevrimdisi || islemde !== null}
                aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined}
                title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
                onClick={() => void geriAl()}
                className="min-h-[44px] border-hata/40 bg-hata-zemin px-3.5 text-[13px] text-hata hover:border-hata"
              >
                {islemde === 'geri_al' ? (sirada ? 'Sırada, birazdan geri alınacak…' : 'Geri alınıyor…') : 'Evet, geri al'}
              </Dugme>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {kart.diff.trim() ? (
              <Dugme
                tur="sade"
                disabled={islemde !== null}
                onClick={() => setFarkAcik((acik) => !acik)}
                className="min-h-[44px] px-3.5 text-[14px]"
              >
                {farkAcik ? 'Farkı gizle' : 'Farkı gör'}
              </Dugme>
            ) : null}
            <Dugme
              tur="sade"
              disabled={cevrimdisi || islemde !== null}
              aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined}
              title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
              onClick={() => {
                setHata(null);
                setGeriAlOnayiAcik(true);
              }}
              className="min-h-[44px] px-3.5 text-[14px] text-hata"
            >
              Geri al
            </Dugme>
            <Dugme
              tur="onay"
              disabled={cevrimdisi || islemde !== null}
              aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined}
              title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
              onClick={() => void onayla()}
              className="min-h-[44px] px-4 text-[14px]"
            >
              {islemde === 'onayla' ? (sirada ? 'Sırada, birazdan onaylanacak…' : 'Onaylanıyor…') : 'Onayla'}
            </Dugme>
          </div>
        )
      ) : kart.diff.trim() ? (
        <div className="flex justify-end">
          <Dugme
            tur="sade"
            onClick={() => setFarkAcik((acik) => !acik)}
            className="min-h-[44px] px-3 text-[13px]"
          >
            {farkAcik ? 'Farkı gizle' : 'Farkı gör'}
          </Dugme>
        </div>
      ) : null}
    </section>
  );
}

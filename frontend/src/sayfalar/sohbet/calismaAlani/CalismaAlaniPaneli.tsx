import { useId, useMemo } from 'react';
import { Link } from 'react-router';
import type { DegisiklikDurumu, DegisiklikKartiVerisi, Mesaj } from '../../../api';
import { Dugme, Maskot } from '../../../bilesenler';
import { useAtifEtiketleri, type AtifBilgisi } from '../../../okuyucu';
import { atifAdresiniOlustur } from '../../ansiklopedi/yardimcilar';
import { dosyaAdiniBicimle } from '../sohbetYardimcilari';
import { calismaAlaniTuret } from './calismaAlaniVerisi';

export interface CalismaAlaniPaneliOzellikleri {
  mesajlar: Mesaj[];
  /** Yüklenmemiş eski mesaj varsa bilgi notu gösterilir. */
  dahaEskiVar: boolean;
  onMesajaGit: (mesajId: number) => void;
  onKapat: () => void;
}

const DURUM_METINLERI: Record<DegisiklikDurumu, string> = {
  bekliyor: 'Onayını bekliyor',
  onaylandi: 'Değişiklikler onaylandı',
  geri_alindi: 'Değişiklikler geri alındı',
};

function atifBilgisiOlustur(citekey: string, konum: string | null): AtifBilgisi {
  return konum ? { citekey, konum } : { citekey };
}

function degisiklikOzeti(kart: DegisiklikKartiVerisi): {
  baslik: string;
  dosyaAdlari: string[];
} {
  const dosyaSayisi = kart.dosyalar.length;
  const tumuMarkdown =
    dosyaSayisi > 0 && kart.dosyalar.every((dosya) => dosya.yol.endsWith('.md'));
  const birim = tumuMarkdown ? 'sayfa' : 'dosya';
  return {
    baslik: `Değişiklik kartı · ${dosyaSayisi} ${birim}`,
    dosyaAdlari: kart.dosyalar.map(
      (dosya) => dosyaAdiniBicimle(dosya.yol, dosya.baslik).ad,
    ),
  };
}

const BOLUM_BASLIGI =
  'm-0 min-w-0 break-words text-[13px] font-bold text-ikincil';
const KART_SINIFI =
  'flex min-w-0 flex-col gap-2 rounded-[12px] border border-cizgi bg-yuzey p-3';
const EK_KART_SINIFI =
  'flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-[12px] border border-cizgi bg-yuzey p-3';
const BAGLANTI_SINIFI =
  'inline-flex min-h-[44px] min-w-0 max-w-full items-center rounded-[12px] border border-cizgi bg-yuzey px-3 py-1.5 text-[13px] font-semibold text-baglanti no-underline transition-colors hover:border-baglanti hover:bg-toz-pembe hover:text-baglanti-hover';
const MESAJ_DUGMESI_SINIFI = 'min-h-[44px] shrink-0 px-3.5 text-[13px]';

export function CalismaAlaniPaneli({
  mesajlar,
  dahaEskiVar,
  onMesajaGit,
  onKapat,
}: CalismaAlaniPaneliOzellikleri) {
  const veri = useMemo(() => calismaAlaniTuret(mesajlar), [mesajlar]);
  const atifEtiketi = useAtifEtiketleri(veri.kaynaklar.length > 0);
  const kimlikOneki = useId();
  const kaynaklarBaslikId = `${kimlikOneki}-kaynaklar`;
  const eklerBaslikId = `${kimlikOneki}-ekler`;
  const gorsellerBaslikId = `${kimlikOneki}-gorseller`;
  const degisikliklerBaslikId = `${kimlikOneki}-degisiklikler`;

  const bos =
    veri.kaynaklar.length === 0 &&
    veri.ekler.length === 0 &&
    veri.gorseller.length === 0 &&
    veri.degisiklikler.length === 0;

  return (
    <aside
      aria-label="Çalışma alanı"
      className="flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden bg-zemin text-metin"
    >
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-cizgi bg-yuzey px-3 py-2">
        <h2 className="m-0 min-w-0 break-words text-[14px] font-bold text-metin">
          Çalışma alanı
        </h2>
        <Dugme
          tur="sade"
          aria-label="Çalışma alanını kapat"
          onClick={onKapat}
          className="min-h-[44px] min-w-[44px] shrink-0 px-0"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </Dugme>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto px-3 py-3">
        {bos ? (
          <div className="flex flex-col items-center gap-2 px-3 py-8 text-center">
            <Maskot boyut={72} hal="standart" dekoratif />
            <p className="m-0 text-[14px] leading-relaxed text-ikincil">
              Bu sohbette henüz kaynak, ek ya da değişiklik yok.
            </p>
          </div>
        ) : null}

        {veri.kaynaklar.length > 0 ? (
          <section
            aria-labelledby={kaynaklarBaslikId}
            className="flex min-w-0 flex-col gap-2"
          >
            <h3 id={kaynaklarBaslikId} className={BOLUM_BASLIGI}>
              Kaynaklar · {veri.kaynaklar.length}
            </h3>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {veri.kaynaklar.map((kaynak) => (
                <li key={kaynak.citekey} className={KART_SINIFI}>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="min-w-0 break-words text-[14px] font-bold text-metin">
                      {atifEtiketi(kaynak.citekey)}
                    </span>
                    {kaynak.konum ? (
                      <span className="min-w-0 break-words text-[12px] text-ikincil">
                        {kaynak.konum}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={atifAdresiniOlustur(
                        atifBilgisiOlustur(kaynak.citekey, kaynak.konum),
                      )}
                      className={BAGLANTI_SINIFI}
                    >
                      Kaynağı aç
                    </Link>
                    <Dugme
                      tur="sade"
                      onClick={() => {
                        const ilkMesajId = kaynak.mesajIdleri[0];
                        if (ilkMesajId !== undefined) onMesajaGit(ilkMesajId);
                      }}
                      className={MESAJ_DUGMESI_SINIFI}
                    >
                      Mesaja git
                    </Dugme>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {veri.ekler.length > 0 ? (
          <section
            aria-labelledby={eklerBaslikId}
            className="flex min-w-0 flex-col gap-2"
          >
            <h3 id={eklerBaslikId} className={BOLUM_BASLIGI}>
              Eklenen dosyalar
            </h3>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {veri.ekler.map((ek, indeks) => (
                <li
                  key={`${ek.mesajId}-${ek.citekey ?? 'ek'}-${indeks}`}
                  className={EK_KART_SINIFI}
                >
                  {ek.citekey ? (
                    <Link
                      to={`/kutuphane?kaynak=${encodeURIComponent(ek.citekey)}`}
                      className={`${BAGLANTI_SINIFI} flex-1`}
                    >
                      <span className="min-w-0 truncate">{ek.baslik}</span>
                    </Link>
                  ) : (
                    <span className="min-w-0 flex-1 break-words text-[14px] font-semibold text-metin">
                      {ek.baslik}
                    </span>
                  )}
                  <Dugme
                    tur="sade"
                    onClick={() => onMesajaGit(ek.mesajId)}
                    className={MESAJ_DUGMESI_SINIFI}
                  >
                    Mesaja git
                  </Dugme>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {veri.gorseller.length > 0 ? (
          <section
            aria-labelledby={gorsellerBaslikId}
            className="flex min-w-0 flex-col gap-2"
          >
            <h3 id={gorsellerBaslikId} className={BOLUM_BASLIGI}>
              Görseller
            </h3>
            <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
              {veri.gorseller.map(({ gorsel, mesajId }, indeks) => (
                <li key={`${mesajId}-${gorsel.id}-${indeks}`} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onMesajaGit(mesajId)}
                    aria-label={`${gorsel.ad} görselinin mesajına git`}
                    className="block h-20 w-20 min-h-[44px] cursor-pointer overflow-hidden rounded-[12px] border border-cizgi bg-yuzey p-0 transition-opacity hover:opacity-90"
                  >
                    <img
                      src={gorsel.adres}
                      alt={gorsel.ad}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {veri.degisiklikler.length > 0 ? (
          <section
            aria-labelledby={degisikliklerBaslikId}
            className="flex min-w-0 flex-col gap-2"
          >
            <h3 id={degisikliklerBaslikId} className={BOLUM_BASLIGI}>
              Değişiklikler
            </h3>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {veri.degisiklikler.map(({ kart, mesajId }, indeks) => {
                const ozet = degisiklikOzeti(kart);
                return (
                  <li
                    key={`${mesajId}-${kart.commit}-${indeks}`}
                    className={KART_SINIFI}
                  >
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="min-w-0 break-words text-[14px] font-bold text-metin">
                        {ozet.baslik}
                      </span>
                      <span className="min-w-0 break-words text-[12px] text-ikincil">
                        {DURUM_METINLERI[kart.durum]}
                      </span>
                      {ozet.dosyaAdlari.length > 0 ? (
                        <span className="min-w-0 break-words text-[12px] text-ikincil">
                          {ozet.dosyaAdlari.join(' · ')}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Dugme
                        tur="sade"
                        onClick={() => onMesajaGit(mesajId)}
                        className={MESAJ_DUGMESI_SINIFI}
                      >
                        Mesaja git
                      </Dugme>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
      </div>

      {dahaEskiVar ? (
        <p className="m-0 shrink-0 border-t border-cizgi bg-yuzey px-3 py-2.5 text-[12px] text-ikincil">
          Yalnız yüklenmiş mesajlar gösteriliyor.
        </p>
      ) : null}
    </aside>
  );
}

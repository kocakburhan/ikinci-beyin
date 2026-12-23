import { useId, useMemo, type ReactNode } from 'react';
import type { Sohbet } from '../../../api';
import { Dugme, Kart, Maskot } from '../../../bilesenler';
import { sohbetleriGrupla, sohbetleriSuz } from './listeYardimcilari';
import { SohbetSatiri } from './SohbetSatiri';

export interface SohbetListesiOzellikleri {
  baslik: string; // "Sohbetler" ya da proje adı
  altBaslik?: ReactNode; // ör. proje sayfasına bağlantı
  sohbetler: Sohbet[];
  yukleniyor: boolean;
  hata: string | null;
  onTekrarDene: () => void;
  aktifSohbetId: number | null;
  sorgu: string;
  onSorguDegis: (sorgu: string) => void;
  onAdGuncellendi: (guncel: Sohbet) => void;
  onSilindi: (id: number) => void;
  onSohbetSecildi?: (id: number) => void; // bağlantıya tıklanınca (ör. paneli kapatmak için)
  yeniSohbet: { onAc: () => void; aciliyor: boolean; hata: string | null; devreDisi?: boolean };
  bosMetin: string; // hiç sohbet yokken
  ustEk?: ReactNode; // başlık satırının sağına (ör. paneli kapat düğmesi)
  simdi?: Date; // testler için
  /** Liste sayfanın kendisiyse h1, bir sütun/panelse h2. */
  baslikDuzeyi?: 'h1' | 'h2';
}

export function SohbetListesi({
  baslik,
  altBaslik,
  sohbetler,
  yukleniyor,
  hata,
  onTekrarDene,
  aktifSohbetId,
  sorgu,
  onSorguDegis,
  onAdGuncellendi,
  onSilindi,
  onSohbetSecildi,
  yeniSohbet,
  bosMetin,
  ustEk,
  simdi,
  baslikDuzeyi = 'h2',
}: SohbetListesiOzellikleri) {
  const Baslik = baslikDuzeyi;
  const baslikId = useId();
  const temizSorgu = sorgu.trim();

  const suzulenler = useMemo(
    () => sohbetleriSuz(sohbetler, sorgu),
    [sohbetler, sorgu],
  );

  const gruplar = useMemo(
    () => sohbetleriGrupla(suzulenler, simdi),
    [suzulenler, simdi],
  );

  // Bugünkü davranış: çevrimdışıyken de basılabilir, hata metni gösterilir.
  const yeniEngelli = yeniSohbet.aciliyor || Boolean(yeniSohbet.devreDisi);

  return (
    <section
      aria-labelledby={baslikId}
      className="flex h-full min-h-0 flex-col gap-3 overflow-x-hidden"
    >
      <header className="flex shrink-0 flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <Baslik
              id={baslikId}
              className="m-0 break-words text-[20px] font-bold tracking-[-0.01em] text-metin"
            >
              {baslik}
            </Baslik>
            {altBaslik ? (
              <div className="mt-0.5 min-w-0 text-[13px] text-ikincil">{altBaslik}</div>
            ) : null}
          </div>
          {ustEk ? <div className="shrink-0">{ustEk}</div> : null}
        </div>

        <div className="flex flex-col gap-1.5">
          <Dugme
            type="button"
            onClick={yeniSohbet.onAc}
            disabled={yeniEngelli}
            className="w-full"
          >
            {yeniSohbet.aciliyor ? 'Açılıyor…' : 'Yeni sohbet'}
          </Dugme>
          {yeniSohbet.hata ? (
            <p role="alert" className="m-0 text-[13px] font-medium text-hata">
              {yeniSohbet.hata}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex min-h-[44px] items-center gap-2 rounded-[14px] border border-cizgi bg-yuzey pl-3.5 pr-1 text-ikincil focus-within:border-baglanti">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
              className="shrink-0"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-4-4" />
            </svg>
            <input
              type="search"
              value={sorgu}
              onChange={(e) => onSorguDegis(e.target.value)}
              aria-label="Sohbet adlarında ara"
              placeholder="Sohbet adlarında ara…"
              className="min-h-[42px] min-w-0 flex-1 border-none bg-transparent text-[15px] text-metin outline-none placeholder:text-ikincil"
            />
            {sorgu.length > 0 ? (
              <button
                type="button"
                onClick={() => onSorguDegis('')}
                aria-label="Aramayı temizle"
                title="Aramayı temizle"
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-[10px] text-ikincil transition-colors hover:bg-toz-pembe hover:text-metin"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            ) : null}
          </div>

          {temizSorgu && !yukleniyor && !hata && sohbetler.length > 0 ? (
            <p role="status" className="m-0 px-1 text-[12px] font-medium text-ikincil">
              {suzulenler.length} sonuç
            </p>
          ) : null}
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        {yukleniyor ? (
          <p role="status" className="m-0 py-6 text-center text-[15px] text-ikincil">
            Sohbetler yükleniyor…
          </p>
        ) : hata ? (
          <Kart className="flex flex-col items-center gap-3 py-6 text-center">
            <Maskot hal="sasirmis" boyut={80} dekoratif />
            <p role="alert" className="m-0 text-[14px] font-medium text-hata">
              {hata}
            </p>
            <div>
              <Dugme type="button" tur="sade" onClick={onTekrarDene}>
                Tekrar dene
              </Dugme>
            </div>
          </Kart>
        ) : sohbetler.length === 0 ? (
          <Kart className="flex flex-col items-center gap-3 py-6 text-center">
            <Maskot hal="uyuyor" boyut={88} dekoratif />
            <p className="m-0 text-[14px] text-ikincil">{bosMetin}</p>
          </Kart>
        ) : suzulenler.length === 0 ? (
          <p className="m-0 py-6 text-center text-[14px] text-ikincil">
            Bu adla bir sohbet bulunamadı.
          </p>
        ) : (
          <div className="flex flex-col gap-3 pb-2">
            {gruplar.map((grup) => (
              <div key={grup.anahtar} className="flex flex-col gap-1.5">
                <h3 className="m-0 px-1 pt-1 text-[11px] font-bold uppercase tracking-[0.06em] text-ikincil">
                  {grup.baslik}
                </h3>
                <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                  {grup.sohbetler.map((sohbet) => (
                    <SohbetSatiri
                      key={sohbet.id}
                      sohbet={sohbet}
                      aktif={aktifSohbetId === sohbet.id}
                      onAdGuncellendi={onAdGuncellendi}
                      onSilindi={onSilindi}
                      onSecildi={onSohbetSecildi}
                      simdi={simdi}
                    />
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

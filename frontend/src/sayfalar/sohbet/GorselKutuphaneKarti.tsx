import { useState } from 'react';
import { Link } from 'react-router';
import {
  ApiHatasi,
  sohbetGorseliKutuphaneKarari,
  type SohbetGorseli,
} from '../../api';
import { BAGLANTI_GEREKLI, useCevrimdisi } from '../../cevrimdisi/useCevrimdisi';

export interface GorselKutuphaneKartiOzellikleri {
  gorsel: SohbetGorseli;
  coklu?: boolean;
  onGuncellendi?: (guncel: SohbetGorseli) => void;
}

export function GorselKutuphaneKarti({
  gorsel,
  coklu = false,
  onGuncellendi,
}: GorselKutuphaneKartiOzellikleri) {
  const cevrimdisi = useCevrimdisi();
  const [yerelGorsel, setYerelGorsel] = useState<SohbetGorseli | null>(null);
  const [islemde, setIslemde] = useState<'ekle' | 'hayir' | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  const etkinDurum =
    gorsel.kutuphane ??
    (yerelGorsel && yerelGorsel.id === gorsel.id ? yerelGorsel.kutuphane : null);

  async function kararVer(ekle: boolean) {
    if (cevrimdisi || islemde !== null) return;
    setIslemde(ekle ? 'ekle' : 'hayir');
    setHata(null);
    try {
      const guncel = await sohbetGorseliKutuphaneKarari(gorsel.id, ekle);
      setYerelGorsel(guncel);
      onGuncellendi?.(guncel);
    } catch (err) {
      setHata(
        err instanceof ApiHatasi
          ? err.mesaj
          : 'İşlem tamamlanamadı. Lütfen tekrar dene.',
      );
    } finally {
      setIslemde(null);
    }
  }

  if (etkinDurum === 'hayir') {
    return null;
  }

  if (etkinDurum === 'eklendi') {
    return (
      <div
        role="status"
        className="flex flex-wrap items-center justify-end gap-2 rounded-[12px] border border-cizgi bg-yuzey px-3 py-1.5 text-[13px] text-ikincil"
      >
        {coklu ? (
          <span className="max-w-[160px] truncate font-semibold text-metin">
            {gorsel.ad}
          </span>
        ) : null}
        <span className="font-medium text-yesil-metin">Kütüphaneye eklendi</span>
        <Link
          to="/kutuphane"
          className="font-semibold text-baglanti no-underline hover:text-baglanti-hover hover:underline"
        >
          Kütüphaneyi aç
        </Link>
      </div>
    );
  }

  return (
    <section
      aria-label={coklu ? `${gorsel.ad} için kütüphane önerisi` : 'Kütüphaneye ekleme önerisi'}
      className="flex flex-col gap-2 rounded-[14px] border border-cizgi bg-yuzey px-3.5 py-2.5 text-left"
    >
      <div className="flex flex-col gap-0.5">
        {coklu ? (
          <span className="truncate text-[12px] font-bold text-ikincil">{gorsel.ad}</span>
        ) : null}
        <p className="m-0 text-[13px] font-medium leading-snug text-metin">
          Yüklediğin görsel kütüphaneye kaynak olarak da eklensin mi?
        </p>
      </div>

      {hata ? (
        <p
          role="alert"
          className="m-0 rounded-[10px] bg-hata-zemin px-2.5 py-1.5 text-[12px] font-medium text-hata"
        >
          {hata}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          disabled={cevrimdisi || islemde !== null}
          aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined}
          title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
          onClick={() => void kararVer(false)}
          className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-[12px] border border-cizgi bg-zemin px-3.5 text-[13px] font-semibold text-metin transition-colors hover:border-baglanti hover:bg-toz-pembe hover:text-toz-pembe-metin disabled:cursor-not-allowed disabled:opacity-50"
        >
          {islemde === 'hayir' ? 'Kaydediliyor…' : 'Hayır'}
        </button>
        <button
          type="button"
          disabled={cevrimdisi || islemde !== null}
          aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined}
          title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
          onClick={() => void kararVer(true)}
          className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-[12px] border border-transparent bg-bordo px-3.5 text-[13px] font-semibold text-bordo-uzeri transition-colors hover:bg-bordo-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {islemde === 'ekle' ? 'Ekleniyor…' : 'Evet, ekle'}
        </button>
      </div>
    </section>
  );
}

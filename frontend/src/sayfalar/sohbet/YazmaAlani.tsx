import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  DosyaYukleyici,
  type SohbetEki,
  type SohbetGorselEki,
} from '../../bilesenler/yukleme';
import { BAGLANTI_GEREKLI, useCevrimdisi } from '../../cevrimdisi/useCevrimdisi';

export interface YazmaAlaniOzellikleri {
  deger: string;
  onDegis: (yeniDeger: string) => void;
  onGonder: () => void;
  onDurdur: () => void;
  turAktif: boolean;
  gonderiliyor: boolean;
  durduruluyor: boolean;
  /** Sağ alt grupta gönder düğmesinin hemen solunda gösterilen araçlar (model seçici, kota). */
  sagAltAraclar?: ReactNode;
  altCubuk?: ReactNode;
  onDosyaSec?: (dosyalar: File[]) => void;
  ekler?: SohbetEki[];
  onEkKaldir?: (ekId: string) => void;
  gorselEkleri?: SohbetGorselEki[];
  onGorselKaldir?: (gorselId: string) => void;
  ekHata?: string | null;
  ekTekrarDenebilir?: boolean;
  onEkTekrarDene?: () => void;
  ekYukleniyor?: boolean;
  /** Genel sohbette yüklenen dosyaların kütüphaneye eklendiğini belirten kısa not. */
  kutuphaneAciklamasi?: boolean;
  /** Her artışta kutuya odaklanır ve imleci sona koyar. */
  odakSayaci?: number;
}

export function YazmaAlani({
  deger,
  onDegis,
  onGonder,
  onDurdur,
  turAktif,
  gonderiliyor,
  durduruluyor,
  sagAltAraclar,
  altCubuk,
  onDosyaSec,
  ekler = [],
  onEkKaldir,
  gorselEkleri = [],
  onGorselKaldir,
  ekHata = null,
  ekTekrarDenebilir = false,
  onEkTekrarDene,
  ekYukleniyor = false,
  kutuphaneAciklamasi = false,
  odakSayaci = 0,
}: YazmaAlaniOzellikleri) {
  const cevrimdisi = useCevrimdisi();
  const alanRef = useRef<HTMLTextAreaElement | null>(null);
  const [surukleniyor, setSurukleniyor] = useState(false);

  useEffect(() => {
    const el = alanRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [deger]);

  // "Sohbette sor" alıntısı düşünce imleç metnin sonuna gelir.
  useEffect(() => {
    const el = alanRef.current;
    if (!el || !odakSayaci) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, [odakSayaci]);

  const hazirEkVar = ekler.some((ek) => ek.durum === 'isleniyor' || ek.durum === 'hazir');
  const hazirGorselVar = gorselEkleri.some((g) => g.durum === 'hazir');
  const gonderilebilir = Boolean(deger.trim() || hazirEkVar || hazirGorselVar);
  const gonderDevreDisi = cevrimdisi || gonderiliyor || ekYukleniyor || !gonderilebilir;

  function formGonder(olay: FormEvent) {
    olay.preventDefault();
    if (cevrimdisi || turAktif || gonderiliyor || ekYukleniyor) return;
    if (!gonderilebilir) return;
    onGonder();
  }

  function tusaBasildi(olay: KeyboardEvent<HTMLTextAreaElement>) {
    if (olay.key === 'Enter' && !olay.shiftKey && !olay.nativeEvent.isComposing) {
      olay.preventDefault();
      if (!cevrimdisi && !turAktif && !gonderiliyor && !ekYukleniyor && gonderilebilir) {
        onGonder();
      }
    }
  }

  function suruklemeUzerinde(olay: DragEvent<HTMLFormElement>) {
    if (!onDosyaSec || cevrimdisi) return;
    olay.preventDefault();
    setSurukleniyor(true);
  }

  function suruklemeAyrildi(olay: DragEvent<HTMLFormElement>) {
    if (!olay.currentTarget.contains(olay.relatedTarget as Node | null)) {
      setSurukleniyor(false);
    }
  }

  function suruklemeBirakildi(olay: DragEvent<HTMLFormElement>) {
    if (!onDosyaSec || cevrimdisi) return;
    olay.preventDefault();
    setSurukleniyor(false);
    if (olay.dataTransfer.files && olay.dataTransfer.files.length > 0) {
      onDosyaSec(Array.from(olay.dataTransfer.files));
    }
  }

  return (
    <footer className="shrink-0 border-t border-cizgi bg-zemin px-3 py-2.5 md:px-6 md:py-3.5">
      {ekler.length > 0 || gorselEkleri.length > 0 || ekHata ? (
        <div className="mb-2 flex flex-col gap-1.5">
          {gorselEkleri.length > 0 ? (
            <div role="list" aria-label="Eklenen görseller" className="flex flex-wrap gap-2">
              {gorselEkleri.map((gorsel) => (
                <div
                  key={gorsel.id}
                  role="listitem"
                  className={`inline-flex max-w-full items-center gap-2 rounded-[14px] border p-1.5 ${
                    onGorselKaldir ? 'pr-0.5' : 'pr-3'
                  } ${
                    gorsel.durum === 'hata'
                      ? 'border-hata/40 bg-hata-zemin text-hata'
                      : 'border-cizgi bg-yuzey text-metin'
                  }`}
                >
                  <div className="h-11 w-11 shrink-0 overflow-hidden rounded-[10px] border border-cizgi bg-zemin">
                    {gorsel.onizlemeAdresi ? (
                      <img
                        src={gorsel.onizlemeAdresi}
                        alt={gorsel.ad}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="flex h-full w-full items-center justify-center text-[12px] font-semibold text-ikincil"
                      >
                        Görsel
                      </span>
                    )}
                  </div>
                  <div className="flex min-w-0 flex-col">
                    <span className="max-w-[160px] truncate text-[13px] font-semibold">
                      {gorsel.ad}
                    </span>
                    <span
                      className={`max-w-[180px] truncate text-[12px] ${
                        gorsel.durum === 'hata'
                          ? 'font-medium text-hata'
                          : gorsel.durum === 'hazir'
                            ? 'font-semibold text-yesil-metin'
                            : 'text-ikincil'
                      }`}
                    >
                      {gorsel.durum === 'hata' && gorsel.hataMesaji
                        ? gorsel.hataMesaji
                        : gorsel.durumMetni}
                    </span>
                  </div>
                  {onGorselKaldir ? (
                    <button
                      type="button"
                      onClick={() => onGorselKaldir(gorsel.id)}
                      aria-label={`${gorsel.ad} görselini kaldır`}
                      className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-none bg-transparent text-[18px] leading-none text-ikincil transition-colors hover:bg-zemin hover:text-metin"
                    >
                      ×
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
          {ekler.length > 0 ? (
            <div role="list" aria-label="Eklenen dosyalar" className="flex flex-wrap gap-1.5">
              {ekler.map((ek) => (
                <div
                  key={ek.id}
                  role="listitem"
                  className={`inline-flex min-h-[44px] max-w-full items-center gap-1.5 rounded-full border pl-3 ${
                    ek.durum !== 'yukleniyor' && onEkKaldir ? 'pr-0.5' : 'pr-3'
                  } text-[13px] ${
                    ek.durum === 'hata'
                      ? 'border-hata/40 bg-hata-zemin text-hata'
                      : 'border-cizgi bg-yuzey text-metin'
                  }`}
                >
                  <span className="max-w-[180px] truncate font-semibold">{ek.ad}</span>
                  <span
                    className={`shrink-0 text-[12px] ${
                      ek.durum === 'hata'
                        ? 'font-medium text-hata'
                        : ek.durum === 'hazir'
                          ? 'font-semibold text-yesil-metin'
                          : 'text-ikincil'
                    }`}
                  >
                    {ek.durumMetni}
                  </span>
                  {ek.durum !== 'yukleniyor' && onEkKaldir ? (
                    <button
                      type="button"
                      onClick={() => onEkKaldir(ek.id)}
                      aria-label={`${ek.ad} ekini kaldır`}
                      className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-none bg-transparent text-[18px] leading-none text-ikincil transition-colors hover:bg-zemin hover:text-metin"
                    >
                      ×
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
          {kutuphaneAciklamasi && hazirEkVar ? (
            <p className="m-0 text-[12px] text-ikincil">Kütüphanene eklendi</p>
          ) : null}
          {ekHata ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] bg-hata-zemin px-3 py-1.5 text-[13px] font-medium text-hata"
            >
              <span>{ekHata}</span>
              {ekTekrarDenebilir && onEkTekrarDene ? (
                <button
                  type="button"
                  onClick={onEkTekrarDene}
                  className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center rounded-[10px] border border-hata/40 bg-yuzey px-3 text-[13px] font-semibold text-metin transition-colors hover:border-hata"
                >
                  Tekrar dene
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <form
        onSubmit={formGonder}
        onDragOver={suruklemeUzerinde}
        onDragLeave={suruklemeAyrildi}
        onDrop={suruklemeBirakildi}
        className={`flex flex-col gap-1.5 rounded-[18px] border bg-yuzey p-2 transition-colors focus-within:border-baglanti ${
          surukleniyor ? 'border-bordo bg-toz-pembe/20' : 'border-cizgi'
        }`}
      >
        <textarea
          ref={alanRef}
          rows={1}
          aria-label="Mesaj"
          placeholder="Sor ya da iste…"
          value={deger}
          onChange={(e) => onDegis(e.target.value)}
          onKeyDown={tusaBasildi}
          className="max-h-40 min-h-[44px] w-full resize-none border-none bg-transparent px-2.5 py-2 text-[15px] leading-snug text-metin outline-none placeholder:text-ikincil md:text-[16px]"
        />

        <div className="flex items-center justify-between gap-1.5">
          <div className="flex shrink-0 items-center">
            {onDosyaSec ? (
              <DosyaYukleyici
                etiket="Sohbete dosya seç"
                devreDisi={cevrimdisi}
                onDosyaSec={onDosyaSec}
              >
                {(dosyaSeciciAc) => (
                  <button
                    type="button"
                    disabled={cevrimdisi}
                    onClick={dosyaSeciciAc}
                    aria-label="Dosya ekle"
                    aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined}
                    title={cevrimdisi ? BAGLANTI_GEREKLI : 'Dosya ekle'}
                    className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-cizgi bg-zemin text-[22px] leading-none font-medium text-metin transition-colors hover:border-baglanti hover:bg-toz-pembe hover:text-toz-pembe-metin disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <span aria-hidden="true">+</span>
                  </button>
                )}
              </DosyaYukleyici>
            ) : null}
          </div>

          <div className="flex min-w-0 flex-1 items-center justify-end gap-1">
            {sagAltAraclar}

            {turAktif ? (
              <button
                type="button"
                disabled={cevrimdisi || durduruluyor}
                onClick={onDurdur}
                aria-label="Durdur"
                aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined}
                title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
                className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[12px] border border-hata/40 bg-hata-zemin px-3.5 text-[14px] font-semibold text-hata transition-colors hover:border-hata disabled:cursor-not-allowed disabled:opacity-60"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <rect x="5" y="5" width="14" height="14" rx="2.5" />
                </svg>
                <span>{durduruluyor ? 'Durduruluyor…' : 'Durdur'}</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={gonderDevreDisi}
                aria-label="Gönder"
                aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined}
                title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
                className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[12px] bg-bordo text-bordo-uzeri transition-colors hover:bg-bordo-hover disabled:cursor-not-allowed disabled:opacity-45"
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  aria-hidden="true"
                >
                  <path d="M12 19V5M5 12l7-7 7 7" />
                </svg>
              </button>
            )}
          </div>
        </div>
      </form>
      {altCubuk}
    </footer>
  );
}

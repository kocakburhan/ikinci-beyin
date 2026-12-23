import { useEffect, useRef, useState } from 'react';
import type { ModelListesi } from '../../api';
import { BAGLANTI_GEREKLI, useCevrimdisi } from '../../cevrimdisi/useCevrimdisi';
import type { SeciciBaglanti } from './sohbetYardimcilari';

export interface ModelSeciciOzellikleri {
  modelListesi: ModelListesi | null;
  seciliHarness: SeciciBaglanti;
  seciliModelId: string | null;
  seciliModelAdi: string | null;
  seciliEffort: string | null;
  kaydediliyor: boolean;
  onModelSec: (harness: SeciciBaglanti, modelId: string) => void;
  onEffortSec: (effort: string) => void;
}

export function ModelSecici({
  modelListesi,
  seciliHarness,
  seciliModelId,
  seciliModelAdi,
  seciliEffort,
  kaydediliyor,
  onModelSec,
  onEffortSec,
}: ModelSeciciOzellikleri) {
  const cevrimdisi = useCevrimdisi();
  const [acik, setAcik] = useState(false);
  const [aktifSekme, setAktifSekme] = useState<SeciciBaglanti>(seciliHarness);
  const kapsayiciRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!acik) return;

    function disariTiklandi(olay: MouseEvent) {
      if (kapsayiciRef.current && !kapsayiciRef.current.contains(olay.target as Node)) {
        setAcik(false);
      }
    }

    function tusaBasildi(olay: KeyboardEvent) {
      if (olay.key === 'Escape') {
        setAcik(false);
      }
    }

    document.addEventListener('mousedown', disariTiklandi);
    document.addEventListener('keydown', tusaBasildi);
    return () => {
      document.removeEventListener('mousedown', disariTiklandi);
      document.removeEventListener('keydown', tusaBasildi);
    };
  }, [acik]);

  const opencodeVar = modelListesi?.opencode !== null && modelListesi?.opencode !== undefined;

  useEffect(() => {
    if (acik && !opencodeVar && aktifSekme === 'opencode') {
      setAktifSekme('codex');
    }
  }, [acik, aktifSekme, opencodeVar]);

  const herhangiModelVar = Boolean(
    modelListesi &&
      (modelListesi.modeller.length > 0 || (modelListesi.opencode?.modeller.length ?? 0) > 0),
  );

  if (!modelListesi || !herhangiModelVar || !seciliModelAdi) {
    return null;
  }

  const gosterilenSekme: SeciciBaglanti =
    aktifSekme === 'opencode' && opencodeVar ? 'opencode' : 'codex';
  const opencodeBagliDegil =
    gosterilenSekme === 'opencode' && modelListesi.opencode !== null && !modelListesi.opencode.bagli;

  const sekmeModelleri =
    gosterilenSekme === 'opencode'
      ? (modelListesi.opencode?.modeller ?? [])
      : modelListesi.modeller;

  const aktifSekmeModel =
    gosterilenSekme === seciliHarness
      ? (sekmeModelleri.find((m) => m.id === seciliModelId) ?? null)
      : null;
  const effortlar = aktifSekmeModel?.effortlar ?? [];

  const etiket =
    seciliHarness === 'opencode'
      ? seciliEffort
        ? `OpenCode · ${seciliModelAdi} · ${seciliEffort}`
        : `OpenCode · ${seciliModelAdi}`
      : seciliEffort
        ? `${seciliModelAdi} · ${seciliEffort}`
        : seciliModelAdi;

  const devreDisi = cevrimdisi || kaydediliyor;

  function menuyuAcKapa() {
    setAcik((onceki) => {
      const yeniAcik = !onceki;
      if (yeniAcik) {
        setAktifSekme(seciliHarness === 'opencode' && opencodeVar ? 'opencode' : 'codex');
      }
      return yeniAcik;
    });
  }

  return (
    <div ref={kapsayiciRef} className="relative min-w-0">
      <button
        type="button"
        disabled={devreDisi}
        aria-haspopup="menu"
        aria-expanded={acik}
        aria-label={`Model ve effort seçimi: ${etiket}`}
        aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined}
        title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
        onClick={menuyuAcKapa}
        className="inline-flex min-h-[44px] max-w-full cursor-pointer items-center gap-1.5 rounded-[12px] border border-transparent px-2.5 py-1.5 text-[13px] font-semibold text-ikincil transition-colors hover:border-cizgi hover:bg-yuzey hover:text-metin disabled:cursor-not-allowed disabled:opacity-55"
      >
        {seciliHarness === 'opencode' ? (
          <span className="flex min-w-0 items-center">
            <span className="shrink-0 whitespace-pre">OpenCode · </span>
            <span className="truncate">{seciliModelAdi}</span>
            {seciliEffort ? (
              <span className="shrink-0 whitespace-pre">{` · ${seciliEffort}`}</span>
            ) : null}
          </span>
        ) : (
          <span className="truncate">{etiket}</span>
        )}
        <span aria-hidden="true" className="shrink-0 text-[11px] leading-none opacity-80">
          ▾
        </span>
      </button>

      {acik ? (
        <div
          role="menu"
          aria-label="Model ve effort seçenekleri"
          className="absolute right-0 bottom-full z-30 mb-2 w-72 max-w-[calc(100vw-2rem)] rounded-[16px] border border-cizgi bg-yuzey p-2 shadow-lg"
        >
          {opencodeVar ? (
            <div
              role="tablist"
              aria-label="Bağlantı seçimi"
              className="mb-2 grid grid-cols-2 gap-1 rounded-[12px] bg-zemin p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={gosterilenSekme === 'codex'}
                onClick={() => setAktifSekme('codex')}
                className={`min-h-[44px] cursor-pointer rounded-[10px] px-2.5 py-1.5 text-[13px] transition-colors ${
                  gosterilenSekme === 'codex'
                    ? 'bg-yuzey font-bold text-metin shadow-xs'
                    : 'font-medium text-ikincil hover:text-metin'
                }`}
              >
                ChatGPT
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={gosterilenSekme === 'opencode'}
                onClick={() => setAktifSekme('opencode')}
                className={`min-h-[44px] cursor-pointer rounded-[10px] px-2.5 py-1.5 text-[13px] transition-colors ${
                  gosterilenSekme === 'opencode'
                    ? 'bg-yuzey font-bold text-metin shadow-xs'
                    : 'font-medium text-ikincil hover:text-metin'
                }`}
              >
                OpenCode
              </button>
            </div>
          ) : null}

          {opencodeBagliDegil ? (
            <p
              role="status"
              className="mx-1 mt-0 mb-2 rounded-[10px] border border-[var(--renk-seftali-kart-cizgi)] bg-seftali px-2.5 py-2 text-[12px] font-semibold text-seftali-metin"
            >
              OpenCode şu an bağlı değil.
            </p>
          ) : null}

          <p className="m-0 px-2.5 pt-1 pb-1 text-[11px] font-bold tracking-wide text-ikincil uppercase">
            Model
          </p>
          <div
            className={`flex max-h-60 flex-col gap-0.5 overflow-y-auto ${
              opencodeBagliDegil ? 'opacity-50' : ''
            }`}
          >
            {sekmeModelleri.map((model) => {
              const secili = gosterilenSekme === seciliHarness && model.id === seciliModelId;
              return (
                <button
                  key={model.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={secili}
                  disabled={opencodeBagliDegil}
                  onClick={() => {
                    if (opencodeBagliDegil) return;
                    setAcik(false);
                    onModelSec(gosterilenSekme, model.id);
                  }}
                  className={`flex min-h-[44px] w-full shrink-0 items-center justify-between gap-2 rounded-[10px] px-2.5 py-2 text-left text-[14px] transition-colors disabled:cursor-not-allowed ${
                    secili
                      ? 'bg-toz-pembe font-bold text-toz-pembe-metin'
                      : 'cursor-pointer font-medium text-metin hover:bg-zemin'
                  }`}
                >
                  <span className="truncate">{model.ad}</span>
                  {secili ? (
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      aria-hidden="true"
                      className="shrink-0"
                    >
                      <path d="M5 13l4 4L19 7" />
                    </svg>
                  ) : null}
                </button>
              );
            })}
          </div>

          {effortlar.length > 0 ? (
            <>
              <div className="my-2 border-t border-ince-cizgi" />
              <p className="m-0 px-2.5 pb-1.5 text-[11px] font-bold tracking-wide text-ikincil uppercase">
                Effort
              </p>
              <div
                className={`flex flex-wrap gap-1.5 px-1 pb-1 ${
                  opencodeBagliDegil ? 'opacity-50' : ''
                }`}
              >
                {effortlar.map((effort) => {
                  const secili = effort === seciliEffort;
                  return (
                    <button
                      key={effort}
                      type="button"
                      role="menuitemradio"
                      aria-checked={secili}
                      disabled={opencodeBagliDegil}
                      onClick={() => {
                        if (opencodeBagliDegil) return;
                        setAcik(false);
                        onEffortSec(effort);
                      }}
                      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-[10px] border px-3 py-1.5 text-[13px] transition-colors disabled:cursor-not-allowed ${
                        secili
                          ? 'border-baglanti/40 bg-toz-pembe font-bold text-toz-pembe-metin'
                          : 'cursor-pointer border-cizgi bg-zemin font-medium text-metin hover:border-baglanti/40'
                      }`}
                    >
                      <span>{effort}</span>
                      {secili ? (
                        <svg
                          width="13"
                          height="13"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.6"
                          aria-hidden="true"
                        >
                          <path d="M5 13l4 4L19 7" />
                        </svg>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

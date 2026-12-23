import { BAGLANTI_GEREKLI, useCevrimdisi } from './useCevrimdisi';

export function CevrimdisiSeridi() {
  const cevrimdisi = useCevrimdisi();
  return (
    <div aria-live="polite">
      {cevrimdisi && (
        <div className="mb-4 rounded-xl bg-seftali px-4 py-2 text-sm text-seftali-metin">
          <p className="m-0 font-semibold">Çevrimdışısın · kaydedilmiş sayfalar açılabilir</p>
          <p id="cevrimdisi-aciklama" className="m-0">{BAGLANTI_GEREKLI}</p>
        </div>
      )}
    </div>
  );
}

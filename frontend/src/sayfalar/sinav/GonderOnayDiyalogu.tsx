import { Dugme, Kart } from '../../bilesenler';
import { BAGLANTI_GEREKLI, useCevrimdisi } from '../../cevrimdisi/useCevrimdisi';

export interface GonderOnayDiyaloguOzellikleri {
  acik: boolean;
  toplamSoru: number;
  bosSoruSayisi: number;
  gonderiliyor: boolean;
  hata: string | null;
  onVazgec: () => void;
  onOnayla: () => void;
}

export function GonderOnayDiyalogu({
  acik,
  toplamSoru,
  bosSoruSayisi,
  gonderiliyor,
  hata,
  onVazgec,
  onOnayla,
}: GonderOnayDiyaloguOzellikleri) {
  const cevrimdisi = useCevrimdisi();
  if (!acik) return null;

  const yanitlanan = Math.max(0, toplamSoru - bosSoruSayisi);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gonder-onay-baslik"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
    >
      <Kart className="flex w-full max-w-md flex-col gap-4 shadow-xl">
        <h2 id="gonder-onay-baslik" className="m-0 text-[20px] font-bold text-metin">
          Cevaplarını göndermek istiyor musun?
        </h2>

        <p className="m-0 text-[15px] leading-relaxed text-ikincil">
          {bosSoruSayisi > 0 ? (
            <>
              <strong className="text-metin">{bosSoruSayisi} soru boş bırakıldı</strong> (
              {yanitlanan}/{toplamSoru} soru yanıtlandı). Gönderdikten sonra cevaplarını
              değiştiremezsin.
            </>
          ) : (
            <>
              Tüm sorular yanıtlandı ({toplamSoru}/{toplamSoru}). Gönderdikten sonra sınavın
              değerlendirmeye alınacak.
            </>
          )}
        </p>

        {hata ? (
          <div
            role="alert"
            className="rounded-[12px] bg-hata-zemin px-3.5 py-2.5 text-[14px] font-medium text-hata"
          >
            {hata}
          </div>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Dugme type="button" tur="sade" onClick={onVazgec} disabled={gonderiliyor}>
            Vazgeç
          </Dugme>
          <Dugme type="button" onClick={onOnayla} disabled={cevrimdisi || gonderiliyor} aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined} title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}>
            {gonderiliyor ? 'Gönderiliyor…' : 'Evet, gönder'}
          </Dugme>
        </div>
      </Kart>
    </div>
  );
}

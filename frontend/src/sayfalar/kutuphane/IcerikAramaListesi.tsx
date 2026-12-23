import type { AramaSonucu } from '../../api/kaynaklar';
import { Cip, Kart, Maskot } from '../../bilesenler';
import { guvenliAlintiParcala } from './kutuphaneYardimcilari';

export interface IcerikAramaListesiOzellikleri {
  sorgu: string;
  yukleniyor: boolean;
  hata: string | null;
  sonuclar: AramaSonucu[];
  seciliKimlik: string | null;
  onKaynakSec: (kaynakKimligi: string, tetikleyici?: HTMLButtonElement) => void;
}

export function IcerikAramaListesi({
  sorgu,
  yukleniyor,
  hata,
  sonuclar,
  seciliKimlik,
  onKaynakSec,
}: IcerikAramaListesiOzellikleri) {
  if (!sorgu.trim()) {
    return (
      <Kart>
        <p className="m-0 text-[15px] text-ikincil">
          Kaynakların tam metni içinde aramak için yukarıdaki kutuya bir sözcük ya da ifade yaz.
        </p>
      </Kart>
    );
  }

  if (yukleniyor) {
    return (
      <div role="status" className="flex items-center gap-3 py-4 text-[15px] text-ikincil">
        <Maskot hal="okuyor" boyut={44} dekoratif />
        Kaynakların içinde aranıyor…
      </div>
    );
  }

  if (hata) {
    return (
      <Kart className="flex flex-col gap-3">
        <Maskot hal="sasirmis" boyut={96} dekoratif />
        <p role="alert" className="m-0 text-[15px] font-medium text-hata">
          {hata}
        </p>
      </Kart>
    );
  }

  if (sonuclar.length === 0) {
    return (
      <div className="ktp-bos">
        <Maskot hal="dusunceli" boyut={104} dekoratif />
        <p className="ktp-bos-metin">
          “{sorgu.trim()}” için kaynak içeriklerinde eşleşme bulunamadı.
        </p>
      </div>
    );
  }

  return (
    <div className="ktp-arama-listesi" aria-label="İçerik arama sonuçları">
      {sonuclar.map((sonuc, indeks) => {
        const kimlik = sonuc.citekey;
        const baslik = sonuc.baslik || 'Kaynak';
        const secili = Boolean(kimlik && kimlik === seciliKimlik);
        const parcalar = guvenliAlintiParcala(sonuc.alinti);

        return (
          <button
            key={`${sonuc.yol}-${sonuc.sayfa ?? indeks}-${indeks}`}
            type="button"
            disabled={!kimlik}
            aria-pressed={secili}
            onClick={(e) => {
              if (kimlik) onKaynakSec(kimlik, e.currentTarget);
            }}
            className={`ktp-arama-satiri ${secili ? 'secili' : ''}`}
          >
            <div className="ktp-arama-ust">
              <span className="ktp-satir-baslik">{baslik}</span>
              {sonuc.sayfa ? <Cip ton="sade">{sonuc.sayfa}</Cip> : null}
            </div>
            <p className="ktp-arama-alinti">
              {parcalar.map((parca, parcaIndeks) =>
                parca.vurgulu ? (
                  <mark key={parcaIndeks} className="ktp-vurgu">
                    {parca.metin}
                  </mark>
                ) : (
                  <span key={parcaIndeks}>{parca.metin}</span>
                ),
              )}
            </p>
          </button>
        );
      })}
    </div>
  );
}

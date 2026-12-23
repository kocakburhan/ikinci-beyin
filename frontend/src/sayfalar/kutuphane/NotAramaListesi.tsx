import { Link } from 'react-router';
import type { AramaSonucu } from '../../api/kaynaklar';
import { Kart, Maskot } from '../../bilesenler';
import { guvenliAlintiParcala } from './kutuphaneYardimcilari';

export interface NotAramaListesiOzellikleri {
  sorgu: string;
  yukleniyor: boolean;
  hata: string | null;
  sonuclar: AramaSonucu[];
}

export function NotAramaListesi({
  sorgu,
  yukleniyor,
  hata,
  sonuclar,
}: NotAramaListesiOzellikleri) {
  if (!sorgu.trim()) {
    return (
      <Kart>
        <p className="m-0 text-[15px] text-ikincil">
          Notlarında aramak için yukarıdaki arama kutusuna bir kelime ya da konu yaz.
        </p>
      </Kart>
    );
  }

  if (yukleniyor) {
    return (
      <div role="status" className="flex items-center gap-3 py-4 text-[15px] text-ikincil">
        <Maskot hal="okuyor" boyut={44} dekoratif />
        Notlarında aranıyor…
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
          Notlarında bununla ilgili bir şey bulunamadı.
        </p>
      </div>
    );
  }

  return (
    <div className="ktp-arama-listesi" aria-label="Not arama sonuçları">
      {sonuclar.map((sonuc, indeks) => {
        const baslik = sonuc.baslik || 'Not';
        const parcalar = guvenliAlintiParcala(sonuc.alinti);
        const anahtar = `${sonuc.yol}-${indeks}`;

        const icerik = (
          <>
            <span className="ktp-satir-baslik">{baslik}</span>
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
          </>
        );

        if (sonuc.proje_id) {
          return (
            <Link
              key={anahtar}
              to={`/projeler/${encodeURIComponent(sonuc.proje_id)}/not?yol=${encodeURIComponent(sonuc.yol)}`}
              className="ktp-arama-satiri"
            >
              {icerik}
            </Link>
          );
        }

        return (
          <div key={anahtar} className="ktp-arama-satiri">
            {icerik}
          </div>
        );
      })}
    </div>
  );
}

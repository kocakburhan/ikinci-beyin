import { kaynakBasligi, type KaynakGorunumu, type KaynakTuru } from '../../api/kaynaklar';
import { KaynakKapagi } from './KaynakKapagi';
import {
  KAYNAK_TURU_ETIKETLERI,
  kaynakDurumOzeti,
  yazarlarMetni,
} from './kutuphaneYardimcilari';

export interface KaynakSatiriOzellikleri {
  kaynak: KaynakGorunumu;
  secili: boolean;
  favori: boolean;
  onSec: (tetikleyici: HTMLButtonElement) => void;
  onFavoriDegistir: () => void;
}

const IKONLAR = {
  kitap: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  video: 'M3 5h18v14H3zM10 9l5 3-5 3Z',
  belge: 'M5 2h9l5 5v15H5ZM14 2v6h5M8 12h8m-8 4h6',
  tamam: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7 12l3 3 7-7',
  uyari: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 7v6m0 4h.1',
  kismi: 'M12 2a10 10 0 1 0 10 10M12 6v6l4 2M16 3h.1M20 6h.1',
  favori: 'M6 3h12q1 0 1 1v17l-7-5-7 5V4q0-1 1-1Z',
};

function turIkonu(tur: KaynakTuru): string {
  if (tur === 'kitap') return IKONLAR.kitap;
  if (tur === 'video') return IKONLAR.video;
  return IKONLAR.belge;
}

function satirDurumu(kaynak: KaynakGorunumu): {
  etiket: string;
  sinif: string;
  ikon: string;
} {
  const ozet = kaynakDurumOzeti(kaynak);

  if (kaynak.is?.durum === 'hata') {
    return { etiket: ozet.etiket, sinif: 'hata', ikon: IKONLAR.uyari };
  }
  if (ozet.yuzde !== undefined) {
    return { etiket: ozet.etiket, sinif: 'uyari', ikon: IKONLAR.kismi };
  }
  if (kaynak.isleme === 'kismi') {
    return { etiket: ozet.etiket, sinif: 'kismi', ikon: IKONLAR.kismi };
  }
  if (ozet.ton === 'sade') {
    return { etiket: ozet.etiket, sinif: 'sade', ikon: IKONLAR.belge };
  }
  return { etiket: ozet.etiket, sinif: '', ikon: IKONLAR.tamam };
}

export function KaynakSatiri({
  kaynak,
  secili,
  favori,
  onSec,
  onFavoriDegistir,
}: KaynakSatiriOzellikleri) {
  const baslik = kaynakBasligi(kaynak.kunye.baslik);
  const yazarlar = yazarlarMetni(kaynak.kunye.yazarlar);
  const yil = kaynak.kunye.yil ? String(kaynak.kunye.yil) : '';
  const altParcalar = [yazarlar, yil].filter(Boolean);
  const durum = satirDurumu(kaynak);

  return (
    <div className={`ktp-satir ${secili ? 'secili' : ''}`}>
      <button
        type="button"
        aria-pressed={secili}
        className="ktp-satir-dugme"
        onClick={(e) => onSec(e.currentTarget)}
      >
        <span className="ktp-kapak-kutu" aria-hidden="true">
          <KaynakKapagi kaynak={kaynak} />
        </span>

        <span className="ktp-satir-govde">
          <span className="ktp-satir-baslik">{baslik}</span>
          <span className="ktp-meta">
            <span className="ktp-tur">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="ktp-ikon ktp-ikon-kucuk">
                <path d={turIkonu(kaynak.tur)} />
              </svg>
              {KAYNAK_TURU_ETIKETLERI[kaynak.tur]}
            </span>
            {altParcalar.map((parca) => (
              <span key={parca} className="inline-flex items-center gap-1.5">
                <i className="ktp-meta-nokta" aria-hidden="true" />
                <span>{parca}</span>
              </span>
            ))}
          </span>
        </span>

        <span className={`ktp-durum ${durum.sinif}`}>
          <svg aria-hidden="true" viewBox="0 0 24 24" className="ktp-ikon ktp-ikon-kucuk">
            <path d={durum.ikon} />
          </svg>
          <span>{durum.etiket}</span>
        </span>
      </button>

      <button
        type="button"
        aria-label={favori ? 'Favorilerden çıkar' : 'Favorilere ekle'}
        aria-pressed={favori}
        title={favori ? 'Favorilerden çıkar' : 'Favorilere ekle'}
        className={`ktp-favori ${favori ? 'kayitli' : ''}`}
        onClick={onFavoriDegistir}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="ktp-ikon">
          <path d={IKONLAR.favori} />
        </svg>
      </button>
    </div>
  );
}

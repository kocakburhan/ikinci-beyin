import { TekrarIkonu } from './tekrarIkonlari';
import type { KayitliKart } from './tipler';
import './grafik.css';

export interface KaydedilenlerProps {
  kartlar: KayitliKart[] | null;
  yukleniyor: boolean;
  hata: string | null;
  onYeniden: () => void;
  onCalis: (kartlar: KayitliKart[]) => void;
  onTekCalis: (k: KayitliKart) => void;
  onIncele: (k: KayitliKart) => void;
  onKaldir: (k: KayitliKart) => void;
  mesgul: ReadonlySet<string>;
}

export function Kaydedilenler({
  kartlar,
  yukleniyor,
  hata,
  onYeniden,
  onCalis,
  onIncele,
  onKaldir,
  mesgul,
}: KaydedilenlerProps) {
  const liste = kartlar ?? [];
  const varOlanlar = liste.filter((k) => k.kart !== null);
  const sayi = kartlar?.length ?? 0;
  const gosterDurum = !yukleniyor && !hata;

  return (
    <section className="tekrar-kutu tekrar-kaydedilenler" aria-labelledby="tekrar-kaydedilenler-baslik">
      <div className="tekrar-kaydedilenler-ust">
        <h2 id="tekrar-kaydedilenler-baslik" className="tekrar-kaydedilenler-baslik">
          Kaydedilenler · {sayi}
        </h2>
        {gosterDurum && varOlanlar.length > 0 ? (
          <button
            type="button"
            className="tekrar-dugme-birincil"
            onClick={() => onCalis(varOlanlar)}
          >
            <TekrarIkonu ad="play" boyut={20} />
            Çalış
          </button>
        ) : null}
      </div>

      {yukleniyor ? (
        <p role="status" className="tekrar-kaydedilenler-durum">
          Kaydedilenler yükleniyor…
        </p>
      ) : hata ? (
        <div className="tekrar-kaydedilenler-durum">
          <p role="alert" className="tekrar-kaydedilenler-hata">
            {hata}
          </p>
          <button type="button" className="tekrar-dugme-cizgili" onClick={onYeniden}>
            Yeniden dene
          </button>
        </div>
      ) : liste.length === 0 ? (
        <p className="tekrar-bos-metin">
          Henüz kaydettiğin kart yok. Çalışırken kartın köşesindeki ayraç simgesine dokunarak
          kaydedebilirsin.
        </p>
      ) : (
        <ul className="tekrar-kayit-liste">
          {liste.map((k) => {
            const anahtar = `${k.proje_id}/${k.kart_id}`;
            const mesgulMu = mesgul.has(anahtar);
            return (
              <li key={anahtar} className="tekrar-kayit-satir">
                {k.kart === null ? (
                  <div className="tekrar-kayit-ana tekrar-kayit-ana--silinmis">
                    <small className="tekrar-kayit-ders">{k.ders}</small>
                    <span className="tekrar-kayit-soru">Bu kart artık derste yok</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="tekrar-kayit-ana"
                    onClick={() => onIncele(k)}
                  >
                    <small className="tekrar-kayit-ders">{k.ders}</small>
                    <span className="tekrar-kayit-soru" title={k.kart.soru}>
                      {k.kart.soru}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  className="tekrar-kayit-kaldir"
                  aria-label="Kaydı kaldır"
                  aria-busy={mesgulMu || undefined}
                  disabled={mesgulMu}
                  onClick={() => onKaldir(k)}
                >
                  <TekrarIkonu ad="bookmark-minus" boyut={20} />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {gosterDurum ? (
        <p className="tekrar-kaydedilenler-not">
          Buradaki çalışma tekrar tarihlerini değiştirmez.
        </p>
      ) : null}
    </section>
  );
}

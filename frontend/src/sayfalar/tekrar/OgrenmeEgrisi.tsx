import { useState } from 'react';
import type { EgriNoktasi, OgrenmeEgrisi as OgrenmeEgrisiVerisi } from './tipler';
import './grafik.css';

export interface OgrenmeEgrisiProps {
  egri: OgrenmeEgrisiVerisi;
  kapsamAdi: string;
}

const GRAFIK_YUKSEKLIK = 183;
const UST_Y = 33;
const ALT_Y = 145;
const SOL_X = 64;
const SAG_BOSLUK = 38;
const ADIM_X = 78;

function oranYuzdesi(nokta: EgriNoktasi): number {
  if (nokta.payda <= 0) return 0;
  return Math.round((nokta.pay / nokta.payda) * 100);
}

function ondalikMetni(sayi: number): string {
  return String(sayi).replace('.', ',');
}

export function OgrenmeEgrisi({ egri, kapsamAdi }: OgrenmeEgrisiProps) {
  const [seciliTur, setSeciliTur] = useState<number | null>(null);
  const noktalar = egri.noktalar;
  const bos = egri.gozlem_sayisi === 0 || noktalar.length === 0;
  const secili = noktalar.find((n) => n.tur === seciliTur) ?? null;

  const genislik =
    noktalar.length <= 1
      ? 394
      : Math.max(394, SOL_X + (noktalar.length - 1) * ADIM_X + SAG_BOSLUK);

  const xDegeri = (indeks: number): number => {
    if (noktalar.length <= 1) return genislik / 2;
    const kullanilabilir = genislik - SOL_X - SAG_BOSLUK;
    return SOL_X + (indeks * kullanilabilir) / Math.max(1, noktalar.length - 1);
  };

  const yDegeri = (nokta: EgriNoktasi): number => {
    const oran = nokta.payda > 0 ? nokta.pay / nokta.payda : 0;
    return ALT_Y - (ALT_Y - UST_Y) * Math.min(1, Math.max(0, oran));
  };

  const duzGruplar: { nokta: EgriNoktasi; indeks: number }[][] = [];
  let aktifGrup: { nokta: EgriNoktasi; indeks: number }[] = [];
  noktalar.forEach((nokta, indeks) => {
    if (nokta.tamam) {
      aktifGrup.push({ nokta, indeks });
    } else if (aktifGrup.length > 0) {
      duzGruplar.push(aktifGrup);
      aktifGrup = [];
    }
  });
  if (aktifGrup.length > 0) duzGruplar.push(aktifGrup);

  const kesikliParcalar = noktalar
    .map((nokta, indeks) => ({ nokta, indeks }))
    .filter(({ nokta, indeks }) => indeks > 0 && !nokta.tamam);

  const paydaDusuyor = noktalar.some(
    (nokta, indeks) => indeks > 0 && nokta.payda < noktalar[indeks - 1].payda,
  );

  return (
    <section className="tekrar-kutu tekrar-egri-kutu" aria-labelledby="tekrar-egri-baslik">
      <div className="tekrar-egri-ust">
        <h3 id="tekrar-egri-baslik">Öğrenme eğrisi</h3>
        <small className="tekrar-egri-kart-sayi">{egri.kart_sayisi} kart</small>
      </div>
      <p className="tekrar-egri-alt-baslik">
        Her turda, cevabı görmeden doğru hatırladığın kartların oranı
      </p>

      {bos ? (
        <p className="tekrar-egri-bos">
          Henüz eğri için yeterli veri yok. Bir kartı öğrendikten sonraki günlerde yaptığın ilk
          tekrarlar burada görünecek.
        </p>
      ) : (
        <>
          <div
            className={`tekrar-egri-alan${genislik > 394 ? ' tekrar-egri-alan--uzun' : ''}`}
            // Çok turda grafik küçülmez, yatay kayar; en çok kartın bulunduğu ilk turlar önce görünür.
          >
            <svg
              className="tekrar-egri-svg"
              viewBox={`0 0 ${genislik} ${GRAFIK_YUKSEKLIK}`}
              style={genislik > 394 ? { width: `${genislik * 1.3}px`, maxWidth: 'none' } : undefined}
              role="img"
              aria-label="Gecikmeli hatırlama oranı"
            >
              {[0, 50, 100].map((deger) => {
                const y = ALT_Y - ((ALT_Y - UST_Y) * deger) / 100;
                return (
                  <g key={deger}>
                    <line
                      className="tekrar-egri-izgara"
                      x1={36}
                      y1={y}
                      x2={genislik - 15}
                      y2={y}
                    />
                    <text x={0} y={y + 4}>
                      %{deger}
                    </text>
                  </g>
                );
              })}

              {duzGruplar.map((grup) =>
                grup.length >= 2 ? (
                  <polyline
                    key={`duz-${grup[0].nokta.tur}`}
                    className="tekrar-egri-duz"
                    points={grup
                      .map(
                        ({ nokta, indeks }) =>
                          `${xDegeri(indeks)},${yDegeri(nokta)}`,
                      )
                      .join(' ')}
                  />
                ) : null,
              )}

              {kesikliParcalar.map(({ nokta, indeks }) => {
                const onceki = noktalar[indeks - 1];
                return (
                  <line
                    key={`kesik-${nokta.tur}`}
                    className="tekrar-egri-kesikli"
                    strokeDasharray="5 5"
                    x1={xDegeri(indeks - 1)}
                    y1={yDegeri(onceki)}
                    x2={xDegeri(indeks)}
                    y2={yDegeri(nokta)}
                  />
                );
              })}

              {noktalar.map((nokta, indeks) => {
                const x = xDegeri(indeks);
                const y = yDegeri(nokta);
                return (
                  <g
                    key={nokta.tur}
                    className={`tekrar-egri-nokta${nokta.tamam ? '' : ' tekrar-egri-nokta--suruor'}`}
                  >
                    <circle
                      cx={x}
                      cy={y}
                      r={5}
                      className={`tekrar-egri-nokta-daire${nokta.tamam ? '' : ' tekrar-egri-nokta-daire--suruor'}`}
                    />
                    <text className="tekrar-egri-deger" x={x} y={y - 12} textAnchor="middle">
                      {nokta.pay}/{nokta.payda}
                    </text>
                    <text className="tekrar-egri-tur" x={x} y={171} textAnchor="middle">
                      {nokta.tur}. tur
                    </text>
                  </g>
                );
              })}
            </svg>

            <div className="tekrar-egri-noktalar">
              {noktalar.map((nokta, indeks) => {
                const oran = oranYuzdesi(nokta);
                return (
                  <button
                    key={nokta.tur}
                    type="button"
                    className="tekrar-egri-nokta-dugme"
                    aria-label={`${nokta.tur}. tur · ${nokta.pay}/${nokta.payda} kart hatırlandı (%${oran})${nokta.tamam ? '' : ' · sürüyor'}`}
                    aria-pressed={seciliTur === nokta.tur}
                    data-tur={nokta.tur}
                    data-durum={nokta.tamam ? 'tamam' : 'suruor'}
                    style={{
                      left: `${(xDegeri(indeks) / genislik) * 100}%`,
                      top: `${(yDegeri(nokta) / GRAFIK_YUKSEKLIK) * 100}%`,
                    }}
                    onClick={() => setSeciliTur(nokta.tur)}
                    onFocus={() => setSeciliTur(nokta.tur)}
                  />
                );
              })}
            </div>
          </div>

          {secili ? (
            <div className="tekrar-egri-aciklama" role="status" aria-live="polite">
              <p>
                {`${secili.tur}. tur · ${secili.pay}/${secili.payda} kart hatırlandı (%${oranYuzdesi(secili)}) · tipik aralık ${ondalikMetni(secili.ortanca_gun)} gün · Kapsam: ${kapsamAdi}`}
              </p>
              {!secili.tamam ? (
                <p>Bu tur sürüyor; kartların hepsi henüz bu tura ulaşmadı.</p>
              ) : null}
            </div>
          ) : null}

          <table className="tekrar-ekran-okuyucu">
            <caption>Öğrenme eğrisi çizelgesi</caption>
            <thead>
              <tr>
                <th scope="col">Tur</th>
                <th scope="col">Hatırlanan</th>
                <th scope="col">Oran</th>
                <th scope="col">Tipik aralık (gün)</th>
                <th scope="col">Durum</th>
              </tr>
            </thead>
            <tbody>
              {noktalar.map((nokta) => (
                <tr key={nokta.tur}>
                  <th scope="row">{nokta.tur}. tur</th>
                  <td>
                    {nokta.pay}/{nokta.payda}
                  </td>
                  <td>%{oranYuzdesi(nokta)}</td>
                  <td>{ondalikMetni(nokta.ortanca_gun)} gün</td>
                  <td>{nokta.tamam ? 'Tamamlandı' : 'Sürüyor'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <div className="tekrar-egri-notlar">
        <p className="tekrar-egri-not">
          İlk çalışma ve aynı gün yapılan denemeler sayılmaz.
        </p>
        <p className="tekrar-egri-not">
          Kartlar, büyük çoğunluğunu hatırlayacağın zamanlarda sorulur; bu yüzden çizginin yatay
          seyretmesi iyi bir işarettir.
        </p>
        {!bos && paydaDusuyor ? (
          <p className="tekrar-egri-not">
            Sonraki turlarda daha az kart var; turları birbirine kıyaslarken bunu dikkate al.
          </p>
        ) : null}
      </div>
    </section>
  );
}

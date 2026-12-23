import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Kart } from '../../bilesenler';
import { BAGLANTI_GEREKLI, useCevrimdisi } from '../../cevrimdisi/useCevrimdisi';
import { yeniDenemeOlustur } from './api';
import type { ZayifKonu } from './tipler';
import {
  oranCubuguRengi,
  sinavHataMesaji,
  sinavTarihiBicimle,
  wikiYolundanAdrese,
  yuzdeBicimle,
} from './yardimcilar';

export interface ZayifKonularKutusuOzellikleri {
  konular: ZayifKonu[];
  yukleniyor: boolean;
  hata: string | null;
  projeId?: string | null;
  onDenemeBasladi?: (isId: number, konu: string) => void;
}

type DenemeDurumu =
  | { tur: 'gonderiliyor' }
  | { tur: 'basladi' }
  | { tur: 'hata'; mesaj: string };

const dugmeSinifi =
  'inline-flex min-h-[44px] items-center justify-center rounded-[14px] border border-cizgi bg-yuzey px-4 text-[14px] font-semibold text-metin no-underline transition-colors hover:border-baglanti disabled:cursor-not-allowed disabled:opacity-55';

export function ZayifKonularKutusu({
  konular,
  yukleniyor,
  hata,
  projeId,
  onDenemeBasladi,
}: ZayifKonularKutusuOzellikleri) {
  const cevrimdisi = useCevrimdisi();
  const rotaParametreleri = useParams<{ projeId?: string }>();
  const [denemeDurumlari, setDenemeDurumlari] = useState<Record<string, DenemeDurumu>>({});

  async function denemeHazirla(oge: ZayifKonu, dersId: string) {
    setDenemeDurumlari((onceki) => ({ ...onceki, [oge.konu]: { tur: 'gonderiliyor' } }));
    try {
      const yanit = await yeniDenemeOlustur({
        proje_id: dersId,
        sinav: null,
        soru_sayisi: null,
        sure_dakika: null,
        not: null,
        konular: [oge.konu],
      });
      setDenemeDurumlari((onceki) => ({ ...onceki, [oge.konu]: { tur: 'basladi' } }));
      onDenemeBasladi?.(yanit.is_id, oge.konu);
    } catch (err) {
      setDenemeDurumlari((onceki) => ({
        ...onceki,
        [oge.konu]: {
          tur: 'hata',
          mesaj: sinavHataMesaji(err, 'Deneme hazırlanamadı. Lütfen tekrar dene.'),
        },
      }));
    }
  }

  return (
    <section aria-labelledby="zayif-konular-baslik" className="flex flex-col gap-3">
      <h2 id="zayif-konular-baslik" className="m-0 text-[18px] font-bold text-metin">
        Zayıf konular
      </h2>

      <Kart className="flex flex-col gap-3.5">
        {yukleniyor ? (
          <p role="status" className="m-0 text-[14px] text-ikincil">
            Zayıf konular yükleniyor…
          </p>
        ) : hata ? (
          <p role="alert" className="m-0 text-[14px] font-medium text-hata">
            {hata}
          </p>
        ) : konular.length === 0 ? (
          <p className="m-0 text-[14px] leading-relaxed text-ikincil">
            Henüz zayıf konu yok. Deneme sınavlarını tamamladıkça tekrar etmen gereken konular burada görünür.
          </p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {konular.map((oge) => {
              const yuzde = yuzdeBicimle(oge.oran);
              const adres = oge.yol ? wikiYolundanAdrese(oge.yol) : null;
              const sonTarih = sinavTarihiBicimle(oge.son_tarih);
              const etiket = oge.baslik ?? oge.konu;
              const dersId = projeId || rotaParametreleri.projeId || oge.projeler?.[0] || null;
              const denemeDurumu = denemeDurumlari[oge.konu];
              const kartVar = Boolean(oge.kart && oge.kart.toplam > 0);

              const kaynakSatirlari = [
                oge.sinav_sayisi > 0
                  ? [`Deneme: ${oge.sinav_sayisi} sınav`, sonTarih ? `Son: ${sonTarih}` : null]
                      .filter(Boolean)
                      .join(' · ')
                  : null,
                oge.kart
                  ? oge.kart.toplam > 0
                    ? `Kartlar: ${oge.kart.calisilan}/${oge.kart.toplam} çalışıldı`
                    : 'Kartlar: henüz kart yok'
                  : null,
                oge.test
                  ? oge.test.toplam > 0
                    ? `Kendini test: ${oge.test.dogru}/${oge.test.toplam} doğru`
                    : 'Kendini test: henüz cevap yok'
                  : null,
              ].filter(Boolean) as string[];

              return (
                <li
                  key={oge.konu}
                  className="flex flex-col gap-1.5 border-b border-ince-cizgi pb-3 last:border-b-0 last:pb-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    {adres ? (
                      <Link
                        to={adres}
                        className="inline-flex min-h-[44px] items-center text-[15px] font-bold text-baglanti hover:text-baglanti-hover"
                      >
                        {etiket}
                      </Link>
                    ) : (
                      <span className="text-[15px] font-bold text-metin">{etiket}</span>
                    )}
                    <span className="text-[13px] font-bold tabular-nums text-metin">
                      %{yuzde}
                    </span>
                  </div>

                  <div
                    role="progressbar"
                    aria-label={`${etiket} başarı oranı`}
                    aria-valuenow={yuzde}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-2 w-full overflow-hidden rounded-full bg-ince-cizgi"
                  >
                    <div
                      style={{ width: `${yuzde}%` }}
                      className={`h-2 rounded-full ${oranCubuguRengi(oge.oran)}`}
                    />
                  </div>

                  <span className="text-[12.5px] text-ikincil">
                    {kaynakSatirlari.join(' · ')}
                  </span>

                  {kartVar || dersId ? (
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      {kartVar ? (
                        <Link
                          to={`/tekrar?konu=${encodeURIComponent(oge.konu)}`}
                          className={dugmeSinifi}
                        >
                          Kartlarını çalış
                        </Link>
                      ) : null}
                      {dersId ? (
                        <button
                          type="button"
                          className={dugmeSinifi}
                          disabled={
                            cevrimdisi ||
                            denemeDurumu?.tur === 'gonderiliyor' ||
                            denemeDurumu?.tur === 'basladi'
                          }
                          title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
                          onClick={() => void denemeHazirla(oge, dersId)}
                        >
                          {denemeDurumu?.tur === 'gonderiliyor'
                            ? 'Deneme hazırlanıyor…'
                            : 'Bu konudan deneme hazırla'}
                        </button>
                      ) : null}
                    </div>
                  ) : null}

                  {denemeDurumu?.tur === 'basladi' ? (
                    <p role="status" className="m-0 text-[13px] font-medium text-ikincil">
                      Deneme hazırlanıyor; hazır olunca sınavlar bölümünde görünecek.
                    </p>
                  ) : null}
                  {denemeDurumu?.tur === 'hata' ? (
                    <p role="alert" className="m-0 text-[13px] font-medium text-hata">
                      {denemeDurumu.mesaj}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Kart>
    </section>
  );
}

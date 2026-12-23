import { useCallback, useEffect, useId, useState } from 'react';
import { Link } from 'react-router';
import { ApiHatasi } from '../../api';
import { Cip, Dugme, type CipTonu } from '../../bilesenler';
import { BAGLANTI_GEREKLI, useCevrimdisi } from '../../cevrimdisi/useCevrimdisi';
import { MarkdownGoster } from '../../okuyucu';
import { gorusunGec, gorusunTartismayaEkle, kaynakGorusleriniGetir } from './api';
import { GORUS_YON_ETIKETLERI, tartismaYolu } from './degisiklikYardimcilari';
import type { GorusYonu, KaynakGorusu } from './tipler';

const YON_TONLARI: Record<GorusYonu, CipTonu> = {
  karsi: 'seftali',
  destek: 'yesil',
  yeni: 'pembe',
};

function ayniGorus(a: KaynakGorusu, b: KaynakGorusu) {
  return a.citekey === b.citekey && String(a.id) === String(b.id);
}

export function KaynakTartismasiBolumu() {
  const cevrimdisi = useCevrimdisi();
  const [gorusler, setGorusler] = useState<KaynakGorusu[]>([]);
  const [yuklendi, setYuklendi] = useState(false);
  const [islemdekiler, setIslemdekiler] = useState<Set<string>>(new Set());
  const [hatalar, setHatalar] = useState<Map<string, string>>(new Map());
  const baslikId = useId();

  useEffect(() => {
    const denetleyici = new AbortController();
    void kaynakGorusleriniGetir(denetleyici.signal)
      .then((yanit) => {
        if (!denetleyici.signal.aborted) {
          setGorusler(Array.isArray(yanit?.gorusler) ? yanit.gorusler : []);
        }
      })
      .catch(() => {
        if (!denetleyici.signal.aborted) setGorusler([]);
      })
      .finally(() => {
        if (!denetleyici.signal.aborted) setYuklendi(true);
      });
    return () => denetleyici.abort();
  }, []);

  const islemYap = useCallback(async (gorus: KaynakGorusu, tur: 'onayla' | 'reddet') => {
    const anahtar = `${gorus.citekey}:${String(gorus.id)}`;
    setIslemdekiler((onceki) => new Set(onceki).add(anahtar));
    setHatalar((onceki) => {
      const yeni = new Map(onceki);
      yeni.delete(anahtar);
      return yeni;
    });
    try {
      if (tur === 'onayla') {
        await gorusunTartismayaEkle(gorus.citekey, gorus.id);
      } else {
        await gorusunGec(gorus.citekey, gorus.id);
      }
      setGorusler((onceki) => onceki.filter((g) => !ayniGorus(g, gorus)));
    } catch (err) {
      setHatalar((onceki) => new Map(onceki).set(
        anahtar,
        err instanceof ApiHatasi ? err.mesaj : 'İşlem tamamlanamadı.',
      ));
    } finally {
      setIslemdekiler((onceki) => {
        const yeni = new Set(onceki);
        yeni.delete(anahtar);
        return yeni;
      });
    }
  }, []);

  if (!yuklendi || gorusler.length === 0) return null;

  return (
    <section aria-labelledby={baslikId} className="flex min-w-0 flex-col gap-3">
      <h2 id={baslikId} className="m-0 text-[20px] font-bold text-metin">
        Kaynakların tartışması
      </h2>
      <div className="flex flex-col gap-3.5">
        {gorusler.map((gorus) => {
          const anahtar = `${gorus.citekey}:${String(gorus.id)}`;
          const islemde = islemdekiler.has(anahtar);
          const hata = hatalar.get(anahtar);
          const yonEtiketi = GORUS_YON_ETIKETLERI[gorus.yon] ?? 'Yeni bir görüş';
          const tartismaAdresi = tartismaYolu(gorus.tartisma);
          const kaynakBasligi = gorus.kaynak_basligi?.trim();
          return (
            <article
              key={anahtar}
              aria-label="Kaynak görüşü"
              className="flex flex-col gap-2.5 rounded-[16px] border border-cizgi bg-yuzey p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="m-0 min-w-0 flex-1 text-[16px] font-bold text-metin">
                  {gorus.baslik}
                </h3>
                <Cip ton={YON_TONLARI[gorus.yon] ?? 'pembe'}>{yonEtiketi}</Cip>
              </div>

              {kaynakBasligi && (
                <p className="m-0 text-[13px] text-ikincil">
                  <Link
                    to={`/kutuphane?kaynak=${encodeURIComponent(gorus.citekey)}`}
                    className="font-semibold text-baglanti underline decoration-baglanti/40 underline-offset-2 hover:text-bordo-hover"
                  >
                    {kaynakBasligi}
                  </Link>
                </p>
              )}

              <MarkdownGoster metin={gorus.metin} gomulu className="text-[15px] leading-relaxed text-metin" />

              {gorus.tartisma && tartismaAdresi && (
                <p className="m-0 text-[14px]">
                  <Link
                    to={tartismaAdresi}
                    className="font-semibold text-baglanti underline decoration-baglanti/40 underline-offset-2 hover:text-bordo-hover"
                  >
                    {gorus.tartisma.baslik || 'Tartışmayı aç'}
                  </Link>
                </p>
              )}

              {hata && (
                <p
                  role="alert"
                  className="m-0 rounded-[10px] bg-hata-zemin px-3 py-2 text-[13px] font-medium text-hata"
                >
                  {hata}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <Dugme
                  type="button"
                  tur="sade"
                  disabled={cevrimdisi || islemde}
                  aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined}
                  title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
                  onClick={() => void islemYap(gorus, 'reddet')}
                  className="min-h-[44px] px-4 text-[14px]"
                >
                  Geç
                </Dugme>
                <Dugme
                  type="button"
                  tur="onay"
                  disabled={cevrimdisi || islemde}
                  aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined}
                  title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
                  onClick={() => void islemYap(gorus, 'onayla')}
                  className="min-h-[44px] px-4 text-[14px]"
                >
                  Tartışmaya ekle
                </Dugme>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

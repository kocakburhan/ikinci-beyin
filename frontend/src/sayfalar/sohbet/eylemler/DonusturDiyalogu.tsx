import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { projeleriGetir, type Proje } from '../../../api';
import { Dugme } from '../../../bilesenler';
import { donusturIstegiOlustur, type DonusturTuru } from './eylemYardimcilari';

export interface DonusturDiyaloguOzellikleri {
  acik: boolean;
  projeId: string | null;
  yanit: string;
  onIstekHazirla: (metin: string) => void;
  onKapat: () => void;
}

const ODAKLANABILIR_SECICI =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function DonusturDiyalogu({
  acik,
  projeId,
  yanit,
  onIstekHazirla,
  onKapat,
}: DonusturDiyaloguOzellikleri) {
  const baslikId = useId();
  const aciklamaId = useId();
  const dersSecimId = useId();
  const turGrupAdi = useId();
  const diyalogRef = useRef<HTMLDivElement>(null);
  const oncekiOdakRef = useRef<HTMLElement | null>(null);

  const [seciliTur, setSeciliTur] = useState<DonusturTuru>('not');
  const [dersler, setDersler] = useState<Proje[]>([]);
  const [seciliProjeId, setSeciliProjeId] = useState<string>('');
  const [yukleniyor, setYukleniyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [denemeSayaci, setDenemeSayaci] = useState(0);
  // Üst bileşen her çizimde yeni bir kapatma işlevi verebilir (canlı yanıt akarken sık olur);
  // odak düzeninin yeniden kurulmaması için en güncel işlev ref'te tutulur.
  const onKapatRef = useRef(onKapat);
  onKapatRef.current = onKapat;

  const dersleriYukle = useCallback(() => {
    setDenemeSayaci((s) => s + 1);
  }, []);

  useEffect(() => {
    if (!acik) return;

    let iptal = false;
    setYukleniyor(true);
    setHata(null);

    projeleriGetir()
      .then((projeler) => {
        if (iptal) return;
        const aktifDersler = projeler.filter((p) => p.tur === 'ders' && p.arsivli === false);
        setDersler(aktifDersler);
        const onSecili = projeId && aktifDersler.some((d) => d.id === projeId) ? projeId : '';
        setSeciliProjeId(onSecili);
        setYukleniyor(false);
      })
      .catch((err) => {
        if (iptal) return;
        setHata(err instanceof Error ? err.message : 'Dersler yüklenemedi.');
        setYukleniyor(false);
      });

    return () => {
      iptal = true;
    };
  }, [acik, projeId, denemeSayaci]);

  useEffect(() => {
    if (!acik) return;

    oncekiOdakRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const ilkOdak = diyalogRef.current?.querySelector<HTMLElement>(ODAKLANABILIR_SECICI);
    if (ilkOdak) {
      ilkOdak.focus();
    } else {
      diyalogRef.current?.focus();
    }

    function tusaBasildi(olay: KeyboardEvent) {
      if (olay.key === 'Escape') {
        olay.preventDefault();
        onKapatRef.current();
        return;
      }

      if (olay.key !== 'Tab' || !diyalogRef.current) return;

      const odaklanabilirler = Array.from(
        diyalogRef.current.querySelectorAll<HTMLElement>(ODAKLANABILIR_SECICI),
      );
      if (odaklanabilirler.length === 0) {
        olay.preventDefault();
        return;
      }

      const ilk = odaklanabilirler[0];
      const son = odaklanabilirler[odaklanabilirler.length - 1];
      const aktif = document.activeElement;

      if (olay.shiftKey) {
        if (aktif === ilk || !diyalogRef.current.contains(aktif)) {
          olay.preventDefault();
          son.focus();
        }
      } else if (aktif === son || !diyalogRef.current.contains(aktif)) {
        olay.preventDefault();
        ilk.focus();
      }
    }

    document.addEventListener('keydown', tusaBasildi);
    return () => {
      document.removeEventListener('keydown', tusaBasildi);
      if (oncekiOdakRef.current?.isConnected) {
        oncekiOdakRef.current.focus();
      }
    };
  }, [acik]);

  if (!acik) return null;

  const seciliProje = dersler.find((d) => d.id === seciliProjeId) ?? null;
  const hazirlaEngelli = yukleniyor || Boolean(hata) || !seciliProje;

  function gonder(olay: FormEvent) {
    olay.preventDefault();
    if (!seciliProje) return;
    const istekMetni = donusturIstegiOlustur(
      seciliTur,
      { id: seciliProje.id, ad: seciliProje.ad },
      yanit,
    );
    onIstekHazirla(istekMetni);
    onKapat();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-metin/35 p-4 backdrop-blur-[1px]"
      onMouseDown={(olay) => {
        if (olay.target === olay.currentTarget) {
          onKapat();
        }
      }}
    >
      <div
        ref={diyalogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={baslikId}
        aria-describedby={aciklamaId}
        tabIndex={-1}
        className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-[18px] border border-cizgi bg-yuzey p-5 text-metin shadow-xl focus:outline-none"
      >
        <form className="flex flex-col gap-4" onSubmit={gonder}>
          <h2 id={baslikId} className="m-0 text-[18px] font-bold text-metin">
            Yanıtı dönüştür
          </h2>

          <fieldset className="m-0 border-0 p-0">
            <legend className="mb-2 text-[14px] font-semibold text-metin">
              Ne hazırlansın?
            </legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-[12px] border border-cizgi bg-zemin px-3 py-2 text-[14px] font-medium text-metin transition-colors hover:border-baglanti has-[:checked]:border-bordo has-[:checked]:bg-toz-pembe">
                <input
                  type="radio"
                  name={turGrupAdi}
                  value="not"
                  checked={seciliTur === 'not'}
                  onChange={() => setSeciliTur('not')}
                  className="h-4 w-4 accent-bordo"
                />
                <span>Çalışma notu</span>
              </label>

              <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-[12px] border border-cizgi bg-zemin px-3 py-2 text-[14px] font-medium text-metin transition-colors hover:border-baglanti has-[:checked]:border-bordo has-[:checked]:bg-toz-pembe">
                <input
                  type="radio"
                  name={turGrupAdi}
                  value="kart"
                  checked={seciliTur === 'kart'}
                  onChange={() => setSeciliTur('kart')}
                  className="h-4 w-4 accent-bordo"
                />
                <span>Tekrar kartı</span>
              </label>
            </div>
          </fieldset>

          <div>
            {yukleniyor ? (
              <p role="status" className="m-0 py-2 text-[14px] text-ikincil">
                Dersler yükleniyor…
              </p>
            ) : hata ? (
              <div
                role="alert"
                className="flex flex-col items-start gap-2 rounded-[12px] border border-hata/30 bg-hata-zemin p-3 text-[14px] text-hata"
              >
                <p className="m-0 font-medium">{hata}</p>
                <Dugme
                  type="button"
                  tur="sade"
                  onClick={dersleriYukle}
                  className="px-3.5 text-[13px]"
                >
                  Tekrar dene
                </Dugme>
              </div>
            ) : dersler.length === 0 ? (
              <div className="flex flex-col items-start gap-2 rounded-[12px] border border-cizgi bg-zemin p-3 text-[14px] text-ikincil">
                <p className="m-0">Not ve kart için önce bir ders projesi gerekiyor.</p>
                <Link
                  to="/projeler"
                  onClick={onKapat}
                  className="inline-flex min-h-[44px] items-center font-semibold text-baglanti underline-offset-2 hover:underline"
                >
                  Projeler&apos;e git
                </Link>
              </div>
            ) : (
              <div>
                <label
                  htmlFor={dersSecimId}
                  className="block text-[14px] font-semibold text-metin"
                >
                  Hedef ders
                </label>
                <select
                  id={dersSecimId}
                  value={seciliProjeId}
                  onChange={(olay) => setSeciliProjeId(olay.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-[12px] border border-cizgi bg-zemin px-3 text-[15px] text-metin focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-baglanti"
                >
                  <option value="" disabled>
                    Bir ders seç…
                  </option>
                  {dersler.map((ders) => (
                    <option key={ders.id} value={ders.id}>
                      {ders.ad}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <p id={aciklamaId} className="m-0 text-[13px] leading-relaxed text-ikincil">
            İstek yazma alanına eklenir; gönderdiğinde beyin hazırlar, değişikliği onaylayıp geri
            alabilirsin.
          </p>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Dugme type="button" tur="sade" onClick={onKapat} className="w-full sm:w-auto">
              Vazgeç
            </Dugme>
            <Dugme
              type="submit"
              tur="birincil"
              disabled={hazirlaEngelli}
              className="w-full sm:w-auto"
            >
              İsteği hazırla
            </Dugme>
          </div>
        </form>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  ApiHatasi,
  mesajGonder,
  mesajlariGetir,
  sohbetiDurdur,
  sohbetiGetir,
  type DegisiklikDurumu,
  type Mesaj,
  type SohbetGorseli,
} from '../../api';
import { Dugme, Maskot, useGeciciMaskot, useGecis } from '../../bilesenler';
import { useSohbetEkleri } from '../../bilesenler/yukleme';
import { CalismaAdimlari } from './CalismaAdimlari';
import { KotaDolduBandi } from './KotaDolduBandi';
import { MesajBalonu, YanitMetni } from './MesajBalonu';
import {
  adimEkle,
  adimlariTemizle,
  mesajaEkleriBirlestir,
  mesajdaGorselGuncelle,
  mesajDegisiklikKarti,
  mesajlariBirlestir,
  turMaskotHali,
  type SeciciBaglanti,
} from './sohbetYardimcilari';
import { useSohbetAkisi, type GenisSohbetAkisOlayi } from './useSohbetAkisi';
import { useSohbetModelSecimi } from './useSohbetModelSecimi';
import { YazmaAlani } from './YazmaAlani';
import { MESAJ_ID_OZNITELIGI } from './ortak/mesajaGit';

const YOKLAMA_ARALIGI_MS = 4000;
const SAYFA_BOYUTU = 30;
const ALT_ESIK_PX = 80;

interface AktifTurDurumu {
  id: number;
  durum: 'sirada' | 'suruyor';
  metin: string;
  aracAdimi: string | null;
  adimlar: string[];
  siradaMetni: string | null;
}

export interface HazirSohbetCipi {
  etiket: string;
  metin: string;
}

export interface YanSohbetPaneliOzellikleri {
  sohbetId: number;
  projeId?: string | null;
  cipler: ReadonlyArray<HazirSohbetCipi>;
  onTurDurumu: (suruyor: boolean) => void;
  bosBaslik?: string;
  bosMetin?: string;
  etiket?: string;
  /** Panelin üst satırındaki başlık. */
  baslik?: string;
  /** Üst satırda "tam ekran aç"ın yanına eklenecek denetim (ör. kapat düğmesi). */
  ustEk?: ReactNode;
  yenilemeAnahtari?: number;
}

export function YanSohbetPaneli({
  sohbetId,
  projeId,
  cipler,
  onTurDurumu,
  bosBaslik = 'Sohbete başla',
  bosMetin = 'Aşağıdaki hazır önerilerden birine dokunabilir ya da kendi sorunu yazabilirsin.',
  etiket = 'Sohbet paneli',
  baslik = 'Sohbet',
  ustEk,
  yenilemeAnahtari,
}: YanSohbetPaneliOzellikleri) {
  const [mesajlar, setMesajlar] = useState<Mesaj[]>([]);
  const [sonrakiOnce, setSonrakiOnce] = useState<number | null>(null);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [sayfaHata, setSayfaHata] = useState<string | null>(null);

  const [eskiYukleniyor, setEskiYukleniyor] = useState(false);
  const [eskiHata, setEskiHata] = useState<string | null>(null);

  const [aktifTur, setAktifTur] = useState<AktifTurDurumu | null>(null);
  const [canliHata, setCanliHata] = useState<string | null>(null);
  const [gondermeHata, setGondermeHata] = useState<string | null>(null);
  const [kotaDoldu, setKotaDoldu] = useState<{
    harness: SeciciBaglanti;
    yenilenme: number | null;
  } | null>(null);

  const [taslak, setTaslak] = useState('');
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const [durduruluyor, setDurduruluyor] = useState(false);
  const [cozulenProjeId, setCozulenProjeId] = useState<string | null>(projeId ?? null);
  const modelSecimi = useSohbetModelSecimi(sohbetId, mesajlar.length > 0);

  const etkinProjeId = projeId !== undefined ? projeId : cozulenProjeId;
  const {
    ekler,
    mesajEkleri,
    gorselEkleri,
    hazirGorseller,
    ekYukleniyor,
    ekHata,
    ekTekrarDenebilir,
    ekTekrarDene,
    dosyalariEkle,
    ekKaldir,
    gorselKaldir,
    ekleriTemizle,
  } = useSohbetEkleri(etkinProjeId, sohbetId);

  const listeRef = useRef<HTMLDivElement | null>(null);

  // Alıntı ve Dönüştür metni yazma alanına eklenir; gönderilmeden önce görülür ve silinebilir.
  function yaziAlaninaEkle(metin: string) {
    setTaslak((onceki) => (onceki.trim() ? `${onceki.trimEnd()}\n\n${metin}` : metin));
    window.requestAnimationFrame(() => {
      const alan = listeRef.current
        ?.closest('aside')
        ?.querySelector<HTMLTextAreaElement>('textarea[aria-label="Mesaj"]');
      alan?.focus();
    });
  }
  const enAlttaRef = useRef(true);
  const aktifTurRef = useRef<AktifTurDurumu | null>(null);
  const mesajlarRef = useRef<Mesaj[]>([]);
  const bitenTurlarRef = useRef<Set<number>>(new Set());
  const yuklemeSirasiRef = useRef(0);
  const onTurDurumuRef = useRef(onTurDurumu);
  const oncekiTurAktifRef = useRef(false);
  const ilkYenilemeAnahtariRef = useRef(yenilemeAnahtari);

  aktifTurRef.current = aktifTur;
  mesajlarRef.current = mesajlar;
  onTurDurumuRef.current = onTurDurumu;

  const [sonMesajHali, sonMesajiKutla] = useGeciciMaskot('standart');
  useGecis(aktifTur !== null, (vardi, var_) => {
    if (vardi && !var_) sonMesajiKutla('mutlu', 2600);
  });

  // Tur durumu değişimini sayfaya bildir (başladı → true, bitti → false).
  useEffect(() => {
    const suruyor = aktifTur !== null;
    if (oncekiTurAktifRef.current !== suruyor) {
      oncekiTurAktifRef.current = suruyor;
      onTurDurumuRef.current(suruyor);
    }
  }, [aktifTur]);

  useEffect(() => {
    return () => {
      if (oncekiTurAktifRef.current) {
        oncekiTurAktifRef.current = false;
        onTurDurumuRef.current(false);
      }
    };
  }, [sohbetId]);

  const enAltaKaydir = useCallback(() => {
    const el = listeRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    enAlttaRef.current = true;
  }, []);

  const yukle = useCallback(async () => {
    const sira = ++yuklemeSirasiRef.current;
    setYukleniyor(true);
    setSayfaHata(null);
    setAktifTur(null);
    setCanliHata(null);
    setGondermeHata(null);
    setEskiHata(null);
    setKotaDoldu(null);
    bitenTurlarRef.current.clear();
    enAlttaRef.current = true;

    try {
      const sayfa = await mesajlariGetir(sohbetId, { limit: SAYFA_BOYUTU });
      if (yuklemeSirasiRef.current !== sira) return;
      setMesajlar(mesajlariBirlestir([], sayfa.mesajlar));
      setSonrakiOnce(sayfa.sonraki_once);
    } catch (err) {
      if (yuklemeSirasiRef.current !== sira) return;
      setSayfaHata(err instanceof ApiHatasi ? err.mesaj : 'Sohbet mesajları yüklenemedi.');
    } finally {
      if (yuklemeSirasiRef.current === sira) {
        setYukleniyor(false);
      }
    }
  }, [sohbetId]);

  useEffect(() => {
    void yukle();
  }, [yukle]);

  useEffect(() => {
    if (projeId !== undefined) {
      setCozulenProjeId(projeId);
      return;
    }
    let iptal = false;
    void sohbetiGetir(sohbetId)
      .then((bilgi) => {
        if (!iptal) setCozulenProjeId(bilgi.proje_id ?? null);
      })
      .catch(() => {
        if (!iptal) setCozulenProjeId(null);
      });
    return () => {
      iptal = true;
    };
  }, [projeId, sohbetId]);

  const sonMesajlariYenile = useCallback(
    async (beklenenMesajId?: number | null) => {
      try {
        const sayfa = await mesajlariGetir(sohbetId, { limit: SAYFA_BOYUTU });
        const bosBasladi = mesajlarRef.current.length === 0;
        setMesajlar((onceki) => mesajlariBirlestir(onceki, sayfa.mesajlar));
        if (bosBasladi) {
          setSonrakiOnce(sayfa.sonraki_once);
        }
        if (beklenenMesajId != null && sayfa.mesajlar.some((m) => m.id === beklenenMesajId)) {
          setCanliHata(null);
        }
      } catch {
        // Mesaj yenileme başarısız olursa mevcut görünüm korunur.
      }
    },
    [sohbetId],
  );

  useEffect(() => {
    if (yenilemeAnahtari === undefined || yenilemeAnahtari === ilkYenilemeAnahtariRef.current) {
      return;
    }
    ilkYenilemeAnahtariRef.current = yenilemeAnahtari;
    void sonMesajlariYenile();
  }, [yenilemeAnahtari, sonMesajlariYenile]);

  const eskiMesajlariYukle = useCallback(async () => {
    if (sonrakiOnce === null || eskiYukleniyor) return;
    setEskiYukleniyor(true);
    setEskiHata(null);
    try {
      const sayfa = await mesajlariGetir(sohbetId, { once: sonrakiOnce, limit: SAYFA_BOYUTU });
      setMesajlar((onceki) => mesajlariBirlestir(onceki, sayfa.mesajlar));
      setSonrakiOnce(sayfa.sonraki_once);
    } catch (err) {
      setEskiHata(err instanceof ApiHatasi ? err.mesaj : 'Eski mesajlar yüklenemedi.');
    } finally {
      setEskiYukleniyor(false);
    }
  }, [eskiYukleniyor, sohbetId, sonrakiOnce]);

  const olayiIsle = useCallback(
    (olay: GenisSohbetAkisOlayi) => {
      switch (olay.tur) {
        case 'tur_durumu': {
          if (olay.durum === 'sirada' || olay.durum === 'suruyor') {
            setCanliHata(null);
            setAktifTur((onceki) => {
              const ayniTur = onceki && onceki.id === olay.tur_id;
              const gelenAdimlar = adimlariTemizle(olay.adimlar);
              const adimlar = gelenAdimlar.length > 0 ? gelenAdimlar : ayniTur ? onceki.adimlar : [];
              const sonAdim = adimlar.length > 0 ? adimlar[adimlar.length - 1] : null;
              return {
                id: olay.tur_id,
                durum: olay.durum as 'sirada' | 'suruyor',
                metin: olay.metin ?? '',
                aracAdimi: (ayniTur ? onceki.aracAdimi : null) ?? sonAdim,
                adimlar,
                siradaMetni:
                  olay.durum === 'sirada'
                    ? (onceki?.siradaMetni ??
                      'Beyin başka bir cevap hazırlıyor. Bu sohbet sırada.')
                    : null,
              };
            });
          } else {
            bitenTurlarRef.current.add(olay.tur_id);
            const yarimTurVardi = aktifTurRef.current !== null;
            const mesajEksik =
              olay.mesaj_id != null &&
              !mesajlarRef.current.some((m) => m.id === olay.mesaj_id);
            if (yarimTurVardi) {
              setAktifTur(null);
              setDurduruluyor(false);
            }
            if (yarimTurVardi || mesajEksik) {
              void sonMesajlariYenile(olay.mesaj_id);
            }
          }
          break;
        }
        case 'sirada': {
          setAktifTur((onceki) => ({
            id: olay.tur_id,
            durum: 'sirada',
            metin: onceki && onceki.id === olay.tur_id ? onceki.metin : '',
            aracAdimi: onceki && onceki.id === olay.tur_id ? onceki.aracAdimi : null,
            adimlar: onceki && onceki.id === olay.tur_id ? onceki.adimlar : [],
            siradaMetni: olay.metin,
          }));
          break;
        }
        case 'tur_basladi': {
          setAktifTur((onceki) => ({
            id: olay.tur_id,
            durum: 'suruyor',
            metin: onceki && onceki.id === olay.tur_id ? onceki.metin : '',
            aracAdimi: onceki && onceki.id === olay.tur_id ? onceki.aracAdimi : null,
            adimlar: onceki && onceki.id === olay.tur_id ? onceki.adimlar : [],
            siradaMetni: null,
          }));
          break;
        }
        case 'metin_parcasi': {
          const parca = olay.metin ?? '';
          if (!parca) break;
          setAktifTur((onceki) => ({
            id: olay.tur_id,
            durum: 'suruyor',
            metin: (onceki && onceki.id === olay.tur_id ? onceki.metin : '') + parca,
            aracAdimi: onceki && onceki.id === olay.tur_id ? onceki.aracAdimi : null,
            adimlar: onceki && onceki.id === olay.tur_id ? onceki.adimlar : [],
            siradaMetni: null,
          }));
          break;
        }
        case 'arac_adimi': {
          setAktifTur((onceki) => {
            const ayniTur = onceki && onceki.id === olay.tur_id;
            return {
              id: olay.tur_id,
              durum: ayniTur ? onceki.durum : 'suruyor',
              metin: ayniTur ? onceki.metin : '',
              aracAdimi: olay.metin?.trim() ? olay.metin : null,
              adimlar: adimEkle(ayniTur ? onceki.adimlar : [], olay.metin),
              siradaMetni: ayniTur ? onceki.siradaMetni : null,
            };
          });
          break;
        }
        case 'kota_doldu': {
          setKotaDoldu({
            harness: olay.harness,
            yenilenme: olay.yenilenme ?? null,
          });
          break;
        }
        case 'hata': {
          if (olay.metin?.trim()) {
            setCanliHata(olay.metin);
          }
          break;
        }
        case 'tur_bitti': {
          bitenTurlarRef.current.add(olay.tur_id);
          setAktifTur(null);
          setDurduruluyor(false);
          void sonMesajlariYenile(olay.mesaj_id ?? null);
          break;
        }
      }
    },
    [sonMesajlariYenile],
  );

  const { baglantiDurumu } = useSohbetAkisi(
    sohbetId,
    !yukleniyor && !sayfaHata,
    olayiIsle,
  );

  const aktifTurId = aktifTur?.id ?? null;
  useEffect(() => {
    if (aktifTurId === null || baglantiDurumu === 'acik') return;
    let iptal = false;
    const zamanlayici = window.setInterval(async () => {
      try {
        const sayfa = await mesajlariGetir(sohbetId, { limit: SAYFA_BOYUTU });
        if (iptal) return;
        const bitti = sayfa.mesajlar.some(
          (m) => m.rol === 'asistan' && m.ek_veriler?.tur_id === aktifTurId,
        );
        if (!bitti) return;
        bitenTurlarRef.current.add(aktifTurId);
        setMesajlar((onceki) => mesajlariBirlestir(onceki, sayfa.mesajlar));
        setAktifTur((onceki) => (onceki && onceki.id === aktifTurId ? null : onceki));
      } catch {
        // Bir sonraki yoklamada yeniden denenir.
      }
    }, YOKLAMA_ARALIGI_MS);
    return () => {
      iptal = true;
      window.clearInterval(zamanlayici);
    };
  }, [sohbetId, aktifTurId, baglantiDurumu]);

  useLayoutEffect(() => {
    if (yukleniyor) return;
    if (enAlttaRef.current) {
      enAltaKaydir();
    }
  }, [mesajlar, aktifTur?.metin, aktifTur?.aracAdimi, aktifTur?.durum, yukleniyor, enAltaKaydir]);

  function listeKaydirildi() {
    const el = listeRef.current;
    if (!el) return;
    enAlttaRef.current = el.scrollHeight - el.scrollTop - el.clientHeight <= ALT_ESIK_PX;
  }

  async function mesajYolla(ozelMetin?: string) {
    const temiz =
      ozelMetin !== undefined
        ? ozelMetin.trim()
        : mesajaEkleriBirlestir(taslak, mesajEkleri);
    const gonderilenGorseller = ozelMetin !== undefined ? [] : hazirGorseller;
    const gonderilenGorselIdleri = gonderilenGorseller.map((g) => g.id);
    if (
      (!temiz && gonderilenGorselIdleri.length === 0) ||
      gonderiliyor ||
      ekYukleniyor ||
      aktifTur !== null
    ) {
      return;
    }

    setGonderiliyor(true);
    setGondermeHata(null);
    setCanliHata(null);

    try {
      const yanit =
        gonderilenGorselIdleri.length > 0
          ? await mesajGonder(sohbetId, temiz, gonderilenGorselIdleri)
          : await mesajGonder(sohbetId, temiz);
      if (ozelMetin === undefined) {
        setTaslak('');
        ekleriTemizle();
      }
      enAlttaRef.current = true;
      setMesajlar((onceki) =>
        mesajlariBirlestir(onceki, [
          {
            id: yanit.mesaj_id,
            sohbet_id: sohbetId,
            rol: 'kullanici',
            icerik: temiz,
            ek_veriler: {},
            zaman: Math.floor(Date.now() / 1000),
            gorseller: gonderilenGorseller,
          },
        ]),
      );
      setAktifTur((onceki) => {
        if (bitenTurlarRef.current.has(yanit.tur_id)) return onceki;
        if (onceki && onceki.id === yanit.tur_id) return onceki;
        return {
          id: yanit.tur_id,
          durum: 'suruyor',
          metin: '',
          aracAdimi: null,
          adimlar: [],
          siradaMetni: null,
        };
      });
    } catch (err) {
      if (err instanceof ApiHatasi && err.durum === 409 && err.kod !== 'gorsel_bulunamadi') {
        setGondermeHata('Önceki cevap bitmeden yeni mesaj gönderilemez.');
      } else {
        setGondermeHata(err instanceof ApiHatasi ? err.mesaj : 'Mesaj gönderilemedi.');
      }
    } finally {
      setGonderiliyor(false);
    }
  }

  async function turuDurdur() {
    if (durduruluyor) return;
    setDurduruluyor(true);
    setGondermeHata(null);
    try {
      await sohbetiDurdur(sohbetId);
    } catch (err) {
      setDurduruluyor(false);
      setGondermeHata(err instanceof ApiHatasi ? err.mesaj : 'Cevap durdurulamadı.');
    }
  }

  const degisiklikDurumunuGuncelle = useCallback(
    (kimlik: string, yeniDurum: DegisiklikDurumu) => {
      setMesajlar((onceki) =>
        onceki.map((m) => {
          const kart = mesajDegisiklikKarti(m.ek_veriler);
          if (!kart || kart.commit !== kimlik) return m;
          return {
            ...m,
            ek_veriler: {
              ...m.ek_veriler,
              degisiklik: { ...kart, durum: yeniDurum },
            },
          };
        }),
      );
    },
    [],
  );

  const gorselDurumunuGuncelle = useCallback((guncelGorsel: SohbetGorseli) => {
    setMesajlar((onceki) => mesajdaGorselGuncelle(onceki, guncelGorsel));
  }, []);

  const bosSohbet = mesajlar.length === 0 && !aktifTur;
  const sonAsistanMesajId = [...mesajlar].reverse().find((m) => m.rol === 'asistan')?.id;

  return (
    <aside
      aria-label={etiket}
      className="harita-sohbet-paneli flex h-full min-h-0 min-w-0 flex-col bg-zemin"
    >
      <div className="harita-sohbet-ust flex shrink-0 items-center justify-between gap-2 border-b border-cizgi bg-yuzey px-3 py-2">
        <h2 className="harita-sohbet-ust-baslik m-0 text-[14px] font-bold text-metin">{baslik}</h2>
        <div className="flex shrink-0 items-center gap-1">
        <Link
          to={`/sohbet/${sohbetId}`}
          className="harita-sohbet-tam-ekran inline-flex min-h-[44px] items-center whitespace-nowrap rounded-[12px] px-2.5 text-[13px] font-bold text-baglanti no-underline hover:bg-toz-pembe hover:text-baglanti-hover"
        >
          Sohbeti tam ekran aç
        </Link>
          {ustEk}
        </div>
      </div>

      <div
        ref={listeRef}
        onScroll={listeKaydirildi}
        aria-label="Mesaj geçmişi"
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 py-3"
      >
        {yukleniyor ? (
          <p role="status" aria-live="polite" className="m-0 text-[14px] text-ikincil">
            Sohbet yükleniyor…
          </p>
        ) : sayfaHata ? (
          <div className="flex flex-col items-start gap-2 rounded-[14px] border border-hata/30 bg-hata-zemin p-3">
            <p role="alert" className="m-0 text-[14px] font-medium text-hata">
              {sayfaHata}
            </p>
            <Dugme tur="sade" onClick={() => void yukle()}>
              Tekrar dene
            </Dugme>
          </div>
        ) : (
          <>
            {sonrakiOnce !== null ? (
              <div className="flex justify-center">
                <Dugme
                  tur="sade"
                  disabled={eskiYukleniyor}
                  onClick={() => void eskiMesajlariYukle()}
                  className="min-h-[44px] px-3 text-[13px]"
                >
                  {eskiYukleniyor ? 'Eski mesajlar yükleniyor…' : 'Eski mesajları yükle'}
                </Dugme>
              </div>
            ) : null}

            {eskiHata ? (
              <p role="alert" className="m-0 text-center text-[13px] font-medium text-hata">
                {eskiHata}
              </p>
            ) : null}

            {bosSohbet ? (
              <div className="my-auto flex flex-col items-center gap-2 px-3 py-6 text-center">
                <Maskot boyut={72} hal="standart" dekoratif />
                <p className="m-0 text-[15px] font-bold text-metin">{bosBaslik}</p>
                <p className="m-0 text-[13px] leading-relaxed text-ikincil">{bosMetin}</p>
              </div>
            ) : null}

            {mesajlar.map((mesaj) => (
              <div key={mesaj.id} {...{ [MESAJ_ID_OZNITELIGI]: mesaj.id }}>
                <MesajBalonu
                  mesaj={mesaj}
                  maskotHali={mesaj.id === sonAsistanMesajId ? sonMesajHali : undefined}
                  onDegisiklikDurumu={degisiklikDurumunuGuncelle}
                  onGorselGuncellendi={gorselDurumunuGuncelle}
                  projeId={projeId ?? null}
                  onAlintila={yaziAlaninaEkle}
                  onIstekHazirla={yaziAlaninaEkle}
                />
              </div>
            ))}

            {aktifTur ? (
              <div className="flex items-start gap-2" aria-live="polite">
                <Maskot boyut={64} bicim="tam" hal={turMaskotHali(aktifTur)} className="-mt-2" />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  {aktifTur.siradaMetni ? (
                    <p
                      role="status"
                      className="m-0 flex items-center gap-1.5 text-[12px] font-medium text-ikincil"
                    >
                      <span className="h-2 w-2 rounded-full bg-seftali-metin" aria-hidden="true" />
                      <span>{aktifTur.siradaMetni}</span>
                    </p>
                  ) : null}

                  {aktifTur.aracAdimi ? (
                    <p
                      role="status"
                      className="m-0 flex items-center gap-1.5 text-[12px] font-medium text-ikincil"
                    >
                      <span className="h-2 w-2 rounded-full bg-fistik" aria-hidden="true" />
                      <span>{aktifTur.aracAdimi}</span>
                    </p>
                  ) : null}

                  <div className="min-w-0 overflow-x-auto rounded-[4px_16px_16px_16px] border border-cizgi bg-yuzey px-3.5 py-2.5 text-[14px] leading-relaxed text-metin">
                    {aktifTur.metin ? (
                      <YanitMetni gomulu={false} metin={aktifTur.metin} projeId={projeId ?? null} />
                    ) : (
                      <span className="text-[13px] text-ikincil">
                        {aktifTur.durum === 'sirada' ? 'Sıra bekleniyor…' : 'Yanıt hazırlanıyor…'}
                      </span>
                    )}
                  </div>

                  {aktifTur.adimlar.length > 0 ? (
                    <CalismaAdimlari adimlar={aktifTur.adimlar} />
                  ) : null}
                </div>
              </div>
            ) : null}

            {canliHata ? (
              <div
                role="alert"
                className="rounded-[14px] border border-hata/30 bg-hata-zemin px-3 py-2 text-[13px] font-medium text-hata"
              >
                {canliHata}
              </div>
            ) : null}

            {gondermeHata ? (
              <div
                role="alert"
                className="rounded-[14px] border border-hata/30 bg-hata-zemin px-3 py-2 text-[13px] font-medium text-hata"
              >
                {gondermeHata}
              </div>
            ) : null}
          </>
        )}
      </div>

      {kotaDoldu ? (
        <KotaDolduBandi
          harness={kotaDoldu.harness}
          yenilenme={kotaDoldu.yenilenme}
          opencodeHazir={false}
          islemSuruyor={false}
          hata={null}
          onOpencodeSohbetAc={() => {}}
          onKapat={() => setKotaDoldu(null)}
        />
      ) : null}

      {cipler.length > 0 ? (
        <div
          className="harita-hazir-cipler flex shrink-0 flex-wrap gap-1.5 border-t border-ince-cizgi bg-zemin px-3 pt-2 pb-1"
          aria-label="Hazır öneriler"
        >
          {cipler.map((cip) => (
            <button
              key={cip.etiket}
              type="button"
              className="harita-hazir-cip inline-flex min-h-[44px] cursor-pointer items-center rounded-full border border-cizgi bg-yuzey px-3 py-1.5 text-[13px] font-semibold text-metin transition-colors hover:border-baglanti hover:bg-toz-pembe hover:text-toz-pembe-metin disabled:cursor-not-allowed disabled:opacity-50"
              disabled={gonderiliyor || aktifTur !== null}
              onClick={() => void mesajYolla(cip.metin)}
            >
              {cip.etiket}
            </button>
          ))}
        </div>
      ) : null}

      <YazmaAlani
        deger={taslak}
        onDegis={setTaslak}
        onGonder={() => void mesajYolla()}
        onDurdur={() => void turuDurdur()}
        turAktif={aktifTur !== null}
        gonderiliyor={gonderiliyor}
        durduruluyor={durduruluyor}
        onDosyaSec={(dosyalar) => void dosyalariEkle(dosyalar)}
        ekler={ekler}
        onEkKaldir={ekKaldir}
        gorselEkleri={gorselEkleri}
        onGorselKaldir={gorselKaldir}
        ekHata={ekHata}
        ekTekrarDenebilir={ekTekrarDenebilir}
        onEkTekrarDene={ekTekrarDene}
        ekYukleniyor={ekYukleniyor}
        kutuphaneAciklamasi={etkinProjeId === null}
        sagAltAraclar={modelSecimi.araclar}
        altCubuk={modelSecimi.hata}
      />
      {modelSecimi.diyalog}
    </aside>
  );
}

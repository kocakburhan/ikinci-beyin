import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  ApiHatasi,
  beyinDurumunuGetir,
  genelSohbetOlustur,
  mesajGonder,
  mesajlariGetir,
  modelleriGetir,
  projeyiGetir,
  sohbetiDurdur,
  sohbetiGetir,
  sohbetiGuncelle,
  sohbetOlustur,
  type BeyinDurumu,
  type DegisiklikDurumu,
  type KotaBilgisi,
  type Mesaj,
  type ModelListesi,
  type Proje,
  type Sohbet,
  type SohbetGorseli,
} from '../api';
import { Dugme, Kart, Maskot, useGecis, useGeciciMaskot } from '../bilesenler';
import { useSohbetEkleri } from '../bilesenler/yukleme';
import { CalismaAdimlari } from './sohbet/CalismaAdimlari';
import { SohbetIciArama } from './sohbet/arama/SohbetIciArama';
import { CalismaAlaniPaneli } from './sohbet/calismaAlani/CalismaAlaniPaneli';
import { useSohbetDuzeni } from './sohbet/duzen/SohbetDuzeniBaglami';
import { taslakAl, taslakKaydet } from './sohbet/duzen/taslakBellegi';
import { taslagiBirKezAl } from '../sohbeteTasi/taslak';
import { UCUNCU_SUTUN_SORGUSU, useMedya } from './sohbet/duzen/useMedya';
import { usePanelGecmisi } from './sohbet/duzen/usePanelGecmisi';
import { mesajaGit, MESAJ_ID_OZNITELIGI } from './sohbet/ortak/mesajaGit';
import { KotaDolduBandi } from './sohbet/KotaDolduBandi';
import { BaglamGostergesi, KotaHalkasi } from './sohbet/KotaHalkasi';
import { MesajBalonu, MesajSaati, YanitMetni } from './sohbet/MesajBalonu';
import { KayanTarihKutusu, TarihAyirici, useKayanTarih } from './sohbet/ortak/KayanTarih';
import { mesajGunu } from './sohbet/ortak/mesajTarihi';
import { ModelDegisimDiyalogu } from './sohbet/ModelDegisimDiyalogu';
import { ModelSecici } from './sohbet/ModelSecici';
import {
  adimEkle,
  adimlariTemizle,
  baglantiKotasi,
  besSaatlikKotaYuzdesi,
  etkinModelBilgisi,
  mesajaEkleriBirlestir,
  mesajdaGorselGuncelle,
  mesajDegisiklikKarti,
  mesajlariBirlestir,
  sohbetBaglantisi,
  sohbetKimliginiCoz,
  turMaskotHali,
  uyumluEffortSec,
  type SeciciBaglanti,
} from './sohbet/sohbetYardimcilari';
import { SohbetUstCubuk } from './sohbet/SohbetUstCubuk';
import { useSohbetAkisi, type GenisSohbetAkisOlayi } from './sohbet/useSohbetAkisi';
import { YazmaAlani } from './sohbet/YazmaAlani';

const YOKLAMA_ARALIGI_MS = 4000;
const SAYFA_BOYUTU = 30;
const ALT_ESIK_PX = 80;
const UST_ESIK_PX = 80;

interface AktifTurDurumu {
  id: number;
  durum: 'sirada' | 'suruyor';
  metin: string;
  aracAdimi: string | null;
  adimlar: string[];
  siradaMetni: string | null;
}

export default function SohbetSayfasi() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const sohbetId = sohbetKimliginiCoz(id);
  const duzen = useSohbetDuzeni();
  // Geçerli sohbet; sohbet değiştikten sonra gelen eski yanıtlar yeni sohbete yazılmaz.
  const sohbetIdRef = useRef(sohbetId);
  sohbetIdRef.current = sohbetId;

  const [sohbet, setSohbet] = useState<Sohbet | null>(null);
  const [proje, setProje] = useState<Proje | null>(null);
  const [beyinDurumu, setBeyinDurumu] = useState<BeyinDurumu | null>(null);
  const [canliKota, setCanliKota] = useState<{
    harness: SeciciBaglanti;
    kota: KotaBilgisi;
  } | null>(null);
  const [modelListesi, setModelListesi] = useState<ModelListesi | null>(null);
  const [baglamYuzde, setBaglamYuzde] = useState<number | null>(null);
  const [mesajlar, setMesajlar] = useState<Mesaj[]>([]);
  const [sonrakiOnce, setSonrakiOnce] = useState<number | null>(null);

  const [modelKaydediliyor, setModelKaydediliyor] = useState(false);
  const [modelHata, setModelHata] = useState<string | null>(null);
  const [bekleyenModelDegisimi, setBekleyenModelDegisimi] = useState<{
    tur: 'model' | 'baglanti';
    harness: SeciciBaglanti;
    model: string;
    effort: string | null;
  } | null>(null);
  const [diyalogHata, setDiyalogHata] = useState<string | null>(null);

  const [kotaDoldu, setKotaDoldu] = useState<{
    harness: SeciciBaglanti;
    yenilenme: number | null;
  } | null>(null);
  const [kotaDolduAciliyor, setKotaDolduAciliyor] = useState(false);
  const [kotaDolduHata, setKotaDolduHata] = useState<string | null>(null);

  const [yukleniyor, setYukleniyor] = useState(true);
  const [bulunamadi, setBulunamadi] = useState(false);
  const [sayfaHata, setSayfaHata] = useState<string | null>(null);

  const [eskiYukleniyor, setEskiYukleniyor] = useState(false);
  const [eskiHata, setEskiHata] = useState<string | null>(null);

  const [aktifTur, setAktifTur] = useState<AktifTurDurumu | null>(null);
  const [canliHata, setCanliHata] = useState<string | null>(null);
  const [kotaUyarisi, setKotaUyarisi] = useState<string | null>(null);
  const [gondermeHata, setGondermeHata] = useState<string | null>(null);

  const [taslak, setTaslak] = useState(() => taslakAl(sohbetId));
  const taslakSohbetiRef = useRef(sohbetId);
  if (taslakSohbetiRef.current !== sohbetId) {
    // Sohbet değişti: o sohbetin kendi taslağını getir (yanlış sohbete metin taşınmaz).
    taslakSohbetiRef.current = sohbetId;
    setTaslak(taslakAl(sohbetId));
  }
  const taslakDegis = useCallback(
    (yeni: string | ((onceki: string) => string)) => {
      setTaslak((onceki) => {
        const deger = typeof yeni === 'function' ? yeni(onceki) : yeni;
        taslakKaydet(taslakSohbetiRef.current, deger);
        return deger;
      });
    },
    [],
  );

  // Bu sohbete bırakılmış "Sohbette sor" alıntısı bir kez alınır, yazılmış taslağın sonuna eklenir.
  const [taslakOdagi, setTaslakOdagi] = useState(0);
  useEffect(() => {
    const gelen = taslagiBirKezAl(sohbetId);
    if (!gelen) return;
    taslakDegis((onceki) => (onceki.trim() ? `${onceki.trimEnd()}\n\n${gelen}` : gelen));
    setTaslakOdagi((n) => n + 1);
  }, [sohbetId, taslakDegis]);

  // Yalnız arayüze ait panel durumları.
  const [aramaAcik, setAramaAcik] = useState(false);
  const ucuncuSutun = useMedya(UCUNCU_SUTUN_SORGUSU);
  const [alanSutunAcik, setAlanSutunAcik] = useState(false);
  const alanPaneli = usePanelGecmisi('calisma-alani');
  const calismaAlaniAcik = ucuncuSutun ? alanSutunAcik : alanPaneli.acik;
  const bolumRef = useRef<HTMLDivElement | null>(null);
  const alanPaneliRef = useRef<HTMLElement | null>(null);
  const alanGeciciAcik = calismaAlaniAcik && !ucuncuSutun;
  // Geçici çalışma alanı açılınca odak panele geçer, kapanınca açan düğmeye döner.
  useEffect(() => {
    if (!alanGeciciAcik) return;
    const onceki = document.activeElement as HTMLElement | null;
    alanPaneliRef.current?.focus();
    return () => onceki?.focus?.();
  }, [alanGeciciAcik]);
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const [durduruluyor, setDurduruluyor] = useState(false);
  const [yeniMesajVar, setYeniMesajVar] = useState(false);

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
  } = useSohbetEkleri(sohbet?.proje_id ?? null, sohbetId);

  const listeRef = useRef<HTMLDivElement | null>(null);
  const duzenRef = useRef(duzen);
  duzenRef.current = duzen;
  const enAlttaRef = useRef(true);
  const kaydirmaKorumaRef = useRef<{ yukseklik: number; ust: number } | null>(null);
  const ilkKaydirmaYapildiRef = useRef(false);
  const aktifTurRef = useRef<AktifTurDurumu | null>(null);
  const sohbetRef = useRef<Sohbet | null>(null);
  const mesajlarRef = useRef<Mesaj[]>([]);
  const bitenTurlarRef = useRef<Set<number>>(new Set());
  const yuklemeSirasiRef = useRef(0);
  const sonMesajIdRef = useRef<number | null>(null);
  const sonAktifImzaRef = useRef<string>('');

  aktifTurRef.current = aktifTur;
  sohbetRef.current = sohbet;

  // Yanıt bitince son mesajdaki civciv kısa bir süre sevinir.
  const [sonMesajHali, sonMesajiKutla] = useGeciciMaskot('standart');
  useGecis(aktifTur !== null, (vardi, var_) => {
    if (vardi && !var_) sonMesajiKutla('mutlu', 2600);
  });
  mesajlarRef.current = mesajlar;

  const enAltaKaydir = useCallback(() => {
    const el = listeRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    enAlttaRef.current = true;
    setYeniMesajVar(false);
  }, []);

  const yukle = useCallback(async () => {
    const sira = ++yuklemeSirasiRef.current;

    if (sohbetId === null) {
      setYukleniyor(false);
      setBulunamadi(true);
      duzenRef.current?.kapsamBildir({ tur: 'genel' });
      return;
    }

    setYukleniyor(true);
    setBulunamadi(false);
    setSayfaHata(null);
    setProje(null);
    setBaglamYuzde(null);
    setCanliKota(null);
    setModelHata(null);
    setBekleyenModelDegisimi(null);
    setDiyalogHata(null);
    setKotaDoldu(null);
    setKotaDolduAciliyor(false);
    setKotaDolduHata(null);
    setAktifTur(null);
    setCanliHata(null);
    setKotaUyarisi(null);
    setGondermeHata(null);
    setEskiHata(null);
    setYeniMesajVar(false);
    setAramaAcik(false);
    bitenTurlarRef.current.clear();
    ilkKaydirmaYapildiRef.current = false;
    sonMesajIdRef.current = null;
    sonAktifImzaRef.current = '';
    enAlttaRef.current = true;

    try {
      const [sohbetVeri, mesajSayfasi] = await Promise.all([
        sohbetiGetir(sohbetId),
        mesajlariGetir(sohbetId, { limit: SAYFA_BOYUTU }),
      ]);
      if (yuklemeSirasiRef.current !== sira) return;

      const birlesik = mesajlariBirlestir([], mesajSayfasi.mesajlar);
      setSohbet(sohbetVeri);
      setBaglamYuzde(sohbetVeri.baglam_yuzde ?? null);
      setMesajlar(birlesik);
      setSonrakiOnce(mesajSayfasi.sonraki_once);
      sonMesajIdRef.current = birlesik[birlesik.length - 1]?.id ?? null;
      duzenRef.current?.kapsamBildir(
        sohbetVeri.proje_id
          ? { tur: 'proje', projeId: sohbetVeri.proje_id, projeAdi: null }
          : { tur: 'genel' },
      );
      if (duzenRef.current) {
        const listede = duzenRef.current.liste.sohbetler.some((s) => s.id === sohbetVeri.id);
        if (listede) duzenRef.current.sohbetGuncellendi(sohbetVeri);
        else duzenRef.current.listeyiYenile();
      }

      if (sohbetVeri.proje_id) {
        void projeyiGetir(sohbetVeri.proje_id)
          .then((p) => {
            if (yuklemeSirasiRef.current !== sira) return;
            setProje(p);
            duzenRef.current?.kapsamBildir({ tur: 'proje', projeId: p.id, projeAdi: p.ad });
          })
          .catch(() => {
            if (yuklemeSirasiRef.current === sira) setProje(null);
          });
      } else {
        setProje(null);
      }

      void beyinDurumunuGetir()
        .then((d) => {
          if (yuklemeSirasiRef.current === sira) setBeyinDurumu(d);
        })
        .catch(() => {
          if (yuklemeSirasiRef.current === sira) setBeyinDurumu(null);
        });

      void modelleriGetir()
        .then((liste) => {
          if (yuklemeSirasiRef.current === sira) setModelListesi(liste);
        })
        .catch(() => {
          if (yuklemeSirasiRef.current === sira) setModelListesi(null);
        });
    } catch (err) {
      if (yuklemeSirasiRef.current !== sira) return;
      // Sohbetin kapsamı bilinmiyor; liste sütunu boşta beklemesin, genel sohbetleri göstersin.
      duzenRef.current?.kapsamBildir({ tur: 'genel' });
      if (err instanceof ApiHatasi && err.durum === 404) {
        setBulunamadi(true);
      } else {
        setSayfaHata(err instanceof ApiHatasi ? err.mesaj : 'Sohbet yüklenemedi.');
      }
    } finally {
      if (yuklemeSirasiRef.current === sira) {
        setYukleniyor(false);
      }
    }
  }, [sohbetId]);

  useEffect(() => {
    void yukle();
  }, [yukle]);

  const sonMesajlariYenile = useCallback(
    async (beklenenMesajId?: number | null) => {
      if (sohbetId === null) return;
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

  const eskiMesajlariYukle = useCallback(async () => {
    if (sohbetId === null || sonrakiOnce === null || eskiYukleniyor) return;
    const el = listeRef.current;
    if (el) {
      kaydirmaKorumaRef.current = { yukseklik: el.scrollHeight, ust: el.scrollTop };
    }
    setEskiYukleniyor(true);
    setEskiHata(null);
    try {
      const sayfa = await mesajlariGetir(sohbetId, { once: sonrakiOnce, limit: SAYFA_BOYUTU });
      setMesajlar((onceki) => mesajlariBirlestir(onceki, sayfa.mesajlar));
      setSonrakiOnce(sayfa.sonraki_once);
    } catch (err) {
      kaydirmaKorumaRef.current = null;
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
        case 'kota': {
          setCanliKota({
            harness: sohbetBaglantisi(sohbetRef.current?.harness),
            kota: olay.kota,
          });
          if (olay.metin?.trim()) {
            setKotaUyarisi(olay.metin);
          }
          break;
        }
        case 'kota_doldu': {
          setKotaDoldu({
            harness: olay.harness,
            yenilenme: olay.yenilenme ?? null,
          });
          setKotaDolduHata(null);
          break;
        }
        case 'baglam': {
          setBaglamYuzde(
            typeof olay.yuzde === 'number'
              ? Math.max(0, Math.min(100, Math.round(olay.yuzde)))
              : null,
          );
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
          duzenRef.current?.listeyiYenile();
          break;
        }
      }
    },
    [sonMesajlariYenile],
  );

  const { baglantiDurumu } = useSohbetAkisi(
    sohbetId,
    Boolean(sohbet && !yukleniyor && !bulunamadi),
    olayiIsle,
  );

  // Canlı bağlantı kurulamazsa tur sonucu mesaj listesinden yoklanır; ekran takılı kalmaz.
  const aktifTurId = aktifTur?.id ?? null;
  // Canlı yanıtın saati: tur ilk göründüğü an (bitince yerini kayıtlı mesajın saati alır).
  const aktifTurZamani = useMemo(
    () => (aktifTurId === null ? null : Math.floor(Date.now() / 1000)),
    [aktifTurId],
  );
  const kayanTarih = useKayanTarih(listeRef, mesajlar);
  useEffect(() => {
    if (sohbetId === null || aktifTurId === null || baglantiDurumu === 'acik') return;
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
        // Bir sonraki denemede tekrar bakılır.
      }
    }, YOKLAMA_ARALIGI_MS);
    return () => {
      iptal = true;
      window.clearInterval(zamanlayici);
    };
  }, [sohbetId, aktifTurId, baglantiDurumu]);

  // Eski mesajlar yüklendiğinde kaydırma konumunu koru; yeni içerikte akıllı kaydırma uygula.
  useLayoutEffect(() => {
    const el = listeRef.current;
    if (!el || yukleniyor) return;

    if (kaydirmaKorumaRef.current) {
      const { yukseklik, ust } = kaydirmaKorumaRef.current;
      kaydirmaKorumaRef.current = null;
      el.scrollTop = el.scrollHeight - yukseklik + ust;
      return;
    }

    if (!ilkKaydirmaYapildiRef.current) {
      ilkKaydirmaYapildiRef.current = true;
      sonMesajIdRef.current = mesajlar[mesajlar.length - 1]?.id ?? null;
      sonAktifImzaRef.current = aktifTur
        ? `${aktifTur.id}:${aktifTur.durum}:${aktifTur.metin.length}:${aktifTur.aracAdimi ?? ''}`
        : '';
      enAltaKaydir();
      return;
    }

    const guncelSonMesajId = mesajlar[mesajlar.length - 1]?.id ?? null;
    const guncelAktifImza = aktifTur
      ? `${aktifTur.id}:${aktifTur.durum}:${aktifTur.metin.length}:${aktifTur.aracAdimi ?? ''}`
      : '';
    const yeniIcerikGeldi =
      (guncelSonMesajId !== null && guncelSonMesajId !== sonMesajIdRef.current) ||
      (guncelAktifImza !== '' && guncelAktifImza !== sonAktifImzaRef.current);

    sonMesajIdRef.current = guncelSonMesajId;
    sonAktifImzaRef.current = guncelAktifImza;

    if (enAlttaRef.current) {
      if (yeniIcerikGeldi) {
        enAltaKaydir();
      }
    } else if (yeniIcerikGeldi) {
      setYeniMesajVar(true);
    }
  }, [mesajlar, aktifTur?.metin, aktifTur?.aracAdimi, aktifTur?.durum, yukleniyor, enAltaKaydir]);

  function listeKaydirildi() {
    const el = listeRef.current;
    if (!el) return;
    const altaYakin = el.scrollHeight - el.scrollTop - el.clientHeight <= ALT_ESIK_PX;
    enAlttaRef.current = altaYakin;
    if (altaYakin) {
      setYeniMesajVar(false);
    }
    kayanTarih.kaydirildi();
    if (el.scrollTop <= UST_ESIK_PX && sonrakiOnce !== null && !eskiYukleniyor) {
      void eskiMesajlariYukle();
    }
  }

  async function sohbetiYenidenAdlandir(yeniAd: string) {
    if (sohbetId === null) return;
    const guncel = await sohbetiGuncelle(sohbetId, yeniAd);
    duzenRef.current?.sohbetGuncellendi(guncel);
    if (sohbetIdRef.current === sohbetId) setSohbet(guncel);
  }

  async function modeliKaydet(secim: {
    harness?: SeciciBaglanti;
    model: string;
    effort: string | null;
  }) {
    if (sohbetId === null) return;
    setModelKaydediliyor(true);
    setModelHata(null);
    try {
      const guncel = await sohbetiGuncelle(sohbetId, secim);
      if (sohbetIdRef.current === sohbetId) setSohbet(guncel);
    } catch (err) {
      setModelHata(err instanceof ApiHatasi ? err.mesaj : 'Model ayarı kaydedilemedi.');
    } finally {
      setModelKaydediliyor(false);
    }
  }

  function modelSecildi(yeniHarness: SeciciBaglanti, yeniModelId: string) {
    if (!sohbet || !modelListesi) return;
    const etkin = etkinModelBilgisi(sohbet, modelListesi);
    const ayniHarness = yeniHarness === etkin.harness;
    if (ayniHarness && yeniModelId === etkin.modelId) return;

    const yeniModel =
      yeniHarness === 'opencode'
        ? modelListesi.opencode?.modeller.find((m) => m.id === yeniModelId)
        : modelListesi.modeller.find((m) => m.id === yeniModelId);
    if (!yeniModel) return;

    const varsayilanEffort =
      yeniHarness === 'opencode'
        ? (modelListesi.opencode?.varsayilan.effort ?? null)
        : modelListesi.varsayilan.effort;
    const yeniEffort = uyumluEffortSec(
      yeniModel,
      ayniHarness ? etkin.effort : null,
      varsayilanEffort,
    );

    if (mesajlar.length > 0) {
      setDiyalogHata(null);
      setBekleyenModelDegisimi({
        tur: ayniHarness ? 'model' : 'baglanti',
        harness: yeniHarness,
        model: yeniModelId,
        effort: yeniEffort,
      });
      return;
    }

    if (ayniHarness) {
      void modeliKaydet({ model: yeniModelId, effort: yeniEffort });
    } else {
      void modeliKaydet({ harness: yeniHarness, model: yeniModelId, effort: yeniEffort });
    }
  }

  function effortSecildi(yeniEffort: string) {
    if (!sohbet || !modelListesi) return;
    const etkin = etkinModelBilgisi(sohbet, modelListesi);
    if (!etkin.modelId || yeniEffort === etkin.effort) return;
    void modeliKaydet({ model: etkin.modelId, effort: yeniEffort });
  }

  async function modelDegisiminiOnayla() {
    if (sohbetId === null || !bekleyenModelDegisimi) return;
    setModelKaydediliyor(true);
    setDiyalogHata(null);
    try {
      const govde =
        bekleyenModelDegisimi.tur === 'baglanti'
          ? {
              harness: bekleyenModelDegisimi.harness,
              model: bekleyenModelDegisimi.model,
              effort: bekleyenModelDegisimi.effort,
            }
          : {
              model: bekleyenModelDegisimi.model,
              effort: bekleyenModelDegisimi.effort,
            };
      const guncel = await sohbetiGuncelle(sohbetId, govde);
      if (sohbetIdRef.current === sohbetId) setSohbet(guncel);
      setBekleyenModelDegisimi(null);
    } catch (err) {
      setDiyalogHata(err instanceof ApiHatasi ? err.mesaj : 'Model değiştirilemedi.');
    } finally {
      setModelKaydediliyor(false);
    }
  }

  async function seciliModelleYeniSohbetAc() {
    if (!sohbet || !bekleyenModelDegisimi) return;
    setModelKaydediliyor(true);
    setDiyalogHata(null);
    try {
      const yeni = sohbet.proje_id
        ? await sohbetOlustur(sohbet.proje_id, {
            ad: 'Yeni sohbet',
            harness: bekleyenModelDegisimi.harness,
            model: bekleyenModelDegisimi.model,
            effort: bekleyenModelDegisimi.effort,
          })
        : await genelSohbetOlustur({
            ad: 'Yeni sohbet',
            harness: bekleyenModelDegisimi.harness,
            model: bekleyenModelDegisimi.model,
            effort: bekleyenModelDegisimi.effort,
          });
      setBekleyenModelDegisimi(null);
      void navigate(`/sohbet/${yeni.id}`);
    } catch (err) {
      setDiyalogHata(err instanceof ApiHatasi ? err.mesaj : 'Yeni sohbet açılamadı.');
    } finally {
      setModelKaydediliyor(false);
    }
  }

  async function opencodeIleYeniSohbetAc() {
    const opencode = modelListesi?.opencode;
    if (!sohbet || !opencode || !opencode.bagli || !opencode.varsayilan.model) return;
    setKotaDolduAciliyor(true);
    setKotaDolduHata(null);
    try {
      const yeni = sohbet.proje_id
        ? await sohbetOlustur(sohbet.proje_id, {
            ad: 'Yeni sohbet',
            harness: 'opencode',
            model: opencode.varsayilan.model,
            effort: opencode.varsayilan.effort,
          })
        : await genelSohbetOlustur({
            ad: 'Yeni sohbet',
            harness: 'opencode',
            model: opencode.varsayilan.model,
            effort: opencode.varsayilan.effort,
          });
      setKotaDoldu(null);
      void navigate(`/sohbet/${yeni.id}`);
    } catch (err) {
      setKotaDolduHata(err instanceof ApiHatasi ? err.mesaj : 'Yeni sohbet açılamadı.');
    } finally {
      setKotaDolduAciliyor(false);
    }
  }

  async function mesajYolla() {
    if (sohbetId === null) return;
    const temiz = mesajaEkleriBirlestir(taslak, mesajEkleri);
    const gonderilenGorseller = hazirGorseller;
    const gonderilenGorselIdleri = gonderilenGorseller.map((g) => g.id);
    if ((!temiz && gonderilenGorselIdleri.length === 0) || gonderiliyor || ekYukleniyor) return;

    setGonderiliyor(true);
    setGondermeHata(null);
    setCanliHata(null);
    setKotaUyarisi(null);

    try {
      const yanit =
        gonderilenGorselIdleri.length > 0
          ? await mesajGonder(sohbetId, temiz, gonderilenGorselIdleri)
          : await mesajGonder(sohbetId, temiz);
      taslakKaydet(sohbetId, '');
      duzenRef.current?.listeyiYenile();
      // Yanıt gelene kadar başka sohbete geçildiyse o sohbetin ekranına dokunma.
      if (sohbetIdRef.current !== sohbetId) return;
      setTaslak('');
      ekleriTemizle();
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
    if (sohbetId === null || durduruluyor) return;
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

  if (yukleniyor) {
    return (
      <section className="mx-auto flex max-w-4xl flex-col gap-4 py-6">
        <p role="status" aria-live="polite" className="m-0 text-[15px] text-ikincil">
          Sohbet yükleniyor…
        </p>
      </section>
    );
  }

  if (sayfaHata) {
    return (
      <section className="mx-auto flex max-w-4xl flex-col gap-4">
        <Link to="/projeler" className="text-[14px] font-semibold">
          ← Projelere dön
        </Link>
        <Kart className="flex flex-col items-start gap-3">
          <p role="alert" className="m-0 text-[15px] font-medium text-hata">
            {sayfaHata}
          </p>
          <Dugme tur="sade" onClick={() => void yukle()}>
            Tekrar dene
          </Dugme>
        </Kart>
      </section>
    );
  }

  if (bulunamadi || !sohbet) {
    return (
      <section className="mx-auto flex max-w-4xl flex-col gap-4">
        <Link to="/projeler" className="text-[14px] font-semibold">
          ← Projelere dön
        </Link>
        <Kart className="flex flex-col gap-3">
          <h1 className="m-0 text-[18px] font-bold text-metin">Sohbet bulunamadı</h1>
          <p className="m-0 text-[15px] text-ikincil">
            Aradığın sohbet silinmiş ya da adresi yanlış olabilir.
          </p>
        </Kart>
      </section>
    );
  }

  const etkinModel = etkinModelBilgisi(sohbet, modelListesi);
  const aktifKota =
    canliKota && canliKota.harness === etkinModel.harness
      ? canliKota.kota
      : baglantiKotasi(beyinDurumu, etkinModel.harness);
  const opencodeHazir = Boolean(
    modelListesi?.opencode?.bagli && modelListesi.opencode.varsayilan.model,
  );
  const bosSohbet = mesajlar.length === 0 && !aktifTur;
  const sonAsistanMesajId = [...mesajlar].reverse().find((m) => m.rol === 'asistan')?.id;
  const altCubukGorunur =
    Boolean(
      modelListesi &&
        (modelListesi.modeller.length > 0 || (modelListesi.opencode?.modeller.length ?? 0) > 0) &&
        etkinModel.modelAdi,
    ) ||
    baglamYuzde !== null ||
    besSaatlikKotaYuzdesi(aktifKota) !== null;

  function yaziAlaninaEkle(metin: string) {
    taslakDegis((onceki) => (onceki.trim() ? `${onceki.trimEnd()}\n\n${metin}` : metin));
    window.requestAnimationFrame(() => {
      const alan = bolumRef.current?.querySelector<HTMLTextAreaElement>('textarea[aria-label="Mesaj"]');
      if (!alan) return;
      alan.focus();
      alan.setSelectionRange(alan.value.length, alan.value.length);
    });
  }

  function calismaAlaniniDegistir() {
    if (ucuncuSutun) setAlanSutunAcik((a) => !a);
    else if (alanPaneli.acik) alanPaneli.kapat();
    else alanPaneli.ac();
  }

  function calismaAlaniniKapat() {
    if (ucuncuSutun) setAlanSutunAcik(false);
    else alanPaneli.kapat();
  }

  const calismaAlani = calismaAlaniAcik ? (
    <CalismaAlaniPaneli
      mesajlar={mesajlar}
      dahaEskiVar={sonrakiOnce !== null}
      onMesajaGit={(mesajId) => {
        mesajaGit(listeRef.current, mesajId);
        // Geçici panelse kapanır; okuma konumu mesajda kalır.
        if (!ucuncuSutun) alanPaneli.kapat();
      }}
      onKapat={calismaAlaniniKapat}
    />
  ) : null;

  return (
    <div
      ref={bolumRef}
      className={`mx-auto flex h-[calc(100dvh-7.5rem)] w-full gap-4 md:h-[calc(100dvh-3.5rem)] ${
        ucuncuSutun && calismaAlaniAcik ? 'max-w-[calc(56rem+21rem)]' : 'max-w-4xl'
      }`}
    >
    <section
      aria-label="Sohbet"
      className="flex h-full min-w-0 flex-1 flex-col overflow-hidden rounded-[18px] border border-cizgi bg-zemin"
    >
      <SohbetUstCubuk
        sohbetAdi={sohbet.ad}
        projeId={sohbet.proje_id}
        projeAdi={proje?.ad ?? null}
        onYenidenAdlandir={sohbetiYenidenAdlandir}
        ozel={sohbet.ozel}
        listeDugmesi={
          duzen
            ? { acik: duzen.listeGorunur, yanYana: duzen.yanYana, onDegistir: duzen.listeyiDegistir }
            : undefined
        }
        aramaDugmesi={{ acik: aramaAcik, onDegistir: () => setAramaAcik((a) => !a) }}
        calismaAlaniDugmesi={{ acik: calismaAlaniAcik, onDegistir: calismaAlaniniDegistir }}
      />

      {aramaAcik ? (
        <SohbetIciArama
          kapsayici={listeRef}
          icerikImzasi={mesajlar}
          dahaEskiVar={sonrakiOnce !== null}
          eskiYukleniyor={eskiYukleniyor}
          onEskiYukle={() => void eskiMesajlariYukle()}
          onKapat={() => setAramaAcik(false)}
        />
      ) : null}

      <div className="relative min-h-0 flex-1">
        <div
          ref={listeRef}
          onScroll={listeKaydirildi}
          {...kayanTarih.olaylar}
          aria-label="Mesaj geçmişi"
          className="flex h-full flex-col gap-4 overflow-y-auto px-3 py-4 md:gap-5 md:px-6 md:py-5"
        >
          {sonrakiOnce !== null ? (
            <div className="flex justify-center">
              <Dugme
                tur="sade"
                disabled={eskiYukleniyor}
                onClick={() => void eskiMesajlariYukle()}
                className="min-h-[44px] px-4 text-[13px]"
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
            <div className="my-auto flex flex-col items-center gap-3 px-4 py-8 text-center">
              <Maskot boyut={112} hal="standart" dekoratif />
              <p className="m-0 text-[16px] font-bold text-metin">Sohbete başlamaya hazırsın</p>
              <p className="m-0 max-w-sm text-[14px] leading-relaxed text-ikincil">
                Sorunu ya da istediğini aşağıya yaz; notlarını ve ansiklopedi sayfalarını birlikte
                düzenleyebiliriz.
              </p>
            </div>
          ) : null}

          {mesajlar.map((mesaj, sira) => (
            <Fragment key={mesaj.id}>
              {sira === 0 || mesajGunu(mesajlar[sira - 1].zaman) !== mesajGunu(mesaj.zaman) ? (
                <TarihAyirici zaman={mesaj.zaman} />
              ) : null}
              <div {...{ [MESAJ_ID_OZNITELIGI]: mesaj.id }}>
                <MesajBalonu
                  mesaj={mesaj}
                  maskotHali={mesaj.id === sonAsistanMesajId ? sonMesajHali : undefined}
                  onDegisiklikDurumu={degisiklikDurumunuGuncelle}
                  onGorselGuncellendi={gorselDurumunuGuncelle}
                  projeId={sohbet.proje_id}
                  onAlintila={yaziAlaninaEkle}
                  onIstekHazirla={yaziAlaninaEkle}
                />
              </div>
            </Fragment>
          ))}

          {kotaUyarisi ? (
            <div
              role="status"
              className="rounded-[14px] border border-[var(--renk-seftali-kart-cizgi)] bg-seftali px-3.5 py-2.5 text-[14px] font-medium text-seftali-metin"
            >
              {kotaUyarisi}
            </div>
          ) : null}

          {aktifTur ? (
            <div className="flex items-start gap-2.5 md:gap-3" aria-live="polite">
              <Maskot boyut={88} bicim="tam" hal={turMaskotHali(aktifTur)} className="-mt-2" />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:max-w-[85%] md:max-w-[760px]">
                {aktifTur.siradaMetni ? (
                  <p
                    role="status"
                    className="m-0 flex items-center gap-1.5 text-[13px] font-medium text-ikincil"
                  >
                    <span className="h-2 w-2 rounded-full bg-seftali-metin" aria-hidden="true" />
                    <span>{aktifTur.siradaMetni}</span>
                  </p>
                ) : null}

                {aktifTur.aracAdimi ? (
                  <p
                    role="status"
                    className="m-0 flex items-center gap-1.5 text-[13px] font-medium text-ikincil"
                  >
                    <span className="h-2 w-2 rounded-full bg-fistik" aria-hidden="true" />
                    <span>{aktifTur.aracAdimi}</span>
                  </p>
                ) : null}

                <div className="min-w-0 overflow-x-auto rounded-[4px_18px_18px_18px] border border-cizgi bg-yuzey px-4 py-3 text-[15px] leading-relaxed text-metin md:px-5 md:py-3.5 md:text-[16px]">
                  {aktifTur.metin ? (
                    <>
                      <YanitMetni gomulu={false} metin={aktifTur.metin} projeId={sohbet.proje_id} />
                      {aktifTurZamani !== null ? (
                        <div className="-mb-1 mt-1 flex justify-end">
                          <MesajSaati zaman={aktifTurZamani} className="text-ikincil" />
                        </div>
                      ) : null}
                    </>
                  ) : (
                    <span className="text-[14px] text-ikincil">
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
              className="rounded-[14px] border border-hata/30 bg-hata-zemin px-3.5 py-2.5 text-[14px] font-medium text-hata"
            >
              {canliHata}
            </div>
          ) : null}

          {gondermeHata ? (
            <div
              role="alert"
              className="rounded-[14px] border border-hata/30 bg-hata-zemin px-3.5 py-2.5 text-[14px] font-medium text-hata"
            >
              {gondermeHata}
            </div>
          ) : null}
        </div>

        <KayanTarihKutusu etiket={kayanTarih.etiket} gorunur={kayanTarih.gorunur} />

        {yeniMesajVar ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
            <button
              type="button"
              onClick={enAltaKaydir}
              className="pointer-events-auto inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-full border border-cizgi bg-yuzey px-4 py-1.5 text-[13px] font-bold text-baglanti shadow-md transition-colors hover:bg-toz-pembe"
            >
              <span>Yeni mesaj</span>
              <span aria-hidden="true">↓</span>
            </button>
          </div>
        ) : null}
      </div>

      {kotaDoldu ? (
        <KotaDolduBandi
          harness={kotaDoldu.harness}
          yenilenme={kotaDoldu.yenilenme}
          opencodeHazir={opencodeHazir}
          islemSuruyor={kotaDolduAciliyor}
          hata={kotaDolduHata}
          onOpencodeSohbetAc={() => void opencodeIleYeniSohbetAc()}
          onKapat={() => {
            setKotaDoldu(null);
            setKotaDolduHata(null);
          }}
        />
      ) : null}

      <YazmaAlani
        odakSayaci={taslakOdagi}
        deger={taslak}
        onDegis={taslakDegis}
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
        kutuphaneAciklamasi={sohbet.proje_id === null}
        sagAltAraclar={
          altCubukGorunur ? (
            <>
              <BaglamGostergesi yuzde={baglamYuzde} />
              <ModelSecici
                modelListesi={modelListesi}
                seciliHarness={etkinModel.harness}
                seciliModelId={etkinModel.modelId}
                seciliModelAdi={etkinModel.modelAdi}
                seciliEffort={etkinModel.effort}
                kaydediliyor={modelKaydediliyor}
                onModelSec={modelSecildi}
                onEffortSec={effortSecildi}
              />
              <KotaHalkasi kota={aktifKota} harness={etkinModel.harness} />
            </>
          ) : null
        }
        altCubuk={
          modelHata ? (
            <p role="alert" className="m-0 pt-1.5 text-[12px] font-medium text-hata">
              {modelHata}
            </p>
          ) : null
        }
      />

      <ModelDegisimDiyalogu
        acik={bekleyenModelDegisimi !== null}
        tur={bekleyenModelDegisimi?.tur ?? 'model'}
        hedefHarness={bekleyenModelDegisimi?.harness ?? 'codex'}
        islemSuruyor={modelKaydediliyor}
        hata={diyalogHata}
        onYeniSohbetAc={() => void seciliModelleYeniSohbetAc()}
        onYineDeDegistir={() => void modelDegisiminiOnayla()}
        onVazgec={() => {
          setBekleyenModelDegisimi(null);
          setDiyalogHata(null);
        }}
      />
    </section>

    {calismaAlani && ucuncuSutun ? (
      <aside
        aria-label="Çalışma alanı"
        className="flex h-full w-[320px] shrink-0 flex-col overflow-hidden rounded-[18px] border border-cizgi bg-yuzey"
      >
        {calismaAlani}
      </aside>
    ) : null}
    {calismaAlani && !ucuncuSutun ? (
      <>
        <div
          aria-hidden="true"
          onClick={calismaAlaniniKapat}
          className="fixed inset-0 z-[39] bg-black/40"
        />
        <aside
          ref={alanPaneliRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label="Çalışma alanı"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              calismaAlaniniKapat();
            }
          }}
          className="fixed inset-y-0 right-0 z-40 flex w-full flex-col overflow-hidden border-l border-cizgi bg-yuzey pt-[env(safe-area-inset-top)] shadow-xl sm:w-[min(380px,90vw)]"
        >
          {calismaAlani}
        </aside>
      </>
    ) : null}
    </div>
  );
}

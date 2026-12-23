import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { ApiHatasi } from '../api';
import { sohbetOlustur } from '../api/projeler';
import { mesajGonder } from '../api/sohbet';
import { BAGLANTI_GEREKLI, useCevrimdisi } from '../cevrimdisi/useCevrimdisi';
import {
  ankiBaglantisi,
  dersHaftalariniGetir,
  gunKayitlariniGetir,
  inatcilariGetir,
  istatistikGetir,
  kartiKaydet,
  kartSil,
  kartGuncelle,
  kartOlustur,
  kartOzetiniGetir,
  kartGosteriminiBildir,
  kartSirasiniGetir,
  kartTekrarla,
  kayitlilariGetir,
  sonDegerlendirmeyiGetir,
  tekKartiGetir,
  tekrariGeriAl,
  yeniIstekId,
} from './tekrar/api';
import { CalismaKarti } from './tekrar/CalismaKarti';
import { DerslerPaneli, type DersSatiri } from './tekrar/DerslerPaneli';
import {
  GunDiyalogu,
  KartDuzenlemeDiyalogu,
  KartEklemeDiyalogu,
  KartIncelemeDiyalogu,
  KartSilmeDiyalogu,
  KisayollarDiyalogu,
  SonKartDiyalogu,
} from './tekrar/Diyaloglar';
import { Istatistikler } from './tekrar/Istatistikler';
import { Kaydedilenler } from './tekrar/Kaydedilenler';
import { OturumBasligi } from './tekrar/OturumBasligi';
import { OturumSonu, type OturumSonucu } from './tekrar/OturumSonu';
import { SonYediGun } from './tekrar/SonYediGun';
import { buyukHarfle, gunAdi } from './tekrar/tarihler';
import { TekrarIkonu } from './tekrar/tekrarIkonlari';
import { TekrarUstBar } from './tekrar/TekrarUstBar';
import { bilinenKartlar } from './tekrar/bilinenKartlar';
import { yaklasanSinavMetni } from './tekrar/tekrarYardimcilari';
import type {
  Derece,
  Flashcard,
  GunYaniti,
  HaftaOgesi,
  InatciKart,
  Istatistik,
  KartOzeti,
  KayitliKart,
  SonDegerlendirme,
  YaklasanSinav,
  ZorKart,
} from './tekrar/tipler';
import './tekrar/tekrarTema.css';
import './tekrar/tekrar.css';
import './tekrar/grafik.css';
import './tekrar/tekrarSayfa.css';

type Sekme = 'calis' | 'istatistik' | 'kaydedilenler';
const SEKMELER: Sekme[] = ['calis', 'istatistik', 'kaydedilenler'];

interface Alistirma {
  kartlar: Flashcard[];
  sonuclar: OturumSonucu[];
}

type CalismaSecimi = 'karisik' | 'konuya' | 'sureye';

interface DuzenlemeDurumu {
  kart: Flashcard;
  soru: string;
  cevap: string;
  guncel: Flashcard | null;
  hata: string | null;
  mesgul: boolean;
}

interface EklemeDurumu {
  projeId: string;
  soru: string;
  cevap: string;
  konuId: string;
  kaynak: string;
  hata: string | null;
  mesgul: boolean;
}

interface SilmeDurumu {
  kart: Flashcard;
  hata: string | null;
  mesgul: boolean;
}

type Diyalog =
  | { tur: 'kisayollar' }
  | { tur: 'son' }
  | { tur: 'gun'; gun: string; yanit: GunYaniti | null; hata: string | null }
  | { tur: 'incele'; kart: Flashcard; ders: string };

const anahtar = (k: { proje_id: string; kart_id: string }) => `${k.proje_id}/${k.kart_id}`;

function hataMesaji(err: unknown, varsayilan: string): string {
  return err instanceof ApiHatasi ? err.mesaj : varsayilan;
}

function yazmaAlaniMi(hedef: EventTarget | null): boolean {
  if (!(hedef instanceof HTMLElement)) return false;
  return (
    hedef.isContentEditable || hedef.tagName === 'INPUT' || hedef.tagName === 'TEXTAREA' || hedef.tagName === 'SELECT'
  );
}

function kisalt(metin: string, uzunluk = 48): string {
  const tek = metin.replace(/\s+/g, ' ').trim();
  return tek.length > uzunluk ? `${tek.slice(0, uzunluk - 1)}…` : tek;
}

export default function TekrarSayfasi() {
  const [arama, setArama] = useSearchParams();
  const navigate = useNavigate();
  const projeId = arama.get('proje') || null;
  const konuParam = arama.get('konu') || null;
  const haftaSayisi = Number(arama.get('hafta'));
  const haftaParam = arama.get('hafta') && Number.isInteger(haftaSayisi) && haftaSayisi > 0 ? haftaSayisi : null;
  const sureSayisi = Number(arama.get('sure'));
  const sureParam =
    arama.get('sure') && Number.isInteger(sureSayisi) && sureSayisi >= 5 && sureSayisi <= 120
      ? sureSayisi
      : null;
  const [konuAlaniAcik, setKonuAlaniAcik] = useState(false);
  const calismaSecimi: CalismaSecimi = sureParam
    ? 'sureye'
    : konuParam || haftaParam || konuAlaniAcik
      ? 'konuya'
      : 'karisik';
  const sekmeParam = arama.get('sekme') as Sekme | null;
  const sekme: Sekme = sekmeParam && SEKMELER.includes(sekmeParam) ? sekmeParam : 'calis';
  const cevrimdisi = useCevrimdisi();

  const [ozet, setOzet] = useState<KartOzeti | null>(null);
  const [kuyruk, setKuyruk] = useState<Flashcard[]>([]);
  const [kalanVade, setKalanVade] = useState(0);
  const [kalanYeni, setKalanYeni] = useState(0);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState<string | null>(null);
  const [islemHatasi, setIslemHatasi] = useState<string | null>(null);
  const [cevapAcik, setCevapAcik] = useState(false);
  const [mesgul, setMesgul] = useState(false);
  const [tamamlanan, setTamamlanan] = useState(0);
  const [sonuclar, setSonuclar] = useState<OturumSonucu[]>([]);
  const [son, setSon] = useState<SonDegerlendirme | null>(null);
  const [odak, setOdak] = useState(false);
  const [alistirma, setAlistirma] = useState<Alistirma | null>(null);
  const [alistirmaCevap, setAlistirmaCevap] = useState(false);
  const [diyalog, setDiyalog] = useState<Diyalog | null>(null);
  const [kayitMesgul, setKayitMesgul] = useState<Set<string>>(() => new Set());
  const [kayitlilar, setKayitlilar] = useState<KayitliKart[] | null>(null);
  const [kayitliYukleniyor, setKayitliYukleniyor] = useState(false);
  const [kayitliHata, setKayitliHata] = useState<string | null>(null);
  const [istatistik, setIstatistik] = useState<Istatistik | null>(null);
  const [istatYukleniyor, setIstatYukleniyor] = useState(false);
  const [istatHata, setIstatHata] = useState<string | null>(null);
  const [istatKapsam, setIstatKapsam] = useState<{ projeId: string | null; konuId: string | null }>({
    projeId,
    konuId: null,
  });
  const [duyuru, setDuyuru] = useState('');
  const [yaklasanSinav, setYaklasanSinav] = useState<YaklasanSinav | null>(null);
  const [haftaSecenekleri, setHaftaSecenekleri] = useState<HaftaOgesi[]>([]);
  const [inatciKartlar, setInatciKartlar] = useState<InatciKart[]>([]);
  const [inatciYukleniyor, setInatciYukleniyor] = useState(false);
  const [inatciHata, setInatciHata] = useState<string | null>(null);
  const [sonIslem, setSonIslem] = useState<
    { tur: 'gercek' | 'alistirma'; kart: Flashcard; derece: Derece } | null
  >(null);
  const [duzenleme, setDuzenleme] = useState<DuzenlemeDurumu | null>(null);
  const [ekleme, setEkleme] = useState<EklemeDurumu | null>(null);
  const [silme, setSilme] = useState<SilmeDurumu | null>(null);

  const gosterimBasi = useRef(Date.now());
  const istekNo = useRef(0);
  const bekleyenIstek = useRef<{ anahtar: string; id: string } | null>(null);
  const calismaAlani = useRef<HTMLDivElement>(null);
  const bildirilenGosterimler = useRef<Set<string>>(new Set());

  const sekmeyeGec = useCallback(
    (s: Sekme) => {
      const yeni = new URLSearchParams(arama);
      if (s === 'calis') yeni.delete('sekme');
      else yeni.set('sekme', s);
      setArama(yeni);
    },
    [arama, setArama],
  );

  const derseGec = useCallback(
    (id: string | null) => {
      const yeni = new URLSearchParams(arama);
      if (id) yeni.set('proje', id);
      else yeni.delete('proje');
      yeni.delete('sekme');
      yeni.delete('konu');
      yeni.delete('hafta');
      setArama(yeni);
    },
    [arama, setArama],
  );

  const calismaSecimineGec = useCallback(
    (secim: CalismaSecimi) => {
      const yeni = new URLSearchParams(arama);
      if (secim === 'karisik') {
        yeni.delete('konu');
        yeni.delete('hafta');
        yeni.delete('sure');
        setKonuAlaniAcik(false);
      } else if (secim === 'konuya') {
        yeni.delete('sure');
        setKonuAlaniAcik(true);
      } else {
        yeni.delete('konu');
        yeni.delete('hafta');
        setKonuAlaniAcik(false);
        if (!sureParam) yeni.set('sure', '20');
      }
      setArama(yeni);
    },
    [arama, setArama, sureParam],
  );

  const sureyeGec = useCallback(
    (dk: number) => {
      const yeni = new URLSearchParams(arama);
      yeni.delete('konu');
      yeni.delete('hafta');
      yeni.set('sure', String(dk));
      setKonuAlaniAcik(false);
      setArama(yeni);
    },
    [arama, setArama],
  );

  const konuyaGec = useCallback(
    (id: string | null) => {
      const yeni = new URLSearchParams(arama);
      if (id) yeni.set('konu', id);
      else yeni.delete('konu');
      yeni.delete('sure');
      setKonuAlaniAcik(true);
      setArama(yeni);
    },
    [arama, setArama],
  );

  const haftayaGec = useCallback(
    (hafta: number | null) => {
      const yeni = new URLSearchParams(arama);
      if (hafta) yeni.set('hafta', String(hafta));
      else yeni.delete('hafta');
      yeni.delete('sure');
      setKonuAlaniAcik(true);
      setArama(yeni);
    },
    [arama, setArama],
  );

  const ozetiYenile = useCallback(() => {
    void kartOzetiniGetir()
      .then(setOzet)
      .catch(() => {
        // Özet alınamazsa kart akışı yine çalışır.
      });
  }, []);

  const sonuYenile = useCallback(() => {
    void sonDegerlendirmeyiGetir(projeId)
      .then((y) => setSon(y.son))
      .catch(() => {
        // "Son kart" satırı yalnızca bilgi; alınamazsa gizli kalır.
      });
  }, [projeId]);

  const bilinirBugunFiltrele = useCallback((kartlar: Flashcard[]) => {
    const bilinen = bilinenKartlar.oku();
    return bilinen.size ? kartlar.filter((k) => !bilinen.has(anahtar(k))) : kartlar;
  }, []);

  const siraYukle = useCallback(async () => {
    const no = ++istekNo.current;
    setYukleniyor(true);
    setHata(null);
    try {
      const yanit = await kartSirasiniGetir(projeId, {
        konuId: konuParam,
        hafta: haftaParam,
        sureDk: sureParam,
        limit: sureParam ? 100 : undefined,
      });
      if (no !== istekNo.current) return;
      bildirilenGosterimler.current = new Set();
      const kartlar = bilinirBugunFiltrele(yanit.kartlar ?? []);
      setKuyruk(kartlar);
      // Süre seçildiyse oturum süreye sığan kartlarla biter; arkası kendiliğinden gelmez.
      setKalanVade(sureParam ? 0 : (yanit.kalan_vade ?? 0));
      setKalanYeni(sureParam ? 0 : (yanit.kalan_yeni ?? 0));
      setYaklasanSinav(yanit.yaklasan_sinav ?? null);
      setCevapAcik(false);
      gosterimBasi.current = Date.now();
    } catch (err) {
      if (no !== istekNo.current) return;
      setHata(hataMesaji(err, 'Kartlar yüklenemedi.'));
    } finally {
      if (no === istekNo.current) setYukleniyor(false);
    }
  }, [projeId, konuParam, haftaParam, sureParam, bilinirBugunFiltrele]);

  useEffect(() => {
    ozetiYenile();
    void kayitlilariGetir()
      .then((y) => setKayitlilar(y.kartlar))
      .catch(() => setKayitlilar(null));
  }, [ozetiYenile]);

  // Ders ya da çalışma seçimi değişimi: oturum sayaçları ve alıştırma sıfırlanır; hiçbir değerlendirme yapılmaz.
  useEffect(() => {
    setIslemHatasi(null);
    setTamamlanan(0);
    setSonuclar([]);
    setAlistirma(null);
    setOdak(false);
    setSonIslem(null);
    setDuzenleme(null);
    setEkleme(null);
    setSilme(null);
    bekleyenIstek.current = null;
    setIstatKapsam({ projeId, konuId: null });
    void siraYukle();
    sonuYenile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siraYukle, sonuYenile]);

  // Hafta seçenekleri dersin haftalarından gelir; alınamazsa adres parametresi tek seçenek kalır.
  useEffect(() => {
    if (!projeId) {
      setHaftaSecenekleri([]);
      return;
    }
    if (calismaSecimi !== 'konuya') return;
    let iptal = false;
    void dersHaftalariniGetir(projeId)
      .then((y) => {
        if (!iptal) setHaftaSecenekleri(Array.isArray(y.haftalar) ? y.haftalar : []);
      })
      .catch(() => {
        if (!iptal) setHaftaSecenekleri([]);
      });
    return () => {
      iptal = true;
    };
  }, [projeId, calismaSecimi]);

  const planliKart = kuyruk[0] ?? null;
  const alistirmaKarti = alistirma ? (alistirma.kartlar[alistirma.sonuclar.length] ?? null) : null;
  const kart = alistirma ? alistirmaKarti : planliKart;
  const acik = alistirma ? alistirmaCevap : cevapAcik;

  const dersAdlari = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of ozet?.dersler ?? []) m.set(d.proje_id, d.baslik);
    return m;
  }, [ozet]);
  const dersAdi = (pid: string) => dersAdlari.get(pid) ?? 'Ders';

  const kapsamDersi = projeId ? (ozet?.dersler.find((d) => d.proje_id === projeId) ?? null) : null;
  const hicKartYok = ozet
    ? projeId
      ? (kapsamDersi?.toplam ?? 0) === 0
      : ozet.dersler.reduce((t, d) => t + d.toplam, 0) === 0
    : false;
  const sonrakiVade = projeId ? (kapsamDersi?.sonraki_vade ?? null) : (ozet?.sonraki_vade ?? null);
  const sinirdaBekleyenYeni =
    ozet && ozet.kalan_gunluk_yeni === 0
      ? projeId
        ? (kapsamDersi?.yeni_ham ?? 0)
        : ozet.dersler.reduce((t, d) => t + d.yeni_ham, 0)
      : 0;

  // Kart değişince yeni soruyu duyur ve odak kart alanındaysa başlığa taşı.
  const kartAnahtari = kart ? `${anahtar(kart)}/${alistirma ? 'a' : 'p'}` : null;
  useEffect(() => {
    if (!kart) return;
    setDuyuru(`Sıradaki soru · ${dersAdi(kart.proje_id)}`);
    const alan = calismaAlani.current;
    const etkin = document.activeElement;
    if (alan && (etkin === document.body || (etkin instanceof Node && alan.contains(etkin)))) {
      alan.querySelector<HTMLElement>('[data-kart-baslik]')?.focus({ preventScroll: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kartAnahtari]);

  // Ekranda beliren planlı kart gösterim olarak bildirilir; yerel alıştırmalar bildirilmez.
  useEffect(() => {
    if (alistirma || !planliKart) return;
    const k = anahtar(planliKart);
    if (bildirilenGosterimler.current.has(k)) return;
    bildirilenGosterimler.current.add(k);
    void kartGosteriminiBildir([{ proje_id: planliKart.proje_id, kart_id: planliKart.kart_id }]).catch(() => {
      // Gösterim bildirilemezse çalışma yine sürer.
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kartAnahtari]);

  // Çalış sekmesine dönüşte eski sıra kullanılmaz; sıra yeniden istenir.
  const oncekiSekme = useRef(sekme);
  useEffect(() => {
    const onceki = oncekiSekme.current;
    oncekiSekme.current = sekme;
    if (sekme === 'calis' && onceki !== 'calis' && !alistirma) {
      setIslemHatasi(null);
      setTamamlanan(0);
      setSonuclar([]);
      setSonIslem(null);
      bekleyenIstek.current = null;
      void siraYukle();
      sonuYenile();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sekme]);

  const cevabiGoster = useCallback(() => {
    if (alistirma) setAlistirmaCevap(true);
    else setCevapAcik(true);
  }, [alistirma]);

  const kartiKuyruktanCikar = useCallback(
    async (k: Flashcard) => {
      const kalan = kuyruk.filter((x) => anahtar(x) !== anahtar(k));
      setCevapAcik(false);
      gosterimBasi.current = Date.now();
      setKuyruk(kalan);
      if (kalan.length === 0 && !sureParam) await siraYukle();
    },
    [kuyruk, siraYukle, sureParam],
  );

  const dereceVer = useCallback(
    async (derece: Derece) => {
      if (alistirma) {
        if (!alistirmaKarti || !alistirmaCevap) return;
        setAlistirma({ ...alistirma, sonuclar: [...alistirma.sonuclar, { kart: alistirmaKarti, derece }] });
        setAlistirmaCevap(false);
        return;
      }
      const k = planliKart;
      if (!k || !cevapAcik) return;
      if (k.alistirma) {
        if (derece >= 3) bilinenKartlar.ekle(anahtar(k));
        setTamamlanan((n) => n + 1);
        setSonuclar((s) => [...s, { kart: k, derece }]);
        setSonIslem({ tur: 'alistirma', kart: k, derece });
        await kartiKuyruktanCikar(k);
        return;
      }
      if (mesgul || cevrimdisi) return;
      const kAnahtar = anahtar(k);
      if (!bekleyenIstek.current || bekleyenIstek.current.anahtar !== kAnahtar) {
        bekleyenIstek.current = { anahtar: kAnahtar, id: yeniIstekId() };
      }
      setMesgul(true);
      setIslemHatasi(null);
      try {
        await kartTekrarla(k.proje_id, k.kart_id, derece, {
          sureMs: Date.now() - gosterimBasi.current,
          istekId: bekleyenIstek.current.id,
          beklenenSonTekrar: k.son_tekrar,
        });
        bekleyenIstek.current = null;
        if (derece >= 3) bilinenKartlar.ekle(anahtar(k));
        setTamamlanan((n) => n + 1);
        setSonuclar((s) => [...s, { kart: k, derece }]);
        setSonIslem({ tur: 'gercek', kart: k, derece });
        sonuYenile();
        ozetiYenile();
        await kartiKuyruktanCikar(k);
      } catch (err) {
        if (err instanceof ApiHatasi && err.kod === 'kart_bulunamadi') {
          bekleyenIstek.current = null;
          setIslemHatasi('Bu kart artık derste bulunmuyor; sıradakine geçildi.');
          await kartiKuyruktanCikar(k);
        } else if (err instanceof ApiHatasi && (err.kod === 'kart_degisti' || err.kod === 'istek_cakismasi')) {
          bekleyenIstek.current = null;
          setIslemHatasi(
            err.kod === 'kart_degisti'
              ? 'Bu kart başka bir yerde değerlendirildi; sıra yenilendi.'
              : 'Bu kart için önceki seçimin zaten kaydedilmişti.',
          );
          sonuYenile();
          ozetiYenile();
          await siraYukle();
        } else {
          // Bağlantı ya da sunucu hatası: kart yerinde kalır, aynı istekle yeniden denenebilir.
          setIslemHatasi(hataMesaji(err, 'Derece kaydedilemedi. Lütfen tekrar dene.'));
        }
      } finally {
        setMesgul(false);
      }
    },
    [
      alistirma,
      alistirmaKarti,
      alistirmaCevap,
      planliKart,
      cevapAcik,
      mesgul,
      cevrimdisi,
      sonuYenile,
      ozetiYenile,
      kartiKuyruktanCikar,
      siraYukle,
    ],
  );

  const geriAl = useCallback(async () => {
    if (alistirma) {
      if (!alistirma.sonuclar.length) return;
      setAlistirma({ ...alistirma, sonuclar: alistirma.sonuclar.slice(0, -1) });
      setAlistirmaCevap(true);
      return;
    }
    if (sonIslem?.tur === 'alistirma') {
      const geri = sonIslem.kart;
      bilinenKartlar.cikar(anahtar(geri));
      setSonIslem(null);
      setTamamlanan((n) => Math.max(0, n - 1));
      setSonuclar((s) => {
        const i = s.map((x) => anahtar(x.kart)).lastIndexOf(anahtar(geri));
        return i < 0 ? s : [...s.slice(0, i), ...s.slice(i + 1)];
      });
      setKuyruk((onceki) => [geri, ...onceki.filter((x) => anahtar(x) !== anahtar(geri))]);
      setCevapAcik(true);
      gosterimBasi.current = Date.now();
      setDuyuru(`Geri alındı · ${dersAdi(geri.proje_id)}`);
      return;
    }
    if (!son || !son.geri_alinabilir || mesgul || cevrimdisi) return;
    setMesgul(true);
    setIslemHatasi(null);
    try {
      const yanit = await tekrariGeriAl(son.kayit_id);
      bilinenKartlar.cikar(`${yanit.proje_id}/${yanit.kart_id}`);
      setSonIslem(null);
      setTamamlanan((n) => Math.max(0, n - 1));
      setSonuclar((s) => {
        const i = s.map((x) => anahtar(x.kart)).lastIndexOf(`${yanit.proje_id}/${yanit.kart_id}`);
        return i < 0 ? s : [...s.slice(0, i), ...s.slice(i + 1)];
      });
      if (yanit.kart) {
        const geri = yanit.kart;
        setKuyruk((onceki) => [geri, ...onceki.filter((k) => anahtar(k) !== anahtar(geri))]);
        setCevapAcik(true);
        gosterimBasi.current = Date.now();
        setDuyuru(`Geri alındı · ${dersAdi(geri.proje_id)}`);
      } else {
        setIslemHatasi('Değerlendirme geri alındı. Kart artık derste olmadığı için gösterilemiyor.');
      }
      bekleyenIstek.current = null;
      sonuYenile();
      ozetiYenile();
    } catch (err) {
      setIslemHatasi(
        err instanceof ApiHatasi && (err.kod === 'geri_alinamaz' || err.kod === 'geri_alinacak_tekrar_yok')
          ? 'Bu değerlendirme artık geri alınamıyor.'
          : hataMesaji(err, 'Geri alınamadı.'),
      );
      sonuYenile();
    } finally {
      setMesgul(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alistirma, son, sonIslem, mesgul, cevrimdisi, sonuYenile, ozetiYenile]);

  const kaydetDegistir = useCallback(
    async (k: Flashcard) => {
      const a = anahtar(k);
      if (kayitMesgul.has(a) || cevrimdisi) return;
      const yeniDurum = !k.kayitli;
      setKayitMesgul((s) => new Set(s).add(a));
      try {
        await kartiKaydet(k.proje_id, k.kart_id, yeniDurum);
        const guncelle = (x: Flashcard) => (anahtar(x) === a ? { ...x, kayitli: yeniDurum } : x);
        setKuyruk((q) => q.map(guncelle));
        setAlistirma((al) => (al ? { ...al, kartlar: al.kartlar.map(guncelle) } : al));
        setDiyalog((d) => (d && d.tur === 'incele' && anahtar(d.kart) === a ? { ...d, kart: guncelle(d.kart) } : d));
        const y = await kayitlilariGetir();
        setKayitlilar(y.kartlar);
      } catch (err) {
        setIslemHatasi(hataMesaji(err, 'Kayıt değiştirilemedi.'));
      } finally {
        setKayitMesgul((s) => {
          const n = new Set(s);
          n.delete(a);
          return n;
        });
      }
    },
    [kayitMesgul, cevrimdisi],
  );

  const kartiYereldeGuncelle = useCallback((guncel: Flashcard) => {
    const a = anahtar(guncel);
    // Metin değişince eski soru çeşidi ekranda kalmasın.
    const yeni = { ...guncel, gosterilen_soru: guncel.soru, cesit: 0 };
    const degistir = (x: Flashcard) => (anahtar(x) === a ? { ...x, ...yeni } : x);
    setKuyruk((q) => q.map(degistir));
    setAlistirma((al) =>
      al
        ? {
            kartlar: al.kartlar.map(degistir),
            sonuclar: al.sonuclar.map((s) => (anahtar(s.kart) === a ? { ...s, kart: degistir(s.kart) } : s)),
          }
        : al,
    );
    setSonuclar((s) => s.map((x) => (anahtar(x.kart) === a ? { ...x, kart: degistir(x.kart) } : x)));
    setInatciKartlar((liste) => liste.map((k) => (anahtar(k) === a ? { ...k, ...guncel } : k)));
    setDiyalog((d) => (d && d.tur === 'incele' && anahtar(d.kart) === a ? { ...d, kart: degistir(d.kart) } : d));
  }, []);

  const duzenlemeyiAc = useCallback((k: Flashcard) => {
    setDuzenleme({ kart: k, soru: k.soru, cevap: k.cevap, guncel: null, hata: null, mesgul: false });
  }, []);

  const duzenlemeyiKaydet = useCallback(async () => {
    if (!duzenleme || duzenleme.mesgul) return;
    if (cevrimdisi) {
      setDuzenleme((d) => (d ? { ...d, hata: BAGLANTI_GEREKLI } : d));
      return;
    }
    if (!duzenleme.soru.trim() || !duzenleme.cevap.trim()) return;
    const beklenenKart = duzenleme.kart;
    const soru = duzenleme.soru;
    const cevap = duzenleme.cevap;
    setDuzenleme((d) => (d ? { ...d, mesgul: true, hata: null } : d));
    try {
      const guncel = await kartGuncelle(beklenenKart.proje_id, beklenenKart.kart_id, {
        soru,
        cevap,
        beklenen_soru: beklenenKart.soru,
        beklenen_cevap: beklenenKart.cevap,
      });
      kartiYereldeGuncelle(guncel);
      setDuzenleme(null);
      setDuyuru('Kart düzeltildi.');
      ozetiYenile();
    } catch (err) {
      if (err instanceof ApiHatasi && err.kod === 'kart_degisti') {
        try {
          const guncel = await tekKartiGetir(beklenenKart.proje_id, beklenenKart.kart_id);
          kartiYereldeGuncelle(guncel);
          setDuzenleme((d) =>
            d
              ? {
                  ...d,
                  mesgul: false,
                  // Kaydet artık güncel hâlin üzerine yazar; kullanıcının yazdıkları kaybolmaz.
                  kart: guncel,
                  guncel,
                  hata: 'Bu kart başka bir yerde değişmiş. Güncel hâli aşağıda görünüyor.',
                }
              : d,
          );
        } catch {
          setDuzenleme((d) =>
            d ? { ...d, mesgul: false, hata: 'Kart başka bir yerde değişmiş; güncel hâli alınamadı.' } : d,
          );
        }
      } else if (err instanceof ApiHatasi && err.kod === 'kart_bulunamadi') {
        setDuzenleme((d) => (d ? { ...d, mesgul: false, hata: 'Bu kart artık derste bulunmuyor.' } : d));
      } else {
        setDuzenleme((d) =>
          d ? { ...d, mesgul: false, hata: hataMesaji(err, 'Kart kaydedilemedi. Lütfen tekrar dene.') } : d,
        );
      }
    }
  }, [cevrimdisi, duzenleme, kartiYereldeGuncelle, ozetiYenile]);

  const eklemeyiAc = useCallback(
    (projeIpu: string | null, konuIpu?: string | null) => {
      const varsayilan =
        projeIpu ?? projeId ?? ozet?.dersler[0]?.proje_id ?? '';
      setEkleme({
        projeId: varsayilan,
        soru: '',
        cevap: '',
        konuId: konuIpu ?? '',
        kaynak: '',
        hata: null,
        mesgul: false,
      });
    },
    [ozet, projeId],
  );

  const eklemeyiKaydet = useCallback(async () => {
    if (!ekleme || ekleme.mesgul) return;
    if (cevrimdisi) {
      setEkleme((d) => (d ? { ...d, hata: BAGLANTI_GEREKLI } : d));
      return;
    }
    if (!ekleme.projeId) {
      setEkleme((d) => (d ? { ...d, hata: 'Önce ders seç.' } : d));
      return;
    }
    if (!ekleme.soru.trim() || !ekleme.cevap.trim()) return;
    const govde: { soru: string; cevap: string; konu_id?: string; kaynak?: string } = {
      soru: ekleme.soru.trim(),
      cevap: ekleme.cevap.trim(),
    };
    if (ekleme.konuId.trim()) govde.konu_id = ekleme.konuId.trim();
    if (ekleme.kaynak.trim()) govde.kaynak = ekleme.kaynak.trim();
    const proje = ekleme.projeId;
    setEkleme((d) => (d ? { ...d, mesgul: true, hata: null } : d));
    try {
      await kartOlustur(proje, govde);
      setEkleme(null);
      setDuyuru('Kart eklendi.');
      ozetiYenile();
      if (!alistirma && kuyruk.length === 0) void siraYukle();
    } catch (err) {
      setEkleme((d) =>
        d ? { ...d, mesgul: false, hata: hataMesaji(err, 'Kart eklenemedi. Lütfen tekrar dene.') } : d,
      );
    }
  }, [alistirma, cevrimdisi, ekleme, kuyruk.length, ozetiYenile, siraYukle]);

  const silmeyiOnayla = useCallback(async () => {
    if (!silme || silme.mesgul) return;
    if (cevrimdisi) {
      setSilme((d) => (d ? { ...d, hata: BAGLANTI_GEREKLI } : d));
      return;
    }
    const hedef = silme.kart;
    const a = anahtar(hedef);
    setSilme((d) => (d ? { ...d, mesgul: true, hata: null } : d));
    try {
      await kartSil(hedef.proje_id, hedef.kart_id);
      setSilme(null);
      setDiyalog((d) => (d && d.tur === 'incele' && anahtar(d.kart) === a ? null : d));
      setInatciKartlar((liste) => liste.filter((k) => anahtar(k) !== a));
      setSonuclar((s) => s.filter((x) => anahtar(x.kart) !== a));
      bilinenKartlar.cikar(a);
      bildirilenGosterimler.current.delete(a);
      if (alistirma && alistirma.kartlar.some((k) => anahtar(k) === a)) {
        setAlistirma((al) =>
          al
            ? {
                kartlar: al.kartlar.filter((k) => anahtar(k) !== a),
                sonuclar: al.sonuclar.filter((x) => anahtar(x.kart) !== a),
              }
            : al,
        );
        setAlistirmaCevap(false);
      } else if (!alistirma) {
        await kartiKuyruktanCikar(hedef);
      }
      setDuyuru('Kart silindi.');
      ozetiYenile();
      sonuYenile();
      void kayitlilariGetir()
        .then((y) => setKayitlilar(y.kartlar))
        .catch(() => undefined);
    } catch (err) {
      setSilme((d) =>
        d ? { ...d, mesgul: false, hata: hataMesaji(err, 'Kart silinemedi. Lütfen tekrar dene.') } : d,
      );
    }
  }, [alistirma, cevrimdisi, kartiKuyruktanCikar, ozetiYenile, silme, sonuYenile]);

  const alistirmayaBasla = useCallback(
    (kartlar: Flashcard[]) => {
      if (!kartlar.length) return;
      setDiyalog(null);
      setAlistirma({ kartlar, sonuclar: [] });
      setAlistirmaCevap(false);
      if (sekme !== 'calis') sekmeyeGec('calis');
      window.scrollTo(0, 0);
    },
    [sekme, sekmeyeGec],
  );

  const alistirmadanCik = useCallback(() => {
    setAlistirma(null);
    setAlistirmaCevap(false);
    gosterimBasi.current = Date.now();
  }, []);

  const zorKartlariCalis = useCallback(
    async (liste: ZorKart[]) => {
      try {
        const kartlar = await Promise.all(liste.map((z) => tekKartiGetir(z.proje_id, z.kart_id)));
        alistirmayaBasla(kartlar);
      } catch (err) {
        setIstatHata(hataMesaji(err, 'Kartlar açılamadı.'));
      }
    },
    [alistirmayaBasla],
  );

  const zorKartiIncele = useCallback(async (z: ZorKart) => {
    try {
      const k = await tekKartiGetir(z.proje_id, z.kart_id);
      setDiyalog({ tur: 'incele', kart: k, ders: z.ders });
    } catch (err) {
      setIstatHata(hataMesaji(err, 'Kart açılamadı.'));
    }
  }, []);

  const sohbetteAnlatKart = useCallback(
    async (k: Flashcard) => {
      const sohbet = await sohbetOlustur(k.proje_id, { ad: `Tekrar: ${kisalt(k.soru, 120)}`, harness: 'codex' });
      const satirlar = [
        'Bu tekrar kartındaki bilgiyi farklı günlerde birkaç kez hatırlayamadım.',
        'Ders kaynaklarına ve ansiklopediye dayanarak konuyu bana farklı bir yoldan, kısa ve anlaşılır biçimde açıklar mısın? Kaynakta olmayan bilgi ekleme; kaynak yoksa bunu söyle.',
        'Sonra aynı bilgiyi başka bir biçimde soran bir soru öner. Kartı ya da başka bir dosyayı değiştirme.',
        '',
        `Soru: ${k.soru}`,
        `Cevap: ${k.cevap}`,
      ];
      if (k.konu) satirlar.push(`Konu: [[${k.konu.id}]]`);
      if (k.kaynak) satirlar.push(`Kaynak: ${k.kaynak}`);
      await mesajGonder(sohbet.id, satirlar.join('\n'));
      navigate(`/sohbet/${sohbet.id}`);
    },
    [navigate],
  );

  const sohbetteAnlat = useCallback(
    async (z: ZorKart) => {
      try {
        const k = await tekKartiGetir(z.proje_id, z.kart_id);
        await sohbetteAnlatKart(k);
      } catch (err) {
        setIstatHata(hataMesaji(err, 'Sohbet açılamadı.'));
      }
    },
    [sohbetteAnlatKart],
  );

  const inatciCalis = useCallback(
    (kartlar: Flashcard[]) => {
      alistirmayaBasla(kartlar);
    },
    [alistirmayaBasla],
  );

  const inatciIncele = useCallback(
    (k: InatciKart) => {
      setDiyalog({ tur: 'incele', kart: k, ders: dersAdi(k.proje_id) });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dersAdlari],
  );

  const inatciSohbet = useCallback(
    async (k: InatciKart) => {
      try {
        await sohbetteAnlatKart(k);
      } catch (err) {
        setIstatHata(hataMesaji(err, 'Sohbet açılamadı.'));
      }
    },
    [sohbetteAnlatKart],
  );

  const inatcilariYukle = useCallback(async () => {
    setInatciYukleniyor(true);
    setInatciHata(null);
    try {
      const yanit = await inatcilariGetir(istatKapsam.projeId);
      setInatciKartlar(yanit.kartlar ?? []);
    } catch (err) {
      setInatciKartlar([]);
      setInatciHata(hataMesaji(err, 'Haftalardır oturmayan kartlar yüklenemedi.'));
    } finally {
      setInatciYukleniyor(false);
    }
  }, [istatKapsam]);

  const istatistikYukle = useCallback(async () => {
    setIstatYukleniyor(true);
    setIstatHata(null);
    try {
      setIstatistik(await istatistikGetir(istatKapsam.projeId, istatKapsam.konuId));
    } catch (err) {
      setIstatHata(hataMesaji(err, 'İstatistikler yüklenemedi.'));
    } finally {
      setIstatYukleniyor(false);
    }
  }, [istatKapsam]);

  const kayitlilariYukle = useCallback(async () => {
    setKayitliYukleniyor(true);
    setKayitliHata(null);
    try {
      setKayitlilar((await kayitlilariGetir()).kartlar);
    } catch (err) {
      setKayitliHata(hataMesaji(err, 'Kaydedilenler yüklenemedi.'));
    } finally {
      setKayitliYukleniyor(false);
    }
  }, []);

  useEffect(() => {
    if (sekme === 'istatistik') {
      void istatistikYukle();
      void inatcilariYukle();
    }
  }, [sekme, istatistikYukle, inatcilariYukle]);
  useEffect(() => {
    if (sekme === 'kaydedilenler') void kayitlilariYukle();
  }, [sekme, kayitlilariYukle]);

  // Son 7 gün paneli çalışma sekmesinde de gerçek veriden gelir.
  const [yanIstatistik, setYanIstatistik] = useState<Istatistik | null>(null);
  useEffect(() => {
    if (sekme !== 'calis') return;
    void istatistikGetir(projeId, null)
      .then(setYanIstatistik)
      .catch(() => setYanIstatistik(null));
  }, [sekme, projeId, tamamlanan]);

  const gunuAc = useCallback(async (gun: string, kapsamProje: string | null) => {
    setDiyalog({ tur: 'gun', gun, yanit: null, hata: null });
    try {
      const yanit = await gunKayitlariniGetir(gun, kapsamProje);
      setDiyalog((d) => (d && d.tur === 'gun' && d.gun === gun ? { ...d, yanit } : d));
    } catch (err) {
      setDiyalog((d) =>
        d && d.tur === 'gun' && d.gun === gun ? { ...d, hata: hataMesaji(err, 'Kayıtlar yüklenemedi.') } : d,
      );
    }
  }, []);

  const geriAlEtiketi = alistirma
    ? alistirma.sonuclar.length
      ? 'Alıştırmadaki son seçimi geri al'
      : null
    : sonIslem?.tur === 'alistirma'
      ? 'Alıştırmadaki son seçimi geri al'
      : son && son.geri_alinabilir && !cevrimdisi
        ? `Son değerlendirmeyi geri al: ${son.soru ? kisalt(son.soru) : 'silinmiş kart'} (${son.ders})`
        : null;

  // Klavye: Boşluk, 1–4, F, Esc, Ctrl+Z. Diyalog, yazı alanı ve basılı tutma tekrarları yok sayılır.
  useEffect(() => {
    const dinle = (olay: KeyboardEvent) => {
      if (sekme !== 'calis' || olay.repeat || document.querySelector('dialog[open]')) return;
      if (yazmaAlaniMi(olay.target)) return;
      if ((olay.ctrlKey || olay.metaKey) && !olay.altKey && olay.key.toLowerCase() === 'z' && !olay.shiftKey) {
        olay.preventDefault();
        void geriAl();
        return;
      }
      if (olay.ctrlKey || olay.metaKey || olay.altKey) return;
      if (olay.key === 'Escape' && odak) {
        setOdak(false);
        return;
      }
      if (olay.key === 'f' || olay.key === 'F') {
        setOdak((o) => !o);
        return;
      }
      if (!kart) return;
      if (olay.key === ' ' || olay.code === 'Space') {
        if (olay.target instanceof HTMLElement && olay.target.closest('button, a, summary')) return;
        olay.preventDefault();
        if (!acik) cevabiGoster();
        return;
      }
      if (acik && ['1', '2', '3', '4'].includes(olay.key)) {
        olay.preventDefault();
        void dereceVer(Number(olay.key) as Derece);
      }
    };
    window.addEventListener('keydown', dinle);
    return () => window.removeEventListener('keydown', dinle);
  }, [sekme, kart, acik, odak, cevabiGoster, dereceVer, geriAl]);

  const dersSatirlari: DersSatiri[] = useMemo(() => {
    if (!ozet) return [];
    return [
      { proje_id: null, baslik: 'Tüm dersler', kalan: ozet.vade + ozet.yeni },
      ...ozet.dersler.map((d) => ({ proje_id: d.proje_id, baslik: d.baslik, kalan: d.vade + d.yeni })),
    ];
  }, [ozet]);

  const kuyruktakiYeni = kuyruk.filter((k) => k.durum === 'yeni').length;
  const tekrarSayisi = kuyruk.length - kuyruktakiYeni + kalanVade;
  const yeniSayisi = kuyruktakiYeni + kalanYeni;
  const toplam = alistirma ? alistirma.kartlar.length : tamamlanan + kuyruk.length + kalanVade + kalanYeni;
  const bitti = alistirma ? !alistirmaKarti : !yukleniyor && !hata && !planliKart;

  const konuSecenekleri = yanIstatistik?.konular ?? [];
  const konuSecenekListesi =
    konuParam && !konuSecenekleri.some((k) => k.id === konuParam)
      ? [...konuSecenekleri, { id: konuParam, baslik: konuParam, kart_sayisi: 0 }]
      : konuSecenekleri;
  const haftaSecenekListesi = [...haftaSecenekleri];
  if (haftaParam && !haftaSecenekListesi.some((h) => h.hafta === haftaParam)) {
    haftaSecenekListesi.push({ hafta: haftaParam, konu: '' });
    haftaSecenekListesi.sort((a, b) => a.hafta - b.hafta);
  }

  const calismaIcerigi = (
    <section className="tekrar-calisma" aria-label="Çalışma">
      {!alistirma ? (
        <div className="tekrar-calisma-secimi">
          {yaklasanSinav ? (
            <span className="tekrar-sinav-bilgisi">{yaklasanSinavMetni(yaklasanSinav)}</span>
          ) : null}
          <div className="tekrar-secim-grubu" role="group" aria-label="Çalışma seçimi">
            <button
              type="button"
              className={`tekrar-secim-dugme${calismaSecimi === 'karisik' ? ' tekrar-secim-dugme--aktif' : ''}`}
              aria-pressed={calismaSecimi === 'karisik'}
              onClick={() => calismaSecimineGec('karisik')}
            >
              Karışık
            </button>
            <button
              type="button"
              className={`tekrar-secim-dugme${calismaSecimi === 'konuya' ? ' tekrar-secim-dugme--aktif' : ''}`}
              aria-pressed={calismaSecimi === 'konuya'}
              onClick={() => calismaSecimineGec('konuya')}
            >
              Konuya göre
            </button>
            <button
              type="button"
              className={`tekrar-secim-dugme${calismaSecimi === 'sureye' ? ' tekrar-secim-dugme--aktif' : ''}`}
              aria-pressed={calismaSecimi === 'sureye'}
              onClick={() => calismaSecimineGec('sureye')}
            >
              Süreye göre
            </button>
          </div>
          {calismaSecimi === 'sureye' ? (
            <div className="tekrar-secim-grubu" role="group" aria-label="Çalışma süresi">
              {[10, 20, 40].map((dk) => (
                <button
                  key={dk}
                  type="button"
                  className={`tekrar-secim-dugme${sureParam === dk ? ' tekrar-secim-dugme--aktif' : ''}`}
                  aria-pressed={sureParam === dk}
                  onClick={() => sureyeGec(dk)}
                >
                  {dk} dk
                </button>
              ))}
            </div>
          ) : null}
          {calismaSecimi === 'konuya' ? (
            <>
              <label className="tekrar-calisma-secimi-alan">
                <span>Konu</span>
                <select value={konuParam ?? ''} onChange={(e) => konuyaGec(e.target.value || null)}>
                  <option value="">Tüm konular</option>
                  {konuSecenekListesi.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.baslik ?? k.id}
                    </option>
                  ))}
                </select>
              </label>
              {projeId ? (
                <label className="tekrar-calisma-secimi-alan">
                  <span>Hafta</span>
                  <select
                    value={haftaParam ? String(haftaParam) : ''}
                    onChange={(e) => haftayaGec(e.target.value ? Number(e.target.value) : null)}
                  >
                    <option value="">Tüm haftalar</option>
                    {haftaSecenekListesi.map((h) => (
                      <option key={h.hafta} value={h.hafta}>
                        {h.konu ? `${h.hafta}. hafta · ${h.konu}` : `${h.hafta}. hafta`}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
      <OturumBasligi
        baslik={alistirma ? 'Alıştırma' : 'Bugünkü oturum'}
        tamamlanan={alistirma ? alistirma.sonuclar.length : tamamlanan}
        toplam={toplam}
        geriAlEtiketi={geriAlEtiketi}
        onGeriAl={() => void geriAl()}
        odakta={odak}
        onOdak={() => setOdak((o) => !o)}
      />
      {ozet && ozet.dersler.length > 0 && !alistirma ? (
        <label className="tekrar-ders-secici-dar">
          <span>Ders</span>
          <select value={projeId ?? ''} onChange={(e) => derseGec(e.target.value || null)}>
            {dersSatirlari.map((d) => (
              <option key={d.proje_id ?? 'tum'} value={d.proje_id ?? ''}>
                {d.baslik} · {d.kalan}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <div className="tekrar-kart-alani" ref={calismaAlani}>
        {!alistirma && yukleniyor ? (
          <div className="tekrar-kagit">
            <p role="status" className="tekrar-durum-metni">
              Kartlar yükleniyor…
            </p>
          </div>
        ) : !alistirma && hata ? (
          <div className="tekrar-kagit"><div className="tekrar-bitis" role="alert">
            <h2>Kartlar yüklenemedi</h2>
            <p>{hata} Bu bir tamamlanma değil; bağlantı düzelince devam edebilirsin.</p>
            <div className="tekrar-bitis-eylemler">
              <button type="button" className="tekrar-dugme-birincil" onClick={() => void siraYukle()}>
                Yeniden dene
              </button>
            </div>
          </div></div>
        ) : kart ? (
          <CalismaKarti
            key={kartAnahtari ?? undefined}
            kart={kart}
            dersAdi={dersAdi(kart.proje_id)}
            etiket={
              alistirma || kart.alistirma ? 'Alıştırma' : kart.durum === 'yeni' ? 'Yeni' : 'Tekrar'
            }
            cevapAcik={acik}
            onCevabiGoster={cevabiGoster}
            onDerece={(d) => void dereceVer(d)}
            alistirma={Boolean(alistirma) || Boolean(kart.alistirma)}
            dereceDevreDisi={!alistirma && !kart.alistirma && (mesgul || cevrimdisi)}
            dereceAciklamaId={!alistirma && !kart.alistirma && cevrimdisi ? 'cevrimdisi-aciklama' : undefined}
            kayitli={kart.kayitli}
            kayitMesgul={kayitMesgul.has(anahtar(kart)) || cevrimdisi}
            onKaydetDegistir={() => void kaydetDegistir(kart)}
            onDuzenle={() => duzenlemeyiAc(kart)}
            onSil={() => setSilme({ kart, hata: null, mesgul: false })}
            onKartEkle={() => eklemeyiAc(kart.proje_id, kart.konu?.id ?? konuParam)}
          />
        ) : bitti ? (
          <div className="tekrar-kagit"><OturumSonu
            tur={alistirma ? 'alistirma' : 'planli'}
            hicKartYok={hicKartYok}
            projeId={projeId}
            sonuclar={alistirma ? alistirma.sonuclar : sonuclar}
            sonrakiVade={sonrakiVade}
            sinirdaBekleyenYeni={sinirdaBekleyenYeni}
            onZorCalis={alistirmayaBasla}
            onRapor={() => sekmeyeGec('istatistik')}
            onOturumaDon={alistirmadanCik}
            onKartEkle={() => eklemeyiAc(projeId, konuParam)}
          /></div>
        ) : null}
      </div>
      {islemHatasi ? (
        <p role="alert" className="tekrar-islem-hatasi">
          {islemHatasi}
        </p>
      ) : null}
      {cevrimdisi ? (
        <p id="cevrimdisi-aciklama" className="tekrar-islem-hatasi">
          {BAGLANTI_GEREKLI}
        </p>
      ) : null}
      <div className="tekrar-alt">
        {alistirma ? (
          <>
            {alistirmaKarti ? (
              <button type="button" className="tekrar-alt-dugme" onClick={alistirmadanCik}>
              <TekrarIkonu ad="arrow-left" />
                Oturuma dön
              </button>
            ) : null}
            <span className="tekrar-soluk">Program değişmez</span>
          </>
        ) : (
          <>
            <span className="tekrar-alt-sayi">
              <i className="tekrar-nokta" aria-hidden="true" />
              {tekrarSayisi} tekrar
            </span>
            <span className="tekrar-alt-sayi">
              <i className="tekrar-nokta tekrar-nokta--yeni" aria-hidden="true" />
              {yeniSayisi} yeni
            </span>
            {son ? (
              <button
                type="button"
                className="tekrar-son-kart"
                onClick={() => setDiyalog({ tur: 'son' })}
                aria-label={`Son kart, sonraki tekrar ${gunAdi(son.sonraki_gun)}. Ayrıntı`}
              >
                <TekrarIkonu ad="calendar-clock" />
                Son kart · {buyukHarfle(gunAdi(son.sonraki_gun))}
                <TekrarIkonu ad="info" boyut={16} />
              </button>
            ) : null}
          </>
        )}
        <div className="tekrar-alt-sag">
          {projeId && !alistirma ? (
            <a className="tekrar-alt-dugme" href={ankiBaglantisi(projeId)} download>
              <TekrarIkonu ad="download" />
              Anki’ye aktar
            </a>
          ) : null}
          <button type="button" className="tekrar-alt-dugme" onClick={() => setDiyalog({ tur: 'kisayollar' })}>
            <TekrarIkonu ad="keyboard" />
            Kısayollar
          </button>
        </div>
      </div>
    </section>
  );

  return (
    <div className={`tekrar-sayfa${odak && sekme === 'calis' ? ' tekrar-odak' : ''}`}>
      <TekrarUstBar sekme={sekme} onSekme={sekmeyeGec} kayitliSayisi={kayitlilar?.length} />
      <p className="sr-only" aria-live="polite">
        {duyuru}
      </p>
      {sekme === 'calis' ? (
        <div className="tekrar-duzen">
          {calismaIcerigi}
          <aside className="tekrar-yan" aria-label="Dersler ve son günler">
            <DerslerPaneli dersler={dersSatirlari} secili={projeId} onSec={derseGec} />
            {yanIstatistik ? (
              <SonYediGun
                gunler={yanIstatistik.son7}
                seri={yanIstatistik.seri}
                bugun={yanIstatistik.bugun}
                onGun={(g) => void gunuAc(g, projeId)}
              />
            ) : null}
          </aside>
        </div>
      ) : sekme === 'istatistik' ? (
        <Istatistikler
          istatistik={istatistik}
          yukleniyor={istatYukleniyor}
          hata={istatHata}
          onYeniden={() => void istatistikYukle()}
          dersler={(ozet?.dersler ?? []).map((d) => ({ proje_id: d.proje_id, baslik: d.baslik }))}
          projeId={istatKapsam.projeId}
          konuId={istatKapsam.konuId}
          onKapsam={(p, k) => setIstatKapsam({ projeId: p, konuId: p ? k : null })}
          onGun={(g) => void gunuAc(g, istatKapsam.projeId)}
          onZorCalis={(liste) => void zorKartlariCalis(liste)}
          onKartIncele={(z) => void zorKartiIncele(z)}
          onSohbet={(z) => void sohbetteAnlat(z)}
          inatciKartlar={inatciKartlar}
          inatciYukleniyor={inatciYukleniyor}
          inatciHata={inatciHata}
          onInatciCalis={inatciCalis}
          onInatciIncele={inatciIncele}
          onInatciSohbet={(k) => void inatciSohbet(k)}
        />
      ) : (
        <Kaydedilenler
          kartlar={kayitlilar}
          yukleniyor={kayitliYukleniyor}
          hata={kayitliHata}
          onYeniden={() => void kayitlilariYukle()}
          onCalis={(liste) => alistirmayaBasla(liste.flatMap((k) => (k.kart ? [k.kart] : [])))}
          onTekCalis={(k) => (k.kart ? alistirmayaBasla([k.kart]) : undefined)}
          onIncele={(k) => (k.kart ? setDiyalog({ tur: 'incele', kart: k.kart, ders: k.ders }) : undefined)}
          onKaldir={(k) =>
            void kaydetDegistir(
              k.kart ?? {
                proje_id: k.proje_id,
                kart_id: k.kart_id,
                soru: '',
                cevap: '',
                konu: null,
                kaynak: null,
                durum: 'yeni',
                araliklar: {},
                son_tekrar: null,
                kayitli: true,
              },
            )
          }
          mesgul={kayitMesgul}
        />
      )}

      {diyalog?.tur === 'kisayollar' ? <KisayollarDiyalogu onKapat={() => setDiyalog(null)} /> : null}
      {diyalog?.tur === 'son' && son ? (
        <SonKartDiyalogu
          son={son}
          onKapat={() => setDiyalog(null)}
          onEgri={() => {
            setDiyalog(null);
            sekmeyeGec('istatistik');
          }}
          onAlistir={
            son.soru
              ? () => {
                  void tekKartiGetir(son.proje_id, son.kart_id)
                    .then((k) => alistirmayaBasla([k]))
                    .catch((err) => setIslemHatasi(hataMesaji(err, 'Kart açılamadı.')));
                }
              : null
          }
        />
      ) : null}
      {diyalog?.tur === 'gun' ? (
        <GunDiyalogu gun={diyalog.gun} yanit={diyalog.yanit} hata={diyalog.hata} onKapat={() => setDiyalog(null)} />
      ) : null}
      {diyalog?.tur === 'incele' ? (
        <KartIncelemeDiyalogu
          kart={diyalog.kart}
          ders={diyalog.ders}
          onKapat={() => setDiyalog(null)}
          onCalis={() => alistirmayaBasla([diyalog.kart])}
          onKaydetDegistir={() => void kaydetDegistir(diyalog.kart)}
          kayitMesgul={kayitMesgul.has(anahtar(diyalog.kart)) || cevrimdisi}
        />
      ) : null}
      {duzenleme ? (
        <KartDuzenlemeDiyalogu
          soru={duzenleme.soru}
          cevap={duzenleme.cevap}
          onSoruDegistir={(deger) => setDuzenleme((d) => (d ? { ...d, soru: deger } : d))}
          onCevapDegistir={(deger) => setDuzenleme((d) => (d ? { ...d, cevap: deger } : d))}
          hata={duzenleme.hata}
          guncelKart={duzenleme.guncel}
          onGunceliKullan={() =>
            setDuzenleme((d) =>
              d && d.guncel
                ? { ...d, kart: d.guncel, soru: d.guncel.soru, cevap: d.guncel.cevap, guncel: null, hata: null }
                : d,
            )
          }
          mesgul={duzenleme.mesgul}
          onKapat={() => setDuzenleme(null)}
          onKaydet={() => void duzenlemeyiKaydet()}
        />
      ) : null}
      {ekleme ? (
        <KartEklemeDiyalogu
          dersler={(ozet?.dersler ?? []).map((d) => ({ proje_id: d.proje_id, baslik: d.baslik }))}
          projeId={ekleme.projeId}
          onProjeIdDegistir={(deger) => setEkleme((d) => (d ? { ...d, projeId: deger } : d))}
          soru={ekleme.soru}
          cevap={ekleme.cevap}
          onSoruDegistir={(deger) => setEkleme((d) => (d ? { ...d, soru: deger } : d))}
          onCevapDegistir={(deger) => setEkleme((d) => (d ? { ...d, cevap: deger } : d))}
          konular={konuSecenekListesi.map((k) => ({ id: k.id, baslik: k.baslik ?? k.id }))}
          konuId={ekleme.konuId}
          onKonuIdDegistir={(deger) => setEkleme((d) => (d ? { ...d, konuId: deger } : d))}
          kaynak={ekleme.kaynak}
          onKaynakDegistir={(deger) => setEkleme((d) => (d ? { ...d, kaynak: deger } : d))}
          hata={ekleme.hata}
          mesgul={ekleme.mesgul}
          onKapat={() => setEkleme(null)}
          onEkle={() => void eklemeyiKaydet()}
        />
      ) : null}
      {silme ? (
        <KartSilmeDiyalogu
          kart={silme.kart}
          hata={silme.hata}
          mesgul={silme.mesgul}
          onKapat={() => setSilme(null)}
          onSil={() => void silmeyiOnayla()}
        />
      ) : null}
    </div>
  );
}

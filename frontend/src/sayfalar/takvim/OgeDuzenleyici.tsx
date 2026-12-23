import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import type {
  EtkinlikDegisikligi,
  EtkinlikGirdisi,
  EtkinlikKapsami,
  GorevAdimi,
  GorevDegisikligi,
  GorevDurumu,
  GorevGirdisi,
  Hatirlatma,
  HedefDegisikligi,
  HedefDonemi,
  HedefGirdisi,
  HedefOlcusu,
  Koken,
  Proje,
  TakvimAyarlari,
  TakvimEtkinligi,
  TakvimGorevi,
  TakvimHedefi,
  TakvimOgeTuru,
  TekrarTuru,
} from '../../api';
import { Anahtar } from '../../bilesenler';
import { TakvimIkonu } from './takvimIkonlari';
import {
  ayBasi,
  aySonu,
  gecerliGun,
  gecerliSaat,
  gunEkle,
  haftaBasi,
  saatDakika,
  sureMetni,
} from './tarih';
import type { OgeDuzenleyiciOzellikleri, YeniOgeVarsayilani } from './tipler';
import { VARSAYILAN_TAKVIM_AYARLARI } from './useTakvim';
import './takvim-belirtec.css';
import './duzenleyici.css';

const KOKEN_ETIKETI: Record<Koken, string> = {
  kullanici: 'Sen',
  ai: 'YZ',
  karma: 'Karma',
};

const HAZIR_SURELER = [15, 30, 45, 60, 90, 120] as const;

const HATIRLAT_DAKIKALARI = [0, 5, 10, 15, 30, 60] as const;

function hatirlatSecimDegeri(h: Hatirlatma | undefined): string {
  if (h === null || h === undefined) return '';
  return String(h);
}

function hatirlatDegerinden(v: string): Hatirlatma {
  if (v === '') return null;
  if (v === 'kapali') return 'kapali';
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function hatirlatSecenekEtiketi(dk: number): string {
  return dk === 0 ? 'Başlangıçta' : `${sureMetni(dk)} önce`;
}

const TEKRAR_SECENEKLERI: Array<{ deger: '' | TekrarTuru; etiket: string }> = [
  { deger: '', etiket: 'Tekrar yok' },
  { deger: 'gunluk', etiket: 'Her gün' },
  { deger: 'haftalik', etiket: 'Her hafta' },
  { deger: 'iki-haftalik', etiket: 'İki haftada bir' },
  { deger: 'aylik', etiket: 'Her ay' },
];

const OLCU_SECENEKLERI: Array<{ deger: HedefOlcusu; etiket: string; birim: string }> = [
  { deger: 'gorev', etiket: 'Görevler', birim: '' },
  { deger: 'kelime', etiket: 'Kelime', birim: 'kelime' },
  { deger: 'kart', etiket: 'Tekrar kartı', birim: 'kart' },
  { deger: 'sure', etiket: 'Çalışma süresi', birim: 'saat' },
  { deger: 'elle', etiket: 'Elle', birim: 'adet' },
];

type OnayDurumu = null | 'sil' | 'kapsam-kaydet' | 'kapsam-sil';

function adimlarEsitMi(a: GorevAdimi[], b: GorevAdimi[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((x, i) => x.metin === b[i].metin && x.tamam === b[i].tamam);
}

function donemTarihleri(donem: HedefDonemi, referansGun: string): { baslangic: string; bitis: string } {
  if (donem === 'ay') {
    return { baslangic: ayBasi(referansGun), bitis: aySonu(referansGun) };
  }
  const bas = haftaBasi(referansGun);
  return { baslangic: bas, bitis: gunEkle(bas, 6) };
}

function aktifProjeler(projeler: Proje[], mevcutProjeId: string, sadeceYazim: boolean): Proje[] {
  return projeler.filter((p) => {
    if (sadeceYazim && p.tur !== 'yazim') return false;
    return !p.arsivli || p.id === mevcutProjeId;
  });
}

function saatMetnine(dakika: number | null): string {
  if (dakika === null) return '';
  const saat = dakika / 60;
  return Number.isInteger(saat) ? String(saat) : String(Number(saat.toFixed(2)));
}

export type OgeDuzenleyiciTamOzellikleri = OgeDuzenleyiciOzellikleri & {
  ayarlar?: TakvimAyarlari;
};

export function OgeDuzenleyici(props: OgeDuzenleyiciTamOzellikleri) {
  const anahtar =
    'yeni' in props.secim
      ? `yeni-${props.secim.yeni.tur ?? 'gorev'}-${props.secim.yeni.gun ?? ''}-${props.secim.yeni.saat ?? ''}-${props.secim.yeni.proje ?? ''}`
      : `${props.secim.tur}-${props.secim.id}-${props.secim.tekrarGunu ?? ''}`;

  return <OgeDuzenleyiciIcerik key={anahtar} {...props} />;
}

function OgeDuzenleyiciIcerik({
  secim,
  veri,
  projeler,
  ayarlar,
  onGorevKaydet,
  onEtkinlikKaydet,
  onHedefKaydet,
  onSil,
  onCalismaBaslat,
  onKapat,
}: OgeDuzenleyiciTamOzellikleri) {
  const formId = useId();
  const yeniMi = 'yeni' in secim;
  const varsayilan: (YeniOgeVarsayilani & { baslik?: string }) | undefined = yeniMi
    ? (secim.yeni as YeniOgeVarsayilani & { baslik?: string })
    : undefined;

  const mevcutGorev: TakvimGorevi | undefined =
    !yeniMi && secim.tur === 'gorev'
      ? veri.gorevler.find((g) => g.id === secim.id)
      : undefined;

  const mevcutEtkinlik: TakvimEtkinligi | undefined =
    !yeniMi && secim.tur === 'etkinlik'
      ? (secim.tekrarGunu
          ? veri.etkinlikler.find((e) => e.id === secim.id && e.tekrar_gunu === secim.tekrarGunu)
          : undefined) ?? veri.etkinlikler.find((e) => e.id === secim.id)
      : undefined;

  const mevcutHedef: TakvimHedefi | undefined =
    !yeniMi && secim.tur === 'hedef'
      ? veri.hedefler.find((h) => h.id === secim.id)
      : undefined;

  const [tur, setTur] = useState<TakvimOgeTuru>(
    yeniMi ? (varsayilan?.tur ?? 'gorev') : secim.tur,
  );

  // Ortak alanlar
  const baslangicBaslik = yeniMi
    ? (varsayilan?.baslik ?? '')
    : (mevcutGorev?.baslik ?? mevcutEtkinlik?.baslik ?? mevcutHedef?.baslik ?? '');
  const baslangicAciklama = yeniMi
    ? ''
    : (mevcutGorev?.aciklama ?? mevcutEtkinlik?.aciklama ?? mevcutHedef?.aciklama ?? '');
  const baslangicProje = yeniMi
    ? (varsayilan?.proje ?? '')
    : (mevcutGorev?.proje ?? mevcutEtkinlik?.proje ?? mevcutHedef?.proje ?? '');

  const [baslik, setBaslik] = useState(baslangicBaslik);
  const [aciklama, setAciklama] = useState(baslangicAciklama);
  const [proje, setProje] = useState(baslangicProje);

  // Görev alanları
  const [adimlar, setAdimlar] = useState<GorevAdimi[]>(
    mevcutGorev ? mevcutGorev.adimlar.map((a) => ({ ...a })) : [],
  );
  const [yeniAdimMetni, setYeniAdimMetni] = useState('');
  const [gorevGun, setGorevGun] = useState(
    yeniMi ? (varsayilan?.gun ?? '') : (mevcutGorev?.gun ?? ''),
  );
  const [gorevSaat, setGorevSaat] = useState(
    yeniMi ? (varsayilan?.saat ?? '') : (mevcutGorev?.saat ?? ''),
  );
  const [gorevSure, setGorevSure] = useState(
    mevcutGorev?.sure != null ? String(mevcutGorev.sure) : '',
  );
  const [gorevSonGun, setGorevSonGun] = useState(mevcutGorev?.son_gun ?? '');
  const [gorevHedef, setGorevHedef] = useState(mevcutGorev?.hedef ?? '');
  const [gorevDurum, setGorevDurum] = useState<GorevDurumu>(mevcutGorev?.durum ?? 'acik');
  const [hatirlat, setHatirlat] = useState<Hatirlatma>(
    yeniMi ? null : (mevcutGorev?.hatirlat ?? mevcutEtkinlik?.hatirlat ?? null),
  );

  // Etkinlik alanları
  const [etkinlikTumGun, setEtkinlikTumGun] = useState(
    yeniMi
      ? !varsayilan?.saat
      : Boolean(mevcutEtkinlik && !mevcutEtkinlik.baslangic && !mevcutEtkinlik.bitis),
  );
  const [etkinlikTarih, setEtkinlikTarih] = useState(
    yeniMi
      ? (varsayilan?.gun ?? veri.bugun)
      : (mevcutEtkinlik?.tarih ?? veri.bugun),
  );
  const [etkinlikBaslangic, setEtkinlikBaslangic] = useState(
    yeniMi ? (varsayilan?.saat ?? '09:00') : (mevcutEtkinlik?.baslangic ?? ''),
  );
  const [etkinlikBitis, setEtkinlikBitis] = useState(
    yeniMi ? '' : (mevcutEtkinlik?.bitis ?? ''),
  );
  const [etkinlikTekrar, setEtkinlikTekrar] = useState<'' | TekrarTuru>(
    mevcutEtkinlik?.tekrar ?? '',
  );
  const [etkinlikSon, setEtkinlikSon] = useState(mevcutEtkinlik?.son ?? '');

  // Hedef alanları
  const varsayilanHedefTarihleri = donemTarihleri('hafta', varsayilan?.gun ?? veri.bugun);
  const [hedefDonem, setHedefDonem] = useState<HedefDonemi>(mevcutHedef?.donem ?? 'hafta');
  const [hedefBaslangic, setHedefBaslangic] = useState(
    mevcutHedef?.baslangic ?? varsayilanHedefTarihleri.baslangic,
  );
  const [hedefBitis, setHedefBitis] = useState(
    mevcutHedef?.bitis ?? varsayilanHedefTarihleri.bitis,
  );
  const [hedefOlcu, setHedefOlcu] = useState<HedefOlcusu>(mevcutHedef?.olcu ?? 'gorev');
  const [hedefDeger, setHedefDeger] = useState(() => {
    if (!mevcutHedef || mevcutHedef.hedef_deger == null) return '';
    return mevcutHedef.olcu === 'sure'
      ? saatMetnine(mevcutHedef.hedef_deger)
      : String(mevcutHedef.hedef_deger);
  });
  const [hedefIlerleme, setHedefIlerleme] = useState(
    mevcutHedef ? String(mevcutHedef.ilerleme) : '0',
  );
  const [hedefDurum, setHedefDurum] = useState<'acik' | 'birakildi'>(
    mevcutHedef?.durum ?? 'acik',
  );

  // Durumlar
  const [hata, setHata] = useState<string | null>(null);
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [onayDurumu, setOnayDurumu] = useState<OnayDurumu>(null);
  const [bekleyenEtkinlikDegisikligi, setBekleyenEtkinlikDegisikligi] =
    useState<EtkinlikDegisikligi | null>(null);

  useEffect(() => {
    const tusDinle = (olay: KeyboardEvent) => {
      if (olay.key === 'Escape') {
        olay.preventDefault();
        if (onayDurumu) {
          setOnayDurumu(null);
        } else {
          onKapat();
        }
      }
    };
    window.addEventListener('keydown', tusDinle);
    return () => window.removeEventListener('keydown', tusDinle);
  }, [onayDurumu, onKapat]);

  const varsayilanHatirlatDk =
    ayarlar !== undefined
      ? ayarlar.etkinlik_hatirlat_dk
      : VARSAYILAN_TAKVIM_AYARLARI.etkinlik_hatirlat_dk;

  const hatirlatSecenekDakikalari = useMemo(() => {
    const kume = new Set<number>(HATIRLAT_DAKIKALARI);
    if (typeof hatirlat === 'number' && hatirlat >= 0) {
      kume.add(hatirlat);
    }
    return [...kume].sort((a, b) => a - b);
  }, [hatirlat]);

  const tekrarGunu =
    !yeniMi && secim.tur === 'etkinlik'
      ? (secim.tekrarGunu ?? mevcutEtkinlik?.tekrar_gunu ?? mevcutEtkinlik?.tarih ?? veri.bugun)
      : veri.bugun;

  const cakisanOge = useMemo<{ baslik: string } | null>(() => {
    let gun = '';
    let basDk: number | null = null;
    let bitDk: number | null = null;

    if (tur === 'gorev') {
      gun = gorevGun.trim();
      const s = gorevSaat.trim();
      if (!gun || !gecerliGun(gun) || !s || !gecerliSaat(s)) return null;
      basDk = saatDakika(s);
      const sureSayi = Number(gorevSure.trim());
      const sure = Number.isFinite(sureSayi) && sureSayi > 0 ? Math.round(sureSayi) : 60;
      bitDk = basDk + sure;
    } else if (tur === 'etkinlik') {
      if (etkinlikTumGun) return null;
      gun = etkinlikTarih.trim();
      const bas = etkinlikBaslangic.trim();
      if (!gun || !gecerliGun(gun) || !bas || !gecerliSaat(bas)) return null;
      basDk = saatDakika(bas);
      const bit = etkinlikBitis.trim();
      if (bit && gecerliSaat(bit) && saatDakika(bit) > basDk) {
        bitDk = saatDakika(bit);
      } else {
        bitDk = basDk + 60;
      }
    } else {
      return null;
    }

    for (const e of veri.etkinlikler) {
      if (
        mevcutEtkinlik &&
        e.id === mevcutEtkinlik.id &&
        (e.tekrar_gunu === tekrarGunu || e.tekrar === null)
      ) {
        continue;
      }
      const eGun = e.tekrar_gunu || e.tarih;
      if (eGun !== gun || !e.baslangic || !gecerliSaat(e.baslangic)) continue;
      const eBas = saatDakika(e.baslangic);
      const eBit =
        e.bitis && gecerliSaat(e.bitis) && saatDakika(e.bitis) > eBas
          ? saatDakika(e.bitis)
          : eBas + 60;
      if (basDk < eBit && eBas < bitDk) {
        return { baslik: e.baslik };
      }
    }

    for (const g of veri.gorevler) {
      if (mevcutGorev && g.id === mevcutGorev.id) continue;
      if (g.durum === 'iptal' || g.gun !== gun || !g.saat || !gecerliSaat(g.saat)) continue;
      const gBas = saatDakika(g.saat);
      const gBit = gBas + (g.sure ?? 60);
      if (basDk < gBit && gBas < bitDk) {
        return { baslik: g.baslik };
      }
    }

    return null;
  }, [
    tur,
    gorevGun,
    gorevSaat,
    gorevSure,
    etkinlikTumGun,
    etkinlikTarih,
    etkinlikBaslangic,
    etkinlikBitis,
    veri.etkinlikler,
    veri.gorevler,
    mevcutEtkinlik,
    mevcutGorev,
    tekrarGunu,
  ]);

  const mevcutOge = mevcutGorev ?? mevcutEtkinlik ?? mevcutHedef;
  if (!yeniMi && !mevcutOge) {
    return createPortal(
      <div className="tk-katman takvim-duzen__perde" role="dialog" aria-modal="true" aria-label="Öğe bulunamadı">
        <div className="takvim-duzen__panel">
          <div className="takvim-duzen__baslik-cubuk">
            <h2 className="takvim-duzen__baslik">Öğe bulunamadı</h2>
            <button type="button" className="takvim-duzen__kapat" aria-label="Kapat" onClick={onKapat}>
              <TakvimIkonu ad="x" />
            </button>
          </div>
          <div className="takvim-duzen__govde">
            <p className="takvim-duzen__hata">Seçilen öğe takvimde bulunamadı.</p>
          </div>
          <div className="takvim-duzen__alt">
            <button type="button" className="takvim-duzen__dugme takvim-duzen__dugme--sade" onClick={onKapat}>
              Kapat
            </button>
          </div>
        </div>
      </div>,
      document.body,
    );
  }

  const baslikMetni = yeniMi
    ? tur === 'gorev'
      ? 'Yeni görev'
      : tur === 'etkinlik'
        ? 'Yeni etkinlik'
        : 'Yeni hedef'
    : tur === 'gorev'
      ? 'Görevi düzenle'
      : tur === 'etkinlik'
        ? 'Etkinliği düzenle'
        : 'Hedefi düzenle';

  const koken: Koken | null = mevcutOge ? mevcutOge.yazan : null;
  const oneriMi = Boolean(mevcutOge?.oneri);

  const acikHedefler = veri.hedefler.filter(
    (h) => h.durum === 'acik' || h.id === gorevHedef,
  );
  const gosterilecekProjeler = aktifProjeler(
    projeler,
    proje,
    tur === 'hedef' && hedefOlcu === 'kelime',
  );

  // Adım yardımcıları
  const adimEkle = () => {
    const temiz = yeniAdimMetni.trim();
    if (!temiz) return;
    setAdimlar((onceki) => [...onceki, { metin: temiz, tamam: false }]);
    setYeniAdimMetni('');
  };

  const adimDegistir = (indeks: number, guncel: Partial<GorevAdimi>) => {
    setAdimlar((onceki) => onceki.map((a, i) => (i === indeks ? { ...a, ...guncel } : a)));
  };

  const adimSil = (indeks: number) => {
    setAdimlar((onceki) => onceki.filter((_, i) => i !== indeks));
  };

  // Hedef dönem değişince başlangıç/bitişi otomatik doldur
  const donemDegisti = (yeniDonem: HedefDonemi) => {
    setHedefDonem(yeniDonem);
    if (yeniDonem === 'hafta' || yeniDonem === 'ay') {
      const t = donemTarihleri(yeniDonem, varsayilan?.gun ?? veri.bugun);
      setHedefBaslangic(t.baslangic);
      setHedefBitis(t.bitis);
    }
  };

  // Hedef ölçüsü değişince
  const olcuDegisti = (yeniOlcu: HedefOlcusu) => {
    setHedefOlcu(yeniOlcu);
    if (yeniOlcu === 'kelime') {
      const mevcutYazimMi = projeler.some((p) => p.id === proje && p.tur === 'yazim');
      if (!mevcutYazimMi) setProje('');
    }
  };

  // Görev kaydetme
  const gorevGonder = async () => {
    const temizBaslik = baslik.trim();
    if (!temizBaslik) {
      setHata('Başlık boş olamaz.');
      return;
    }
    const temizGun = gorevGun.trim() || null;
    const temizSaat = gorevSaat.trim() || null;
    const temizSonGun = gorevSonGun.trim() || null;
    const temizSureMetni = gorevSure.trim();
    let temizSure: number | null = null;
    if (temizSureMetni !== '') {
      const sayi = Number(temizSureMetni);
      if (!Number.isFinite(sayi) || sayi < 5 || sayi > 1440) {
        setHata('Süre 5 ile 1440 dakika arasında olmalı.');
        return;
      }
      temizSure = Math.round(sayi);
    }
    if (temizGun && !gecerliGun(temizGun)) {
      setHata('Geçerli bir gün gir.');
      return;
    }
    if (temizSonGun && !gecerliGun(temizSonGun)) {
      setHata('Geçerli bir son gün gir.');
      return;
    }
    if (temizSaat && !gecerliSaat(temizSaat)) {
      setHata('Geçerli bir saat gir (SS:DD).');
      return;
    }

    const temizAdimlar = adimlar
      .map((a) => ({ metin: a.metin.trim(), tamam: a.tamam }))
      .filter((a) => a.metin !== '');
    const temizAciklama = aciklama.trim();
    const temizProje = proje || null;
    const temizHedef = gorevHedef || null;

    setKaydediliyor(true);
    setHata(null);
    try {
      if (yeniMi || !mevcutGorev) {
        const girdi: GorevGirdisi = { baslik: temizBaslik };
        if (temizAciklama) girdi.aciklama = temizAciklama;
        if (temizAdimlar.length > 0) girdi.adimlar = temizAdimlar;
        if (temizGun) girdi.gun = temizGun;
        if (temizSaat) girdi.saat = temizSaat;
        if (temizSure !== null) girdi.sure = temizSure;
        if (temizSonGun) girdi.son_gun = temizSonGun;
        if (temizProje) girdi.proje = temizProje;
        if (temizHedef) girdi.hedef = temizHedef;
        if (hatirlat !== null) girdi.hatirlat = hatirlat;
        await onGorevKaydet(null, girdi);
      } else {
        const deg: GorevDegisikligi = {};
        if (temizBaslik !== mevcutGorev.baslik) deg.baslik = temizBaslik;
        if (temizAciklama !== mevcutGorev.aciklama) deg.aciklama = temizAciklama;
        if (!adimlarEsitMi(temizAdimlar, mevcutGorev.adimlar)) deg.adimlar = temizAdimlar;
        if (temizGun !== mevcutGorev.gun) deg.gun = temizGun;
        if (temizSaat !== mevcutGorev.saat) deg.saat = temizSaat;
        if (temizSure !== mevcutGorev.sure) deg.sure = temizSure;
        if (temizSonGun !== mevcutGorev.son_gun) deg.son_gun = temizSonGun;
        if (temizProje !== mevcutGorev.proje) deg.proje = temizProje;
        if (temizHedef !== mevcutGorev.hedef) deg.hedef = temizHedef;
        if (gorevDurum !== mevcutGorev.durum) deg.durum = gorevDurum;
        if (hatirlat !== (mevcutGorev.hatirlat ?? null)) deg.hatirlat = hatirlat;
        if (Object.keys(deg).length > 0) {
          await onGorevKaydet(mevcutGorev.id, deg);
        }
      }
      onKapat();
    } catch (err) {
      setHata(err instanceof Error && err.message ? err.message : 'Kaydedilemedi.');
    } finally {
      setKaydediliyor(false);
    }
  };

  // Etkinlik doğrulama ve gönderme
  const etkinlikGonder = async () => {
    const temizBaslik = baslik.trim();
    if (!temizBaslik) {
      setHata('Başlık boş olamaz.');
      return;
    }
    const temizTarih = etkinlikTarih.trim();
    if (!temizTarih || !gecerliGun(temizTarih)) {
      setHata('Geçerli bir gün gir.');
      return;
    }
    const temizBaslangic = etkinlikTumGun ? null : (etkinlikBaslangic.trim() || null);
    const temizBitis = etkinlikTumGun ? null : (etkinlikBitis.trim() || null);
    if (temizBaslangic && !gecerliSaat(temizBaslangic)) {
      setHata('Geçerli bir başlangıç saati gir.');
      return;
    }
    if (temizBitis && !gecerliSaat(temizBitis)) {
      setHata('Geçerli bir bitiş saati gir.');
      return;
    }
    if (temizBaslangic && temizBitis && saatDakika(temizBitis) < saatDakika(temizBaslangic)) {
      setHata('Bitiş saati başlangıçtan önce olamaz.');
      return;
    }
    const temizTekrar: TekrarTuru | null = etkinlikTekrar || null;
    const temizSon = temizTekrar && etkinlikSon.trim() ? etkinlikSon.trim() : null;
    if (temizSon && !gecerliGun(temizSon)) {
      setHata('Geçerli bir tekrar son günü gir.');
      return;
    }
    if (temizSon && temizSon < temizTarih) {
      setHata('Tekrar son günü etkinlik gününden önce olamaz.');
      return;
    }

    const temizAciklama = aciklama.trim();
    const temizProje = proje || null;

    if (yeniMi || !mevcutEtkinlik) {
      setKaydediliyor(true);
      setHata(null);
      try {
        const girdi: EtkinlikGirdisi = {
          baslik: temizBaslik,
          tarih: temizTarih,
          baslangic: temizBaslangic,
          bitis: temizBitis,
        };
        if (temizAciklama) girdi.aciklama = temizAciklama;
        if (temizTekrar) girdi.tekrar = temizTekrar;
        if (temizSon) girdi.son = temizSon;
        if (temizProje) girdi.proje = temizProje;
        if (hatirlat !== null) girdi.hatirlat = hatirlat;
        await onEtkinlikKaydet(null, girdi);
        onKapat();
      } catch (err) {
        setHata(err instanceof Error && err.message ? err.message : 'Kaydedilemedi.');
      } finally {
        setKaydediliyor(false);
      }
      return;
    }

    const deg: EtkinlikDegisikligi = {};
    if (temizBaslik !== mevcutEtkinlik.baslik) deg.baslik = temizBaslik;
    if (temizAciklama !== mevcutEtkinlik.aciklama) deg.aciklama = temizAciklama;
    if (temizTarih !== mevcutEtkinlik.tarih) deg.tarih = temizTarih;
    if (temizBaslangic !== mevcutEtkinlik.baslangic) deg.baslangic = temizBaslangic;
    if (temizBitis !== mevcutEtkinlik.bitis) deg.bitis = temizBitis;
    if (temizTekrar !== mevcutEtkinlik.tekrar) deg.tekrar = temizTekrar;
    if (temizSon !== mevcutEtkinlik.son) deg.son = temizSon;
    if (temizProje !== mevcutEtkinlik.proje) deg.proje = temizProje;
    if (hatirlat !== (mevcutEtkinlik.hatirlat ?? null)) deg.hatirlat = hatirlat;

    if (Object.keys(deg).length === 0) {
      onKapat();
      return;
    }

    // Tekrarlı etkinlikte kaydetmeden önce kapsam sor
    if (mevcutEtkinlik.tekrar !== null) {
      setHata(null);
      setBekleyenEtkinlikDegisikligi(deg);
      setOnayDurumu('kapsam-kaydet');
      return;
    }

    setKaydediliyor(true);
    setHata(null);
    try {
      await onEtkinlikKaydet(mevcutEtkinlik.id, deg);
      onKapat();
    } catch (err) {
      setHata(err instanceof Error && err.message ? err.message : 'Kaydedilemedi.');
    } finally {
      setKaydediliyor(false);
    }
  };

  const kapsamliEtkinlikKaydet = async (kapsam: EtkinlikKapsami) => {
    if (!mevcutEtkinlik || !bekleyenEtkinlikDegisikligi) return;
    setKaydediliyor(true);
    setHata(null);
    try {
      await onEtkinlikKaydet(mevcutEtkinlik.id, bekleyenEtkinlikDegisikligi, kapsam);
      setOnayDurumu(null);
      onKapat();
    } catch (err) {
      setHata(err instanceof Error && err.message ? err.message : 'Kaydedilemedi.');
    } finally {
      setKaydediliyor(false);
    }
  };

  // Hedef kaydetme
  const hedefGonder = async () => {
    const temizBaslik = baslik.trim();
    if (!temizBaslik) {
      setHata('Başlık boş olamaz.');
      return;
    }
    const temizBas = hedefBaslangic.trim();
    const temizBit = hedefBitis.trim();
    if (!temizBas || !gecerliGun(temizBas)) {
      setHata('Geçerli bir başlangıç tarihi gir.');
      return;
    }
    if (!temizBit || !gecerliGun(temizBit)) {
      setHata('Geçerli bir bitiş tarihi gir.');
      return;
    }
    if (temizBit < temizBas) {
      setHata('Bitiş tarihi başlangıçtan önce olamaz.');
      return;
    }

    let temizHedefDeger: number | null = null;
    if (hedefOlcu !== 'gorev') {
      const ham = Number(hedefDeger.trim().replace(',', '.'));
      if (!hedefDeger.trim() || !Number.isFinite(ham) || ham <= 0) {
        setHata('Geçerli bir hedef değer gir.');
        return;
      }
      temizHedefDeger = hedefOlcu === 'sure' ? Math.round(ham * 60) : Math.round(ham);
    }

    const temizProje = proje || null;
    if (hedefOlcu === 'kelime' && !temizProje) {
      setHata('Kelime ölçüsü için bir yazım projesi seçmelisin.');
      return;
    }

    let temizIlerleme: number | undefined;
    if (hedefOlcu === 'elle') {
      const il = Number(hedefIlerleme.trim() || '0');
      if (!Number.isFinite(il) || il < 0) {
        setHata('İlerleme sıfır veya daha büyük olmalı.');
        return;
      }
      temizIlerleme = Math.round(il);
    }

    const temizAciklama = aciklama.trim();

    setKaydediliyor(true);
    setHata(null);
    try {
      if (yeniMi || !mevcutHedef) {
        const girdi: HedefGirdisi = {
          baslik: temizBaslik,
          donem: hedefDonem,
          baslangic: temizBas,
          bitis: temizBit,
          olcu: hedefOlcu,
        };
        if (temizAciklama) girdi.aciklama = temizAciklama;
        if (temizHedefDeger !== null) girdi.hedef_deger = temizHedefDeger;
        if (temizIlerleme !== undefined) girdi.ilerleme = temizIlerleme;
        if (temizProje) girdi.proje = temizProje;
        await onHedefKaydet(null, girdi);
      } else {
        const deg: HedefDegisikligi = {};
        if (temizBaslik !== mevcutHedef.baslik) deg.baslik = temizBaslik;
        if (temizAciklama !== mevcutHedef.aciklama) deg.aciklama = temizAciklama;
        if (hedefDonem !== mevcutHedef.donem) deg.donem = hedefDonem;
        if (temizBas !== mevcutHedef.baslangic) deg.baslangic = temizBas;
        if (temizBit !== mevcutHedef.bitis) deg.bitis = temizBit;
        if (hedefOlcu !== mevcutHedef.olcu) deg.olcu = hedefOlcu;
        if (temizHedefDeger !== mevcutHedef.hedef_deger) deg.hedef_deger = temizHedefDeger;
        if (hedefOlcu === 'elle' && temizIlerleme !== undefined && temizIlerleme !== mevcutHedef.ilerleme) {
          deg.ilerleme = temizIlerleme;
        }
        if (temizProje !== mevcutHedef.proje) deg.proje = temizProje;
        if (hedefDurum !== mevcutHedef.durum) deg.durum = hedefDurum;
        if (Object.keys(deg).length > 0) {
          await onHedefKaydet(mevcutHedef.id, deg);
        }
      }
      onKapat();
    } catch (err) {
      setHata(err instanceof Error && err.message ? err.message : 'Kaydedilemedi.');
    } finally {
      setKaydediliyor(false);
    }
  };

  const formGonder = async (olay: FormEvent) => {
    olay.preventDefault();
    if (kaydediliyor) return;
    if (tur === 'gorev') {
      await gorevGonder();
    } else if (tur === 'etkinlik') {
      await etkinlikGonder();
    } else {
      await hedefGonder();
    }
  };

  const silmeBaslat = () => {
    if (tur === 'etkinlik' && mevcutEtkinlik?.tekrar !== null) {
      setOnayDurumu('kapsam-sil');
    } else {
      setOnayDurumu('sil');
    }
  };

  const silOnayla = async (kapsam?: EtkinlikKapsami) => {
    if (yeniMi || !mevcutOge) return;
    setKaydediliyor(true);
    setHata(null);
    try {
      await onSil(tur, mevcutOge.id, kapsam);
      setOnayDurumu(null);
      onKapat();
    } catch (err) {
      setHata(err instanceof Error && err.message ? err.message : 'Silinemedi.');
    } finally {
      setKaydediliyor(false);
    }
  };

  const gorevDurumHizliDegis = async (yeniDurum: GorevDurumu) => {
    if (!mevcutGorev || kaydediliyor) return;
    setKaydediliyor(true);
    setHata(null);
    try {
      await onGorevKaydet(mevcutGorev.id, { durum: yeniDurum });
      onKapat();
    } catch (err) {
      setHata(err instanceof Error && err.message ? err.message : 'Güncellenemedi.');
    } finally {
      setKaydediliyor(false);
    }
  };

  const calismaBaslatTikla = async () => {
    if (!mevcutGorev || kaydediliyor) return;
    setKaydediliyor(true);
    setHata(null);
    try {
      await onCalismaBaslat(mevcutGorev.id);
    } catch (err) {
      setHata(err instanceof Error && err.message ? err.message : 'Sayaç başlatılamadı.');
    } finally {
      setKaydediliyor(false);
    }
  };

  const seciliOlcuBilgisi = OLCU_SECENEKLERI.find((o) => o.deger === hedefOlcu)!;
  const saatSeciliMi =
    tur === 'gorev'
      ? Boolean(gorevSaat.trim())
      : tur === 'etkinlik'
        ? !etkinlikTumGun && Boolean(etkinlikBaslangic.trim())
        : false;

  const hatirlatAlani = (alanId: string) => (
    <div className="takvim-alan">
      <label className="takvim-alan__etiket" htmlFor={alanId}>
        Hatırlat
      </label>
      <select
        id={alanId}
        className="takvim-secim"
        value={hatirlatSecimDegeri(hatirlat)}
        disabled={!saatSeciliMi}
        onChange={(e) => setHatirlat(hatirlatDegerinden(e.target.value))}
      >
        <option value="">
          {varsayilanHatirlatDk !== null
            ? `Varsayılan (${sureMetni(varsayilanHatirlatDk)} önce)`
            : 'Varsayılan (kapalı)'}
        </option>
        <option value="kapali">Kapalı</option>
        {hatirlatSecenekDakikalari.map((dk) => (
          <option key={dk} value={String(dk)}>
            {hatirlatSecenekEtiketi(dk)}
          </option>
        ))}
      </select>
    </div>
  );

  return createPortal(
    <div
      className="tk-katman takvim-duzen__perde"
      role="dialog"
      aria-modal="true"
      aria-label={baslikMetni}
      onClick={(olay) => {
        if (olay.target === olay.currentTarget) onKapat();
      }}
    >
      <div className="takvim-duzen__panel">
        <div className="takvim-duzen__tutamac" aria-hidden="true" />

        <div className="takvim-duzen__baslik-cubuk">
          <div className="takvim-duzen__baslik-sol">
            <h2 className="takvim-duzen__baslik">{baslikMetni}</h2>
            {koken ? (
              <span className="takvim-koken" data-koken={koken}>
                {KOKEN_ETIKETI[koken]}
              </span>
            ) : null}
          </div>
          <button
            type="button"
            className="takvim-duzen__kapat"
            aria-label="Kapat"
            onClick={onKapat}
          >
            <TakvimIkonu ad="x" />
          </button>
        </div>

        {oneriMi ? (
          <div className="takvim-duzen__oneri-not" role="note">
            Bu bir öneri. Onaylamak ya da reddetmek için takvim görünümünü kullanabilirsin.
          </div>
        ) : null}

        <form id={formId} className="takvim-duzen__govde" onSubmit={formGonder} noValidate>
          {yeniMi ? (
            <div className="takvim-duzen__sekmeler" role="group" aria-label="Öğe türü">
              {(['gorev', 'etkinlik', 'hedef'] as TakvimOgeTuru[]).map((t) => {
                const secili = tur === t;
                const etiket = t === 'gorev' ? 'Görev' : t === 'etkinlik' ? 'Etkinlik' : 'Hedef';
                return (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={secili}
                    className={
                      secili
                        ? 'takvim-duzen__sekme takvim-duzen__sekme--secili'
                        : 'takvim-duzen__sekme'
                    }
                    onClick={() => {
                      setTur(t);
                      setHata(null);
                    }}
                  >
                    {etiket}
                  </button>
                );
              })}
            </div>
          ) : null}

          {hata ? (
            <p className="takvim-duzen__hata" role="alert">
              {hata}
            </p>
          ) : null}

          <div className="takvim-alan">
            <label className="takvim-alan__etiket" htmlFor={`${formId}-baslik`}>
              Başlık
            </label>
            <input
              id={`${formId}-baslik`}
              type="text"
              className="takvim-girdi"
              value={baslik}
              onChange={(e) => {
                setBaslik(e.target.value);
                if (hata) setHata(null);
              }}
              placeholder="Başlık yaz…"
            />
          </div>

          <div className="takvim-alan">
            <label className="takvim-alan__etiket" htmlFor={`${formId}-aciklama`}>
              Açıklama
            </label>
            <textarea
              id={`${formId}-aciklama`}
              className="takvim-metin-alani"
              value={aciklama}
              onChange={(e) => setAciklama(e.target.value)}
              placeholder="Notlar, sayfa numaraları…"
            />
          </div>

          {/* ===== GÖREV ALANLARI ===== */}
          {tur === 'gorev' ? (
            <>
              {mevcutGorev ? (
                <div className="takvim-duzen__bilgi">
                  <span>Çalışılan süre</span>
                  <strong>{sureMetni(mevcutGorev.calisilan_dk)}</strong>
                </div>
              ) : null}

              <div className="takvim-alan">
                <span className="takvim-alan__etiket">Adımlar</span>
                <div className="takvim-adimlar">
                  {adimlar.map((adim, indeks) => (
                    <div key={indeks} className="takvim-adim">
                      <label className="takvim-adim__isaret">
                        <input
                          type="checkbox"
                          checked={adim.tamam}
                          aria-label={`Adımı tamamla: ${adim.metin || `Adım ${indeks + 1}`}`}
                          onChange={(e) => adimDegistir(indeks, { tamam: e.target.checked })}
                        />
                      </label>
                      <input
                        type="text"
                        aria-label={`Adım ${indeks + 1}`}
                        className={
                          adim.tamam
                            ? 'takvim-girdi takvim-adim__girdi takvim-adim__girdi--tamam'
                            : 'takvim-girdi takvim-adim__girdi'
                        }
                        value={adim.metin}
                        onChange={(e) => adimDegistir(indeks, { metin: e.target.value })}
                      />
                      <button
                        type="button"
                        className="takvim-adim__sil"
                        aria-label={`Adımı sil: ${adim.metin || `Adım ${indeks + 1}`}`}
                        onClick={() => adimSil(indeks)}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  <div className="takvim-adim__yeni">
                    <input
                      type="text"
                      className="takvim-girdi"
                      aria-label="Yeni adım"
                      placeholder="Yeni adım ekle…"
                      value={yeniAdimMetni}
                      onChange={(e) => setYeniAdimMetni(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          adimEkle();
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="takvim-duzen__dugme takvim-duzen__dugme--sade"
                      onClick={adimEkle}
                    >
                      Adım ekle
                    </button>
                  </div>
                </div>
              </div>

              <div className="takvim-ikili">
                <div className="takvim-alan">
                  <label className="takvim-alan__etiket" htmlFor={`${formId}-gorev-gun`}>
                    Gün
                  </label>
                  <input
                    id={`${formId}-gorev-gun`}
                    type="date"
                    className="takvim-girdi"
                    value={gorevGun}
                    onChange={(e) => setGorevGun(e.target.value)}
                  />
                </div>
                <div className="takvim-alan">
                  <label className="takvim-alan__etiket" htmlFor={`${formId}-gorev-saat`}>
                    Saat
                  </label>
                  <input
                    id={`${formId}-gorev-saat`}
                    type="time"
                    className="takvim-girdi"
                    value={gorevSaat}
                    onChange={(e) => setGorevSaat(e.target.value)}
                  />
                </div>
              </div>

              <div className="takvim-alan">
                <label className="takvim-alan__etiket" htmlFor={`${formId}-gorev-sure`}>
                  Süre (dakika)
                </label>
                <div className="takvim-sure-secici">
                  {HAZIR_SURELER.map((dk) => {
                    const secili = gorevSure === String(dk);
                    return (
                      <button
                        key={dk}
                        type="button"
                        aria-pressed={secili}
                        className={
                          secili
                            ? 'takvim-sure-dugme takvim-sure-dugme--secili'
                            : 'takvim-sure-dugme'
                        }
                        onClick={() => setGorevSure(secili ? '' : String(dk))}
                      >
                        {dk} dk
                      </button>
                    );
                  })}
                  <input
                    id={`${formId}-gorev-sure`}
                    type="number"
                    min={5}
                    max={1440}
                    className="takvim-girdi takvim-sure-serbest"
                    placeholder="dk"
                    value={gorevSure}
                    onChange={(e) => setGorevSure(e.target.value)}
                  />
                </div>
              </div>

              <div className="takvim-ikili">
                <div className="takvim-alan">
                  <label className="takvim-alan__etiket" htmlFor={`${formId}-gorev-son-gun`}>
                    Son gün
                  </label>
                  <input
                    id={`${formId}-gorev-son-gun`}
                    type="date"
                    className="takvim-girdi"
                    value={gorevSonGun}
                    onChange={(e) => setGorevSonGun(e.target.value)}
                  />
                </div>
                <div className="takvim-alan">
                  <label className="takvim-alan__etiket" htmlFor={`${formId}-proje`}>
                    Proje
                  </label>
                  <select
                    id={`${formId}-proje`}
                    className="takvim-secim"
                    value={proje}
                    onChange={(e) => setProje(e.target.value)}
                  >
                    <option value="">Proje yok</option>
                    {gosterilecekProjeler.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.ad}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="takvim-ikili">
                <div className="takvim-alan">
                  <label className="takvim-alan__etiket" htmlFor={`${formId}-gorev-hedef`}>
                    Hedef
                  </label>
                  <select
                    id={`${formId}-gorev-hedef`}
                    className="takvim-secim"
                    value={gorevHedef}
                    onChange={(e) => setGorevHedef(e.target.value)}
                  >
                    <option value="">Hedef yok</option>
                    {acikHedefler.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.baslik}
                      </option>
                    ))}
                  </select>
                </div>
                {mevcutGorev ? (
                  <div className="takvim-alan">
                    <label className="takvim-alan__etiket" htmlFor={`${formId}-gorev-durum`}>
                      Durum
                    </label>
                    <select
                      id={`${formId}-gorev-durum`}
                      className="takvim-secim"
                      value={gorevDurum}
                      onChange={(e) => setGorevDurum(e.target.value as GorevDurumu)}
                    >
                      <option value="acik">Açık</option>
                      <option value="tamam">Tamamlandı</option>
                      <option value="iptal">İptal</option>
                    </select>
                  </div>
                ) : null}
              </div>

              {hatirlatAlani(`${formId}-gorev-hatirlat`)}
            </>
          ) : null}

          {/* ===== ETKİNLİK ALANLARI ===== */}
          {tur === 'etkinlik' ? (
            <>
              <Anahtar
                id={`${formId}-tum-gun`}
                etiket="Tüm gün"
                acik={etkinlikTumGun}
                onDegis={setEtkinlikTumGun}
              />

              <div className="takvim-alan">
                <label className="takvim-alan__etiket" htmlFor={`${formId}-etkinlik-tarih`}>
                  Gün
                </label>
                <input
                  id={`${formId}-etkinlik-tarih`}
                  type="date"
                  className="takvim-girdi"
                  value={etkinlikTarih}
                  onChange={(e) => setEtkinlikTarih(e.target.value)}
                />
              </div>

              {!etkinlikTumGun ? (
                <div className="takvim-ikili">
                  <div className="takvim-alan">
                    <label className="takvim-alan__etiket" htmlFor={`${formId}-etkinlik-bas`}>
                      Başlangıç
                    </label>
                    <input
                      id={`${formId}-etkinlik-bas`}
                      type="time"
                      className="takvim-girdi"
                      value={etkinlikBaslangic}
                      onChange={(e) => setEtkinlikBaslangic(e.target.value)}
                    />
                  </div>
                  <div className="takvim-alan">
                    <label className="takvim-alan__etiket" htmlFor={`${formId}-etkinlik-bit`}>
                      Bitiş
                    </label>
                    <input
                      id={`${formId}-etkinlik-bit`}
                      type="time"
                      className="takvim-girdi"
                      value={etkinlikBitis}
                      onChange={(e) => setEtkinlikBitis(e.target.value)}
                    />
                  </div>
                </div>
              ) : null}

              <div className="takvim-ikili">
                <div className="takvim-alan">
                  <label className="takvim-alan__etiket" htmlFor={`${formId}-etkinlik-tekrar`}>
                    Tekrar
                  </label>
                  <select
                    id={`${formId}-etkinlik-tekrar`}
                    className="takvim-secim"
                    value={etkinlikTekrar}
                    onChange={(e) => setEtkinlikTekrar(e.target.value as '' | TekrarTuru)}
                  >
                    {TEKRAR_SECENEKLERI.map((s) => (
                      <option key={s.deger || 'yok'} value={s.deger}>
                        {s.etiket}
                      </option>
                    ))}
                  </select>
                </div>
                {etkinlikTekrar ? (
                  <div className="takvim-alan">
                    <label className="takvim-alan__etiket" htmlFor={`${formId}-etkinlik-son`}>
                      Tekrar son günü
                    </label>
                    <input
                      id={`${formId}-etkinlik-son`}
                      type="date"
                      className="takvim-girdi"
                      value={etkinlikSon}
                      onChange={(e) => setEtkinlikSon(e.target.value)}
                    />
                  </div>
                ) : null}
              </div>

              <div className="takvim-ikili">
                <div className="takvim-alan">
                  <label className="takvim-alan__etiket" htmlFor={`${formId}-etkinlik-proje`}>
                    Proje
                  </label>
                  <select
                    id={`${formId}-etkinlik-proje`}
                    className="takvim-secim"
                    value={proje}
                    onChange={(e) => setProje(e.target.value)}
                  >
                    <option value="">Proje yok</option>
                    {gosterilecekProjeler.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.ad}
                      </option>
                    ))}
                  </select>
                </div>
                {hatirlatAlani(`${formId}-etkinlik-hatirlat`)}
              </div>
            </>
          ) : null}

          {/* ===== HEDEF ALANLARI ===== */}
          {tur === 'hedef' ? (
            <>
              <div className="takvim-alan">
                <label className="takvim-alan__etiket" htmlFor={`${formId}-hedef-donem`}>
                  Dönem
                </label>
                <select
                  id={`${formId}-hedef-donem`}
                  className="takvim-secim"
                  value={hedefDonem}
                  onChange={(e) => donemDegisti(e.target.value as HedefDonemi)}
                >
                  <option value="hafta">Bu hafta</option>
                  <option value="ay">Bu ay</option>
                  <option value="serbest">Serbest</option>
                </select>
              </div>

              <div className="takvim-ikili">
                <div className="takvim-alan">
                  <label className="takvim-alan__etiket" htmlFor={`${formId}-hedef-bas`}>
                    Başlangıç
                  </label>
                  <input
                    id={`${formId}-hedef-bas`}
                    type="date"
                    className="takvim-girdi"
                    value={hedefBaslangic}
                    onChange={(e) => setHedefBaslangic(e.target.value)}
                  />
                </div>
                <div className="takvim-alan">
                  <label className="takvim-alan__etiket" htmlFor={`${formId}-hedef-bit`}>
                    Bitiş
                  </label>
                  <input
                    id={`${formId}-hedef-bit`}
                    type="date"
                    className="takvim-girdi"
                    value={hedefBitis}
                    onChange={(e) => setHedefBitis(e.target.value)}
                  />
                </div>
              </div>

              <div className="takvim-ikili">
                <div className="takvim-alan">
                  <label className="takvim-alan__etiket" htmlFor={`${formId}-hedef-olcu`}>
                    Ölçü
                  </label>
                  <select
                    id={`${formId}-hedef-olcu`}
                    className="takvim-secim"
                    value={hedefOlcu}
                    onChange={(e) => olcuDegisti(e.target.value as HedefOlcusu)}
                  >
                    {OLCU_SECENEKLERI.map((o) => (
                      <option key={o.deger} value={o.deger}>
                        {o.etiket}
                      </option>
                    ))}
                  </select>
                </div>

                {hedefOlcu !== 'gorev' ? (
                  <div className="takvim-alan">
                    <label className="takvim-alan__etiket" htmlFor={`${formId}-hedef-deger`}>
                      Hedef ({seciliOlcuBilgisi.birim})
                    </label>
                    <input
                      id={`${formId}-hedef-deger`}
                      type="number"
                      min={hedefOlcu === 'sure' ? 0.5 : 1}
                      step={hedefOlcu === 'sure' ? '0.5' : '1'}
                      className="takvim-girdi"
                      value={hedefDeger}
                      onChange={(e) => setHedefDeger(e.target.value)}
                      placeholder={seciliOlcuBilgisi.birim}
                    />
                  </div>
                ) : null}
              </div>

              {hedefOlcu === 'elle' ? (
                <div className="takvim-alan">
                  <label className="takvim-alan__etiket" htmlFor={`${formId}-hedef-ilerleme`}>
                    İlerleme (adet)
                  </label>
                  <input
                    id={`${formId}-hedef-ilerleme`}
                    type="number"
                    min={0}
                    className="takvim-girdi"
                    value={hedefIlerleme}
                    onChange={(e) => setHedefIlerleme(e.target.value)}
                  />
                </div>
              ) : null}

              <div className="takvim-ikili">
                <div className="takvim-alan">
                  <label className="takvim-alan__etiket" htmlFor={`${formId}-hedef-proje`}>
                    {hedefOlcu === 'kelime' ? 'Yazım projesi (zorunlu)' : 'Proje'}
                  </label>
                  <select
                    id={`${formId}-hedef-proje`}
                    className="takvim-secim"
                    value={proje}
                    onChange={(e) => setProje(e.target.value)}
                  >
                    <option value="">
                      {hedefOlcu === 'kelime' ? 'Yazım projesi seç…' : 'Proje yok'}
                    </option>
                    {gosterilecekProjeler.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.ad}
                      </option>
                    ))}
                  </select>
                </div>

                {mevcutHedef ? (
                  <div className="takvim-alan">
                    <label className="takvim-alan__etiket" htmlFor={`${formId}-hedef-durum`}>
                      Durum
                    </label>
                    <select
                      id={`${formId}-hedef-durum`}
                      className="takvim-secim"
                      value={hedefDurum}
                      onChange={(e) => setHedefDurum(e.target.value as 'acik' | 'birakildi')}
                    >
                      <option value="acik">Açık</option>
                      <option value="birakildi">Bırakıldı</option>
                    </select>
                  </div>
                ) : null}
              </div>
            </>
          ) : null}

          {tur !== 'hedef' && cakisanOge ? (
            <div className="takvim-duzen__cakisma" role="status">
              “{cakisanOge.baslik}” ile çakışıyor. Saatini değiştirebilir veya ikisini de tutabilirsin.
            </div>
          ) : tur !== 'hedef' && !saatSeciliMi ? (
            <p className="takvim-duzen__not">Saat seçilince hatırlatıcı etkinleşir.</p>
          ) : null}
        </form>

        {/* ===== ONAY / KAPSAM KUTULARI ===== */}
        {onayDurumu === 'sil' ? (
          <div className="takvim-duzen__onay" role="alertdialog" aria-label="Silme onayı">
            <p className="takvim-duzen__onay-metin">Bu öğeyi silmek istediğinden emin misin?</p>
            <div className="takvim-duzen__onay-dugmeler">
              <button
                type="button"
                className="takvim-duzen__dugme takvim-duzen__dugme--ana"
                onClick={() => silOnayla()}
                disabled={kaydediliyor}
              >
                Evet, sil
              </button>
              <button
                type="button"
                className="takvim-duzen__dugme takvim-duzen__dugme--sade"
                onClick={() => setOnayDurumu(null)}
                disabled={kaydediliyor}
              >
                Vazgeç
              </button>
            </div>
          </div>
        ) : null}

        {onayDurumu === 'kapsam-kaydet' ? (
          <div className="takvim-duzen__onay" role="alertdialog" aria-label="Tekrarlı etkinlik kapsamı">
            <p className="takvim-duzen__onay-metin">
              Bu tekrarlı bir etkinlik. Değişiklik nasıl uygulansın?
            </p>
            <div className="takvim-duzen__onay-dugmeler">
              <button
                type="button"
                className="takvim-duzen__dugme takvim-duzen__dugme--ana"
                onClick={() => kapsamliEtkinlikKaydet({ kapsam: 'bu', gun: tekrarGunu })}
                disabled={kaydediliyor}
              >
                Yalnızca bu gün
              </button>
              <button
                type="button"
                className="takvim-duzen__dugme takvim-duzen__dugme--sade"
                onClick={() => kapsamliEtkinlikKaydet({ kapsam: 'tumu' })}
                disabled={kaydediliyor}
              >
                Tümü
              </button>
              <button
                type="button"
                className="takvim-duzen__dugme takvim-duzen__dugme--sade"
                onClick={() => setOnayDurumu(null)}
                disabled={kaydediliyor}
              >
                Vazgeç
              </button>
            </div>
          </div>
        ) : null}

        {onayDurumu === 'kapsam-sil' ? (
          <div className="takvim-duzen__onay" role="alertdialog" aria-label="Tekrarlı etkinlik silme kapsamı">
            <p className="takvim-duzen__onay-metin">
              Bu tekrarlı bir etkinlik. Nasıl silinsin?
            </p>
            <div className="takvim-duzen__onay-dugmeler">
              <button
                type="button"
                className="takvim-duzen__dugme takvim-duzen__dugme--ana"
                onClick={() => silOnayla({ kapsam: 'bu', gun: tekrarGunu })}
                disabled={kaydediliyor}
              >
                Yalnızca bu gün
              </button>
              <button
                type="button"
                className="takvim-duzen__dugme takvim-duzen__dugme--sade"
                onClick={() => silOnayla({ kapsam: 'tumu' })}
                disabled={kaydediliyor}
              >
                Tümü
              </button>
              <button
                type="button"
                className="takvim-duzen__dugme takvim-duzen__dugme--sade"
                onClick={() => setOnayDurumu(null)}
                disabled={kaydediliyor}
              >
                Vazgeç
              </button>
            </div>
          </div>
        ) : null}

        {/* ===== ALT DÜĞME ÇUBUĞU ===== */}
        <div className="takvim-duzen__alt">
          <div className="takvim-duzen__alt-sol">
            {!yeniMi && tur === 'gorev' && mevcutGorev ? (
              <>
                <button
                  type="button"
                  className="takvim-duzen__dugme takvim-duzen__dugme--sade"
                  onClick={calismaBaslatTikla}
                  disabled={kaydediliyor}
                >
                  Başla
                </button>
                {mevcutGorev.durum !== 'tamam' ? (
                  <button
                    type="button"
                    className="takvim-duzen__dugme takvim-duzen__dugme--onay"
                    onClick={() => gorevDurumHizliDegis('tamam')}
                    disabled={kaydediliyor}
                  >
                    Tamamla
                  </button>
                ) : (
                  <button
                    type="button"
                    className="takvim-duzen__dugme takvim-duzen__dugme--sade"
                    onClick={() => gorevDurumHizliDegis('acik')}
                    disabled={kaydediliyor}
                  >
                    Yeniden aç
                  </button>
                )}
              </>
            ) : null}
            {!yeniMi ? (
              <button
                type="button"
                className="takvim-duzen__dugme takvim-duzen__dugme--sade takvim-duzen__sil-dugme"
                onClick={silmeBaslat}
                disabled={kaydediliyor}
              >
                Sil
              </button>
            ) : null}
          </div>

          <div className="takvim-duzen__alt-sag">
            <button
              type="button"
              className="takvim-duzen__dugme takvim-duzen__dugme--sade"
              onClick={onKapat}
              disabled={kaydediliyor}
            >
              Vazgeç
            </button>
            <button
              type="submit"
              form={formId}
              className="takvim-duzen__dugme takvim-duzen__dugme--ana"
              disabled={kaydediliyor}
            >
              {kaydediliyor ? 'Kaydediliyor…' : 'Kaydet'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

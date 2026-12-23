import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import type {
  EtkinlikGirdisi,
  GorevGirdisi,
  Hatirlatma,
  HedefGirdisi,
  TakvimAyarlari,
  TakvimOgeTuru,
  TekrarTuru,
} from '../../api';
import { hizliEkleAyristir } from './hizliEkleAyristir';
import { TakvimIkonu } from './takvimIkonlari';
import {
  dakikaSaat,
  gecerliSaat,
  GUN_ADLARI,
  gunEkle,
  haftaBasi,
  haftaninGunu,
  kisaTarih,
  saatDakika,
  sureMetni,
} from './tarih';
import type { HizliEkleOzellikleri } from './tipler';
import { VARSAYILAN_TAKVIM_AYARLARI } from './useTakvim';
import './takvim-belirtec.css';
import './duzenleyici.css';

const TURLER: Array<{ deger: TakvimOgeTuru; etiket: string }> = [
  { deger: 'gorev', etiket: 'Görev' },
  { deger: 'etkinlik', etiket: 'Etkinlik' },
  { deger: 'hedef', etiket: 'Hedef' },
];

const TEKRAR_SECENEKLERI: Array<{ deger: '' | TekrarTuru; etiket: string }> = [
  { deger: '', etiket: 'Tek sefer' },
  { deger: 'gunluk', etiket: 'Her gün' },
  { deger: 'haftalik', etiket: 'Her hafta' },
  { deger: 'iki-haftalik', etiket: 'İki haftada bir' },
  { deger: 'aylik', etiket: 'Her ay' },
];

const HATIRLAT_DAKIKALARI = [0, 5, 10, 15, 30, 60] as const;

type CipTonu = 'pembe' | 'yesil' | 'seftali' | 'sade';

const PARCA_TONU: Record<'gun' | 'saat' | 'sure' | 'tekrar' | 'proje', CipTonu> = {
  gun: 'pembe',
  saat: 'seftali',
  sure: 'sade',
  tekrar: 'pembe',
  proje: 'yesil',
};

function hatirlatSecimDegeri(h: Hatirlatma): string {
  if (h === null) return '';
  return String(h);
}

function hatirlatDegerinden(v: string): Hatirlatma {
  if (v === '') return null;
  if (v === 'kapali') return 'kapali';
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export type HizliEkleTamOzellikleri = HizliEkleOzellikleri & {
  ayarlar?: TakvimAyarlari;
};

export function HizliEkle({
  acik,
  varsayilan,
  projeler,
  bugun,
  ayarlar,
  onGorevEkle,
  onEtkinlikEkle,
  onHedefEkle,
  onAyrintili,
  onKapat,
}: HizliEkleTamOzellikleri) {
  const formId = useId();
  const [metin, setMetin] = useState('');
  const [elleTur, setElleTur] = useState<TakvimOgeTuru | null>(null);
  const [gun, setGun] = useState('');
  const [saat, setSaat] = useState('');
  const [sure, setSure] = useState('');
  const [proje, setProje] = useState('');
  const [hatirlat, setHatirlat] = useState<Hatirlatma>(null);
  const [tekrar, setTekrar] = useState<'' | TekrarTuru>('');
  const [adimlarMetni, setAdimlarMetni] = useState('');
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const girdiRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!acik) return;
    setMetin('');
    setElleTur(null);
    setGun(varsayilan?.gun ?? '');
    setSaat(varsayilan?.saat ?? '');
    setSure('');
    setProje(varsayilan?.proje ?? '');
    setHatirlat(null);
    setTekrar('');
    setAdimlarMetni('');
    setHata(null);
    setKaydediliyor(false);
    girdiRef.current?.focus();
  }, [acik, varsayilan?.gun, varsayilan?.saat, varsayilan?.proje]);

  useEffect(() => {
    if (!acik) return;
    const tusDinle = (olay: KeyboardEvent) => {
      if (olay.key === 'Escape') {
        olay.preventDefault();
        onKapat();
      }
    };
    window.addEventListener('keydown', tusDinle);
    return () => window.removeEventListener('keydown', tusDinle);
  }, [acik, onKapat]);

  const sonuc = useMemo(
    () => hizliEkleAyristir(metin, bugun, projeler),
    [metin, bugun, projeler],
  );

  if (!acik) return null;

  const varsayilanHatirlatDk =
    ayarlar !== undefined
      ? ayarlar.etkinlik_hatirlat_dk
      : VARSAYILAN_TAKVIM_AYARLARI.etkinlik_hatirlat_dk;

  const etkinTur: TakvimOgeTuru =
    elleTur ?? (sonuc.tur !== 'gorev' ? sonuc.tur : (varsayilan?.tur ?? 'gorev'));

  const etkinGun = gun.trim() || null;
  const etkinSaat = saat.trim() || null;
  const etkinProje = proje || null;
  const etkinTekrar: TekrarTuru | null = tekrar || null;
  const saatSeciliMi = Boolean(etkinSaat);
  const aktifProjeler = projeler.filter((p) => !p.arsivli || p.id === proje);

  const metinDegisti = (yeniMetin: string) => {
    const yeniSonuc = hizliEkleAyristir(yeniMetin, bugun, projeler);
    setMetin(yeniMetin);
    if (hata) setHata(null);

    if (yeniSonuc.gun) {
      setGun(yeniSonuc.gun);
    } else if (sonuc.gun && gun === sonuc.gun) {
      setGun(varsayilan?.gun ?? '');
    }

    if (yeniSonuc.saat) {
      setSaat(yeniSonuc.saat);
    } else if (sonuc.saat && saat === sonuc.saat) {
      setSaat(varsayilan?.saat ?? '');
    }

    if (yeniSonuc.sure !== null) {
      setSure(String(yeniSonuc.sure));
    } else if (sonuc.sure !== null && sure === String(sonuc.sure)) {
      setSure('');
    }

    if (yeniSonuc.proje) {
      setProje(yeniSonuc.proje);
    } else if (sonuc.proje && proje === sonuc.proje) {
      setProje(varsayilan?.proje ?? '');
    }

    if (yeniSonuc.tekrar) {
      setTekrar(yeniSonuc.tekrar);
    } else if (sonuc.tekrar && tekrar === sonuc.tekrar) {
      setTekrar('');
    }
  };

  const tarihsizBirak = () => {
    setGun('');
    setSaat('');
    setTekrar('');
    if (hata) setHata(null);
  };

  // Gösterilecek çipler: ayrıştırılanlar + metinle ezilmemiş ön değerler
  const gorunenCipler: Array<{ anahtar: string; ton: CipTonu; metin: string }> = [];
  if (!sonuc.gun && varsayilan?.gun && gun === varsayilan.gun) {
    gorunenCipler.push({
      anahtar: 'var-gun',
      ton: PARCA_TONU.gun,
      metin: `${GUN_ADLARI[haftaninGunu(varsayilan.gun)]} ${kisaTarih(varsayilan.gun, bugun)}`,
    });
  }
  if (!sonuc.saat && varsayilan?.saat && saat === varsayilan.saat) {
    gorunenCipler.push({
      anahtar: 'var-saat',
      ton: PARCA_TONU.saat,
      metin: varsayilan.saat,
    });
  }
  if (!sonuc.proje && varsayilan?.proje && proje === varsayilan.proje) {
    const p = projeler.find((x) => x.id === varsayilan.proje);
    gorunenCipler.push({
      anahtar: 'var-proje',
      ton: PARCA_TONU.proje,
      metin: `#${p ? p.id : varsayilan.proje}`,
    });
  }
  sonuc.parcalar.forEach((p, idx) => {
    gorunenCipler.push({
      anahtar: `parca-${idx}-${p.tur}`,
      ton: PARCA_TONU[p.tur],
      metin: p.metin,
    });
  });

  const ekle = async (olay: FormEvent) => {
    olay.preventDefault();
    if (kaydediliyor) return;
    const baslik = sonuc.baslik.trim();
    if (!baslik) {
      setHata('Lütfen bir başlık yaz.');
      return;
    }

    let temizSure: number | null = null;
    if (sure.trim() !== '') {
      const sayi = Number(sure.trim());
      if (!Number.isFinite(sayi) || sayi < 1 || sayi > 1440) {
        setHata('Süre 1 ile 1440 dakika arasında olmalı.');
        return;
      }
      temizSure = Math.round(sayi);
    }

    if (etkinSaat && !gecerliSaat(etkinSaat)) {
      setHata('Geçerli bir başlangıç saati gir (SS:DD).');
      return;
    }
    if (
      etkinTur === 'etkinlik' &&
      etkinSaat &&
      temizSure !== null &&
      saatDakika(etkinSaat) + temizSure > 1440
    ) {
      setHata('Bitiş aynı gün içinde olmalı.');
      return;
    }

    const adimlar = adimlarMetni
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .map((m) => ({ metin: m, tamam: false }));

    setKaydediliyor(true);
    setHata(null);
    try {
      if (etkinTur === 'gorev') {
        const girdi: GorevGirdisi = { baslik };
        if (etkinGun) girdi.gun = etkinGun;
        if (etkinSaat) girdi.saat = etkinSaat;
        if (temizSure !== null) girdi.sure = temizSure;
        if (etkinProje) girdi.proje = etkinProje;
        if (adimlar.length > 0) girdi.adimlar = adimlar;
        if (etkinSaat && hatirlat !== null) girdi.hatirlat = hatirlat;
        await onGorevEkle(girdi);
      } else if (etkinTur === 'etkinlik') {
        const tarih = etkinGun ?? bugun;
        const girdi: EtkinlikGirdisi = { baslik, tarih };
        if (etkinSaat) {
          girdi.baslangic = etkinSaat;
          if (sonuc.bitisSaati && saat === sonuc.saat) {
            girdi.bitis = sonuc.bitisSaati;
          } else if (temizSure !== null) {
            girdi.bitis = dakikaSaat(saatDakika(etkinSaat) + temizSure);
          } else {
            girdi.bitis = null;
          }
          if (hatirlat !== null) girdi.hatirlat = hatirlat;
        } else {
          girdi.baslangic = null;
          girdi.bitis = null;
        }
        if (etkinTekrar) girdi.tekrar = etkinTekrar;
        if (etkinProje) girdi.proje = etkinProje;
        await onEtkinlikEkle(girdi);
      } else {
        const refGun = etkinGun ?? bugun;
        const bas = haftaBasi(refGun);
        const girdi: HedefGirdisi = {
          baslik,
          donem: 'hafta',
          baslangic: bas,
          bitis: gunEkle(bas, 6),
          olcu: 'gorev',
        };
        if (etkinProje) girdi.proje = etkinProje;
        await onHedefEkle(girdi);
      }
      onKapat();
    } catch (err) {
      setHata(err instanceof Error && err.message ? err.message : 'Eklenemedi.');
    } finally {
      setKaydediliyor(false);
    }
  };

  const ayrintiliAc = () => {
    onAyrintili({
      tur: etkinTur,
      ...(etkinGun ? { gun: etkinGun } : {}),
      ...(etkinSaat ? { saat: etkinSaat } : {}),
      ...(etkinProje ? { proje: etkinProje } : {}),
      ...(sonuc.baslik.trim() ? { baslik: sonuc.baslik.trim() } : {}),
    });
  };

  return createPortal(
    <div
      className="tk-katman takvim-hizli__perde"
      role="dialog"
      aria-modal="true"
      aria-label="Hızlı ekle"
      onClick={(olay) => {
        if (olay.target === olay.currentTarget) onKapat();
      }}
    >
      <form className="takvim-hizli__kutu" onSubmit={ekle}>
        <div className="takvim-hizli__baslik-cubuk">
          <h2 className="takvim-hizli__baslik">Hızlı ekle</h2>
          <button
            type="button"
            className="takvim-duzen__kapat"
            aria-label="Kapat"
            onClick={onKapat}
          >
            <TakvimIkonu ad="x" />
          </button>
        </div>

        <div className="takvim-duzen__sekmeler" role="group" aria-label="Öğe türü">
          {TURLER.map((t) => {
            const secili = etkinTur === t.deger;
            return (
              <button
                key={t.deger}
                type="button"
                aria-pressed={secili}
                className={
                  secili
                    ? 'takvim-duzen__sekme takvim-duzen__sekme--secili'
                    : 'takvim-duzen__sekme'
                }
                onClick={() => setElleTur(t.deger)}
              >
                {t.etiket}
              </button>
            );
          })}
        </div>

        <input
          ref={girdiRef}
          type="text"
          className="takvim-hizli__girdi"
          aria-label="Hızlı ekleme metni"
          placeholder="Yarın 14.00 tez yaz 90 dk #tez"
          value={metin}
          onChange={(olay) => metinDegisti(olay.target.value)}
        />

        {gorunenCipler.length > 0 ? (
          <div className="takvim-hizli__cipler" aria-label="Anlaşılan bilgiler">
            {gorunenCipler.map((c) => (
              <span key={c.anahtar} className={`takvim-hizli__cip takvim-hizli__cip--${c.ton}`}>
                {c.metin}
              </span>
            ))}
          </div>
        ) : null}

        {etkinTur !== 'hedef' ? (
          <>
            <div className="takvim-uclu">
              <div className="takvim-alan">
                <label className="takvim-alan__etiket" htmlFor={`${formId}-tarih`}>
                  Tarih
                </label>
                <input
                  id={`${formId}-tarih`}
                  type="date"
                  className="takvim-girdi"
                  value={gun}
                  onChange={(e) => setGun(e.target.value)}
                />
              </div>
              <div className="takvim-alan">
                <label className="takvim-alan__etiket" htmlFor={`${formId}-baslangic`}>
                  Başlangıç
                </label>
                <input
                  id={`${formId}-baslangic`}
                  type="time"
                  className="takvim-girdi"
                  value={saat}
                  onChange={(e) => setSaat(e.target.value)}
                />
              </div>
              <div className="takvim-alan">
                <label className="takvim-alan__etiket" htmlFor={`${formId}-sure`}>
                  Süre (dk)
                </label>
                <input
                  id={`${formId}-sure`}
                  type="number"
                  min={1}
                  max={1440}
                  className="takvim-girdi"
                  placeholder="dk"
                  value={sure}
                  onChange={(e) => setSure(e.target.value)}
                />
              </div>
            </div>

            <div className="takvim-ikili">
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
                  {aktifProjeler.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.ad}
                    </option>
                  ))}
                </select>
              </div>
              <div className="takvim-alan">
                <label className="takvim-alan__etiket" htmlFor={`${formId}-hatirlat`}>
                  Hatırlat
                </label>
                <select
                  id={`${formId}-hatirlat`}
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
                  {HATIRLAT_DAKIKALARI.map((dk) => (
                    <option key={dk} value={String(dk)}>
                      {dk === 0 ? 'Başlangıçta' : `${sureMetni(dk)} önce`}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {etkinTur === 'etkinlik' || sonuc.tekrar !== null ? (
              <div className="takvim-alan">
                <label className="takvim-alan__etiket" htmlFor={`${formId}-tekrar`}>
                  Tekrar
                </label>
                <select
                  id={`${formId}-tekrar`}
                  className="takvim-secim"
                  value={tekrar}
                  onChange={(e) => setTekrar(e.target.value as '' | TekrarTuru)}
                >
                  {TEKRAR_SECENEKLERI.map((s) => (
                    <option key={s.deger || 'yok'} value={s.deger}>
                      {s.etiket}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {etkinTur === 'gorev' ? (
              <div className="takvim-alan">
                <label className="takvim-alan__etiket" htmlFor={`${formId}-adimlar`}>
                  Alt adımlar
                </label>
                <input
                  id={`${formId}-adimlar`}
                  type="text"
                  className="takvim-girdi"
                  placeholder="Okuma, not çıkarma, özet"
                  value={adimlarMetni}
                  onChange={(e) => setAdimlarMetni(e.target.value)}
                />
              </div>
            ) : null}

            {!saatSeciliMi ? (
              <p className="takvim-duzen__not">Saat seçilince hatırlatıcı etkinleşir.</p>
            ) : null}
          </>
        ) : (
          <div className="takvim-ikili">
            <div className="takvim-alan">
              <label className="takvim-alan__etiket" htmlFor={`${formId}-hedef-tarih`}>
                Tarih
              </label>
              <input
                id={`${formId}-hedef-tarih`}
                type="date"
                className="takvim-girdi"
                value={gun}
                onChange={(e) => setGun(e.target.value)}
              />
            </div>
            <div className="takvim-alan">
              <label className="takvim-alan__etiket" htmlFor={`${formId}-hedef-proje`}>
                Proje
              </label>
              <select
                id={`${formId}-hedef-proje`}
                className="takvim-secim"
                value={proje}
                onChange={(e) => setProje(e.target.value)}
              >
                <option value="">Proje yok</option>
                {aktifProjeler.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.ad}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {hata ? (
          <p className="takvim-hizli__hata" role="alert">
            {hata}
          </p>
        ) : null}

        <div className="takvim-hizli__alt">
          <div className="takvim-hizli__alt-sol">
            {etkinTur === 'gorev' ? (
              <button
                type="button"
                className="takvim-duzen__dugme takvim-duzen__dugme--sessiz"
                onClick={tarihsizBirak}
                disabled={kaydediliyor}
              >
                Tarihsiz bırak
              </button>
            ) : null}
            <button
              type="button"
              className="takvim-duzen__dugme takvim-duzen__dugme--sade"
              onClick={ayrintiliAc}
              disabled={kaydediliyor}
            >
              Ayrıntılı düzenle
            </button>
          </div>
          <div className="takvim-hizli__alt-sag">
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
              className="takvim-duzen__dugme takvim-duzen__dugme--ana"
              disabled={kaydediliyor}
            >
              {kaydediliyor ? 'Kaydediliyor…' : 'Kaydet'}
            </button>
          </div>
        </div>
      </form>
    </div>,
    document.body,
  );
}

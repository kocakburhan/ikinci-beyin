import { useEffect, useState, type RefObject } from 'react';
import type { Proje } from '../../api';
import { KAYNAK_TURLERI, type KaynakTuru } from '../../api/kaynaklar';
import { Dugme } from '../../bilesenler';
import { KAYNAK_TURU_ETIKETLERI } from './kutuphaneYardimcilari';

export type AramaModu = 'liste' | 'icerik' | 'notlar' | 'vurgular';
export type DurumFiltresi = 'tumu' | 'tamamlandi' | 'kismi' | 'hazirlaniyor' | 'hata';
export type ListeSekmesi = 'tumu' | 'favoriler' | 'kunye_eksik';
export type SiralamaSecenegi = 'varsayilan' | 'baslik' | 'yil';

export const ARAMA_MODU_ETIKETLERI: Record<AramaModu, string> = {
  liste: 'Kaynaklar',
  icerik: 'İçerik',
  notlar: 'Notlarım',
  vurgular: 'Altını çizdiklerim',
};

export const DURUM_FILTRESI_ETIKETLERI: Record<DurumFiltresi, string> = {
  tumu: 'Tümü',
  tamamlandi: 'İşlendi',
  kismi: 'Kısmen işlendi',
  hazirlaniyor: 'Hazırlanıyor',
  hata: 'İşlem başarısız',
};

export const SIRALAMA_ETIKETLERI: Record<SiralamaSecenegi, string> = {
  varsayilan: 'Son eklenen',
  baslik: 'Başlık A–Z',
  yil: 'Yıl ↓',
};

const DURUM_FILTRELERI: DurumFiltresi[] = [
  'tumu',
  'tamamlandi',
  'kismi',
  'hazirlaniyor',
  'hata',
];

const ARAMA_YER_TUTUCULARI: Record<AramaModu, string> = {
  liste: 'Başlık veya yazar ara…',
  icerik: 'Kaynak içeriklerinde ara…',
  notlar: 'Notlarında ara…',
  vurgular: 'Altını çizdiklerinde ara…',
};

function Ikon({ d, className = 'ktp-ikon' }: { d: string; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className}>
      <path d={d} />
    </svg>
  );
}

const IKON_YOLLARI = {
  kitaplik: 'M3 4h4v16H3z M3 7h4M10 4h3v16h-3z M15 5l3-1 4 15-3 1zM10 16h3',
  arti: 'M5 12h14M12 5v14',
  arama: 'M17 10A7 7 0 1 1 3 10a7 7 0 1 1 14 0M15 15l6 6',
  asagi: 'M6 9l6 6 6-6',
  klasor: 'M2 6q0-2 2-2h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2Z',
  filtre:
    'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  siralama: 'M7 20V4L3 8M17 4v16l4-4',
  kapat: 'M6 6l12 12M6 18 18 6',
};

export interface KutuphaneUstCubukOzellikleri {
  ozetMetni: string;
  aramaMetni: string;
  onAramaMetniDegisti: (deger: string) => void;
  aramaKutusuRef: RefObject<HTMLInputElement | null>;
  aramaModu: AramaModu;
  onAramaModuDegisti: (mod: AramaModu) => void;
  projeler: Proje[];
  projeFiltresi: string;
  onProjeFiltresiDegisti: (projeId: string) => void;
  turFiltresi: KaynakTuru | 'tumu';
  durumFiltresi: DurumFiltresi;
  onFiltreleriUygula: (tur: KaynakTuru | 'tumu', durum: DurumFiltresi) => void;
  onTurTemizle: () => void;
  onDurumTemizle: () => void;
  onKaynakEkle: () => void;
}

export function KutuphaneUstCubuk({
  ozetMetni,
  aramaMetni,
  onAramaMetniDegisti,
  aramaKutusuRef,
  aramaModu,
  onAramaModuDegisti,
  projeler,
  projeFiltresi,
  onProjeFiltresiDegisti,
  turFiltresi,
  durumFiltresi,
  onFiltreleriUygula,
  onTurTemizle,
  onDurumTemizle,
  onKaynakEkle,
}: KutuphaneUstCubukOzellikleri) {
  const [filtreAcik, setFiltreAcik] = useState(false);
  const [taslakTur, setTaslakTur] = useState<KaynakTuru | 'tumu'>(turFiltresi);
  const [taslakDurum, setTaslakDurum] = useState<DurumFiltresi>(durumFiltresi);

  const seciliProjeAdi =
    projeler.find((proje) => proje.id === projeFiltresi)?.ad ?? 'Tüm projeler';
  const filtreEtkin = turFiltresi !== 'tumu' || durumFiltresi !== 'tumu';

  useEffect(() => {
    if (!filtreAcik) return;
    const tusDinle = (olay: KeyboardEvent) => {
      if (olay.key === 'Escape') {
        olay.stopPropagation();
        setFiltreAcik(false);
      }
    };
    window.addEventListener('keydown', tusDinle);
    return () => window.removeEventListener('keydown', tusDinle);
  }, [filtreAcik]);

  function filtreDiyalogunuAc() {
    setTaslakTur(turFiltresi);
    setTaslakDurum(durumFiltresi);
    setFiltreAcik(true);
  }

  function filtreleriOnayla() {
    onFiltreleriUygula(taslakTur, taslakDurum);
    setFiltreAcik(false);
  }

  function filtreleriTemizle() {
    setTaslakTur('tumu');
    setTaslakDurum('tumu');
    onFiltreleriUygula('tumu', 'tumu');
    setFiltreAcik(false);
  }

  return (
    <>
      <header className="ktp-baslik-cubugu">
        <Ikon d={IKON_YOLLARI.kitaplik} className="ktp-ikon ktp-logo" />
        <h1 id="kutuphane-sayfa-baslik" className="ktp-baslik">
          Kütüphane
        </h1>
        <span className="ktp-sayac">{ozetMetni}</span>
        <div className="ktp-esnek" />
        <button
          type="button"
          className="ktp-ekle-dugme"
          aria-label="Kaynak ekle"
          onClick={onKaynakEkle}
        >
          <Ikon d={IKON_YOLLARI.arti} />
          <span className="ktp-ekle-dugme-metin">Kaynak ekle</span>
        </button>
      </header>

      <div className="ktp-cubuk">
        <div className="ktp-arama">
          <Ikon d={IKON_YOLLARI.arama} />
          <input
            ref={aramaKutusuRef}
            type="search"
            aria-label="Kaynaklarda ara"
            placeholder={ARAMA_YER_TUTUCULARI[aramaModu]}
            value={aramaMetni}
            onChange={(e) => onAramaMetniDegisti(e.target.value)}
            className="ktp-arama-girdi"
          />
          {aramaMetni ? (
            <button
              type="button"
              aria-label="Aramayı temizle"
              className="ktp-arama-temizle"
              onClick={() => {
                onAramaMetniDegisti('');
                aramaKutusuRef.current?.focus();
              }}
            >
              <Ikon d={IKON_YOLLARI.kapat} className="ktp-ikon ktp-ikon-kucuk" />
            </button>
          ) : null}
          <label className="ktp-secim">
            <span className="ktp-secim-metin">{ARAMA_MODU_ETIKETLERI[aramaModu]}</span>
            <Ikon d={IKON_YOLLARI.asagi} className="ktp-ikon ktp-secim-ok" />
            <select
              aria-label="Arama kapsamı"
              value={aramaModu}
              onChange={(e) => {
                onAramaModuDegisti(e.target.value as AramaModu);
                aramaKutusuRef.current?.focus();
              }}
            >
              <option value="liste">Kaynaklar</option>
              <option value="icerik">İçerik</option>
              <option value="notlar">Notlarım</option>
              <option value="vurgular">Altını çizdiklerim</option>
            </select>
          </label>
        </div>

        <label className="ktp-secim">
          <Ikon d={IKON_YOLLARI.klasor} />
          <span className="ktp-secim-metin">{seciliProjeAdi}</span>
          <Ikon d={IKON_YOLLARI.asagi} className="ktp-ikon ktp-secim-ok" />
          <select
            aria-label="Projeye göre süz"
            value={projeFiltresi}
            onChange={(e) => onProjeFiltresiDegisti(e.target.value)}
          >
            <option value="">Tüm projeler</option>
            {projeler.map((proje) => (
              <option key={proje.id} value={proje.id}>
                {proje.ad}
              </option>
            ))}
          </select>
        </label>

        {aramaModu === 'liste' ? (
          <button
            type="button"
            className={`ktp-filtre-dugme ${filtreEtkin ? 'etkin' : ''}`}
            aria-haspopup="dialog"
            aria-expanded={filtreAcik}
            onClick={filtreDiyalogunuAc}
          >
            <Ikon d={IKON_YOLLARI.filtre} />
            <span>Filtreler</span>
            {filtreEtkin ? <span className="ktp-filtre-nokta" aria-hidden="true" /> : null}
          </button>
        ) : null}
      </div>

      {aramaModu === 'liste' && filtreEtkin ? (
        <div className="ktp-cipler" aria-label="Etkin filtreler">
          {turFiltresi !== 'tumu' ? (
            <button
              type="button"
              className="ktp-cip-dugme"
              aria-label={`${KAYNAK_TURU_ETIKETLERI[turFiltresi]} filtresini kaldır`}
              onClick={onTurTemizle}
            >
              <span>{KAYNAK_TURU_ETIKETLERI[turFiltresi]}</span>
              <Ikon d={IKON_YOLLARI.kapat} className="ktp-ikon ktp-ikon-kucuk" />
            </button>
          ) : null}
          {durumFiltresi !== 'tumu' ? (
            <button
              type="button"
              className="ktp-cip-dugme"
              aria-label={`${DURUM_FILTRESI_ETIKETLERI[durumFiltresi]} filtresini kaldır`}
              onClick={onDurumTemizle}
            >
              <span>{DURUM_FILTRESI_ETIKETLERI[durumFiltresi]}</span>
              <Ikon d={IKON_YOLLARI.kapat} className="ktp-ikon ktp-ikon-kucuk" />
            </button>
          ) : null}
        </div>
      ) : null}

      {filtreAcik ? (
        <div
          className="ktp-filtre-ortu"
          onClick={(e) => {
            if (e.target === e.currentTarget) setFiltreAcik(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ktp-filtre-baslik"
            className="ktp-filtre-diyalog"
          >
            <div className="ktp-filtre-baslik-satiri">
              <h2 id="ktp-filtre-baslik" className="ktp-filtre-baslik">
                Filtreler
              </h2>
              <button
                type="button"
                aria-label="Filtreleri kapat"
                className="ktp-filtre-kapat"
                onClick={() => setFiltreAcik(false)}
              >
                <Ikon d={IKON_YOLLARI.kapat} />
              </button>
            </div>

            <div>
              <h3 className="ktp-filtre-bolum-baslik">Kaynak türü</h3>
              <div
                role="group"
                aria-label="Kaynak türüne göre süz"
                className="ktp-secenekler"
              >
                <button
                  type="button"
                  aria-pressed={taslakTur === 'tumu'}
                  className={`ktp-secenek-dugme ${taslakTur === 'tumu' ? 'aktif' : ''}`}
                  onClick={() => setTaslakTur('tumu')}
                >
                  Tümü
                </button>
                {KAYNAK_TURLERI.map((tur) => (
                  <button
                    key={tur}
                    type="button"
                    aria-pressed={taslakTur === tur}
                    className={`ktp-secenek-dugme ${taslakTur === tur ? 'aktif' : ''}`}
                    onClick={() => setTaslakTur(tur)}
                  >
                    {KAYNAK_TURU_ETIKETLERI[tur]}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <h3 className="ktp-filtre-bolum-baslik">İşlenme durumu</h3>
              <div
                role="group"
                aria-label="İşlenme durumuna göre süz"
                className="ktp-secenekler"
              >
                {DURUM_FILTRELERI.map((durum) => (
                  <button
                    key={durum}
                    type="button"
                    aria-pressed={taslakDurum === durum}
                    className={`ktp-secenek-dugme ${taslakDurum === durum ? 'aktif' : ''}`}
                    onClick={() => setTaslakDurum(durum)}
                  >
                    {DURUM_FILTRESI_ETIKETLERI[durum]}
                  </button>
                ))}
              </div>
            </div>

            <div className="ktp-filtre-eylemler">
              <Dugme type="button" tur="sade" onClick={filtreleriTemizle}>
                Temizle
              </Dugme>
              <Dugme type="button" onClick={filtreleriOnayla}>
                Uygula
              </Dugme>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

export interface KutuphaneListeAraclariOzellikleri {
  sekme: ListeSekmesi;
  onSekmeDegisti: (sekme: ListeSekmesi) => void;
  tumuSayisi: number;
  favoriSayisi: number;
  kunyeEksikSayisi: number;
  siralama: SiralamaSecenegi;
  onSiralamaDegisti: (siralama: SiralamaSecenegi) => void;
}

export function KutuphaneListeAraclari({
  sekme,
  onSekmeDegisti,
  tumuSayisi,
  favoriSayisi,
  kunyeEksikSayisi,
  siralama,
  onSiralamaDegisti,
}: KutuphaneListeAraclariOzellikleri) {
  const sekmeler: { kimlik: ListeSekmesi; etiket: string; sayi: number }[] = [
    { kimlik: 'tumu', etiket: 'Tümü', sayi: tumuSayisi },
    { kimlik: 'favoriler', etiket: 'Favoriler', sayi: favoriSayisi },
    { kimlik: 'kunye_eksik', etiket: 'Künye eksik', sayi: kunyeEksikSayisi },
  ];

  return (
    <div className="ktp-araclar">
      <div className="ktp-sekmeler" role="group" aria-label="Kaynak süzgeçleri">
        {sekmeler.map((oge) => {
          const aktif = sekme === oge.kimlik;
          return (
            <button
              key={oge.kimlik}
              type="button"
              aria-pressed={aktif}
              className={`ktp-sekme ${aktif ? 'aktif' : ''}`}
              onClick={() => onSekmeDegisti(oge.kimlik)}
            >
              <span>{oge.etiket}</span>
              <small className="ktp-sekme-sayi">{oge.sayi}</small>
            </button>
          );
        })}
      </div>

      <label className="ktp-secim">
        <Ikon d={IKON_YOLLARI.siralama} />
        <span className="ktp-secim-metin">{SIRALAMA_ETIKETLERI[siralama]}</span>
        <Ikon d={IKON_YOLLARI.asagi} className="ktp-ikon ktp-secim-ok" />
        <select
          aria-label="Sıralama"
          value={siralama}
          onChange={(e) => onSiralamaDegisti(e.target.value as SiralamaSecenegi)}
        >
          <option value="varsayilan">Son eklenen</option>
          <option value="baslik">Başlık A–Z</option>
          <option value="yil">Yıl ↓</option>
        </select>
      </label>
    </div>
  );
}

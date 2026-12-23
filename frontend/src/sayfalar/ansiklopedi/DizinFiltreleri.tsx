import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { Proje } from '../../api/tipler';
import { WikiTipIkonu } from './SayfaKarti';
import type { WikiDurumu, WikiGorunum, WikiSiralama, WikiTipi } from './tipler';
import {
  TURKCE_ALFABE,
  WIKI_DURUMLARI,
  WIKI_TIPLERI,
  WIKI_TIP_HARITASI,
} from './yardimcilar';

export interface DurumSayaclari {
  tumu: number;
  onayli: number;
  taslak: number;
  eskimis: number;
}

export interface TipSayaclari {
  tumu: number;
  tipler: Record<WikiTipi, number>;
}

const SIRALAMA_SECENEKLERI: readonly { deger: WikiSiralama; etiket: string }[] = [
  { deger: 'baslik', etiket: 'Başlık A–Z' },
  { deger: 'guncelleme', etiket: 'Son güncelleme' },
  { deger: 'kaynak', etiket: 'Kaynak sayısı' },
];

export function GorunumSecici({
  gorunum,
  onDegistir,
  kompakt = false,
}: {
  gorunum: WikiGorunum;
  onDegistir: (yeni: WikiGorunum) => void;
  kompakt?: boolean;
}) {
  return (
    <div role="group" aria-label="Görünüm" className="wiki-grup wiki-gorunum-secici">
      <button
        type="button"
        aria-label="Bağlantı haritası"
        title="Bağlantı haritası"
        aria-pressed={gorunum === 'harita'}
        onClick={() => onDegistir('harita')}
        className={gorunum === 'harita' ? 'aktif' : ''}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="wiki-ico wiki-ico--kucuk">
          <path d="M12 8a3 3 0 1 0 0-6 3 3 0 1 0 0 6ZM5 22a3 3 0 1 0 0-6 3 3 0 1 0 0 6ZM19 22a3 3 0 1 0 0-6 3 3 0 1 0 0 6ZM6 16l5-8m2 0 5 8M8 19h8" />
        </svg>
        {!kompakt ? <span>Harita</span> : null}
      </button>

      <button
        type="button"
        aria-label="Kartlar"
        title="Kartlar"
        aria-pressed={gorunum === 'kart'}
        onClick={() => onDegistir('kart')}
        className={gorunum === 'kart' ? 'aktif' : ''}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="wiki-ico wiki-ico--kucuk">
          <path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" />
        </svg>
        {!kompakt ? <span>Kartlar</span> : null}
      </button>

      <button
        type="button"
        aria-label="Liste"
        title="Liste"
        aria-pressed={gorunum === 'liste'}
        onClick={() => onDegistir('liste')}
        className={gorunum === 'liste' ? 'aktif' : ''}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="wiki-ico wiki-ico--kucuk">
          <path d="M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12" />
        </svg>
        {!kompakt ? <span>Liste</span> : null}
      </button>
    </div>
  );
}

export interface DizinKontrolCubuguOzellikleri {
  aramaGirdisi: string;
  onAramaDegistir: (deger: string) => void;
  projeId: string;
  projeler: readonly Proje[];
  onProjeDegistir: (projeId: string | null) => void;
  tip: WikiTipi | null;
  tipSayaclari: TipSayaclari | null;
  onTipSec: (tip: WikiTipi | null) => void;
  durum: WikiDurumu | null;
  durumSayaclari: DurumSayaclari | null;
  onDurumDegistir: (durum: WikiDurumu | null) => void;
  harf: string | null;
  harfSayaclari: ReadonlyMap<string, number> | null;
  onHarfSec: (harf: string | null) => void;
  kayitAktif: boolean;
  kayitSayisi: number;
  onKayitToggle: () => void;
  onTemizle: () => void;
  gorunum: WikiGorunum;
  onGorunumDegistir: (gorunum: WikiGorunum) => void;
}

export function DizinKontrolCubugu({
  aramaGirdisi,
  onAramaDegistir,
  projeId,
  projeler,
  onProjeDegistir,
  tip,
  tipSayaclari,
  onTipSec,
  durum,
  durumSayaclari,
  onDurumDegistir,
  harf,
  harfSayaclari,
  onHarfSec,
  kayitAktif,
  kayitSayisi,
  onKayitToggle,
  onTemizle,
  gorunum,
  onGorunumDegistir,
}: DizinKontrolCubuguOzellikleri) {
  const [filtreAcik, setFiltreAcik] = useState(false);
  const sariciRef = useRef<HTMLDivElement | null>(null);
  const dugmeRef = useRef<HTMLButtonElement | null>(null);

  const etkinFiltreSayisi =
    (tip ? 1 : 0) +
    (projeId ? 1 : 0) +
    (durum ? 1 : 0) +
    (harf ? 1 : 0) +
    (kayitAktif ? 1 : 0);

  const paneliKapat = useCallback((odagiGeriVer = false) => {
    setFiltreAcik(false);
    if (odagiGeriVer) {
      dugmeRef.current?.focus();
    }
  }, []);

  useEffect(() => {
    if (!filtreAcik) return;

    const tusaBasildi = (olay: KeyboardEvent) => {
      if (olay.key === 'Escape') {
        olay.preventDefault();
        paneliKapat(true);
      }
    };

    const disariTiklandi = (olay: PointerEvent) => {
      const hedef = olay.target as Node | null;
      if (hedef && sariciRef.current && !sariciRef.current.contains(hedef)) {
        paneliKapat(false);
      }
    };

    window.addEventListener('keydown', tusaBasildi);
    document.addEventListener('pointerdown', disariTiklandi);
    return () => {
      window.removeEventListener('keydown', tusaBasildi);
      document.removeEventListener('pointerdown', disariTiklandi);
    };
  }, [filtreAcik, paneliKapat]);

  const seciliProjeAdi =
    projeler.find((p) => p.id === projeId)?.ad ?? 'Tüm projeler';

  return (
    <section aria-label="Arama ve süzme" className="wiki-kontrol-cubugu">
      <div className="wiki-kontrol-cubugu__ana">
        <div className="wiki-arama">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="wiki-ico">
            <path d="M17 10A7 7 0 1 1 3 10a7 7 0 1 1 14 0M15 15l6 6" />
          </svg>
          <input
            type="search"
            aria-label="Ansiklopedide ara"
            placeholder="Başlık veya diğer adlarla ara…"
            value={aramaGirdisi}
            onChange={(e) => onAramaDegistir(e.target.value)}
          />
          {aramaGirdisi ? (
            <button
              type="button"
              aria-label="Aramayı temizle"
              onClick={() => onAramaDegistir('')}
              className="wiki-arama__temizle"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="wiki-ico wiki-ico--kucuk">
                <path d="M6 6l12 12M6 18 18 6" />
              </svg>
            </button>
          ) : null}
        </div>

        <div className="wiki-filtre-sarici" ref={sariciRef}>
          <button
            ref={dugmeRef}
            type="button"
            aria-expanded={filtreAcik}
            aria-controls="wiki-filtre-paneli"
            aria-haspopup="dialog"
            onClick={() => setFiltreAcik((acik) => !acik)}
            className={`wiki-kutu-dugme wiki-filtre-dugme ${
              etkinFiltreSayisi > 0 || filtreAcik ? 'aktif' : ''
            }`}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="wiki-ico wiki-ico--kucuk">
              <path d="M4 6h16M7 12h10M10 18h4" />
            </svg>
            <span>Süz</span>
            {etkinFiltreSayisi > 0 ? (
              <span
                className="wiki-filtre-dugme__sayac"
                aria-label={`${etkinFiltreSayisi} etkin süzme`}
              >
                {etkinFiltreSayisi}
              </span>
            ) : null}
          </button>

          {filtreAcik ? (
            <div
              className="wiki-filtre-kaplama"
              onClick={(olay) => {
                if (olay.target === olay.currentTarget) {
                  paneliKapat(false);
                }
              }}
            >
              <div
                id="wiki-filtre-paneli"
                role="dialog"
                aria-label="Süzmeler"
                className="wiki-filtre-panel"
              >
                <div className="wiki-filtre-panel__ust">
                  <h2>
                    Süzmeler
                    {etkinFiltreSayisi > 0 ? (
                      <span className="wiki-filtre-panel__ust-sayac">
                        {etkinFiltreSayisi}
                      </span>
                    ) : null}
                  </h2>
                  <div className="wiki-filtre-panel__ust-sag">
                    {etkinFiltreSayisi > 0 ? (
                      <button
                        type="button"
                        onClick={onTemizle}
                        className="wiki-temizle-dugme"
                      >
                        Temizle
                      </button>
                    ) : null}
                    <button
                      type="button"
                      aria-label="Kapat"
                      onClick={() => paneliKapat(true)}
                      className="wiki-kutu-dugme wiki-filtre-panel__kapat"
                    >
                      <svg aria-hidden="true" viewBox="0 0 24 24" className="wiki-ico wiki-ico--kucuk">
                        <path d="M6 6l12 12M6 18 18 6" />
                      </svg>
                    </button>
                  </div>
                </div>

                {/* Proje ve Kaydedilenler */}
                <div className="wiki-filtre-panel__satir">
                  <label className="wiki-secim wiki-filtre-panel__proje">
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="wiki-ico wiki-ico--kucuk">
                      <path d="M2 6q0-2 2-2h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2Z" />
                    </svg>
                    <span className="wiki-secim__metin">{seciliProjeAdi}</span>
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="wiki-ico wiki-ico--kucuk">
                      <path d="M6 9l6 6 6-6" />
                    </svg>
                    <select
                      aria-label="Projeye göre süz"
                      value={projeId}
                      onChange={(e) => onProjeDegistir(e.target.value || null)}
                    >
                      <option value="">Tüm projeler</option>
                      {projeler.map((proje) => (
                        <option key={proje.id} value={proje.id}>
                          {proje.ad}
                        </option>
                      ))}
                    </select>
                  </label>

                  <button
                    type="button"
                    aria-pressed={kayitAktif}
                    onClick={onKayitToggle}
                    className={`wiki-kutu-dugme wiki-filtre-panel__kayit ${
                      kayitAktif ? 'aktif' : ''
                    }`}
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="wiki-ico wiki-ico--kucuk">
                      <path d="M6 3h12q1 0 1 1v17l-7-5-7 5V4q0-1 1-1Z" />
                    </svg>
                    <span>Kaydedilenler</span>
                    <small>{kayitSayisi}</small>
                  </button>
                </div>

                {/* Madde türleri */}
                <div className="wiki-filtre-panel__bolum">
                  <div className="wiki-filtre-panel__etiket">Madde türü</div>
                  <div role="group" aria-label="Madde türü süzmesi" className="wiki-filtre-panel__turler">
                    <button
                      type="button"
                      aria-pressed={tip === null}
                      onClick={() => onTipSec(null)}
                      className={`wiki-filtre-cip ${tip === null ? 'aktif' : ''}`}
                    >
                      <span>Tümü</span>
                      {tipSayaclari ? <small>{tipSayaclari.tumu}</small> : null}
                    </button>
                    {WIKI_TIPLERI.map((tur) => {
                      const aktif = tip === tur.tip;
                      const adet = tipSayaclari ? tipSayaclari.tipler[tur.tip] : null;
                      return (
                        <button
                          key={tur.tip}
                          type="button"
                          aria-pressed={aktif}
                          onClick={() => onTipSec(aktif ? null : tur.tip)}
                          className={`wiki-filtre-cip ${aktif ? 'aktif' : ''}`}
                        >
                          <span className={`inline-flex wiki-tip-${tur.tip}`}>
                            <WikiTipIkonu tip={tur.tip} kucuk />
                          </span>
                          <span>{tur.cogul}</span>
                          {adet !== null ? <small>{adet}</small> : null}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Durum */}
                <div className="wiki-filtre-panel__bolum">
                  <div className="wiki-filtre-panel__etiket">Durum</div>
                  <div
                    role="group"
                    aria-label="Durum süzmesi"
                    className="wiki-grup wiki-filtre-panel__durum"
                  >
                    <button
                      type="button"
                      aria-pressed={durum === null}
                      onClick={() => onDurumDegistir(null)}
                      className={durum === null ? 'aktif' : ''}
                    >
                      Tümü
                      {durumSayaclari ? <small>{durumSayaclari.tumu}</small> : null}
                    </button>
                    {WIKI_DURUMLARI.map((secenek) => {
                      const aktif = durum === secenek.deger;
                      const adet = durumSayaclari ? durumSayaclari[secenek.deger] : null;
                      return (
                        <button
                          key={secenek.deger}
                          type="button"
                          aria-pressed={aktif}
                          onClick={() => onDurumDegistir(aktif ? null : secenek.deger)}
                          className={aktif ? 'aktif' : ''}
                        >
                          {secenek.etiket}
                          {adet !== null ? <small>{adet}</small> : null}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Baş harf (A–Z) */}
                <div className="wiki-filtre-panel__bolum">
                  <div className="wiki-filtre-panel__etiket">Baş harf</div>
                  <div
                    role="group"
                    aria-label="Baş harf süzmesi"
                    className="wiki-filtre-panel__harfler"
                  >
                    <button
                      type="button"
                      aria-pressed={harf === null}
                      onClick={() => onHarfSec(null)}
                      className={harf === null ? 'aktif' : ''}
                    >
                      Tümü
                    </button>
                    {TURKCE_ALFABE.map((h) => {
                      const aktif = harf === h;
                      const adet = harfSayaclari ? (harfSayaclari.get(h) ?? 0) : null;
                      const bos = adet === 0;
                      return (
                        <button
                          key={h}
                          type="button"
                          aria-pressed={aktif}
                          title={adet !== null ? `${h}: ${adet} madde` : h}
                          data-sayac={adet ?? undefined}
                          onClick={() => onHarfSec(aktif ? null : h)}
                          className={`${aktif ? 'aktif' : ''} ${bos && !aktif ? 'bos' : ''}`.trim()}
                        >
                          <span>{h}</span>
                          {adet !== null && adet > 0 ? (
                            <small aria-hidden="true">{adet}</small>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="wiki-filtre-panel__alt">
                  <Link
                    to="/degisiklikler"
                    onClick={() => paneliKapat(false)}
                    className="wiki-filtre-panel__baglanti"
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="wiki-ico wiki-ico--kucuk">
                      <path d="M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4" />
                    </svg>
                    <span>Değişiklikler</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => paneliKapat(true)}
                    className="wiki-kutu-dugme"
                  >
                    Tamam
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <GorunumSecici gorunum={gorunum} onDegistir={onGorunumDegistir} />
    </section>
  );
}

export function HarfSeridi({
  harf,
  harfSayaclari = null,
  mevcutHarfler = null,
  onSec,
}: {
  harf: string | null;
  harfSayaclari?: ReadonlyMap<string, number> | null;
  mevcutHarfler?: ReadonlySet<string> | null;
  onSec: (yeni: string | null) => void;
}) {
  return (
    <nav aria-label="Türkçe alfabe harf şeridi" className="wiki-alfabe">
      <button
        type="button"
        aria-pressed={harf === null}
        onClick={() => onSec(null)}
        className={harf === null ? 'aktif' : ''}
      >
        Tümü
      </button>
      {TURKCE_ALFABE.map((h) => {
        const aktif = harf === h;
        const adet = harfSayaclari ? (harfSayaclari.get(h) ?? 0) : null;
        const bos =
          adet !== null
            ? adet === 0
            : mevcutHarfler !== null && !mevcutHarfler.has(h);
        return (
          <button
            key={h}
            type="button"
            aria-pressed={aktif}
            title={adet !== null ? `${h}: ${adet} madde` : h}
            data-sayac={adet ?? undefined}
            onClick={() => onSec(aktif ? null : h)}
            className={`${aktif ? 'aktif' : ''} ${bos && !aktif ? 'bos' : ''}`.trim()}
          >
            {h}
          </button>
        );
      })}
    </nav>
  );
}

export interface SolTurRayiOzellikleri {
  tip: WikiTipi | null;
  tipSayaclari: TipSayaclari | null;
  onTipSec: (tip: WikiTipi | null) => void;
  kayitAktif: boolean;
  kayitSayisi: number;
  onKayitToggle: () => void;
}

export function SolTurRayi({
  tip,
  tipSayaclari,
  onTipSec,
  kayitAktif,
  kayitSayisi,
  onKayitToggle,
}: SolTurRayiOzellikleri) {
  return (
    <nav aria-label="Sayfa türleri" className="wiki-ray">
      <div className="wiki-ray__baslik">Madde türleri</div>

      <button
        type="button"
        aria-pressed={tip === null && !kayitAktif}
        onClick={() => onTipSec(null)}
        className={`wiki-ray__oge ${tip === null && !kayitAktif ? 'aktif' : ''}`}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="wiki-ico">
          <path d="M3 4h4v16H3z M3 7h4M10 4h3v16h-3z M15 5l3-1 4 15-3 1zM10 16h3" />
        </svg>
        <span>Tüm maddeler</span>
        {tipSayaclari ? (
          <span className="wiki-ray__sayac">{tipSayaclari.tumu}</span>
        ) : null}
      </button>

      {WIKI_TIPLERI.map((tur) => {
        const aktif = tip === tur.tip;
        return (
          <button
            key={tur.tip}
            type="button"
            aria-pressed={aktif}
            onClick={() => onTipSec(aktif ? null : tur.tip)}
            className={`wiki-ray__oge ${aktif ? 'aktif' : ''}`}
          >
            <span className={`inline-flex wiki-tip-${tur.tip}`}>
              <WikiTipIkonu tip={tur.tip} />
            </span>
            <span>{tur.cogul}</span>
            {tipSayaclari ? (
              <span className="wiki-ray__sayac">{tipSayaclari.tipler[tur.tip]}</span>
            ) : null}
          </button>
        );
      })}

      <hr />

      <button
        type="button"
        aria-pressed={kayitAktif}
        onClick={onKayitToggle}
        className={`wiki-ray__oge ${kayitAktif ? 'aktif' : ''}`}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="wiki-ico">
          <path d="M6 3h12q1 0 1 1v17l-7-5-7 5V4q0-1 1-1Z" />
        </svg>
        <span>Kaydedilenler</span>
        <span className="wiki-ray__sayac">{kayitSayisi}</span>
      </button>

      <Link to="/degisiklikler" className="wiki-ray__oge wiki-ray__oge--ikincil">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="wiki-ico">
          <path d="M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4" />
        </svg>
        <span>Değişiklikler</span>
      </Link>
    </nav>
  );
}

export interface AracCubuguOzellikleri {
  baslik: string;
  sonucSayisi: number | null;
  sira: WikiSiralama;
  onSiraDegistir: (sira: WikiSiralama) => void;
}

export function AracCubugu({
  baslik,
  sonucSayisi,
  sira,
  onSiraDegistir,
}: AracCubuguOzellikleri) {
  const seciliSiraEtiketi =
    SIRALAMA_SECENEKLERI.find((s) => s.deger === sira)?.etiket ?? 'Başlık A–Z';

  return (
    <div className="wiki-araclar">
      <div className="wiki-araclar__sol">
        <h2>{baslik}</h2>
        {sonucSayisi !== null ? (
          <span aria-live="polite" className="wiki-sayac-hap">
            {sonucSayisi}
          </span>
        ) : null}
      </div>

      <div className="wiki-araclar__sag">
        <label className="wiki-secim wiki-secim--sade">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="wiki-ico wiki-ico--kucuk">
            <path d="M7 20V4L3 8M17 4v16l4-4" />
          </svg>
          <span>{seciliSiraEtiketi}</span>
          <svg aria-hidden="true" viewBox="0 0 24 24" className="wiki-ico wiki-ico--kucuk">
            <path d="M6 9l6 6 6-6" />
          </svg>
          <select
            aria-label="Sıralama"
            value={sira}
            onChange={(e) => onSiraDegistir(e.target.value as WikiSiralama)}
          >
            {SIRALAMA_SECENEKLERI.map((secenek) => (
              <option key={secenek.deger} value={secenek.deger}>
                {secenek.etiket}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}

export interface AktifSuzmeCipleriOzellikleri {
  tip: WikiTipi | null;
  harf: string | null;
  durum: WikiDurumu | null;
  projeAdi: string | null;
  kayitAktif: boolean;
  aramaAktif: boolean;
  onTipKaldir: () => void;
  onHarfKaldir: () => void;
  onDurumKaldir: () => void;
  onProjeKaldir: () => void;
  onKayitKaldir: () => void;
  onTemizle: () => void;
}

export function AktifSuzmeCipleri({
  tip,
  harf,
  durum,
  projeAdi,
  kayitAktif,
  aramaAktif,
  onTipKaldir,
  onHarfKaldir,
  onDurumKaldir,
  onProjeKaldir,
  onKayitKaldir,
  onTemizle,
}: AktifSuzmeCipleriOzellikleri) {
  const cipler: Array<{ anahtar: string; etiket: string; kaldir: () => void }> = [];
  if (tip) {
    cipler.push({
      anahtar: 'tip',
      etiket: WIKI_TIP_HARITASI[tip].cogul,
      kaldir: onTipKaldir,
    });
  }
  if (harf) {
    cipler.push({ anahtar: 'harf', etiket: `Harf: ${harf}`, kaldir: onHarfKaldir });
  }
  if (durum) {
    const d = WIKI_DURUMLARI.find((x) => x.deger === durum);
    if (d) {
      cipler.push({ anahtar: 'durum', etiket: d.etiket, kaldir: onDurumKaldir });
    }
  }
  if (projeAdi) {
    cipler.push({ anahtar: 'proje', etiket: projeAdi, kaldir: onProjeKaldir });
  }
  if (kayitAktif) {
    cipler.push({
      anahtar: 'kayit',
      etiket: 'Kaydedilenler',
      kaldir: onKayitKaldir,
    });
  }

  if (cipler.length === 0 && !aramaAktif) {
    return null;
  }

  return (
    <div className="wiki-aktif-cipler" aria-label="Etkin süzmeler">
      {cipler.map((cip) => (
        <button
          key={cip.anahtar}
          type="button"
          onClick={cip.kaldir}
          className="wiki-aktif-cip"
        >
          <span>{cip.etiket}</span>
          <svg aria-hidden="true" viewBox="0 0 24 24" className="wiki-ico wiki-ico--kucuk">
            <path d="M6 6l12 12M6 18 18 6" />
          </svg>
        </button>
      ))}
      <button type="button" onClick={onTemizle} className="wiki-temizle-dugme">
        Süzmeleri temizle
      </button>
    </div>
  );
}

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ApiHatasi, projeOlustur, type Proje, type ProjeTuru } from '../../api';
import { ProjeIkonu } from './projeIkonlari';
import {
  PROJE_KIMLIK_DESENI,
  PROJE_TURLERI,
  PROJE_TURU_ETIKETLERI,
  PROJE_TURU_SIMGESI,
  projeKimligiOner,
} from './projeYardimcilari';
import './proje-belirtec.css';
import './projeler-ortak.css';
import './liste/liste.css';

export interface YeniProjeDiyaloguOzellikleri {
  acik: boolean;
  onKapat: () => void;
  onOlusturuldu: (proje: Proje) => void;
}

/**
 * Yeni proje oluşturma diyaloğu (demo: projectForm()).
 * Türkçe addan otomatik kısa ad önerir; kullanıcı elle değiştirebilir.
 */
export function YeniProjeDiyalogu({
  acik,
  onKapat,
  onOlusturuldu,
}: YeniProjeDiyaloguOzellikleri) {
  const [ad, setAd] = useState('');
  const [id, setId] = useState('');
  const [idElleDegisti, setIdElleDegisti] = useState(false);
  const [adresAcik, setAdresAcik] = useState(false);
  const [tur, setTur] = useState<ProjeTuru>('ders');
  const [yukleniyor, setYukleniyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const pencere = useRef<HTMLDialogElement>(null);
  const baslikId = useId();

  useEffect(() => {
    const p = pencere.current;
    if (!p || !acik) return;
    if (typeof p.showModal === 'function') p.showModal();
    else p.setAttribute('open', '');
    return () => {
      if (typeof p.close === 'function') p.close();
      else p.removeAttribute('open');
    };
  }, [acik]);

  if (!acik) return null;

  function adDegisti(yeniAd: string) {
    setAd(yeniAd);
    if (!idElleDegisti) {
      setId(projeKimligiOner(yeniAd));
    }
  }

  function idDegisti(yeniId: string) {
    setIdElleDegisti(true);
    setId(yeniId);
  }

  function sifirla() {
    setAd('');
    setId('');
    setIdElleDegisti(false);
    setAdresAcik(false);
    setTur('ders');
    setHata(null);
  }

  function sifirlaVeKapat() {
    if (yukleniyor) return;
    sifirla();
    onKapat();
  }

  async function gonder(olay: FormEvent) {
    olay.preventDefault();
    const temizAd = ad.trim();
    const temizId = id.trim();

    if (!temizAd) {
      setHata('Lütfen proje adını yaz.');
      return;
    }
    if (!PROJE_KIMLIK_DESENI.test(temizId) || temizId.length > 80) {
      setAdresAcik(true);
      setHata('Proje kısa adı yalnızca küçük İngilizce harf, rakam ve tire içerebilir.');
      return;
    }

    setYukleniyor(true);
    setHata(null);
    try {
      const yeni = await projeOlustur({ id: temizId, ad: temizAd, tur });
      sifirla();
      onOlusturuldu(yeni);
    } catch (err) {
      setHata(err instanceof ApiHatasi ? err.mesaj : 'Proje oluşturulamadı.');
    } finally {
      setYukleniyor(false);
    }
  }

  const temizOnizleme = id.trim();

  return (
    <dialog
      ref={pencere}
      aria-labelledby={baslikId}
      className="pj-katman pj-pencere"
      onClick={(e) => {
        if (e.target === e.currentTarget) sifirlaVeKapat();
      }}
      onCancel={(e) => {
        e.preventDefault();
        sifirlaVeKapat();
      }}
    >
      <div className="pj-pencere__bas">
        <h2 id={baslikId}>Yeni proje</h2>
        <button
          type="button"
          className="pj-kare"
          aria-label="Kapat"
          onClick={sifirlaVeKapat}
          disabled={yukleniyor}
        >
          <ProjeIkonu ad="x" />
        </button>
      </div>

      <form onSubmit={gonder} className="pj-form" noValidate>
        <label className="pj-form__alan">
          Proje adı
          <input
            type="text"
            value={ad}
            onChange={(e) => adDegisti(e.target.value)}
            maxLength={160}
            autoComplete="off"
            placeholder="Örn. Osmanlı Tarihi II"
          />
        </label>

        <span className="pj-form__etiket" id={`${baslikId}-tur`}>
          Tür
        </span>
        <div
          role="group"
          aria-labelledby={`${baslikId}-tur`}
          className="pj-turler"
        >
          {PROJE_TURLERI.map((secenek) => {
            const secili = tur === secenek;
            return (
              <button
                key={secenek}
                type="button"
                aria-pressed={secili}
                className={secili ? 'pj-dugme pj-aktif' : 'pj-dugme'}
                onClick={() => setTur(secenek)}
              >
                <ProjeIkonu ad={PROJE_TURU_SIMGESI[secenek]} />
                <span>{PROJE_TURU_ETIKETLERI[secenek]}</span>
              </button>
            );
          })}
        </div>

        <details
          className="pj-adres"
          open={adresAcik}
          onToggle={(e) => setAdresAcik(e.currentTarget.open)}
        >
          <summary>Proje adresi</summary>
          <label className="pj-form__alan">
            Kısa ad
            <input
              type="text"
              value={id}
              onChange={(e) => idDegisti(e.target.value)}
              maxLength={80}
              autoComplete="off"
              placeholder="osmanli-tarihi-ii"
            />
          </label>
        </details>

        {temizOnizleme ? (
          <div className="pj-kucuk">/projeler/{temizOnizleme}</div>
        ) : null}

        {hata ? (
          <div role="alert" className="pj-pencere__hata">
            {hata}
          </div>
        ) : null}

        <div className="pj-form__son">
          <button
            type="button"
            className="pj-vazgec"
            onClick={sifirlaVeKapat}
            disabled={yukleniyor}
          >
            Vazgeç
          </button>
          <button type="submit" className="pj-ana-dugme" disabled={yukleniyor}>
            {yukleniyor ? 'Oluşturuluyor…' : 'Projeyi oluştur'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

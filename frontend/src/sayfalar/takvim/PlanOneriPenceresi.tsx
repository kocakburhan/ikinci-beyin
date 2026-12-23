import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  PlanOnerisi,
  PlanOnerisiIstegi,
  PlanOnerisiOgesi,
  Proje,
  TakvimAyarlari,
} from '../../api';
import { TakvimIkonu } from './takvimIkonlari';
import { projeAdi, projeTonu, tonStili } from './takvimRenk';
import {
  dakikaSaat,
  goreliGun,
  haftaninGunu,
  KISA_GUN_ADLARI,
  saatDakika,
  sureMetni,
} from './tarih';

export interface PlanOneriPenceresiOzellikleri {
  acik: boolean;
  istek?: PlanOnerisiIstegi;
  ayarlar: TakvimAyarlari;
  projeler: readonly Proje[];
  bugun: string;
  onOneriAl: (istek?: PlanOnerisiIstegi) => Promise<PlanOnerisi | null>;
  onUygula: (oneriler: PlanOnerisiOgesi[]) => Promise<boolean>;
  onKapat: () => void;
}

export function PlanOneriPenceresi({
  acik,
  istek,
  ayarlar,
  projeler,
  bugun,
  onOneriAl,
  onUygula,
  onKapat,
}: PlanOneriPenceresiOzellikleri) {
  const [yukleniyor, setYukleniyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [plan, setPlan] = useState<PlanOnerisi | null>(null);
  const [seciliIdler, setSeciliIdler] = useState<ReadonlySet<string>>(new Set());
  const [uygulaniyor, setUygulaniyor] = useState(false);

  const yukle = useCallback(async () => {
    setYukleniyor(true);
    setHata(null);
    const sonuc = await onOneriAl(istek);
    if (sonuc) {
      setPlan(sonuc);
      setSeciliIdler(new Set(sonuc.oneriler.map((o) => o.id)));
    } else {
      setPlan(null);
      setHata('Plan önerisi alınamadı.');
    }
    setYukleniyor(false);
  }, [istek, onOneriAl]);

  useEffect(() => {
    if (!acik) return;
    void yukle();
  }, [acik, yukle]);

  useEffect(() => {
    if (!acik) return;
    const tusDinle = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onKapat();
    };
    window.addEventListener('keydown', tusDinle);
    return () => window.removeEventListener('keydown', tusDinle);
  }, [acik, onKapat]);

  if (!acik) return null;

  function secimDegistir(id: string) {
    setSeciliIdler((onceki) => {
      const yeni = new Set(onceki);
      if (yeni.has(id)) yeni.delete(id);
      else yeni.add(id);
      return yeni;
    });
  }

  async function uygula() {
    if (!plan || uygulaniyor) return;
    const secilenler = plan.oneriler.filter((o) => seciliIdler.has(o.id));
    if (secilenler.length === 0) {
      onKapat();
      return;
    }
    setUygulaniyor(true);
    const tamam = await onUygula(secilenler);
    setUygulaniyor(false);
    if (tamam) {
      onKapat();
    }
  }

  const ozetGunler = plan
    ? plan.gunler.filter((g) => g.planlanan_dk > 0).slice(0, 7)
    : [];

  return createPortal(
    <div
      className="tk-katman tk-diyalog-arka"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onKapat();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Plan önerisi"
        className="tk-diyalog"
      >
        <div className="tk-diyalog-ust">
          <h2>Plan önerisi</h2>
          <button
            type="button"
            className="tk-dugme tk-dugme--kare"
            aria-label="Kapat"
            onClick={onKapat}
          >
            <TakvimIkonu ad="x" />
          </button>
        </div>

        <p className="tk-diyalog-metin">
          {ayarlar.calisma_baslangic}–{ayarlar.calisma_bitis} arasında, mevcut planlarını
          koruyarak günde en fazla {sureMetni(ayarlar.gunluk_sinir_dk)} ayırdım. Onayından
          önce hiçbir şey değişmez.
        </p>

        {yukleniyor ? (
          <p role="status" className="tk-diyalog-metin">
            Uygun boşluklar hesaplanıyor…
          </p>
        ) : hata ? (
          <div className="tk-durum">
            <p role="alert" className="tk-uyari-metin">
              {hata}
            </p>
            <button
              type="button"
              className="tk-dugme tk-dugme--cerceve"
              onClick={() => void yukle()}
            >
              Tekrar dene
            </button>
          </div>
        ) : plan ? (
          <>
            {plan.oneriler.length === 0 && plan.yerlesmeyen.length === 0 ? (
              <p className="tk-bos">Plan bekleyen görev yok.</p>
            ) : (
              <>
                {plan.oneriler.map((o) => {
                  const pAd = projeAdi(o.proje, projeler);
                  const bitis = dakikaSaat(saatDakika(o.saat) + o.sure);
                  return (
                    <label
                      key={o.id}
                      className="tk-satir-liste"
                      style={tonStili(projeTonu(o.proje, projeler))}
                    >
                      <input
                        type="checkbox"
                        checked={seciliIdler.has(o.id)}
                        onChange={() => secimDegistir(o.id)}
                      />
                      <div className="tk-esne">
                        <div className="tk-satir-baslik">{o.baslik}</div>
                        <div className="tk-meta">
                          <i className="tk-nokta" aria-hidden="true" />
                          <span>{pAd ?? 'Genel'}</span>
                          <span>· {goreliGun(o.gun, bugun)}</span>
                          <span>
                            · {o.saat} – {bitis}
                          </span>
                        </div>
                      </div>
                    </label>
                  );
                })}

                {plan.yerlesmeyen.length > 0 ? (
                  <div className="tk-yerlesmeyen">
                    <h3>Yerleştirilemeyen görevler</h3>
                    {plan.yerlesmeyen.map((y) => (
                      <div key={y.id} className="tk-meta">
                        <strong>{y.baslik}</strong>
                        <span>· {y.neden}</span>
                      </div>
                    ))}
                  </div>
                ) : null}

                {ozetGunler.length > 0 ? (
                  <div className="tk-yuk-ozet" aria-label="Gün yükü özeti">
                    <h3>Gün yükü özeti</h3>
                    {ozetGunler.map((g) => {
                      const yuzde =
                        g.sinir_dk > 0 ? Math.min(100, (g.planlanan_dk / g.sinir_dk) * 100) : 0;
                      const asildi = g.planlanan_dk > g.sinir_dk;
                      return (
                        <div key={g.gun} className="tk-yuk-satir">
                          <span className="tk-yuk-gun">
                            {KISA_GUN_ADLARI[haftaninGunu(g.gun)]} {Number(g.gun.slice(8, 10))}
                          </span>
                          <div className="tk-yuk tk-esne">
                            <i
                              className={`tk-yuk-dolgu ${asildi ? 'tk-yuk-dolgu--asildi' : ''}`}
                              style={{ width: `${yuzde}%` }}
                            />
                          </div>
                          <span className={`tk-yuk-sure ${asildi ? 'tk-uyari-metin' : 'tk-soluk'}`}>
                            {sureMetni(g.planlanan_dk)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </>
            )}
          </>
        ) : null}

        <div className="tk-diyalog-alt">
          <button type="button" className="tk-dugme" onClick={onKapat}>
            Vazgeç
          </button>
          {plan && plan.oneriler.length > 0 ? (
            <button
              type="button"
              className="tk-dugme tk-dugme--ana"
              disabled={uygulaniyor}
              onClick={() => void uygula()}
            >
              Seçilenleri planla
            </button>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}

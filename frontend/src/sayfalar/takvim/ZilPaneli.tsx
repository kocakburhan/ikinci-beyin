import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import {
  ApiHatasi,
  ertelemeyiKaldir,
  hatirlatmalariGetir,
  type Proje,
  type TakvimHatirlatmasi,
} from '../../api';
import { TakvimIkonu } from './takvimIkonlari';
import { projeAdi, projeTonu, tonStili } from './takvimRenk';
import { bugun as istanbulGunu, goreliGun, simdikiSaat as istanbulSaati, sureMetni } from './tarih';
import type { OgeSecimi } from './tipler';

function hataMesaji(err: unknown, varsayilan: string): string {
  return err instanceof ApiHatasi ? err.mesaj : varsayilan;
}

function bildirimIzniKapaliMi(): boolean {
  return typeof Notification !== 'undefined' && Notification.permission !== 'granted';
}

function hatirlatmaZamaniMetni(h: TakvimHatirlatmasi, bugunGun: string): string {
  const an = new Date(h.zaman * 1000);
  const saat = istanbulSaati(an);
  if (h.ertelendi) {
    return `Ertelendi · ${saat}`;
  }
  const gun = istanbulGunu(an);
  const gunEtiketi = goreliGun(gun, bugunGun);
  const onceki = h.dk > 0 ? `${sureMetni(h.dk)} önce` : 'Başlangıçta';
  return `${gunEtiketi} ${saat} · ${onceki}`;
}

export interface ZilPaneliOzellikleri {
  acik: boolean;
  projeler: readonly Proje[];
  bugun: string;
  onOgeAc: (secim: OgeSecimi) => void;
  onDegisti?: (liste: TakvimHatirlatmasi[]) => void;
  onKapat: () => void;
}

export function ZilPaneli({
  acik,
  projeler,
  bugun,
  onOgeAc,
  onDegisti,
  onKapat,
}: ZilPaneliOzellikleri) {
  const [yukleniyor, setYukleniyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [liste, setListe] = useState<TakvimHatirlatmasi[]>([]);
  const [islemAnahtar, setIslemAnahtar] = useState<string | null>(null);

  const yukle = useCallback(async () => {
    setYukleniyor(true);
    setHata(null);
    try {
      const kayitlar = await hatirlatmalariGetir(7);
      setListe(kayitlar);
      onDegisti?.(kayitlar);
    } catch (err) {
      setHata(hataMesaji(err, 'Hatırlatmalar yüklenemedi.'));
    } finally {
      setYukleniyor(false);
    }
  }, [onDegisti]);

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

  async function ertelemeyiIptalEt(anahtar: string) {
    if (islemAnahtar) return;
    setIslemAnahtar(anahtar);
    setHata(null);
    try {
      await ertelemeyiKaldir(anahtar);
      await yukle();
    } catch (err) {
      setHata(hataMesaji(err, 'Erteleme kaldırılamadı.'));
    } finally {
      setIslemAnahtar(null);
    }
  }

  const izinKapali = bildirimIzniKapaliMi();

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
        aria-label="Hatırlatıcılar"
        className="tk-diyalog"
      >
        <div className="tk-diyalog-ust">
          <h2>Hatırlatıcılar</h2>
          <button
            type="button"
            className="tk-dugme tk-dugme--kare"
            aria-label="Kapat"
            onClick={onKapat}
          >
            <TakvimIkonu ad="x" />
          </button>
        </div>

        {izinKapali ? (
          <Link to="/ayarlar" className="tk-izin-uyari" onClick={onKapat}>
            <span>Bildirimler kapalı · Ayarlar&apos;dan aç</span>
            <TakvimIkonu ad="chevron-right" boyut={16} />
          </Link>
        ) : null}

        {yukleniyor ? (
          <p role="status" className="tk-diyalog-metin">
            Hatırlatmalar yükleniyor…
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
        ) : liste.length === 0 ? (
          <p className="tk-bos">Yaklaşan hatırlatma yok.</p>
        ) : (
          <div>
            {liste.map((h) => {
              const pAd = projeAdi(h.proje, projeler);
              return (
                <div
                  key={h.anahtar}
                  className="tk-satir-liste tk-satir--sar"
                  style={tonStili(projeTonu(h.proje, projeler))}
                >
                  <TakvimIkonu ad={h.ertelendi ? 'bell-ring' : 'bell'} boyut={18} />
                  <div className="tk-esne">
                    <div className="tk-satir-baslik">{h.baslik}</div>
                    <div className="tk-meta">
                      {pAd ? (
                        <>
                          <i className="tk-nokta" aria-hidden="true" />
                          <span>{pAd}</span>
                          <span>·</span>
                        </>
                      ) : null}
                      <span>{hatirlatmaZamaniMetni(h, bugun)}</span>
                    </div>
                    {h.sessiz ? (
                      <div className="tk-meta tk-uyari-metin">
                        Sessiz saatte, gönderilmeyecek
                      </div>
                    ) : null}
                  </div>
                  <div className="tk-satir">
                    {h.ertelendi ? (
                      <button
                        type="button"
                        className="tk-dugme tk-dugme--kucuk tk-dugme--uyari"
                        disabled={islemAnahtar === h.anahtar}
                        onClick={() => void ertelemeyiIptalEt(h.anahtar)}
                      >
                        Ertelemeyi kaldır
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="tk-dugme tk-dugme--cerceve tk-dugme--kucuk"
                      onClick={() => {
                        onKapat();
                        onOgeAc({
                          tur: h.tur,
                          id: h.id,
                          tekrarGunu: h.tur === 'etkinlik' ? h.gun : undefined,
                        });
                      }}
                    >
                      Aç
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

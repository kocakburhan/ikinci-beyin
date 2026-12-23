import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ApiHatasi,
  oturumlariGetir,
  oturumuIptalEt,
  yedekSifreAyarla,
  yedekSifreKaldir,
  type AktifOturum,
} from '../../api';
import { Cip, Dugme, Kart } from '../../bilesenler';
import { useOturum } from '../../oturum';

import { CihazEkle } from './CihazEkle';
import { GirisAnahtarlari } from './GirisAnahtarlari';
import { zamaniBicimle } from './zamaniBicimle';

/**
 * Giriş anahtarları, yedek şifre, açık oturumlar ve çıkış işlemleri kartı.
 */
export function GirisVeGuvenlikKarti() {
  const { cikisYap, oturumuYenile } = useOturum();

  const [oturumlar, setOturumlar] = useState<AktifOturum[]>([]);
  const [oturumlarYukleniyor, setOturumlarYukleniyor] = useState(true);
  const [oturumlarHata, setOturumlarHata] = useState<string | null>(null);

  const [sifreFormuAcik, setSifreFormuAcik] = useState(false);
  const [yeniSifre, setYeniSifre] = useState('');
  const [yeniSifreTekrar, setYeniSifreTekrar] = useState('');
  const [sifreYukleniyor, setSifreYukleniyor] = useState(false);
  const [sifreMesaji, setSifreMesaji] = useState<string | null>(null);
  const [sifreHata, setSifreHata] = useState<string | null>(null);

  const [iptalEdilenId, setIptalEdilenId] = useState<number | null>(null);
  const [cikisYukleniyor, setCikisYukleniyor] = useState(false);

  const oturumlariYukle = useCallback(async () => {
    setOturumlarYukleniyor(true);
    setOturumlarHata(null);
    try {
      const liste = await oturumlariGetir();
      setOturumlar(liste);
    } catch (err) {
      setOturumlarHata(
        err instanceof ApiHatasi ? err.mesaj : 'Açık oturumlar alınamadı.',
      );
    } finally {
      setOturumlarYukleniyor(false);
    }
  }, []);

  useEffect(() => {
    void oturumlariYukle();
  }, [oturumlariYukle]);

  async function yedekSifreyiKaydet(olay: FormEvent) {
    olay.preventDefault();
    setSifreMesaji(null);
    setSifreHata(null);

    if (yeniSifre.length < 10) {
      setSifreHata('Yedek şifre en az 10 karakter olmalı.');
      return;
    }
    if (yeniSifre !== yeniSifreTekrar) {
      setSifreHata('Yazdığın şifreler birbiriyle uyuşmuyor.');
      return;
    }

    setSifreYukleniyor(true);
    try {
      await yedekSifreAyarla(yeniSifre);
      setYeniSifre('');
      setYeniSifreTekrar('');
      setSifreFormuAcik(false);
      setSifreMesaji('Yedek şifren kaydedildi.');
    } catch (err) {
      setSifreHata(err instanceof ApiHatasi ? err.mesaj : 'Şifre kaydedilemedi.');
    } finally {
      setSifreYukleniyor(false);
    }
  }

  async function yedekSifreyiSil() {
    setSifreYukleniyor(true);
    setSifreMesaji(null);
    setSifreHata(null);
    try {
      await yedekSifreKaldir();
      setSifreFormuAcik(false);
      setYeniSifre('');
      setYeniSifreTekrar('');
      setSifreMesaji('Yedek şifre kaldırıldı.');
    } catch (err) {
      setSifreHata(err instanceof ApiHatasi ? err.mesaj : 'Şifre kaldırılamadı.');
    } finally {
      setSifreYukleniyor(false);
    }
  }

  async function oturumIptal(oturum: AktifOturum) {
    setIptalEdilenId(oturum.id);
    setOturumlarHata(null);
    try {
      await oturumuIptalEt(oturum.id);
      if (oturum.bu_cihaz) {
        await oturumuYenile();
        return;
      }
      setOturumlar((onceki) => onceki.filter((item) => item.id !== oturum.id));
    } catch (err) {
      setOturumlarHata(err instanceof ApiHatasi ? err.mesaj : 'Oturum iptal edilemedi.');
    } finally {
      setIptalEdilenId(null);
    }
  }

  async function cikis() {
    setCikisYukleniyor(true);
    try {
      await cikisYap();
    } finally {
      setCikisYukleniyor(false);
    }
  }

  return (
    <Kart aria-labelledby="giris-guvenlik-baslik" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id="giris-guvenlik-baslik" className="m-0 text-[18px] font-extrabold text-metin">
          Giriş ve güvenlik
        </h2>
        <Dugme type="button" tur="sade" onClick={cikis} disabled={cikisYukleniyor}>
          {cikisYukleniyor ? 'Çıkılıyor…' : 'Çıkış yap'}
        </Dugme>
      </div>

      <GirisAnahtarlari />
      <CihazEkle onKapat={oturumlariYukle} />

      {/* Yedek şifre */}
      <div className="flex flex-col gap-3 border-t border-ince-cizgi pt-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <span className="text-[15px] font-semibold text-metin">Yedek şifre</span>
            <span className="text-[13px] text-ikincil">
              Giriş anahtarına erişemediğinde bununla girersin
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Dugme
              type="button"
              tur="sade"
              onClick={() => {
                setSifreFormuAcik((onceki) => !onceki);
                setSifreHata(null);
                setSifreMesaji(null);
              }}
            >
              {sifreFormuAcik ? 'Vazgeç' : 'Şifre belirle / değiştir'}
            </Dugme>
            <Dugme
              type="button"
              tur="sade"
              onClick={yedekSifreyiSil}
              disabled={sifreYukleniyor}
            >
              Şifreyi kaldır
            </Dugme>
          </div>
        </div>

        {sifreFormuAcik ? (
          <form
            onSubmit={yedekSifreyiKaydet}
            className="flex flex-col gap-3 rounded-[14px] border border-ince-cizgi bg-zemin p-3.5"
          >
            <label className="flex flex-col gap-1 text-[13px] font-semibold text-metin">
              Yeni şifre (en az 10 karakter)
              <input
                type="password"
                value={yeniSifre}
                onChange={(e) => setYeniSifre(e.target.value)}
                autoComplete="new-password"
                className="min-h-[44px] rounded-[12px] border border-cizgi bg-yuzey px-3 text-[15px] font-normal text-metin"
              />
            </label>
            <label className="flex flex-col gap-1 text-[13px] font-semibold text-metin">
              Şifre (tekrar)
              <input
                type="password"
                value={yeniSifreTekrar}
                onChange={(e) => setYeniSifreTekrar(e.target.value)}
                autoComplete="new-password"
                className="min-h-[44px] rounded-[12px] border border-cizgi bg-yuzey px-3 text-[15px] font-normal text-metin"
              />
            </label>
            <div className="flex justify-end">
              <Dugme type="submit" disabled={sifreYukleniyor}>
                {sifreYukleniyor ? 'Kaydediliyor…' : 'Şifreyi kaydet'}
              </Dugme>
            </div>
          </form>
        ) : null}

        {sifreMesaji ? (
          <p role="status" className="m-0 text-[13px] font-medium text-yesil-metin">
            {sifreMesaji}
          </p>
        ) : null}
        {sifreHata ? (
          <p role="alert" className="m-0 text-[13px] font-medium text-hata">
            {sifreHata}
          </p>
        ) : null}
      </div>

      {/* Açık oturumlar */}
      <div className="flex flex-col gap-2.5 border-t border-ince-cizgi pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[15px] font-semibold text-metin">Açık oturumlar</span>
          <Dugme
            type="button"
            tur="sade"
            onClick={oturumlariYukle}
            disabled={oturumlarYukleniyor || iptalEdilenId !== null}
          >
            Oturumları yenile
          </Dugme>
        </div>

        {oturumlarYukleniyor ? (
          <p className="m-0 text-[14px] text-ikincil">Oturumlar yükleniyor…</p>
        ) : oturumlarHata ? (
          <p role="alert" className="m-0 text-[13px] font-medium text-hata">
            {oturumlarHata}
          </p>
        ) : oturumlar.length === 0 ? (
          <p className="m-0 text-[14px] text-ikincil">Açık oturum bulunmuyor.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {oturumlar.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-ince-cizgi bg-zemin px-3.5 py-2.5"
              >
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[15px] font-semibold text-metin">{item.ad}</span>
                    {item.bu_cihaz ? <Cip ton="yesil">Bu cihaz</Cip> : null}
                  </div>
                  <span className="text-[12px] text-ikincil">
                    Son kullanım: {zamaniBicimle(item.son_kullanim)}
                  </span>
                </div>
                <Dugme
                  type="button"
                  tur="sade"
                  onClick={() => oturumIptal(item)}
                  disabled={iptalEdilenId === item.id}
                >
                  {iptalEdilenId === item.id ? 'İptal ediliyor…' : 'İptal et'}
                </Dugme>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Kart>
  );
}

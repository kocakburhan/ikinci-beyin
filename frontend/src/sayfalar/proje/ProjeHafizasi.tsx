import { MarkdownGoster } from '../../okuyucu';
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import {
  ApiHatasi,
  projeHafizasiniGetir,
  projeHafizasiniKaydet,
  type Proje,
  type ProjeHafizasi as ProjeHafizasiVerisi,
} from '../../api';
import { BAGLANTI_GEREKLI, useCevrimdisi } from '../../cevrimdisi/useCevrimdisi';
import { ProjeIkonu } from '../projeler/projeIkonlari';
import { PROJE_TURU_ETIKETLERI, tarihiBicimle } from '../projeler/projeYardimcilari';

export interface ProjeHafizasiOzellikleri {
  proje: Proje;
  onBildir?: (mesaj: string) => void;
}

/**
 * Proje kartının ortak bağlam (hafıza) bölümü.
 * Kalem düğmesiyle açılan pencerede düzenlenir; sürüm çakışmasında (409) yeniden yükler.
 */
export function ProjeHafizasi({ proje, onBildir }: ProjeHafizasiOzellikleri) {
  const cevrimdisi = useCevrimdisi();
  const [hafiza, setHafiza] = useState<ProjeHafizasiVerisi | null>(null);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState<string | null>(null);

  const [duzenleAcik, setDuzenleAcik] = useState(false);
  const [taslak, setTaslak] = useState('');
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [kayitHata, setKayitHata] = useState<string | null>(null);

  const pencereRef = useRef<HTMLDialogElement>(null);
  const baslikId = useId();

  const yukle = useCallback(async () => {
    setYukleniyor(true);
    setHata(null);
    try {
      const veri = await projeHafizasiniGetir(proje.id);
      setHafiza(veri);
    } catch (err) {
      setHata(err instanceof ApiHatasi ? err.mesaj : 'Proje hafızası yüklenemedi.');
    } finally {
      setYukleniyor(false);
    }
  }, [proje.id]);

  useEffect(() => {
    void yukle();
  }, [yukle]);

  useEffect(() => {
    const pencere = pencereRef.current;
    if (!pencere || !duzenleAcik) return;
    if (typeof pencere.showModal === 'function') pencere.showModal();
    else pencere.setAttribute('open', '');
    return () => {
      if (typeof pencere.close === 'function') pencere.close();
      else pencere.removeAttribute('open');
    };
  }, [duzenleAcik]);

  function duzenlemeyiAc() {
    if (!hafiza) return;
    setTaslak(hafiza.metin);
    setKayitHata(null);
    setDuzenleAcik(true);
  }

  function duzenlemeyiKapat() {
    if (kaydediliyor) return;
    setDuzenleAcik(false);
    setKayitHata(null);
  }

  async function kaydet(olay: FormEvent) {
    olay.preventDefault();
    if (!hafiza) return;
    setKaydediliyor(true);
    setKayitHata(null);
    try {
      const guncel = await projeHafizasiniKaydet(proje.id, {
        metin: taslak,
        surum: hafiza.surum,
      });
      setHafiza(guncel);
      setDuzenleAcik(false);
      onBildir?.('Proje hafızası güncellendi');
    } catch (err) {
      if (err instanceof ApiHatasi && err.durum === 409) {
        setKayitHata('Hafıza başka bir yerde değişti. Güncel içerik yüklendi.');
        try {
          const taze = await projeHafizasiniGetir(proje.id);
          setHafiza(taze);
          setTaslak(taze.metin);
        } catch {
          // Yeniden yükleme başarısız olursa mevcut hata mesajı kalır.
        }
      } else {
        setKayitHata(err instanceof ApiHatasi ? err.mesaj : 'Hafıza kaydedilemedi.');
      }
    } finally {
      setKaydediliyor(false);
    }
  }

  const metin = bosBolumleriAt(hafiza?.metin ?? '');

  return (
    <section className="pj-bolum" aria-labelledby="hafiza-baslik">
      <div className="pj-bolum__bas">
        <h2 id="hafiza-baslik" className="pj-bolum__baslik">
          Proje hafızası
        </h2>
        <button
          type="button"
          className="pj-kare"
          aria-label="Hafızayı düzenle"
          title={cevrimdisi ? BAGLANTI_GEREKLI : 'Hafızayı düzenle'}
          disabled={cevrimdisi || yukleniyor || !hafiza}
          onClick={duzenlemeyiAc}
        >
          <ProjeIkonu ad="pencil" />
        </button>
      </div>

      {yukleniyor ? (
        <p role="status" className="pj-detay__soluk">
          Hafıza yükleniyor…
        </p>
      ) : hata ? (
        <div className="pj-hafiza__hata-kutu">
          <p role="alert" className="pj-detay__hata-metin">
            {hata}
          </p>
          <button type="button" className="pj-detay__dugme" onClick={() => void yukle()}>
            Tekrar dene
          </button>
        </div>
      ) : (
        metin ? (
          <MarkdownGoster metin={metin} className="pj-hafiza__metin pj-hafiza__md" />
        ) : (
          <p className="pj-hafiza__metin pj-hafiza__metin--bos">
            Tüm sohbetlerde kullanmak istediğin bilgileri buraya ekle.
          </p>
        )
      )}

      <small className="pj-hafiza__alt">
        {PROJE_TURU_ETIKETLERI[proje.tur]} · {tarihiBicimle(proje.olusturuldu)}
      </small>

      {duzenleAcik ? (
        <dialog
          ref={pencereRef}
          aria-labelledby={baslikId}
          className="pj-katman pj-pencere"
          onClick={(e) => {
            if (e.target === e.currentTarget) duzenlemeyiKapat();
          }}
          onCancel={(e) => {
            e.preventDefault();
            duzenlemeyiKapat();
          }}
        >
          <div className="pj-pencere__bas">
            <h2 id={baslikId}>Proje hafızası</h2>
            <button
              type="button"
              className="pj-kare"
              aria-label="Kapat"
              disabled={kaydediliyor}
              onClick={duzenlemeyiKapat}
            >
              <ProjeIkonu ad="x" />
            </button>
          </div>

          <form onSubmit={(e) => void kaydet(e)}>
            <label className="pj-hafiza__etiket">
              Ortak bağlam
              <textarea
                className="pj-hafiza__girdi"
                value={taslak}
                onChange={(e) => setTaslak(e.target.value)}
                maxLength={20000}
                rows={6}
                disabled={kaydediliyor}
                placeholder="Tüm sohbetlerde kullanmak istediğin bilgileri buraya ekle."
              />
            </label>

            {kayitHata ? (
              <p role="alert" className="pj-pencere__hata">
                {kayitHata}
              </p>
            ) : null}

            <div className="pj-pencere__alt">
              <button
                type="button"
                className="pj-detay__dugme"
                disabled={kaydediliyor}
                onClick={duzenlemeyiKapat}
              >
                Vazgeç
              </button>
              <button
                type="submit"
                className="pj-detay__ana-dugme"
                disabled={kaydediliyor || cevrimdisi}
              >
                {kaydediliyor ? 'Kaydediliyor…' : 'Kaydet'}
              </button>
            </div>
          </form>
        </dialog>
      ) : null}
    </section>
  );
}

/**
 * Proje kartı şablonu boş başlıklarla gelir ("## Şu anki durum" …). Gösterirken içi boş
 * başlıklar atılır; hepsi boşsa hafıza boş sayılır. Düzenleyicide metin olduğu gibi kalır.
 */
export function bosBolumleriAt(metin: string): string {
  const satirlar = metin.split(/\r?\n/);
  const cikti: string[] = [];
  let bekleyenBaslik: string | null = null;
  for (const satir of satirlar) {
    if (/^#{1,6}\s/.test(satir)) {
      bekleyenBaslik = satir;
      continue;
    }
    if (!satir.trim()) {
      if (!bekleyenBaslik && cikti.length) cikti.push(satir);
      continue;
    }
    if (bekleyenBaslik) {
      if (cikti.length) cikti.push('');
      cikti.push(bekleyenBaslik, '');
      bekleyenBaslik = null;
    }
    cikti.push(satir);
  }
  return cikti.join('\n').trim();
}

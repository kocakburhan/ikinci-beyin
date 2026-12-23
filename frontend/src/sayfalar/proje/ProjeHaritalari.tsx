import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  ApiHatasi,
  haritalariGetir,
  haritaOlustur,
  haritayiGetir,
  haritayiSil,
  type HaritaOzeti,
} from '../../api';
import { Cip, Dugme, Kart, Maskot } from '../../bilesenler';
import { tarihiBicimle } from '../projeler/projeYardimcilari';
import { ProjeIkonu } from '../projeler/projeIkonlari';

interface Ozellikler {
  projeId: string;
  arsivli: boolean;
  onHaritaSayisi?: (sayi: number) => void;
}

export function ProjeHaritalari({ projeId, arsivli, onHaritaSayisi }: Ozellikler) {
  const navigate = useNavigate();
  const [liste, setListe] = useState<HaritaOzeti[] | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  const [formAcik, setFormAcik] = useState(false);
  const [konu, setKonu] = useState('');
  const [olusturuluyor, setOlusturuluyor] = useState(false);
  const [formHata, setFormHata] = useState<string | null>(null);

  const [silinecek, setSilinecek] = useState<string | null>(null);
  const [siliniyor, setSiliniyor] = useState(false);
  const [silHata, setSilHata] = useState<string | null>(null);

  const yukle = useCallback(async () => {
    setHata(null);
    try {
      const veri = await haritalariGetir(projeId);
      setListe(veri);
      onHaritaSayisi?.(veri.length);
    } catch (err) {
      setHata(err instanceof ApiHatasi ? err.mesaj : 'Zihin haritaları yüklenemedi.');
    }
  }, [projeId, onHaritaSayisi]);

  useEffect(() => {
    setListe(null);
    void yukle();
  }, [yukle]);

  async function olustur(olay: FormEvent) {
    olay.preventDefault();
    const baslik = konu.trim();
    if (!baslik) {
      setFormHata('Lütfen merkezdeki konuyu yaz.');
      return;
    }
    setOlusturuluyor(true);
    setFormHata(null);
    try {
      const yeni = await haritaOlustur(projeId, baslik);
      navigate(`/projeler/${encodeURIComponent(projeId)}/harita/${encodeURIComponent(yeni.id)}`);
    } catch (err) {
      setFormHata(err instanceof ApiHatasi ? err.mesaj : 'Harita oluşturulamadı.');
    } finally {
      setOlusturuluyor(false);
    }
  }

  async function sil(haritaId: string) {
    setSiliniyor(true);
    setSilHata(null);
    try {
      const guncel = await haritayiGetir(projeId, haritaId);
      await haritayiSil(projeId, haritaId, guncel.surum);
      setSilinecek(null);
      await yukle();
    } catch (err) {
      setSilHata(err instanceof ApiHatasi ? err.mesaj : 'Harita silinemedi.');
    } finally {
      setSiliniyor(false);
    }
  }

  return (
    <section aria-labelledby="haritalar-baslik" className="pj-bolum">
      <div className="pj-bolum__bas">
        <h2 id="haritalar-baslik" className="pj-bolum__baslik">
          Zihin haritaları
        </h2>
        {!arsivli ? (
          <Dugme
            tur="sade"
            className="pj-bolum__dugme"
            onClick={() => {
              setFormAcik((onceki) => !onceki);
              setFormHata(null);
            }}
          >
            Yeni harita
          </Dugme>
        ) : null}
      </div>

      {formAcik && !arsivli ? (
        <Kart className="flex flex-col gap-3">
          <form onSubmit={olustur} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1.5 text-[14px] font-semibold text-metin">
              Merkezdeki konu ne?
              <input
                type="text"
                value={konu}
                onChange={(olay) => setKonu(olay.target.value)}
                disabled={olusturuluyor}
                className="min-h-[44px] w-full rounded-[12px] border border-cizgi bg-yuzey px-3 text-[15px] font-normal text-metin"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <Dugme type="submit" disabled={olusturuluyor}>
                {olusturuluyor ? 'Oluşturuluyor…' : 'Oluştur'}
              </Dugme>
              <Dugme
                tur="sade"
                disabled={olusturuluyor}
                onClick={() => {
                  setFormAcik(false);
                  setKonu('');
                  setFormHata(null);
                }}
              >
                Vazgeç
              </Dugme>
            </div>
            {formHata ? (
              <p role="alert" className="m-0 text-[13px] font-medium text-hata">
                {formHata}
              </p>
            ) : null}
          </form>
        </Kart>
      ) : null}

      {hata ? (
        <Kart className="flex flex-wrap items-center justify-between gap-3">
          <p role="alert" className="m-0 text-hata">
            {hata}
          </p>
          <Dugme tur="sade" onClick={() => void yukle()}>
            Tekrar dene
          </Dugme>
        </Kart>
      ) : liste === null ? (
        <p role="status" className="m-0 text-ikincil">
          Zihin haritaları yükleniyor…
        </p>
      ) : liste.length === 0 ? (
        <Kart className="flex flex-col items-center gap-3 py-6 text-center">
          <Maskot hal="uyuyor" boyut={64} dekoratif />
          <p className="m-0 text-ikincil">Bir konuyu merkeze yaz, dallarını birlikte kuralım.</p>
        </Kart>
      ) : (
        <ul className="pj-bolum__liste">
          {liste.map((harita) => (
            <li
              key={harita.id}
              className="flex flex-col gap-2 border-b border-[var(--pj-cizgi)] py-2 last:border-b-0"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link
                  to={`/projeler/${encodeURIComponent(projeId)}/harita/${encodeURIComponent(harita.id)}`}
                  className="pj-oge flex-1 border-b-0 py-1"
                >
                  <ProjeIkonu ad="network" className="pj-oge__simge" />
                  <span className="pj-oge__govde">
                    <span className="pj-oge__ad">{harita.baslik}</span>
                    <span className="pj-oge__alt flex flex-wrap items-center gap-2">
                      <span>{harita.dugum_sayisi} kutu</span>
                      {harita.oneri_sayisi > 0 ? <Cip ton="pembe">{harita.oneri_sayisi} öneri</Cip> : null}
                      <span>{tarihiBicimle(harita.guncellendi)}</span>
                    </span>
                  </span>
                </Link>
                {!arsivli ? (
                  <Dugme
                    tur="sade"
                    aria-label={`${harita.baslik} haritasını sil`}
                    onClick={() => {
                      setSilinecek(harita.id);
                      setSilHata(null);
                    }}
                  >
                    Sil
                  </Dugme>
                ) : null}
              </div>
              {silinecek === harita.id && !arsivli ? (
                <div role="group" aria-label="Silme onayı" className="flex flex-col gap-2 pb-2">
                  <p className="m-0 text-[14px] text-metin">
                    Bu harita silinsin mi? Gerekirse Değişiklikler sayfasından geri alabilirsin.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Dugme disabled={siliniyor} onClick={() => void sil(harita.id)}>
                      {siliniyor ? 'Siliniyor…' : 'Evet, sil'}
                    </Dugme>
                    <Dugme tur="sade" disabled={siliniyor} onClick={() => setSilinecek(null)}>
                      Vazgeç
                    </Dugme>
                  </div>
                  {silHata ? (
                    <p role="alert" className="m-0 text-[13px] font-medium text-hata">
                      {silHata}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

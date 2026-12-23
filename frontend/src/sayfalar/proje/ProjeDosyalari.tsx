import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { istek } from '../../api/istemci';
import type { KaynakTuru } from '../../api/kaynaklar';
import { Cip, Dugme, Kart, Maskot } from '../../bilesenler';
import {
  DosyaYukleyici,
  YuklemeIlerlemeCubugu,
  useDosyaYukleme,
} from '../../bilesenler/yukleme';
import { BAGLANTI_GEREKLI, useCevrimdisi } from '../../cevrimdisi/useCevrimdisi';
import { AlimDurumSatiri } from '../kutuphane/AlimDurumSatiri';
import { KAYNAK_TURU_ETIKETLERI, kismiIslemeAciklamasi } from '../kutuphane/kutuphaneYardimcilari';
import { ProjeIkonu } from '../projeler/projeIkonlari';

const GRUPLAR = [
  ['notlar', 'Notlar'],
  ['sinavlar', 'Sınavlar'],
  ['bolumler', 'Bölümler'],
  ['taslaklar', 'Taslaklar'],
  ['yayinlananlar', 'Yayımlananlar'],
  ['sablon', 'Şablonlar'],
  ['belgeler', 'Belgeler'],
] as const;

interface DosyaOgesi {
  grup: (typeof GRUPLAR)[number][0];
  yol: string;
  baslik: string;
  indir: boolean;
  hedef: string;
}

interface KaynakOgesi {
  citekey: string;
  baslik: string;
  tur: KaynakTuru | null;
  isleme: string | null;
  durum: string;
  is_durumu: string | null;
  islenen_bolumler?: string[];
  kismi_nedeni?: string | null;
  hedef: string;
}

interface DosyaListesi {
  dosyalar: DosyaOgesi[];
  kaynaklar: KaynakOgesi[];
  sinir_asildi: boolean;
}

const SATIR = 'pj-oge';

function kaynakDurumu(kaynak: KaynakOgesi) {
  if (kaynak.is_durumu === 'hata') return <Cip ton="hata">İşlem başarısız</Cip>;
  if (kaynak.isleme === 'tamamlandi') return <Cip ton="yesil">İşlendi</Cip>;
  if (kaynak.isleme === 'kismi') return <Cip ton="yesil">Kısmen işlendi</Cip>;
  if (kaynak.durum !== 'hazir' || kaynak.isleme === 'ozet'
    || kaynak.is_durumu === 'calisiyor' || kaynak.is_durumu === 'bekliyor') {
    return <Cip ton="seftali">Hazırlanıyor</Cip>;
  }
  return <Cip ton="sade">İşlenmeyi bekliyor</Cip>;
}

export function ProjeDosyalari({ id, onDosyaSayisi }: { id: string; onDosyaSayisi?: (sayi: number) => void }) {
  const cevrimdisi = useCevrimdisi();
  const [liste, setListe] = useState<DosyaListesi | null>(null);
  const [hata, setHata] = useState(false);
  const [deneme, setDeneme] = useState(0);

  const listeyiYenile = useCallback(() => {
    setHata(false);
    setDeneme((n) => n + 1);
  }, []);

  const {
    yukleniyor,
    ilerleme,
    aktifDosyaSayisi,
    hata: yuklemeHata,
    tekrarDenebilir,
    takipler,
    dosyalariYukle,
    tekrarDene,
  } = useDosyaYukleme({
    projeId: id,
    baglam: `proje:${id}`,
    hedefYol: `/projeler/${encodeURIComponent(id)}`,
    onYuklendi: listeyiYenile,
    onAlimTamamlandi: listeyiYenile,
  });

  useEffect(() => {
    const denetleyici = new AbortController();
    void istek<DosyaListesi>(`/api/projeler/${encodeURIComponent(id)}/dosyalar`, { signal: denetleyici.signal })
      .then((veri) => {
        if (!denetleyici.signal.aborted) {
          setListe(veri);
          onDosyaSayisi?.(veri.dosyalar.length);
        }
      })
      .catch(() => {
        if (!denetleyici.signal.aborted) setHata(true);
      });
    return () => denetleyici.abort();
  }, [id, deneme, onDosyaSayisi]);

  const bosListe = Boolean(liste && liste.dosyalar.length === 0 && liste.kaynaklar.length === 0);
  const dosyaVar = Boolean(liste && !bosListe);

  return (
    <DosyaYukleyici
      etiket="Proje dosyası seç"
      devreDisi={cevrimdisi}
      onDosyaSec={(dosyalar) => void dosyalariYukle(dosyalar)}
    >
      {(dosyaSeciciAc) => (
        <section aria-label="Dosyalar" className="pj-bolum">
          <div className="pj-bolum__bas">
            <h2 id="dosyalar-baslik" className="pj-bolum__baslik">
              Dosyalar{liste ? ` · ${liste.dosyalar.length}` : ''}
            </h2>
            {dosyaVar && (
              <button
                type="button"
                className="pj-kare pj-detay__ust-dugme"
                aria-label="Dosya yükle"
                disabled={cevrimdisi}
                onClick={dosyaSeciciAc}
                aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined}
                title={cevrimdisi ? BAGLANTI_GEREKLI : 'Dosya yükle'}
              >
                <ProjeIkonu ad="upload" />
              </button>
            )}
          </div>

          {ilerleme ? (
            <YuklemeIlerlemeCubugu
              ilerleme={ilerleme}
              etiket={
                aktifDosyaSayisi > 1
                  ? `${aktifDosyaSayisi} dosya yükleniyor…`
                  : 'Dosya yükleniyor…'
              }
            />
          ) : null}

          {yuklemeHata ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-hata-zemin px-3.5 py-2.5 text-[14px] font-medium text-hata"
            >
              <span>{yuklemeHata}</span>
              {tekrarDenebilir ? (
                <Dugme
                  type="button"
                  tur="sade"
                  onClick={tekrarDene}
                  className="min-h-[44px] shrink-0 px-3 text-[13px]"
                >
                  Tekrar dene
                </Dugme>
              ) : null}
            </div>
          ) : null}

          {takipler.length > 0 ? (
            <div className="flex flex-col gap-2" aria-label="Yüklenen dosyaların durumu">
              {takipler.map((kayit) => (
                <AlimDurumSatiri key={kayit.alimId} kayit={kayit} />
              ))}
            </div>
          ) : null}

          {hata ? (
            <Kart className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Maskot hal="sasirmis" boyut={48} dekoratif />
                <p role="alert" className="m-0 text-hata">Proje dosyaları yüklenemedi.</p>
              </div>
              <Dugme tur="sade" onClick={listeyiYenile}>
                Tekrar dene
              </Dugme>
            </Kart>
          ) : !liste ? (
            <p role="status" className="m-0 text-ikincil">Dosyalar yükleniyor…</p>
          ) : bosListe ? (
            <Kart className="flex flex-col items-center gap-3 py-6 text-center">
              <Maskot hal="uyuyor" boyut={64} dekoratif />
              <p className="m-0 text-ikincil">Bu projede henüz dosya yok.</p>
              <Dugme
                type="button"
                tur="birincil"
                disabled={cevrimdisi}
                onClick={dosyaSeciciAc}
                aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined}
                title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
              >
                {yukleniyor ? 'Daha fazla yükle' : 'Dosya yükle'}
              </Dugme>
            </Kart>
          ) : (
            <>
              {liste.kaynaklar.length > 0 && (
                <div>
                  <h3 className="pj-bolum__grup-baslik">Kaynaklar</h3>
                  <ul className="pj-bolum__liste">
                    {liste.kaynaklar.map((kaynak) => (
                      <li key={kaynak.citekey}>
                        <Link to={kaynak.hedef} className={SATIR}>
                          <ProjeIkonu ad="file-text" className="pj-oge__simge" />
                          <span className="pj-oge__govde">
                            <span className="pj-oge__ad">{kaynak.baslik}</span>
                            <span className="pj-oge__alt">
                              {(kaynak.tur && KAYNAK_TURU_ETIKETLERI[kaynak.tur]) || 'Kaynak'}
                            </span>
                            {kaynak.is_durumu !== 'hata' && kaynak.isleme === 'kismi' ? (
                              <span className="pj-oge__alt">
                                {kismiIslemeAciklamasi(kaynak)?.neden}
                              </span>
                            ) : null}
                          </span>
                          {kaynakDurumu(kaynak)}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {GRUPLAR.map(([grup, baslik]) => {
                const dosyalar = liste.dosyalar.filter((dosya) => dosya.grup === grup);
                if (!dosyalar.length) return null;
                return (
                  <div key={grup}>
                    <h3 className="pj-bolum__grup-baslik">{baslik}</h3>
                    <ul className="pj-bolum__liste">
                      {dosyalar.map((dosya) => (
                        <li key={dosya.yol}>
                          {dosya.indir ? (
                            <a href={dosya.hedef} download className={SATIR}>
                              <ProjeIkonu ad="file-text" className="pj-oge__simge" />
                              <span className="pj-oge__govde">
                                <span className="pj-oge__ad">{dosya.baslik}</span>
                                <span className="pj-oge__alt">İndir</span>
                              </span>
                              <ProjeIkonu ad="chevron-right" className="pj-oge__ok" />
                            </a>
                          ) : (
                            <Link to={dosya.hedef} className={SATIR}>
                              <ProjeIkonu ad="file-text" className="pj-oge__simge" />
                              <span className="pj-oge__govde">
                                <span className="pj-oge__ad">{dosya.baslik}</span>
                              </span>
                              <ProjeIkonu ad="chevron-right" className="pj-oge__ok" />
                            </Link>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
              {liste.sinir_asildi && <p className="m-0 text-sm text-ikincil">Listenin ilk bölümü gösteriliyor.</p>}
            </>
          )}
        </section>
      )}
    </DosyaYukleyici>
  );
}

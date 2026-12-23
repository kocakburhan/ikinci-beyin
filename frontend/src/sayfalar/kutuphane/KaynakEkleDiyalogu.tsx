import { useEffect, useState, type FormEvent } from 'react';
import { ApiHatasi, type Proje } from '../../api';
import { kaynakBaglantisiEkle } from '../../api/kaynaklar';
import { Dugme, Kart, Maskot, useGeciciMaskot, useGecis } from '../../bilesenler';
import {
  DosyaYuklemeAlani,
  YuklemeIlerlemeCubugu,
  alimKayitlariniHazirla,
  dosyaListesiniBirlestir,
  dosyalariDogrula,
  useDosyaYukleme,
} from '../../bilesenler/yukleme';
import { BAGLANTI_GEREKLI, useCevrimdisi } from '../../cevrimdisi/useCevrimdisi';
import { alimDurumOzeti, teknikTerimleriSadelestir } from './kutuphaneYardimcilari';
import type { AlimTakipKaydi } from './useAlimTakibi';

export interface KaynakEkleDiyaloguOzellikleri {
  acik: boolean;
  fotoModu?: boolean;
  projeler: Proje[];
  varsayilanProjeId?: string | null;
  takipler: AlimTakipKaydi[];
  onKapat: () => void;
  onAlimlarEklendi: (yeniTakipler: AlimTakipKaydi[]) => void;
  onKaynagaGit: (kaynakKimligi: string) => void;
}

type Sekme = 'dosya' | 'baglanti';

export function KaynakEkleDiyalogu({
  acik,
  fotoModu = false,
  projeler,
  varsayilanProjeId,
  takipler,
  onKapat,
  onAlimlarEklendi,
  onKaynagaGit,
}: KaynakEkleDiyaloguOzellikleri) {
  const cevrimdisi = useCevrimdisi();
  const [sekme, setSekme] = useState<Sekme>('dosya');
  const [secilenDosyalar, setSecilenDosyalar] = useState<File[]>([]);
  const [baglantiAdresi, setBaglantiAdresi] = useState('');
  const [projeId, setProjeId] = useState<string>(varsayilanProjeId ?? '');
  const [baglantiYukleniyor, setBaglantiYukleniyor] = useState(false);
  const {
    yukleniyor: dosyaYukleniyor,
    ilerleme: yuklemeIlerleme,
    aktifDosyaSayisi,
    hata,
    tekrarDenebilir,
    setHata,
    dosyalariYukle,
    tekrarDene,
  } = useDosyaYukleme({
    projeId: projeId || null,
    baglam: 'kutuphane',
    hedefYol: '/kutuphane?ekle=1',
    takipEt: false,
    onYuklendi: (yeniTakipler) => {
      onAlimlarEklendi(yeniTakipler);
    },
  });
  const yukleniyor = dosyaYukleniyor || baglantiYukleniyor;
  const [hal, goster] = useGeciciMaskot('standart');
  useGecis(takipler, (onceki, simdi) => {
    if (acik && simdi.some((kayit) =>
      !kayit.zatenVardi && kayit.alim.durum === 'hazir' && !alimDurumOzeti(kayit.alim).hatali &&
      !onceki.some((eski) => eski.alimId === kayit.alimId && eski.alim.durum === 'hazir'),
    )) {
      goster('mutlu');
    }
  });

  useEffect(() => {
    if (acik && fotoModu) {
      setSekme('dosya');
    }
  }, [acik, fotoModu]);

  if (!acik) return null;

  const etkinProjeler = projeler.filter((proje) => !proje.arsivli);

  function dosyalariEkle(gelen: File[]) {
    if (gelen.length === 0) return;

    const { gecerli, hata: dogrulamaHatasi } = dosyalariDogrula(gelen);
    if (dogrulamaHatasi) {
      setHata(dogrulamaHatasi);
      return;
    }

    setHata(null);
    setSecilenDosyalar((onceki) => dosyaListesiniBirlestir(onceki, gecerli));
  }

  function dosyaCikar(indeks: number) {
    setSecilenDosyalar((onceki) => onceki.filter((_, i) => i !== indeks));
  }

  async function dosyaGonder(olay: FormEvent) {
    olay.preventDefault();
    const { gecerli, hata: dogrulamaHatasi } = dosyalariDogrula(secilenDosyalar);
    if (dogrulamaHatasi) {
      setHata(dogrulamaHatasi);
      return;
    }
    setSecilenDosyalar([]);
    await dosyalariYukle(gecerli, projeId || null);
  }

  async function baglantiGonder(olay: FormEvent) {
    olay.preventDefault();
    const temizAdres = baglantiAdresi.trim();
    if (!temizAdres) {
      setHata('Lütfen bir web veya YouTube bağlantısı yapıştır.');
      return;
    }
    if (!/^https?:\/\//i.test(temizAdres)) {
      setHata('Bağlantı http:// veya https:// ile başlamalı.');
      return;
    }

    setBaglantiYukleniyor(true);
    setHata(null);

    try {
      const alim = await kaynakBaglantisiEkle(temizAdres, projeId || null);
      const yeniTakipler = alimKayitlariniHazirla([alim], [temizAdres]);
      onAlimlarEklendi(yeniTakipler);
      setBaglantiAdresi('');
    } catch (err) {
      if (err instanceof ApiHatasi) {
        setHata(teknikTerimleriSadelestir(err.mesaj));
      } else {
        setHata('Bağlantı eklenemedi. Lütfen tekrar dene.');
      }
    } finally {
      setBaglantiYukleniyor(false);
    }
  }

  function kapat() {
    if (!tekrarDenebilir) {
      setHata(null);
    }
    onKapat();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="kaynak-ekle-baslik"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
    >
      <Kart className="flex max-h-[90vh] w-full max-w-lg flex-col gap-4 overflow-y-auto shadow-xl">
        <div className="flex items-center justify-between gap-2">
          <h2 id="kaynak-ekle-baslik" className="m-0 flex items-center gap-2 text-[20px] font-bold text-metin">
            {(hata || yukleniyor || hal === 'mutlu') && (
              <Maskot hal={hata ? 'sasirmis' : yukleniyor ? 'dusunceli' : hal} boyut={44} dekoratif />
            )}
            Kaynak ekle
          </h2>
          <button
            type="button"
            onClick={kapat}
            aria-label="Kapat"
            className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[12px] bg-transparent text-[22px] text-ikincil hover:text-metin"
          >
            ×
          </button>
        </div>

        <div role="tablist" aria-label="Kaynak ekleme yöntemi" className="flex gap-2">
          <button
            type="button"
            role="tab"
            aria-selected={sekme === 'dosya'}
            onClick={() => {
              setSekme('dosya');
              setHata(null);
            }}
            className={`min-h-[44px] flex-1 cursor-pointer rounded-[12px] px-3 text-[14px] font-semibold transition-colors ${
              sekme === 'dosya'
                ? 'bg-bordo text-bordo-uzeri'
                : 'border border-cizgi bg-zemin text-ikincil hover:text-metin'
            }`}
          >
            Dosya yükle
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sekme === 'baglanti'}
            onClick={() => {
              setSekme('baglanti');
              setHata(null);
            }}
            className={`min-h-[44px] flex-1 cursor-pointer rounded-[12px] px-3 text-[14px] font-semibold transition-colors ${
              sekme === 'baglanti'
                ? 'bg-bordo text-bordo-uzeri'
                : 'border border-cizgi bg-zemin text-ikincil hover:text-metin'
            }`}
          >
            Bağlantı yapıştır
          </button>
        </div>

        <label className="flex flex-col gap-1.5 text-[14px] font-semibold text-metin">
          Proje (isteğe bağlı)
          <select
            value={projeId}
            onChange={(e) => setProjeId(e.target.value)}
            disabled={yukleniyor}
            className="min-h-[44px] rounded-[12px] border border-cizgi bg-zemin px-3.5 text-[15px] font-normal text-metin"
          >
            <option value="">Proje seçme</option>
            {etkinProjeler.map((proje) => (
              <option key={proje.id} value={proje.id}>
                {proje.ad}
              </option>
            ))}
          </select>
        </label>

        {sekme === 'dosya' ? (
          <form onSubmit={dosyaGonder} className="flex flex-col gap-3.5">
            <DosyaYuklemeAlani
              fotoModu={fotoModu}
              devreDisi={baglantiYukleniyor}
              onDosyaSec={dosyalariEkle}
            />

            {secilenDosyalar.length > 0 ? (
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                {secilenDosyalar.map((dosya, indeks) => (
                  <li
                    key={`${dosya.name}-${dosya.size}-${indeks}`}
                    className="flex items-center justify-between gap-2 rounded-[10px] border border-cizgi bg-zemin px-3 py-2 text-[13px]"
                  >
                    <span className="min-w-0 truncate text-metin">{dosya.name}</span>
                    <button
                      type="button"
                      onClick={() => dosyaCikar(indeks)}
                      disabled={yukleniyor}
                      aria-label={`${dosya.name} dosyasını çıkar`}
                      className="min-h-[44px] min-w-[32px] cursor-pointer rounded-[8px] border-none bg-transparent text-[16px] text-ikincil hover:text-metin"
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}

            {yuklemeIlerleme ? (
              <YuklemeIlerlemeCubugu
                ilerleme={yuklemeIlerleme}
                etiket={
                  aktifDosyaSayisi > 1
                    ? `${aktifDosyaSayisi} dosya yükleniyor…`
                    : 'Dosya yükleniyor…'
                }
              />
            ) : null}

            {hata ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-hata-zemin px-3.5 py-2.5 text-[14px] font-medium text-hata"
              >
                <span>{hata}</span>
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

            <div className="flex justify-end gap-2 pt-1">
              <Dugme type="button" tur="sade" onClick={kapat}>
                Kapat
              </Dugme>
              <Dugme type="submit" disabled={cevrimdisi || baglantiYukleniyor || secilenDosyalar.length === 0} aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined} title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}>
                {dosyaYukleniyor && secilenDosyalar.length === 0 ? 'Yükleniyor…' : 'Yükle'}
              </Dugme>
            </div>
          </form>
        ) : (
          <form onSubmit={baglantiGonder} className="flex flex-col gap-3.5">
            <label className="flex flex-col gap-1.5 text-[14px] font-semibold text-metin">
              Web veya YouTube bağlantısı
              <input
                type="url"
                value={baglantiAdresi}
                onChange={(e) => setBaglantiAdresi(e.target.value)}
                placeholder="https://…"
                disabled={yukleniyor}
                className="min-h-[44px] rounded-[12px] border border-cizgi bg-zemin px-3.5 text-[15px] font-normal text-metin"
              />
            </label>

            {hata ? (
              <div
                role="alert"
                className="rounded-[12px] bg-hata-zemin px-3.5 py-2.5 text-[14px] font-medium text-hata"
              >
                {hata}
              </div>
            ) : null}

            <div className="flex justify-end gap-2 pt-1">
              <Dugme type="button" tur="sade" onClick={kapat}>
                Kapat
              </Dugme>
              <Dugme type="submit" disabled={cevrimdisi || yukleniyor || !baglantiAdresi.trim()} aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined} title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}>
                {yukleniyor ? 'Ekleniyor…' : 'Bağlantıyı ekle'}
              </Dugme>
            </div>
          </form>
        )}

        {takipler.length > 0 ? (
          <section aria-label="Eklenen kaynakların durumu" className="flex flex-col gap-2 border-t border-cizgi pt-3">
            <h3 className="m-0 text-[13px] font-bold uppercase tracking-wide text-ikincil">
              Alım durumu
            </h3>
            {takipler.map((kayit) => {
              const ozet = alimDurumOzeti(kayit.alim);
              return (
                <div
                  key={kayit.alimId}
                  className="flex flex-col gap-1.5 rounded-[12px] border border-cizgi bg-zemin p-3"
                >
                  <div className="flex items-center gap-2">
                    {!kayit.zatenVardi && (ozet.hatali || !ozet.bitti) && (
                      <Maskot hal={ozet.hatali ? 'sasirmis' : 'okuyor'} boyut={44} dekoratif />
                    )}
                    <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-metin">
                      {kayit.ad}
                    </span>
                    {!ozet.hatali && !kayit.zatenVardi ? (
                      <span className="shrink-0 text-[12px] font-bold text-yesil-metin">
                        %{ozet.yuzde}
                      </span>
                    ) : null}
                  </div>

                  {kayit.zatenVardi ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[13px] font-medium text-seftali-metin">
                        Bu kaynak zaten kütüphanede.
                      </span>
                      {kayit.alim.citekey ? (
                        <Dugme
                          type="button"
                          tur="sade"
                          className="min-h-[44px] px-3 text-[13px]"
                          onClick={() => {
                            onKaynagaGit(kayit.alim.citekey!);
                            kapat();
                          }}
                        >
                          Kaynağa git
                        </Dugme>
                      ) : null}
                    </div>
                  ) : ozet.hatali ? (
                    <p role="alert" className="m-0 text-[13px] font-medium text-hata">
                      {ozet.metin}
                    </p>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[13px] text-ikincil">{ozet.metin}</span>
                        {ozet.bitti && kayit.alim.citekey ? (
                          <Dugme
                            type="button"
                            tur="sade"
                            className="min-h-[44px] px-3 text-[13px]"
                            onClick={() => {
                              onKaynagaGit(kayit.alim.citekey!);
                              kapat();
                            }}
                          >
                            Kaynağa git
                          </Dugme>
                        ) : null}
                      </div>
                      {!ozet.bitti ? (
                        <div
                          role="progressbar"
                          aria-label={`${kayit.ad} işleme ilerlemesi`}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={ozet.yuzde}
                          className="h-2 w-full overflow-hidden rounded-full bg-yuzey"
                        >
                          <div
                            className="h-full rounded-full bg-fistik transition-all"
                            style={{ width: `${ozet.yuzde}%` }}
                          />
                        </div>
                      ) : null}
                    </>
                  )}
                </div>
              );
            })}
          </section>
        ) : null}
      </Kart>
    </div>
  );
}

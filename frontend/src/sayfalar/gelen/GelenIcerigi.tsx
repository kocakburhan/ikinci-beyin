import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { Proje } from '../../api';
import { projeleriGetir } from '../../api/projeler';
import { Cip, Kart, Maskot } from '../../bilesenler';
import { useYuklemeDeposu } from '../../bilesenler/yukleme';
import { yakalamayiGuncelle, yakalamayiKaynagaDonustur, yakalamayiSil } from './api';
import { GELEN_YUKLEME_BAGLAMI, HizliYakalama } from './HizliYakalama';
import type { YakalamaDurumu } from './tipler';
import { useGelenKutusu } from './useGelenKutusu';
import { YakalamaAyrintisi } from './YakalamaAyrintisi';
import { YakalamaListesi } from './YakalamaListesi';
import { YuklemelerPaneli } from './YuklemelerPaneli';

type GelenSekmesi = YakalamaDurumu | 'yuklemeler';

const SEKMELER: { durum: YakalamaDurumu; etiket: string; bos: string }[] = [
  { durum: 'bekliyor', etiket: 'Bekleyenler', bos: 'Gelen kutun boş' },
  { durum: 'islendi', etiket: 'İşlenenler', bos: 'Henüz işlenen bir şey yok' },
  { durum: 'reddedildi', etiket: 'Reddedilenler', bos: 'Reddedilen bir şey yok' },
];

const SEKME_DUGMELERI: { durum: GelenSekmesi; etiket: string }[] = [
  ...SEKMELER,
  { durum: 'yuklemeler', etiket: 'Yüklemeler' },
];

function sekmeCoz(deger: string | null): GelenSekmesi {
  return SEKME_DUGMELERI.some((s) => s.durum === deger) ? (deger as GelenSekmesi) : 'bekliyor';
}

function hataMetni(h: unknown): string {
  return h instanceof Error && h.message ? h.message : 'İşlem tamamlanamadı. Lütfen tekrar dene.';
}

export function GelenIcerigi() {
  const [aramaParametreleri, setAramaParametreleri] = useSearchParams();
  const sekme = sekmeCoz(aramaParametreleri.get('sekme'));
  const setSekme = (yeni: GelenSekmesi) => {
    setAramaParametreleri(yeni === 'bekliyor' ? {} : { sekme: yeni }, { replace: true });
  };
  const listeDurumu: YakalamaDurumu = sekme === 'yuklemeler' ? 'bekliyor' : sekme;
  const { depo, durum: yuklemeDurumu } = useYuklemeDeposu();
  const aktifYuklemeSayisi = yuklemeDurumu.partiler.filter(
    (p) => p.durum === 'yukleniyor' || p.durum === 'sirada',
  ).length;
  const [seciliId, setSeciliId] = useState<string | null>(null);
  const [projeler, setProjeler] = useState<Proje[]>([]);
  const [mesgul, setMesgul] = useState(false);
  const [islemHatasi, setIslemHatasi] = useState<string | null>(null);
  const { kayitlar, yukleniyor, hata, yenile } = useGelenKutusu(listeDurumu);

  // Gelen kutusuna giden dosya yüklenince liste tazelenir.
  useEffect(
    () =>
      depo.olayAboneOl((olay) => {
        if (olay.tur === 'yuklendi' && olay.baglam === GELEN_YUKLEME_BAGLAMI) void yenile();
      }),
    [depo, yenile],
  );

  useEffect(() => {
    let iptal = false;
    projeleriGetir()
      .then((liste) => {
        if (!iptal) setProjeler(liste.filter((p) => !p.arsivli));
      })
      .catch(() => {
        // Proje listesi gelmezse seçim boş kalır; sayfa çalışmaya devam eder.
      });
    return () => {
      iptal = true;
    };
  }, []);

  const projeAdlari = useMemo(
    () => Object.fromEntries(projeler.map((p) => [p.id, p.ad])),
    [projeler],
  );
  const secili = kayitlar.find((k) => k.id === seciliId) ?? null;
  const sekmeBilgisi = SEKMELER.find((s) => s.durum === listeDurumu)!;

  const sekmeDegistir = (durum: GelenSekmesi) => {
    setSekme(durum);
    setIslemHatasi(null);
  };

  const calistir = async (is: () => Promise<void>, sonrakiSekme?: YakalamaDurumu) => {
    setMesgul(true);
    setIslemHatasi(null);
    try {
      await is();
      if (sonrakiSekme && sonrakiSekme !== sekme) setSekme(sonrakiSekme);
      else await yenile();
    } catch (h) {
      setIslemHatasi(hataMetni(h));
    } finally {
      setMesgul(false);
    }
  };

  return (
    <section aria-labelledby="sayfa-basligi" className="mx-auto flex max-w-6xl flex-col gap-5">
      <header>
        <h1
          id="sayfa-basligi"
          className="m-0 text-[26px] font-bold tracking-[-0.01em] text-metin md:text-[28px]"
        >
          Gelen kutusu
        </h1>
        <p className="m-0 mt-1 text-[14px] text-ikincil">
          Paylaş menüsünden ve hızlı yakalamadan gelenler
        </p>
      </header>

      <HizliYakalama
        projeler={projeler}
        onYakalandi={() => {
          if (sekme !== 'bekliyor') setSekme('bekliyor');
          else void yenile();
        }}
        onDosyaYuklemesiBasladi={() => setSekme('yuklemeler')}
      />

      <div role="tablist" aria-label="Gelen kutusu sekmeleri" className="flex flex-wrap gap-2">
        {SEKME_DUGMELERI.map((s) => (
          <button
            key={s.durum}
            type="button"
            role="tab"
            aria-selected={sekme === s.durum}
            onClick={() => sekmeDegistir(s.durum)}
            className={`min-h-[44px] cursor-pointer rounded-full border px-4 text-[14px] font-semibold ${
              sekme === s.durum
                ? 'border-transparent bg-bordo text-bordo-uzeri'
                : 'border-cizgi bg-yuzey text-metin'
            }`}
          >
            {s.etiket}
            {s.durum === 'yuklemeler' && aktifYuklemeSayisi > 0 ? (
              <span className="ml-1.5 tabular-nums" aria-label={`${aktifYuklemeSayisi} süren`}>
                ({aktifYuklemeSayisi})
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {sekme === 'yuklemeler' ? (
        <YuklemelerPaneli projeAdlari={projeAdlari} />
      ) : yukleniyor ? (
        <p role="status" className="m-0 text-[15px] text-ikincil">
          Yükleniyor…
        </p>
      ) : hata ? (
        <Kart ton="pembe" role="alert" className="flex flex-col gap-2">
          <p className="m-0 text-[15px]">{hata}</p>
          <button
            type="button"
            onClick={() => void yenile()}
            className="min-h-[44px] cursor-pointer self-start border-0 bg-transparent p-0 text-[14px] font-semibold text-baglanti"
          >
            Tekrar dene
          </button>
        </Kart>
      ) : kayitlar.length === 0 ? (
        <Kart className="flex flex-col items-center gap-3 text-center">
          <Maskot boyut={128} hal="uyuyor" dekoratif />
          <h2 className="m-0 text-[18px] font-bold">{sekmeBilgisi.bos}</h2>
          {sekme === 'bekliyor' && (
            <p className="m-0 max-w-md text-[14px] text-ikincil">
              Telefondan “Paylaş” ile gönderdiğin bağlantılar, metinler ve dosyalar buraya düşer.
              Yukarıdaki kutudan da hemen yakalayabilirsin.
            </p>
          )}
        </Kart>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <div className={secili ? 'hidden lg:block' : ''}>
            <p className="m-0 mb-2 text-[13px] text-ikincil">
              <Cip ton="sade">{kayitlar.length}</Cip>
            </p>
            <YakalamaListesi
              kayitlar={kayitlar}
              seciliId={seciliId}
              projeAdlari={projeAdlari}
              onSec={(id) => {
                setSeciliId(id);
                setIslemHatasi(null);
              }}
            />
          </div>
          <div className={secili ? '' : 'hidden lg:block'}>
            {secili ? (
              <YakalamaAyrintisi
                key={secili.id}
                kayit={secili}
                projeler={projeler}
                mesgul={mesgul}
                hata={islemHatasi}
                onGeri={() => setSeciliId(null)}
                onSil={async () => {
                  await yakalamayiSil(secili.id);
                  setSeciliId(null);
                  await yenile();
                }}
                onDonustur={(projeId) =>
                  void calistir(async () => {
                    await yakalamayiKaynagaDonustur(secili.id, projeId);
                  }, 'islendi')
                }
                onBagla={(projeId) =>
                  void calistir(async () => {
                    await yakalamayiGuncelle(secili.id, { durum: secili.durum as 'bekliyor' | 'reddedildi', alan: projeId });
                  })
                }
                onReddet={() =>
                  void calistir(async () => {
                    await yakalamayiGuncelle(secili.id, { durum: 'reddedildi' });
                  }, 'reddedildi')
                }
                onGeriAl={() =>
                  void calistir(async () => {
                    await yakalamayiGuncelle(secili.id, { durum: 'bekliyor' });
                  }, 'bekliyor')
                }
              />
            ) : (
              <Kart className="text-[15px] text-ikincil">
                Ayrıntısını görmek için listeden bir yakalama seç.
              </Kart>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

import { Cip, Dugme, Kart, Maskot } from '../../bilesenler';
import { useYuklemeDeposu, type YuklemePartisi } from '../../bilesenler/yukleme';
import { boyutBicimle } from '../paylas/paylasYardimcilari';
import { goreliZaman } from './yardimcilar';

interface YuklemelerPaneliOzellikleri {
  projeAdlari: Record<string, string>;
}

const HEDEF_ETIKETI = { kutuphane: 'Kütüphane', gelen: 'Gelen kutusu' } as const;

function partiDurumMetni(parti: YuklemePartisi, hataliGrup: boolean): string {
  if (parti.durum === 'yukleniyor') return `Yükleniyor · %${parti.yuzde}`;
  if (parti.durum === 'hata') return parti.hata ?? 'Yükleme yarıda kaldı.';
  if (parti.durum === 'sirada') return hataliGrup ? 'Bekletiliyor' : 'Sırada';
  return 'Tamamlandı';
}

/**
 * Gelen › Yüklemeler: sürmekte olan/yarıda kalan dosya yüklemeleri ve başarıyla
 * tamamlananların listesi. Yüklemeler uygulama genelindeki depodan gelir; başka
 * ekrana geçmek yüklemeyi kesmez.
 */
export function YuklemelerPaneli({ projeAdlari }: YuklemelerPaneliOzellikleri) {
  const { depo, durum } = useYuklemeDeposu();
  const hataliGruplar = new Set(
    durum.partiler.filter((p) => p.durum === 'hata').map((p) => p.grupId),
  );
  const surenler = durum.partiler.filter((p) => p.durum !== 'tamamlandi');
  const { gecmis } = durum;

  if (surenler.length === 0 && gecmis.length === 0) {
    return (
      <Kart className="flex flex-col items-center gap-3 text-center">
        <Maskot boyut={128} hal="uyuyor" dekoratif />
        <h2 className="m-0 text-[18px] font-bold">Henüz yükleme yok</h2>
        <p className="m-0 max-w-md text-[14px] text-ikincil">
          Paylaş menüsünden ya da buradan gönderdiğin dosyaların yüklenişi ve başarıyla
          yüklenenler burada görünür.
        </p>
      </Kart>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {surenler.length > 0 && (
        <section aria-labelledby="suren-yuklemeler" className="flex flex-col gap-2">
          <h2 id="suren-yuklemeler" className="m-0 text-[16px] font-bold text-metin">
            Sürenler
          </h2>
          <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Süren yüklemeler">
            {surenler.map((parti) => {
              const hatali = parti.durum === 'hata';
              const metin = partiDurumMetni(parti, hataliGruplar.has(parti.grupId));
              return (
                <li
                  key={parti.id}
                  className={`flex flex-col gap-2 rounded-[16px] border p-3 ${
                    hatali
                      ? 'border-hata/30 bg-hata-zemin'
                      : 'border-[var(--renk-yesil-kart-cizgi)] bg-[var(--renk-yesil-kart-zemin)]'
                  }`}
                >
                  <div className="flex flex-col gap-0.5">
                    <span className="break-words text-[15px] font-semibold text-metin [overflow-wrap:anywhere]">
                      {parti.dosyaAdlari.join(', ')}
                    </span>
                    <span className="flex flex-wrap items-center gap-1.5 text-[13px] text-ikincil">
                      <span>{HEDEF_ETIKETI[parti.hedef]}</span>
                      {parti.projeId && (
                        <Cip ton="yesil">{projeAdlari[parti.projeId] ?? 'Proje'}</Cip>
                      )}
                    </span>
                  </div>
                  <p
                    role={hatali ? 'alert' : 'status'}
                    className={`m-0 text-[13px] font-semibold ${hatali ? 'text-hata' : 'text-yesil-metin'}`}
                  >
                    {metin}
                  </p>
                  {!hatali && (
                    <div
                      role="progressbar"
                      aria-label={`${parti.dosyaAdlari.join(', ')} yükleme ilerlemesi`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={parti.yuzde}
                      className="h-2 w-full overflow-hidden rounded-full bg-yuzey"
                    >
                      <div
                        className="h-full rounded-full bg-fistik transition-all"
                        style={{ width: `${parti.yuzde}%` }}
                      />
                    </div>
                  )}
                  {hatali && (
                    <div className="flex flex-wrap gap-2">
                      {parti.tekrarDenebilir && (
                        <Dugme type="button" tur="sade" onClick={() => depo.tekrarDene(parti.baglam)}>
                          Tekrar dene
                        </Dugme>
                      )}
                      <Dugme type="button" tur="sade" onClick={() => depo.hatalariTemizle(parti.baglam)}>
                        Kaldır
                      </Dugme>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {gecmis.length > 0 && (
        <section aria-labelledby="basarili-yuklemeler" className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="basarili-yuklemeler" className="m-0 text-[16px] font-bold text-metin">
              Başarıyla yüklenenler <Cip ton="sade">{gecmis.length}</Cip>
            </h2>
            <button
              type="button"
              onClick={depo.gecmisiTemizle}
              className="min-h-[44px] cursor-pointer border-0 bg-transparent p-0 text-[14px] font-semibold text-baglanti"
            >
              Listeyi temizle
            </button>
          </div>
          <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Başarıyla yüklenenler">
            {gecmis.map((kayit) => {
              const boyut = boyutBicimle(kayit.boyut);
              return (
                <li
                  key={kayit.id}
                  className="flex items-start gap-3 rounded-[16px] border border-cizgi bg-yuzey p-3"
                >
                  <span aria-hidden="true" className="mt-0.5 shrink-0 text-[16px] text-yesil-metin">
                    ✓
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="break-words text-[15px] font-semibold text-metin [overflow-wrap:anywhere]">
                      {kayit.ad}
                    </span>
                    <span className="text-[13px] text-ikincil">
                      {HEDEF_ETIKETI[kayit.hedef]}
                      {boyut ? ` · ${boyut}` : ''} · {goreliZaman(new Date(kayit.tarih).toISOString())}
                    </span>
                    {kayit.projeId && (
                      <span className="flex flex-wrap gap-1.5">
                        <Cip ton="yesil">{projeAdlari[kayit.projeId] ?? 'Proje'}</Cip>
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

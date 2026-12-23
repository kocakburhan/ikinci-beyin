import { Link } from 'react-router';
import { Cip, Kart } from '../../bilesenler';
import { MiniAtlas } from './MiniAtlas';
import type { WikiBaglantiOzeti, WikiSayfaDetayi } from './tipler';
import {
  WIKI_TIP_HARITASI,
  guncellemeTarihiBicimle,
  kaynakYazarYilMetni,
  wikiYolundanAdrese,
} from './yardimcilar';

export interface AnsiklopediYanPanelOzellikleri {
  sayfa: WikiSayfaDetayi;
}

function BaglantiListesi({
  baslik,
  ogeler,
}: {
  baslik: string;
  ogeler: WikiBaglantiOzeti[];
}) {
  if (ogeler.length === 0) return null;

  return (
    <div className="flex flex-col gap-1.5">
      <h4 className="m-0 text-[12.5px] font-bold text-ikincil">{baslik}</h4>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {ogeler.map((oge) => {
          const adres = wikiYolundanAdrese(oge.yol);
          const tip = WIKI_TIP_HARITASI[oge.tip];
          const satir = (
            <span className="flex min-h-[44px] items-center justify-between gap-2 rounded-[10px] px-2.5 py-1.5 text-[14px] transition-colors hover:bg-zemin">
              <span className="min-w-0 truncate font-semibold text-metin">
                {oge.baslik}
              </span>
              <span className="shrink-0 text-[12px] text-ikincil">{tip.tekil}</span>
            </span>
          );

          return (
            <li key={`${oge.id}-${oge.yol}`}>
              {adres ? (
                <Link
                  to={adres}
                  className="block text-inherit no-underline hover:text-inherit"
                >
                  {satir}
                </Link>
              ) : (
                satir
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function AnsiklopediYanPanel({ sayfa }: AnsiklopediYanPanelOzellikleri) {
  const tipBilgisi = WIKI_TIP_HARITASI[sayfa.tip];
  const guncelleme = guncellemeTarihiBicimle(sayfa.guncellendi);
  const zamanOlayi = sayfa.zaman_olaylari[0] ?? null;
  const baglantiVar =
    sayfa.baglantilar.length > 0 || sayfa.geri_baglantilar.length > 0;

  return (
    <aside
      aria-label="Sayfa bilgisi"
      className="flex w-full min-w-0 flex-col gap-4 md:w-[275px] md:shrink-0 lg:w-[330px]"
    >
      {/* Zaman olayı varsa tarih ve zaman çizelgesi bağlantısı */}
      {zamanOlayi ? (
        <Kart ton="pembe" className="flex flex-col gap-2.5 p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="m-0 text-[14px] font-extrabold text-metin">Tarih</h3>
            {zamanOlayi.yaklasik ? (
              <Cip ton="seftali">Yaklaşık</Cip>
            ) : zamanOlayi.belirsiz ? (
              <Cip ton="seftali">Belirsiz</Cip>
            ) : null}
          </div>
          <p className="m-0 font-okuma text-[16px] font-semibold text-metin">
            {zamanOlayi.gosterim}
          </p>
          <Link
            to={`/atlas?odak=${encodeURIComponent(zamanOlayi.id)}`}
            className="inline-flex min-h-[44px] items-center justify-center rounded-[12px] border border-cizgi bg-yuzey px-3.5 text-[13.5px] font-bold text-baglanti transition-colors hover:border-baglanti"
          >
            Atlasta aç
          </Link>
        </Kart>
      ) : null}

      <MiniAtlas sayfaId={sayfa.id} />

      {/* Sayfa özeti */}
      <Kart className="grid grid-cols-[100px_minmax(0,1fr)] gap-x-2.5 gap-y-2 p-4 text-[13.5px]">
        <span className="text-ikincil">Tür</span>
        <span className="font-semibold text-metin">{tipBilgisi.tekil}</span>

        <span className="text-ikincil">Kaynak</span>
        <span className="font-semibold text-metin">
          {sayfa.kaynak_sayisi > 0 ? `${sayfa.kaynak_sayisi} kaynak` : 'Henüz yok'}
        </span>

        {guncelleme ? (
          <>
            <span className="text-ikincil">Güncelleme</span>
            <span className="font-semibold text-metin">{guncelleme}</span>
          </>
        ) : null}
      </Kart>

      {/* Bağlantılar */}
      <Kart aria-labelledby="ansiklopedi-baglantilar-baslik" className="flex flex-col gap-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3
              id="ansiklopedi-baglantilar-baslik"
              className="m-0 text-[14px] font-extrabold text-metin"
            >
              Bağlantılar
            </h3>
            {baglantiVar ? (
              <span className="text-[12px] font-semibold text-ikincil">
                {sayfa.baglantilar.length + sayfa.geri_baglantilar.length}
              </span>
            ) : null}
          </div>
          <Link
            to={`/ansiklopedi?gorunum=harita&odak=${encodeURIComponent(sayfa.id)}`}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[10px] border border-cizgi bg-zemin px-2.5 py-1 text-[12.5px] font-bold text-baglanti no-underline transition-colors hover:border-baglanti hover:text-baglanti-hover"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-4 w-4 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 8a3 3 0 1 0 0-6 3 3 0 1 0 0 6ZM5 22a3 3 0 1 0 0-6 3 3 0 1 0 0 6ZM19 22a3 3 0 1 0 0-6 3 3 0 1 0 0 6ZM6 16l5-8m2 0 5 8M8 19h8" />
            </svg>
            Haritada aç
          </Link>
        </div>

        {baglantiVar ? (
          <div className="flex flex-col gap-3">
            <BaglantiListesi
              baslik="Bu sayfanın bağlandıkları"
              ogeler={sayfa.baglantilar}
            />
            <BaglantiListesi
              baslik="Bu sayfaya bağlananlar"
              ogeler={sayfa.geri_baglantilar}
            />
          </div>
        ) : (
          <p className="m-0 text-[13.5px] text-ikincil">
            Bu sayfa için henüz bağlantı yok.
          </p>
        )}
      </Kart>

      {/* Kaynaklar */}
      <Kart aria-labelledby="ansiklopedi-kaynaklar-baslik" className="flex flex-col gap-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <h3
            id="ansiklopedi-kaynaklar-baslik"
            className="m-0 text-[14px] font-extrabold text-metin"
          >
            Kaynaklar
          </h3>
          {sayfa.kaynaklar.length > 0 ? (
            <span className="text-[12px] font-semibold text-ikincil">
              {sayfa.kaynaklar.length}
            </span>
          ) : null}
        </div>

        {sayfa.kaynaklar.length > 0 ? (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {sayfa.kaynaklar.map((kaynak) => {
              const altSatir = kaynakYazarYilMetni(kaynak);
              return (
                <li key={kaynak.citekey}>
                  <Link
                    to={`/kutuphane?kaynak=${encodeURIComponent(kaynak.citekey)}`}
                    className="flex flex-col gap-0.5 rounded-[12px] border border-ince-cizgi bg-zemin px-3 py-2.5 text-inherit no-underline transition-colors hover:border-baglanti"
                  >
                    <span className="break-words font-okuma text-[14px] font-semibold leading-snug text-metin">
                      {kaynak.baslik || kaynak.citekey}
                    </span>
                    {altSatir ? (
                      <span className="text-[12.5px] text-ikincil">{altSatir}</span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : sayfa.kaynak_sayisi > 0 ? (
          <p className="m-0 text-[13.5px] text-ikincil">
            Atıf yapılan kaynakların künyesi henüz kütüphanede yer almıyor.
          </p>
        ) : (
          <p className="m-0 text-[13.5px] text-ikincil">
            Bu sayfada henüz kaynak gösterilmedi.
          </p>
        )}
      </Kart>
    </aside>
  );
}

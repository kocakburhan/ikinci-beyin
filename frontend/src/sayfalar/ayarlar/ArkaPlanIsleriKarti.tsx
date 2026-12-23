import { Link, useInRouterContext } from 'react-router';
import { Kart } from '../../bilesenler';

const BAGLANTI_SINIFI =
  'inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-[14px] border border-cizgi bg-yuzey px-5 text-[15px] font-semibold leading-none text-metin transition-colors hover:border-baglanti hover:text-metin';

/**
 * Ayarlar sayfasından Arka plan işleri ekranına yönlendiren özet kart.
 */
export function ArkaPlanIsleriKarti() {
  const yonlendiriciIcinde = useInRouterContext();

  return (
    <Kart aria-labelledby="ayarlar-arka-plan-baslik" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2
            id="ayarlar-arka-plan-baslik"
            className="m-0 text-[18px] font-extrabold text-metin"
          >
            Arka plan işleri
          </h2>
          <p className="m-0 text-[14px] leading-relaxed text-ikincil">
            Süren, sıradaki ve tamamlanan işleri hangi bağlantının yaptığını takip et.
          </p>
        </div>

        {yonlendiriciIcinde ? (
          <Link to="/arka-plan" className={BAGLANTI_SINIFI}>
            Görüntüle
          </Link>
        ) : (
          <a href="/arka-plan" className={BAGLANTI_SINIFI}>
            Görüntüle
          </a>
        )}
      </div>
    </Kart>
  );
}

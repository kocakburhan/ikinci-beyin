import { TekrarIkonu } from './tekrarIkonlari';

export interface OturumBasligiProps {
  baslik: string;
  tamamlanan: number;
  toplam: number;
  geriAlEtiketi: string | null;
  onGeriAl: () => void;
  odakta: boolean;
  onOdak: () => void;
}

const PARCALI_SERIT_SINIRI = 30;

export function OturumBasligi({
  baslik,
  tamamlanan,
  toplam,
  geriAlEtiketi,
  onGeriAl,
  odakta,
  onOdak,
}: OturumBasligiProps) {
  const guvenliToplam = Math.max(0, toplam);
  const guvenliTamamlanan = Math.max(0, Math.min(tamamlanan, guvenliToplam));
  const geriAlEtkin = geriAlEtiketi !== null;
  const geriAlAd = geriAlEtiketi ?? 'Geri al';
  const odakEtiketi = odakta ? 'Odaktan çık' : 'Odak modu';
  const surekliCubuk = guvenliToplam > PARCALI_SERIT_SINIRI || guvenliToplam === 0;
  const yuzde = guvenliToplam > 0 ? Math.min(100, (guvenliTamamlanan / guvenliToplam) * 100) : 0;

  return (
    <div className="tekrar-oturum-baslik">
      <div className="tekrar-durum">
        <h2 className="tekrar-durum-baslik">{baslik}</h2>
        <span className="tekrar-durum-sayac">
          <b>{guvenliTamamlanan}</b> / {guvenliToplam} kart
        </span>
        <div className="tekrar-durum-araclar">
          <button
            type="button"
            className="tekrar-durum-geri"
            disabled={!geriAlEtkin}
            title={geriAlAd}
            aria-label={geriAlAd}
            onClick={onGeriAl}
          >
            <TekrarIkonu ad="undo-2" boyut={20} />
            <span className="tekrar-durum-geri-metin" aria-hidden="true">
              Geri al
            </span>
          </button>
          <button
            type="button"
            className="tekrar-ikon-dugme tekrar-durum-odak"
            title={odakEtiketi}
            aria-label={odakEtiketi}
            aria-pressed={odakta}
            onClick={onOdak}
          >
            <TekrarIkonu ad={odakta ? 'minimize' : 'maximize'} boyut={20} />
          </button>
        </div>
      </div>

      <div
        className={`tekrar-ilerleme${surekliCubuk ? ' tekrar-ilerleme--surekli' : ''}`}
        role="progressbar"
        aria-label={`${baslik} ilerlemesi`}
        aria-valuemin={0}
        aria-valuemax={guvenliToplam}
        aria-valuenow={guvenliTamamlanan}
      >
        {surekliCubuk ? (
          <div className="tekrar-ilerleme-dolgu" style={{ width: `${yuzde}%` }} />
        ) : (
          Array.from({ length: guvenliToplam }, (_, i) => {
            const durumSinifi =
              i < guvenliTamamlanan
                ? ' tekrar-ilerleme-parca--tamam'
                : i === guvenliTamamlanan
                  ? ' tekrar-ilerleme-parca--simdi'
                  : '';
            return <i key={i} className={`tekrar-ilerleme-parca${durumSinifi}`} aria-hidden="true" />;
          })
        )}
      </div>
    </div>
  );
}

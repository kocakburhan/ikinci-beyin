import type { Proje, TakvimGorevi } from '../../api';
import { TakvimIkonu } from './takvimIkonlari';
import { projeAdi, projeTonu, tonStili } from './takvimRenk';
import { sureMetni } from './tarih';
import type { OgeSecimi } from './tipler';

export function planlanacakGorevler(gorevler: readonly TakvimGorevi[]): TakvimGorevi[] {
  return gorevler.filter((g) => !g.gun && g.durum === 'acik' && !g.oneri);
}

export interface PlanlanacaklarOzellikleri {
  gorevler: readonly TakvimGorevi[];
  projeler: readonly Proje[];
  gecikenSayisi: number;
  dar?: boolean;
  onTarihsizEkle: () => void;
  onOgeAc: (secim: OgeSecimi) => void;
  onSaatSec: (gorevId: string) => void;
  onGecikenleriAc: () => void;
  onPlanOnerisiAc: () => void;
}

export function Planlanacaklar({
  gorevler,
  projeler,
  gecikenSayisi,
  dar = false,
  onTarihsizEkle,
  onOgeAc,
  onSaatSec,
  onGecikenleriAc,
  onPlanOnerisiAc,
}: PlanlanacaklarOzellikleri) {
  const havuz = planlanacakGorevler(gorevler);

  return (
    <section className="tk-kuyruk tk-kart" aria-label="Planlanacaklar">
      <div className="tk-satir tk-kuyruk-baslik">
        <h3>Planlanacaklar</h3>
        <b className="tk-rozet">{havuz.length}</b>
        <div className="tk-esne" />
        <button
          type="button"
          className="tk-dugme tk-dugme--kare"
          aria-label="Tarihsiz görev ekle"
          title="Tarihsiz görev ekle"
          onClick={onTarihsizEkle}
        >
          <TakvimIkonu ad="plus" />
        </button>
      </div>

      <p className="tk-kuyruk-aciklama">
        {dar
          ? 'Saat seçmek için bir göreve dokun.'
          : 'Tutamacından takvime sürükle veya saati kendin seç.'}
      </p>

      <div className="tk-havuz">
        {havuz.length > 0 ? (
          havuz.map((g) => {
            const pAd = projeAdi(g.proje, projeler);
            return (
              <div
                key={g.id}
                className="tk-havuz-oge"
                style={tonStili(projeTonu(g.proje, projeler))}
              >
                <button
                  type="button"
                  className="tk-dugme tk-tutamac"
                  data-takvim-surukle="gorev"
                  data-gorev-id={g.id}
                  aria-label="Takvime yerleştir"
                  title="Takvime yerleştir"
                  onClick={() => onSaatSec(g.id)}
                >
                  <TakvimIkonu ad="grip-vertical" />
                </button>
                <div className="tk-esne tk-havuz-govde">
                  <button
                    type="button"
                    className="tk-dugme tk-ad"
                    title={g.baslik}
                    onClick={() => onOgeAc({ tur: 'gorev', id: g.id })}
                  >
                    {g.baslik}
                  </button>
                  <div className="tk-meta">
                    <i className="tk-nokta" aria-hidden="true" />
                    <span className="tk-havuz-proje">{pAd ?? 'Genel'}</span>
                    {g.sure ? <span className="tk-havuz-sure">· {sureMetni(g.sure)}</span> : null}
                  </div>
                </div>
                <button
                  type="button"
                  className="tk-dugme tk-dugme--kare tk-havuz-saat"
                  aria-label="Saat seç"
                  title="Saat seç"
                  onClick={() => onSaatSec(g.id)}
                >
                  <TakvimIkonu ad="calendar-plus" />
                </button>
              </div>
            );
          })
        ) : (
          <p className="tk-bos">Plan bekleyen görev kalmadı.</p>
        )}

        {gecikenSayisi > 0 ? (
          <button
            type="button"
            className="tk-dugme tk-dugme--uyari tk-dugme--kucuk tk-geciken-dugme"
            onClick={onGecikenleriAc}
          >
            <TakvimIkonu ad="clock-alert" boyut={16} />
            <span>{gecikenSayisi} geciken görev</span>
            <TakvimIkonu ad="chevron-right" boyut={16} />
          </button>
        ) : null}
      </div>

      <button
        type="button"
        className="tk-dugme tk-dugme--akilli"
        onClick={onPlanOnerisiAc}
      >
        <TakvimIkonu ad="sparkles" />
        <span>Boşluklara yerleştir</span>
      </button>
    </section>
  );
}

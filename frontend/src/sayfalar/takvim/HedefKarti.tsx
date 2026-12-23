import { useEffect, useState } from 'react';
import { Link, useInRouterContext } from 'react-router';
import type {
  Proje,
  TakvimAyarlari,
  TakvimGorevi,
  TakvimHedefi,
} from '../../api';
import { GorevSatiri } from './GorevSatiri';
import { gunFarki, kisaTarih, sureMetni } from './tarih';
import { TakvimIkonu } from './takvimIkonlari';
import { projeAdi, projeTonu, tonStili } from './takvimRenk';
import type { TakvimEylemleri } from './tipler';

const SAYI_BICIMI = new Intl.NumberFormat('tr-TR');

const DONEM_ETIKETI: Record<TakvimHedefi['donem'], string> = {
  hafta: 'Hafta',
  ay: 'Ay',
  serbest: 'Serbest',
};

export interface HedefKartiOzellikleri {
  hedef: TakvimHedefi;
  bugun: string;
  gorevler: TakvimGorevi[];
  projeler: Proje[];
  eylemler: TakvimEylemleri;
  ayarlar?: TakvimAyarlari;
  /** Bugün görünümündeki küçük hâl. */
  kucuk?: boolean;
}

function olcuMetni(hedef: TakvimHedefi, bagliGorevSayisi: number): string {
  switch (hedef.olcu) {
    case 'gorev': {
      const toplam = hedef.hedef_deger ?? bagliGorevSayisi;
      return `${SAYI_BICIMI.format(hedef.ilerleme)}/${SAYI_BICIMI.format(toplam)} görev`;
    }
    case 'kelime':
      return `${SAYI_BICIMI.format(hedef.ilerleme)} / ${SAYI_BICIMI.format(hedef.hedef_deger ?? 0)} kelime`;
    case 'kart':
      return `${SAYI_BICIMI.format(hedef.ilerleme)} / ${SAYI_BICIMI.format(hedef.hedef_deger ?? 0)} kart`;
    case 'sure':
      return `${sureMetni(hedef.ilerleme)} / ${sureMetni(hedef.hedef_deger ?? 0)}`;
    case 'elle':
      return `${SAYI_BICIMI.format(hedef.ilerleme)} / ${SAYI_BICIMI.format(hedef.hedef_deger ?? 0)}`;
  }
}

function kalanGunMetni(hedef: TakvimHedefi, bugun: string): string {
  if (hedef.durum === 'birakildi') return 'Bırakıldı';
  if (hedef.oran >= 1) return 'Tamamlandı';
  const fark = gunFarki(bugun, hedef.bitis);
  if (fark < 0) return 'Süresi doldu';
  if (fark === 0) return 'Son gün';
  return `${fark} gün kaldı`;
}

export function HedefKarti({
  hedef,
  bugun,
  gorevler,
  projeler,
  eylemler,
  ayarlar,
  kucuk = false,
}: HedefKartiOzellikleri) {
  const [acik, setAcik] = useState(false);
  const routerIcinde = useInRouterContext();
  const bagliGorevler = gorevler.filter((g) => g.hedef === hedef.id);
  const proje = projeAdi(hedef.proje, projeler) ?? hedef.proje;
  const ton = projeTonu(hedef.proje, projeler);
  const yuzde = Math.max(0, Math.min(100, Math.round(hedef.oran * 100)));

  useEffect(() => {
    if (!acik) return;
    const tus = (olay: KeyboardEvent) => {
      if (olay.key === 'Escape') setAcik(false);
    };
    window.addEventListener('keydown', tus);
    return () => window.removeEventListener('keydown', tus);
  }, [acik]);

  const duzenle = () => eylemler.ogeAc({ tur: 'hedef', id: hedef.id });
  const projeGorevleriAdresi = hedef.proje
    ? `/takvim?gorunum=gorevler&tarih=${encodeURIComponent(bugun)}&proje=${encodeURIComponent(hedef.proje)}`
    : null;

  const siniflar = [
    'goal',
    'tk-hedef',
    'takvim-hedef',
    kucuk ? 'takvim-hedef--kucuk' : '',
    hedef.oneri ? 'takvim-hedef--oneri' : '',
    hedef.durum === 'birakildi' ? 'takvim-hedef--birakildi' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={siniflar}
      style={tonStili(ton)}
      data-oneri={hedef.oneri ? 'true' : undefined}
      data-durum={hedef.durum}
      onClick={duzenle}
    >
      <div className="row spread tk-goal__ust">
        <small
          className="tk-goal__bilgi"
          title={`${kisaTarih(hedef.baslangic, bugun)} – ${kisaTarih(hedef.bitis, bugun)}`}
        >
          {proje && (
            <>
              <span className="dot" aria-hidden="true" />
              <span className="tk-goal__proje">{proje}</span>
              <span className="tk-meta-ayrac" aria-hidden="true">
                ·
              </span>
            </>
          )}
          <span>{DONEM_ETIKETI[hedef.donem]}</span>
          <span className="tk-meta-ayrac" aria-hidden="true">
            ·
          </span>
          <span>{kalanGunMetni(hedef, bugun)}</span>
        </small>

        {!kucuk && (
          <button
            type="button"
            className="square tk-goal__duzenle"
            aria-label="Düzenle"
            title="Düzenle"
            onClick={(e) => {
              e.stopPropagation();
              duzenle();
            }}
          >
            <TakvimIkonu ad="pencil" boyut={18} />
          </button>
        )}
      </div>

      <h2 className="tk-goal__baslik takvim-hedef__baslik">{hedef.baslik}</h2>

      {!kucuk && hedef.aciklama && (
        <p className="tk-goal__aciklama takvim-hedef__aciklama">{hedef.aciklama}</p>
      )}

      <div
        className="load tk-goal__cubuk takvim-hedef__cubuk"
        role="progressbar"
        aria-valuenow={yuzde}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${hedef.baslik} ilerleme`}
      >
        <i
          className="tk-hedef__dolgu takvim-hedef__dolgu"
          style={{ width: `${yuzde}%` }}
        />
      </div>

      <div className="row tk-goal__olcu-satiri">
        <b className="grow tk-goal__olcu takvim-hedef__olcu">
          {olcuMetni(hedef, bagliGorevler.length)}
        </b>

        {!kucuk && hedef.olcu === 'elle' && hedef.durum === 'acik' && (
          <div
            className="row tk-goal__elle takvim-hedef__elle"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="outline square tk-goal__elle-dugme takvim-hedef__elle-dugme"
              aria-label="İlerlemeyi azalt"
              title="Azalt"
              disabled={hedef.ilerleme <= 0}
              onClick={(e) => {
                e.stopPropagation();
                void eylemler.hedefGuncelle(hedef.id, {
                  ilerleme: Math.max(0, hedef.ilerleme - 1),
                });
              }}
            >
              <TakvimIkonu ad="minus" boyut={18} />
            </button>
            <button
              type="button"
              className="outline square tk-goal__elle-dugme takvim-hedef__elle-dugme"
              aria-label="İlerlemeyi artır"
              title="Artır"
              onClick={(e) => {
                e.stopPropagation();
                void eylemler.hedefGuncelle(hedef.id, {
                  ilerleme: hedef.ilerleme + 1,
                });
              }}
            >
              <TakvimIkonu ad="plus" boyut={18} />
            </button>
          </div>
        )}
      </div>

      {!kucuk && (
        <div
          className="row wrap tk-goal__alt takvim-hedef__dugmeler"
          onClick={(e) => e.stopPropagation()}
        >
          {projeGorevleriAdresi &&
            (routerIcinde ? (
              <Link
                to={projeGorevleriAdresi}
                className="accent compact tk-goal__proje-gorevleri"
                onClick={(e) => e.stopPropagation()}
              >
                Proje görevleri
                <TakvimIkonu ad="arrow-right" boyut={16} />
              </Link>
            ) : (
              <a
                href={projeGorevleriAdresi}
                className="accent compact tk-goal__proje-gorevleri"
                onClick={(e) => e.stopPropagation()}
              >
                Proje görevleri
                <TakvimIkonu ad="arrow-right" boyut={16} />
              </a>
            ))}

          <span className="grow" />

          {hedef.durum === 'acik' && !hedef.oneri && (
            <button
              type="button"
              className="compact muted tk-goal__durum-dugme"
              onClick={(e) => {
                e.stopPropagation();
                void eylemler.hedefGuncelle(hedef.id, { durum: 'birakildi' });
              }}
            >
              Bırak
            </button>
          )}
          {hedef.durum === 'birakildi' && !hedef.oneri && (
            <button
              type="button"
              className="compact muted tk-goal__durum-dugme"
              onClick={(e) => {
                e.stopPropagation();
                void eylemler.hedefGuncelle(hedef.id, { durum: 'acik' });
              }}
            >
              Yeniden aç
            </button>
          )}
        </div>
      )}

      {!kucuk && bagliGorevler.length > 0 && (
        <div
          className="tk-goal__bagli takvim-hedef__bagli"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="tk-goal__bagli-ac takvim-hedef__bagli-ac"
            aria-expanded={acik}
            onClick={(e) => {
              e.stopPropagation();
              setAcik((onceki) => !onceki);
            }}
          >
            <span>Bağlı görevler ({bagliGorevler.length})</span>
            <TakvimIkonu
              ad="chevron-right"
              boyut={16}
              className={`tk-goal__ok ${acik ? 'tk-goal__ok--acik' : ''}`}
            />
          </button>

          {acik && (
            <div className="tk-goal__bagli-liste takvim-hedef__bagli-liste">
              {bagliGorevler.map((gorev) => (
                <GorevSatiri
                  key={gorev.id}
                  gorev={gorev}
                  bugun={bugun}
                  projeler={projeler}
                  eylemler={eylemler}
                  ayarlar={ayarlar}
                  hedefler={[hedef]}
                  hedefGoster={false}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {hedef.oneri && (
        <div className="tk-oneri-cubuk" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="tk-oneri-dugme tk-oneri-dugme--ekle"
            onClick={() => void eylemler.oneriOnayla([{ tur: 'hedef', id: hedef.id }])}
          >
            ✓ Ekle
          </button>
          <button
            type="button"
            className="tk-oneri-dugme tk-oneri-dugme--reddet"
            onClick={() => void eylemler.oneriReddet([{ tur: 'hedef', id: hedef.id }])}
          >
            ✕ İstemiyorum
          </button>
        </div>
      )}
    </div>
  );
}

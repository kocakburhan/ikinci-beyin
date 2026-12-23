import { Fragment, type ReactNode } from 'react';
import type {
  Hatirlatma,
  Koken,
  Proje,
  TakvimAyarlari,
  TakvimGorevi,
  TakvimHedefi,
} from '../../api';
import { goreliGun, gunEkle, sureMetni } from './tarih';
import { TakvimIkonu } from './takvimIkonlari';
import { projeAdi, projeTonu, tonStili } from './takvimRenk';
import type { TakvimEylemleri } from './tipler';

const KOKEN_ETIKETI: Record<Koken, string> = {
  kullanici: 'Sen',
  ai: 'YZ',
  karma: 'Karma',
};

export interface GorevSatiriOzellikleri {
  gorev: TakvimGorevi;
  bugun: string;
  projeler: Proje[];
  eylemler: TakvimEylemleri;
  /** Gecikmiş görevin yanında "Yarına taşı" seçeneğini de göster. */
  gecikmis?: boolean;
  /** Varsayılan hatırlatmayı hesaplamak için takvim ayarları. */
  ayarlar?: TakvimAyarlari;
  /** Görev bağlantısının başlığını göstermek için hedefler. */
  hedefler?: TakvimHedefi[];
  /** Gün görünümünde saati ayrı sütunda göster; Görevler'de gün ve saat meta satırındadır. */
  gunluk?: boolean;
  /** Bağlı görev listesinde hedef bağlantısını gizle. */
  hedefGoster?: boolean;
}

/**
 * Hatırlatma etkin mi? Alan yoksa/null ise ayardaki varsayılan kullanılır.
 * Hatırlatma yalnızca saatli, açık, öneri olmayan işlere gider (TAKVIM.md §9.2).
 */
export function hatirlatmaAcik(
  hatirlat: Hatirlatma | undefined,
  ayarlar: TakvimAyarlari | undefined,
  zamanVar: boolean,
  secenekler: { oneri?: boolean; durum?: TakvimGorevi['durum'] } = {},
): boolean {
  if (!zamanVar || secenekler.oneri) return false;
  if (secenekler.durum !== undefined && secenekler.durum !== 'acik') return false;
  if (hatirlat === 'kapali') return false;
  if (typeof hatirlat === 'number') return true;
  if (ayarlar === undefined) return true;
  return ayarlar.etkinlik_hatirlat_dk !== null;
}

export function HatirlatmaIkonu() {
  return (
    <span
      className="tk-hatirlatma"
      role="img"
      aria-label="Hatırlatma açık"
      title="Hatırlatma açık"
      data-hatirlatma="true"
    >
      <TakvimIkonu ad="bell" boyut={14} data-ikon="bell" />
    </span>
  );
}

function gecikmisMi(gorev: TakvimGorevi, bugunGun: string): boolean {
  if (gorev.durum !== 'acik') return false;
  if (gorev.gun !== null && gorev.gun < bugunGun) return true;
  if (gorev.son_gun !== null && gorev.son_gun < bugunGun) return true;
  return false;
}

function tasimaOnerisiMetni(gun: string | null, saat: string | null, bugun: string): string {
  const gunMetni = gun ? goreliGun(gun, bugun) : null;
  if (gunMetni && saat) return `${gunMetni} ${saat}'e taşınsın mı?`;
  if (gunMetni) return `${gunMetni}'e taşınsın mı?`;
  if (saat) return `${saat}'e taşınsın mı?`;
  return 'Taşınsın mı?';
}

export function GorevSatiri({
  gorev,
  bugun,
  projeler,
  eylemler,
  gecikmis = false,
  ayarlar,
  hedefler,
  gunluk = false,
  hedefGoster = true,
}: GorevSatiriOzellikleri) {
  const tamam = gorev.durum === 'tamam';
  const iptal = gorev.durum === 'iptal';
  const proje = projeAdi(gorev.proje, projeler) ?? gorev.proje;
  const ton = projeTonu(gorev.proje, projeler);
  const tamamlananAdim = gorev.adimlar.filter((a) => a.tamam).length;
  const tasimaOnerisiVar = !gorev.oneri && (gorev.oneri_gun !== null || gorev.oneri_saat !== null);
  const gecikmisDurum = gecikmisMi(gorev, bugun) || gecikmis;
  const hedef =
    hedefGoster && gorev.hedef ? hedefler?.find((h) => h.id === gorev.hedef) : undefined;
  const hatirlatmaVar =
    gorev.gun !== null &&
    gorev.saat !== null &&
    hatirlatmaAcik(gorev.hatirlat, ayarlar, true, {
      oneri: gorev.oneri,
      durum: gorev.durum,
    });

  const siniflar = [
    'line',
    'row',
    'tk-gorev',
    'takvim-gorev',
    tamam ? 'takvim-gorev--tamam' : '',
    iptal ? 'takvim-gorev--iptal' : '',
    gorev.oneri ? 'takvim-gorev--oneri' : '',
    tasimaOnerisiVar ? 'takvim-gorev--tasima' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const metaOgeleri: ReactNode[] = [];
  if (proje) {
    metaOgeleri.push(
      <span key="proje" className="tk-meta-proje">
        <span className="dot" aria-hidden="true" />
        {proje}
      </span>,
    );
  }
  if (!gunluk) {
    metaOgeleri.push(
      <span key="gun-saat" className="tk-meta-gun-saat">
        <span className="tk-meta-gun">
          {gorev.gun ? goreliGun(gorev.gun, bugun) : 'Tarihsiz'}
        </span>
        {gorev.saat && (
          <>
            {' '}
            <span className="tk-meta-saat">{gorev.saat}</span>
          </>
        )}
      </span>,
    );
  } else if (gorev.gun === null) {
    metaOgeleri.push(
      <span key="gun" className="tk-meta-gun">
        Tarihsiz
      </span>,
    );
  }
  if (gorev.sure !== null) {
    metaOgeleri.push(
      <span key="sure" className="tk-meta-sure">
        {sureMetni(gorev.sure)}
      </span>,
    );
  }
  if (gorev.adimlar.length > 0) {
    metaOgeleri.push(
      <span
        key="adim"
        className="tk-meta-adim"
        title={`${tamamlananAdim}/${gorev.adimlar.length} adım tamamlandı`}
      >
        {tamamlananAdim}/{gorev.adimlar.length}
      </span>,
    );
  }
  if (hedef || (hedefGoster && gorev.hedef)) {
    const hedefEtiketi = hedef?.baslik ?? 'Hedef';
    metaOgeleri.push(
      <button
        key="hedef"
        type="button"
        className="tk-meta-hedef"
        aria-label={`Hedefi aç: ${hedefEtiketi}`}
        title="Hedefi aç"
        onClick={(e) => {
          e.stopPropagation();
          if (gorev.hedef) eylemler.ogeAc({ tur: 'hedef', id: gorev.hedef });
        }}
      >
        {hedefEtiketi}
      </button>,
    );
  }
  if (gorev.calisilan_dk > 0) {
    metaOgeleri.push(
      <span key="calisilan" className="tk-meta-calisilan">
        Çalışılan {sureMetni(gorev.calisilan_dk)}
      </span>,
    );
  }
  if (gorev.yazan !== 'kullanici') {
    metaOgeleri.push(
      <span
        key="koken"
        className="takvim-koken tk-koken"
        data-koken={gorev.yazan}
      >
        {KOKEN_ETIKETI[gorev.yazan]}
      </span>,
    );
  }

  const buguneAl = () => {
    void eylemler.gorevTasi(gorev.id, { gun: bugun, saat: gorev.saat });
  };
  const yarinaTasi = () => {
    void eylemler.gorevTasi(gorev.id, { gun: gunEkle(bugun, 1), saat: gorev.saat });
  };

  return (
    <div
      className={siniflar}
      style={tonStili(ton)}
      data-oneri={gorev.oneri ? 'true' : undefined}
      data-durum={gorev.durum}
    >
      {gunluk && gorev.saat !== null && (
        <time className="tk-line-saat" dateTime={gorev.saat}>
          {gorev.saat}
        </time>
      )}

      <button
        type="button"
        role="checkbox"
        aria-checked={tamam}
        aria-label={tamam ? `${gorev.baslik} yeniden aç` : `${gorev.baslik} tamamla`}
        title={tamam ? 'Yeniden aç' : 'Tamamla'}
        className={`check ${tamam ? 'on' : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          void eylemler.gorevTamamla(gorev.id, !tamam);
        }}
      >
        <span className="check__kutu">
          {tamam && <TakvimIkonu ad="check" boyut={14} />}
        </span>
      </button>

      <div className="grow tk-line__icerik">
        <button
          type="button"
          className={`name tk-line__baslik ${tamam ? 'strike' : ''}`}
          onClick={() => eylemler.ogeAc({ tur: 'gorev', id: gorev.id })}
        >
          {gorev.baslik}
        </button>
        <div className="meta tk-line__meta">
          {metaOgeleri.map((oge, i) => (
            <Fragment key={i}>
              {i > 0 && (
                <span className="tk-meta-ayrac" aria-hidden="true">
                  ·
                </span>
              )}
              {oge}
            </Fragment>
          ))}
          {hatirlatmaVar && <HatirlatmaIkonu />}
        </div>
      </div>

      <div className="row tk-line__eylemler" onClick={(e) => e.stopPropagation()}>
        {!gorev.oneri && gorev.durum === 'acik' && gecikmisDurum && (
          <>
            <button type="button" className="compact accent tk-line__tasi" onClick={buguneAl}>
              Bugüne al
            </button>
            {gecikmis && (
              <button type="button" className="compact tk-line__tasi" onClick={yarinaTasi}>
                Yarına taşı
              </button>
            )}
          </>
        )}

        {!gorev.oneri &&
          gorev.durum === 'acik' &&
          !gecikmisDurum &&
          gorev.gun === null && (
            <button
              type="button"
              className="square active tk-line__eylem"
              aria-label="Planla"
              title="Planla"
              onClick={() => eylemler.yerlestirmeBaslat(gorev.id)}
            >
              <TakvimIkonu ad="calendar-plus" boyut={18} />
            </button>
          )}

        {!gorev.oneri &&
          gorev.durum === 'acik' &&
          !gecikmisDurum &&
          gorev.gun !== null && (
            <button
              type="button"
              className="square active tk-line__eylem"
              aria-label="Odaklan"
              title="Odaklan"
              onClick={() => void eylemler.calismaBaslat(gorev.id)}
            >
              <TakvimIkonu ad="play" boyut={18} />
            </button>
          )}

        <button
          type="button"
          className="square tk-line__ayrinti"
          aria-label="Ayrıntılar"
          title="Ayrıntılar"
          onClick={() => eylemler.ogeAc({ tur: 'gorev', id: gorev.id })}
        >
          <TakvimIkonu ad="chevron-right" boyut={18} />
        </button>
      </div>

      {gorev.oneri && (
        <div className="tk-oneri-cubuk" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="tk-oneri-dugme tk-oneri-dugme--ekle"
            onClick={() => void eylemler.oneriOnayla([{ tur: 'gorev', id: gorev.id }])}
          >
            ✓ Ekle
          </button>
          <button
            type="button"
            className="tk-oneri-dugme tk-oneri-dugme--reddet"
            onClick={() => void eylemler.oneriReddet([{ tur: 'gorev', id: gorev.id }])}
          >
            ✕ İstemiyorum
          </button>
        </div>
      )}

      {tasimaOnerisiVar && (
        <div className="tk-tasima-cubuk" onClick={(e) => e.stopPropagation()}>
          <span className="tk-tasima-cubuk__metin">
            {tasimaOnerisiMetni(gorev.oneri_gun, gorev.oneri_saat, bugun)}
          </span>
          <div className="tk-tasima-cubuk__dugmeler">
            <button
              type="button"
              className="tk-oneri-dugme tk-oneri-dugme--ekle tk-tasima-cubuk__dugme"
              aria-label="Taşıma önerisini onayla"
              onClick={() => void eylemler.oneriOnayla([{ tur: 'gorev', id: gorev.id }])}
            >
              ✓
            </button>
            <button
              type="button"
              className="tk-oneri-dugme tk-oneri-dugme--reddet tk-tasima-cubuk__dugme"
              aria-label="Taşıma önerisini reddet"
              onClick={() => void eylemler.oneriReddet([{ tur: 'gorev', id: gorev.id }])}
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

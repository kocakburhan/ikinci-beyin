import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router';
import type {
  Koken,
  Proje,
  TakvimEtkinligi,
  TakvimGorevi,
  TakvimHedefi,
} from '../../api';
import { HedefKarti } from './HedefKarti';
import {
  GorevSatiri,
  HatirlatmaIkonu,
  hatirlatmaAcik,
} from './GorevSatiri';
import {
  goreliGun,
  gunFarki,
  haftaGunleri,
  haftaninGunu,
  KISA_GUN_ADLARI,
  saatDakika,
  sureMetni,
  uzunTarih,
} from './tarih';
import { TakvimIkonu } from './takvimIkonlari';
import {
  kendiligindenTonu,
  projeAdi,
  projeTonu,
  tonStili,
} from './takvimRenk';
import type { BugunGorunumuOzellikleri } from './tipler';
import './takvim-belirtec.css';
import './liste.css';

const KOKEN_ETIKETI: Record<Koken, string> = {
  kullanici: 'Sen',
  ai: 'YZ',
  karma: 'Karma',
};

const YAKLASAN_TUR_ETIKETI = {
  sinav: 'Sınav',
  teslim: 'Teslim',
  yayin: 'Yayın',
} as const;

function gecikmisMi(gorev: TakvimGorevi, bugunGun: string): boolean {
  if (gorev.durum !== 'acik') return false;
  if (gorev.gun !== null && gorev.gun < bugunGun) return true;
  if (gorev.son_gun !== null && gorev.son_gun < bugunGun) return true;
  return false;
}

function etkinlikDakika(etkinlik: TakvimEtkinligi): number {
  if (!etkinlik.baslangic) return 0;
  if (!etkinlik.bitis) return 60;
  const bas = saatDakika(etkinlik.baslangic);
  const bit = saatDakika(etkinlik.bitis);
  if (bit > bas) return bit - bas;
  if (bit < bas) return 1440 - bas + bit;
  return 0;
}

type GunOgesi =
  | { tur: 'etkinlik'; anahtar: string; etkinlik: TakvimEtkinligi; saat: string | null; baslik: string }
  | { tur: 'gorev'; anahtar: string; gorev: TakvimGorevi; saat: string | null; baslik: string };

function gunOgeleriniSirala(ogeler: GunOgesi[]): GunOgesi[] {
  return [...ogeler].sort((a, b) => {
    if (a.saat === null && b.saat !== null) return 1;
    if (a.saat !== null && b.saat === null) return -1;
    if (a.saat !== null && b.saat !== null) {
      const fark = a.saat.localeCompare(b.saat);
      if (fark !== 0) return fark;
    }
    return a.baslik.localeCompare(b.baslik, 'tr');
  });
}

interface EtkinlikSatiriOzellikleri {
  etkinlik: TakvimEtkinligi;
  projeler: Proje[];
  ayarlar: BugunGorunumuOzellikleri['ayarlar'];
  eylemler: BugunGorunumuOzellikleri['eylemler'];
}

function EtkinlikSatiri({
  etkinlik,
  projeler,
  ayarlar,
  eylemler,
}: EtkinlikSatiriOzellikleri) {
  const proje = projeAdi(etkinlik.proje, projeler) ?? etkinlik.proje;
  const ton = projeTonu(etkinlik.proje, projeler);
  const dakika = etkinlikDakika(etkinlik);
  const hatirlatmaVar = hatirlatmaAcik(
    etkinlik.hatirlat,
    ayarlar,
    etkinlik.baslangic !== null,
    { oneri: etkinlik.oneri },
  );
  const ac = () =>
    eylemler.ogeAc({
      tur: 'etkinlik',
      id: etkinlik.id,
      tekrarGunu: etkinlik.tekrar_gunu,
    });

  const metaOgeleri: ReactNode[] = [];
  if (proje) {
    metaOgeleri.push(
      <span key="proje" className="tk-meta-proje">
        <span className="dot" aria-hidden="true" />
        {proje}
      </span>,
    );
  }
  if (etkinlik.baslangic === null) {
    metaOgeleri.push(
      <span key="tumgun" className="tk-meta-tumgun">
        Tüm gün
      </span>,
    );
  } else if (dakika > 0) {
    metaOgeleri.push(
      <span key="sure" className="tk-meta-sure">
        {sureMetni(dakika)}
      </span>,
    );
  }
  if (etkinlik.yazan !== 'kullanici') {
    metaOgeleri.push(
      <span key="koken" className="takvim-koken tk-koken" data-koken={etkinlik.yazan}>
        {KOKEN_ETIKETI[etkinlik.yazan]}
      </span>,
    );
  }

  const siniflar = [
    'line',
    'row',
    'tk-gorev',
    'tk-etkinlik',
    'takvim-etkinlik',
    etkinlik.oneri ? 'takvim-etkinlik--oneri' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={siniflar}
      style={tonStili(ton)}
      data-oneri={etkinlik.oneri ? 'true' : undefined}
    >
      {etkinlik.baslangic !== null && (
        <time className="tk-line-saat" dateTime={etkinlik.baslangic}>
          {etkinlik.baslangic}
        </time>
      )}
      <span className="tk-line-ikon" aria-hidden="true">
        <TakvimIkonu ad="calendar" boyut={18} />
      </span>

      <div className="grow tk-line__icerik">
        <button
          type="button"
          className="name tk-line__baslik takvim-etkinlik__baslik"
          onClick={ac}
        >
          {etkinlik.baslik}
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
        <button
          type="button"
          className="square tk-line__ayrinti"
          aria-label="Ayrıntılar"
          title="Ayrıntılar"
          onClick={ac}
        >
          <TakvimIkonu ad="chevron-right" boyut={18} />
        </button>
      </div>

      {etkinlik.oneri && (
        <div className="tk-oneri-cubuk" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="tk-oneri-dugme tk-oneri-dugme--ekle"
            onClick={() =>
              void eylemler.oneriOnayla([{ tur: 'etkinlik', id: etkinlik.id }])
            }
          >
            ✓ Ekle
          </button>
          <button
            type="button"
            className="tk-oneri-dugme tk-oneri-dugme--reddet"
            onClick={() =>
              void eylemler.oneriReddet([{ tur: 'etkinlik', id: etkinlik.id }])
            }
          >
            ✕ İstemiyorum
          </button>
        </div>
      )}
    </div>
  );
}

export function BugunGorunumu({
  veri,
  eylemler,
  projeler,
  ayarlar,
  onDavetPlanla,
  onDavetKapat,
  tarih,
  siradakiKart,
  aralikVeri,
}: BugunGorunumuOzellikleri) {
  const gosterilenGun = tarih ?? veri.bugun;
  const bugunMu = gosterilenGun === veri.bugun;
  const haftaGunleriListesi = haftaGunleri(gosterilenGun);

  const gunEtkinlikleri = bugunMu
    ? veri.etkinlikler
    : (aralikVeri?.etkinlikler ?? []).filter((e) => e.tekrar_gunu === gosterilenGun);
  const gunGorevleri = bugunMu
    ? veri.gorevler.filter((g) => g.durum !== 'iptal' && !gecikmisMi(g, veri.bugun))
    : (aralikVeri?.gorevler ?? []).filter(
        (g) => g.durum !== 'iptal' && g.gun === gosterilenGun,
      );

  const gunOgeleri = gunOgeleriniSirala([
    ...gunEtkinlikleri.map(
      (etkinlik): GunOgesi => ({
        tur: 'etkinlik',
        anahtar: `etkinlik:${etkinlik.id}:${etkinlik.tekrar_gunu}`,
        etkinlik,
        saat: etkinlik.baslangic,
        baslik: etkinlik.baslik,
      }),
    ),
    ...gunGorevleri.map(
      (gorev): GunOgesi => ({
        tur: 'gorev',
        anahtar: `gorev:${gorev.id}`,
        gorev,
        saat: gorev.saat,
        baslik: gorev.baslik,
      }),
    ),
  ]);

  const gunOzeti = bugunMu
    ? veri.gun
    : aralikVeri?.gunler.find((g) => g.gun === gosterilenGun);
  const hesaplananPlanlananDk = gunOgeleri.reduce((toplam, oge) => {
    if (oge.tur === 'etkinlik') return toplam + etkinlikDakika(oge.etkinlik);
    if (oge.gorev.durum === 'iptal') return toplam;
    return toplam + (oge.gorev.sure ?? 0);
  }, 0);
  const planlananDk = gunOzeti ? gunOzeti.planlanan_dk : hesaplananPlanlananDk;
  const calisilanDk = gunOzeti?.calisilan_dk ?? 0;

  const sinirAsildi = planlananDk > ayarlar.gunluk_sinir_dk;
  const yukOrani =
    ayarlar.gunluk_sinir_dk > 0
      ? Math.min(100, Math.round((planlananDk / ayarlar.gunluk_sinir_dk) * 100))
      : 0;

  const gecikenler = veri.gorevler
    .filter((g) => gecikmisMi(g, veri.bugun))
    .sort((a, b) => (a.gun ?? a.son_gun ?? '').localeCompare(b.gun ?? b.son_gun ?? ''));
  const yaklasanlar = [...veri.kendiliginden].sort((a, b) => a.tarih.localeCompare(b.tarih));

  const hedefListesi: TakvimHedefi[] = bugunMu
    ? veri.hedefler
    : (aralikVeri?.hedefler ?? veri.hedefler);

  return (
    <div className="tk tk-liste-sayfa takvim-liste-sayfa">
      <div className="inside">
        <div className="row daystrip" role="group" aria-label="Haftanın günleri">
          {haftaGunleriListesi.map((gun) => {
            const secili = gun === gosterilenGun;
            const gunNo = Number(gun.slice(8, 10));
            const gunKisa = KISA_GUN_ADLARI[haftaninGunu(gun)];
            return (
              <button
                key={gun}
                type="button"
                className={secili ? 'active' : ''}
                aria-pressed={secili}
                aria-current={secili ? 'date' : undefined}
                aria-label={`${gunKisa} ${gunNo}`}
                title={uzunTarih(gun, veri.bugun)}
                onClick={() => eylemler.tarihSec(gun, 'bugun')}
              >
                <small>{gunKisa}</small>
                <b>{gunNo}</b>
              </button>
            );
          })}
        </div>

        {bugunMu && siradakiKart ? (
          <div className="tk-siradaki">{siradakiKart}</div>
        ) : null}

        <section className="tk-akis" aria-label="Günün akışı">
          <div
            className={`takvim-yuk tk-gun-yuk ${sinirAsildi ? 'takvim-yuk--asildi' : ''}`}
            data-asildi={sinirAsildi ? 'true' : undefined}
          >
            <div className="row spread tk-gun-yuk__ust">
              <b className="tk-akis-baslik">Günün akışı</b>
              <button
                type="button"
                className={`compact tk-gun-yuk__dugme ${sinirAsildi ? 'warn' : 'muted'}`}
                title="Günlük yük"
              >
                {sureMetni(planlananDk)} / {sureMetni(ayarlar.gunluk_sinir_dk)}
              </button>
            </div>
            <div
              className={`load tk-gun-yuk__cubuk ${sinirAsildi ? 'load--asildi' : ''}`}
              role="progressbar"
              aria-label="Günün yükü"
              aria-valuemin={0}
              aria-valuemax={Math.max(0, ayarlar.gunluk_sinir_dk)}
              aria-valuenow={Math.min(Math.max(0, planlananDk), Math.max(0, ayarlar.gunluk_sinir_dk))}
            >
              <i style={{ width: `${yukOrani}%` }} />
            </div>
            {calisilanDk > 0 && (
              <small className="tk-gun-yuk__calisilan">
                Çalışılan {sureMetni(calisilanDk)}
              </small>
            )}
            {sinirAsildi && (
              <p className="notice warn tk-gun-yuk__uyari">
                Günlük çalışma sınırı aşıldı; bazı işleri yarına kaydırabilirsin.
              </p>
            )}
          </div>

          <div className="tk-liste takvim-liste">
            {gunOgeleri.length === 0 ? (
              <p className="empty">Burada henüz bir plan yok.</p>
            ) : (
              gunOgeleri.map((oge) =>
                oge.tur === 'etkinlik' ? (
                  <EtkinlikSatiri
                    key={oge.anahtar}
                    etkinlik={oge.etkinlik}
                    projeler={projeler}
                    ayarlar={ayarlar}
                    eylemler={eylemler}
                  />
                ) : (
                  <GorevSatiri
                    key={oge.anahtar}
                    gorev={oge.gorev}
                    bugun={veri.bugun}
                    projeler={projeler}
                    eylemler={eylemler}
                    ayarlar={ayarlar}
                    hedefler={hedefListesi}
                    gunluk
                  />
                ),
              )
            )}
          </div>

          <button
            type="button"
            className="smart"
            onClick={() => eylemler.yeniOge({ gun: gosterilenGun })}
          >
            <TakvimIkonu ad="plus" boyut={18} />
            Görev ekle
          </button>
        </section>

        {veri.davetler.length > 0 && (
          <section className="tk-bolum" aria-label="Planlama davetleri">
            <div className="tk-davetler">
              {veri.davetler.map((davet) => (
                <div key={davet.id} className="tk-davet takvim-davet">
                  <div className="tk-davet__icerik">
                    <h3 className="tk-davet__baslik takvim-davet__baslik">{davet.baslik}</h3>
                    <p className="tk-davet__metin muted takvim-davet__metin">{davet.metin}</p>
                  </div>
                  <div className="row wrap tk-davet__dugmeler">
                    <button
                      type="button"
                      className="primary"
                      onClick={() => onDavetPlanla(davet)}
                    >
                      Planla
                    </button>
                    <button
                      type="button"
                      className="outline"
                      onClick={() => onDavetKapat(davet)}
                    >
                      Şimdi değil
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {gecikenler.length > 0 && (
          <section className="tk-bolum" aria-label="Gecikenler">
            <div className="row spread tk-bolum__baslik-satiri">
              <h2 className="takvim-bolum__baslik tk-bolum-baslik">Gecikenler</h2>
              <span className="badge tk-badge-uyari">{gecikenler.length}</span>
            </div>
            <div className="tk-liste">
              {gecikenler.map((gorev) => (
                <GorevSatiri
                  key={gorev.id}
                  gorev={gorev}
                  bugun={veri.bugun}
                  projeler={projeler}
                  eylemler={eylemler}
                  ayarlar={ayarlar}
                  hedefler={hedefListesi}
                  gecikmis
                />
              ))}
            </div>
          </section>
        )}

        {yaklasanlar.length > 0 && (
          <section className="tk-bolum" aria-label="Yaklaşanlar">
            <div className="row spread tk-bolum__baslik-satiri">
              <h2 className="takvim-bolum__baslik tk-bolum-baslik">Yaklaşanlar</h2>
            </div>
            <div className="tk-liste">
              {yaklasanlar.map((oge) => {
                const kalan = gunFarki(veri.bugun, oge.tarih);
                const kalanMetni =
                  kalan <= 0 ? 'Bugün' : kalan === 1 ? 'Yarın' : `${kalan} gün kaldı`;
                return (
                  <Link
                    key={`${oge.tur}-${oge.tarih}-${oge.baslik}`}
                    to={oge.adres}
                    className={`line row tk-link tk-yaklasan takvim-yaklasan takvim-yaklasan--${oge.tur}`}
                    style={tonStili(kendiligindenTonu(oge.tur))}
                  >
                    <span className="dot" aria-hidden="true" />
                    <span
                      className={`tk-rozet tk-yaklasan__rozet takvim-yaklasan__rozet takvim-yaklasan__rozet--${oge.tur}`}
                    >
                      {YAKLASAN_TUR_ETIKETI[oge.tur]}
                    </span>
                    <span className="grow tk-yaklasan__baslik takvim-yaklasan__baslik">
                      {oge.baslik}
                    </span>
                    <span className="meta tk-yaklasan__tarih takvim-yaklasan__tarih">
                      {goreliGun(oge.tarih, veri.bugun)} · {kalanMetni}
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {veri.gun.tekrar_karti !== null && (
          <section className="tk-bolum" aria-label="Tekrar kartları">
            <Link
              to="/tekrar"
              className="line row tk-link tk-tekrar takvim-tekrar-karti"
            >
              <div className="grow">
                <h2 className="takvim-tekrar-karti__baslik tk-bolum-baslik">
                  Tekrar kartları
                </h2>
                <p className="muted takvim-tekrar-karti__alt">
                  {veri.gun.tekrar_karti > 0
                    ? `Bugün ${veri.gun.tekrar_karti} kart tekrar bekliyor`
                    : 'Bugün için bekleyen tekrar kartı yok'}
                </p>
              </div>
              <span className="badge">{veri.gun.tekrar_karti} kart</span>
            </Link>
          </section>
        )}

        {veri.hedefler.length > 0 && (
          <section className="tk-bolum" aria-label="Bugünü kapsayan hedefler">
            <div className="row spread tk-bolum__baslik-satiri">
              <h2 className="takvim-bolum__baslik tk-bolum-baslik">Hedefler</h2>
            </div>
            <div className="tk-hedef-izgara tk-hedef-izgara--kucuk">
              {veri.hedefler.map((hedef) => (
                <HedefKarti
                  key={hedef.id}
                  hedef={hedef}
                  bugun={veri.bugun}
                  gorevler={veri.gorevler}
                  projeler={projeler}
                  eylemler={eylemler}
                  ayarlar={ayarlar}
                  kucuk
                />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

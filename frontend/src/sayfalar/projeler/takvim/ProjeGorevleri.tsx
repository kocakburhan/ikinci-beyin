import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { Proje } from '../../../api';
import { bugun as bugunAl } from '../../takvim/tarih';
import { ProjeIkonu } from '../projeIkonlari';
import { GorevEkleDiyalogu } from './GorevEkleDiyalogu';
import { ProjeGorevSatiri } from './ProjeGorevSatiri';
import { haftaAraligi } from './yardimcilar';
import { useProjeGorevleri } from './useProjeGorevleri';
import '../proje-belirtec.css';
import '../projeler-ortak.css';
import './takvim-bagi.css';

export interface ProjeGorevleriOzellikleri {
  proje: Proje;
  /** Detay ekranındaki bölüm kutusunun sınıfı (görünümü detay ekranı belirler). */
  className?: string;
}

/** Detay ekranındaki "Görevler" bölümü: görev satırları, ekleme düğmesi, haftalık grafik. */
export function ProjeGorevleri({ proje, className }: ProjeGorevleriOzellikleri) {
  const [ekleAcik, setEkleAcik] = useState(false);
  const bugunGun = bugunAl();
  const { gorevler, haftalik, yukleniyor, hata, tamamla, yenidenAc } =
    useProjeGorevleri({ projeId: proje.id });

  const enBuyuk = useMemo(
    () => Math.max(0, ...haftalik.map((gun) => gun.sayi)),
    [haftalik],
  );

  const kokSinifi = ['pj', 'pj-gorevler', className].filter(Boolean).join(' ');

  return (
    <section className={kokSinifi} aria-label="Görevler">
      <div className="pj-gorevler__bas row">
        <h3>Görevler</h3>
        {!proje.arsivli ? (
          <button
            type="button"
            className="pj-kare pj-yeni-gorev sq btn"
            aria-label="Yeni görev"
            title="Yeni görev"
            onClick={() => setEkleAcik(true)}
          >
            <ProjeIkonu ad="plus" />
          </button>
        ) : null}
      </div>

      {hata ? (
        <p role="alert" className="pj-hata">
          {hata}
        </p>
      ) : null}

      {yukleniyor && gorevler.length === 0 ? (
        <p role="status" className="pj-yukleniyor">
          Yükleniyor…
        </p>
      ) : null}

      {!yukleniyor && !hata && gorevler.length === 0 ? (
        <p className="pj-gorevler__bos small">Henüz bir kayıt yok.</p>
      ) : null}

      {gorevler.map((gorev) => (
        <ProjeGorevSatiri
          key={gorev.id}
          gorev={gorev}
          bugun={bugunGun}
          detay
          onTamamla={tamamla}
          onYenidenAc={yenidenAc}
        />
      ))}

      {gorevler.length > 0 ? (
        <>
          <div
            className="pj-chart chart"
            role="group"
            aria-label="Haftalık açık görev sayısı"
          >
            {haftalik.map((gun) => {
              const bugunMu = gun.gun === bugunGun;
              const yukseklik =
                gun.sayi > 0 && enBuyuk > 0 ? (46 * gun.sayi) / enBuyuk : 2;
              return (
                <span
                  key={gun.gun}
                  className={`pj-chart__gun${bugunMu ? ' pj-chart__gun--bugun' : ''}`}
                  data-gun={gun.gun}
                  data-sayi={gun.sayi}
                  data-bugun={bugunMu ? 'true' : undefined}
                  aria-current={bugunMu ? 'date' : undefined}
                  title={`${gun.gun}: ${gun.sayi} açık görev`}
                >
                  {gun.sayi > 0 ? gun.sayi : ''}
                  <i
                    aria-hidden="true"
                    style={{ height: `${yukseklik}px` }}
                  />
                  {Number(gun.gun.slice(8, 10))}
                </span>
              );
            })}
          </div>
          <small className="pj-chart-not">
            {haftaAraligi(
              haftalik.map((gun) => gun.gun),
              bugunGun,
            )}{' '}
            · Açık görev sayısı
          </small>
        </>
      ) : null}

      <Link to={`/takvim?gorunum=gorevler&proje=${encodeURIComponent(proje.id)}`} className="pj-takvim-baglantisi">
        Takvimde gör
      </Link>

      {ekleAcik ? (
        <GorevEkleDiyalogu
          projeId={proje.id}
          projeler={[proje]}
          onKapat={() => setEkleAcik(false)}
        />
      ) : null}
    </section>
  );
}

import { Link } from 'react-router';
import type { Proje, TakvimGorevi } from '../../../api';
import { ProjeIkonu } from '../projeIkonlari';
import { gorevTarihCipi } from './yardimcilar';

export interface ProjeGorevSatiriOzellikleri {
  gorev: TakvimGorevi;
  bugun: string;
  /** Yalnızca liste ekranındaki yaklaşan işlerde gösterilir. */
  proje?: Proje | null;
  /** Detay ekranında başlıklar tek satıra kısılmaz, alt satıra kırılır. */
  detay?: boolean;
  /** Çağıranın ekleyeceği sınıf (ör. ilk sıradaki işi işaretlemek için). */
  className?: string;
  onTamamla: (id: string) => Promise<void> | void;
  onYenidenAc: (id: string) => Promise<void> | void;
}

export function ProjeGorevSatiri({
  gorev,
  bugun,
  proje,
  detay = false,
  className,
  onTamamla,
  onYenidenAc,
}: ProjeGorevSatiriOzellikleri) {
  const tamam = gorev.durum === 'tamam';
  const cip = gorevTarihCipi(gorev, bugun);
  const siniflar = [
    'pj-todo',
    'todo',
    detay ? 'pj-todo--detay' : '',
    tamam ? 'pj-todo--tamam' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');
  const baslikSinifi = [
    'pj-link',
    'link',
    'pj-ellipsis',
    'ellipsis',
    tamam ? 'pj-tamam muted' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={siniflar}>
      <button
        type="button"
        className="pj-check check"
        aria-label={tamam ? 'Yeniden aç' : 'Tamamla'}
        title={tamam ? 'Yeniden aç' : 'Tamamla'}
        onClick={() => {
          void (tamam ? onYenidenAc(gorev.id) : onTamamla(gorev.id));
        }}
      >
        <ProjeIkonu ad={tamam ? 'circle-check' : 'circle'} boyut={21} />
      </button>

      <div className="pj-todo__icerik grow">
        <Link
          to={`/takvim?ac=gorev:${encodeURIComponent(gorev.id)}`}
          className={baslikSinifi}
        >
          {gorev.baslik}
        </Link>
        {proje ? (
          <Link
            to={`/projeler/${encodeURIComponent(proje.id)}`}
            className="pj-proje-bagi small link pj-ellipsis ellipsis"
          >
            {proje.ad}
          </Link>
        ) : null}
      </div>

      <span className={`pj-date date${cip.vurgulu ? ' urgent' : ''}`}>{cip.metin}</span>
    </div>
  );
}

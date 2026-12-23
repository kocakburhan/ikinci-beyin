import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Proje, TakvimGorevi } from '../../../api';
import { bugun as bugunAl } from '../../takvim/tarih';
import { ProjeIkonu } from '../projeIkonlari';
import { GorevEkleDiyalogu } from './GorevEkleDiyalogu';
import { ProjeGorevSatiri } from './ProjeGorevSatiri';
import { useProjeGorevleri } from './useProjeGorevleri';
import '../proje-belirtec.css';
import '../projeler-ortak.css';
import './takvim-bagi.css';

export interface YaklasanIslerOzellikleri {
  /** Bütün projeler (arşivliler süzülür, görev satırında proje adı için). */
  projeler: Proje[];
}

interface TumIslerPenceresiOzellikleri {
  gorevler: TakvimGorevi[];
  bugun: string;
  projeler: Map<string, Proje>;
  hata: string | null;
  onTamamla: (id: string) => Promise<void>;
  onYenidenAc: (id: string) => Promise<void>;
  onGorevEkle: () => void;
  onKapat: () => void;
}

function TumIslerPenceresi({
  gorevler,
  bugun,
  projeler,
  hata,
  onTamamla,
  onYenidenAc,
  onGorevEkle,
  onKapat,
}: TumIslerPenceresiOzellikleri) {
  const pencere = useRef<HTMLDialogElement>(null);
  const baslikId = useId();

  useEffect(() => {
    const p = pencere.current;
    if (!p) return;
    if (typeof p.showModal === 'function') p.showModal();
    else p.setAttribute('open', '');
    return () => {
      if (typeof p.close === 'function') p.close();
      else p.removeAttribute('open');
    };
  }, []);

  useEffect(() => {
    const tusDinle = (olay: KeyboardEvent) => {
      if (olay.key === 'Escape') {
        olay.preventDefault();
        onKapat();
      }
    };
    window.addEventListener('keydown', tusDinle);
    return () => window.removeEventListener('keydown', tusDinle);
  }, [onKapat]);

  return createPortal(
    <dialog
      ref={pencere}
      className="pj-katman pj-pencere pj-tum-isler"
      aria-labelledby={baslikId}
      onClick={(olay) => {
        if (olay.target === olay.currentTarget) onKapat();
      }}
      onCancel={(olay) => {
        olay.preventDefault();
        onKapat();
      }}
    >
      <div className="pj-pencere__bas">
        <h2 id={baslikId}>Yaklaşan işler</h2>
        <button
          type="button"
          className="pj-kare"
          aria-label="Kapat"
          title="Kapat"
          onClick={onKapat}
        >
          <ProjeIkonu ad="x" />
        </button>
      </div>

      {hata ? (
        <p role="alert" className="pj-hata">
          {hata}
        </p>
      ) : null}

      <div className="pj-tum-isler__liste">
        {gorevler.map((gorev) => (
          <ProjeGorevSatiri
            key={gorev.id}
            gorev={gorev}
            bugun={bugun}
            proje={gorev.proje ? projeler.get(gorev.proje) ?? null : null}
            onTamamla={onTamamla}
            onYenidenAc={onYenidenAc}
          />
        ))}
      </div>

      <button
        type="button"
        className="pj-btn pj-btn--ana pj-tum-isler__ekle primary"
        onClick={onGorevEkle}
      >
        <ProjeIkonu ad="plus" />
        Görev ekle
      </button>
    </dialog>,
    document.body,
  );
}

/** Liste ekranındaki "Yaklaşan işler" kutusu (demo: upcoming()). */
export function YaklasanIsler({ projeler }: YaklasanIslerOzellikleri) {
  const [tumAcik, setTumAcik] = useState(false);
  const [ekleAcik, setEkleAcik] = useState(false);
  const bugunGun = bugunAl();

  const arsivliProjeler = useMemo(
    () => projeler.filter((proje) => proje.arsivli).map((proje) => proje.id),
    [projeler],
  );
  const projeHaritasi = useMemo(
    () => new Map(projeler.map((proje) => [proje.id, proje])),
    [projeler],
  );

  const { gorevler, acikSayisi, yukleniyor, hata, tamamla, yenidenAc } =
    useProjeGorevleri({ arsivliProjeler });

  const acikGorevler = useMemo(
    () => gorevler.filter((gorev) => gorev.durum === 'acik'),
    [gorevler],
  );

  return (
    <section className="pj pj-yaklasan upcoming" aria-label="Yaklaşan işler">
      <div className="pj-yaklasan__bas row between">
        <h3>
          Yaklaşan işler{' '}
          <span className="pj-sayi count" aria-label={`${acikSayisi} açık iş`}>
            {acikSayisi}
          </span>
        </h3>
        <button
          type="button"
          className="pj-kare sq"
          aria-label="Tüm işleri aç"
          title="Tüm işleri aç"
          onClick={() => setTumAcik(true)}
        >
          <ProjeIkonu ad="arrow-up-right" />
        </button>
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

      {acikGorevler.slice(0, 3).map((gorev, indeks) => (
        <ProjeGorevSatiri
          key={gorev.id}
          gorev={gorev}
          bugun={bugunGun}
          proje={gorev.proje ? projeHaritasi.get(gorev.proje) ?? null : null}
          className={indeks === 0 ? 'pj-todo--ilk' : undefined}
          onTamamla={tamamla}
          onYenidenAc={yenidenAc}
        />
      ))}

      {!yukleniyor && acikGorevler.length === 0 ? (
        <button
          type="button"
          className="pj-is-planla btn"
          onClick={() => setEkleAcik(true)}
        >
          <ProjeIkonu ad="plus" />
          İş planla
        </button>
      ) : null}

      {tumAcik ? (
        <TumIslerPenceresi
          gorevler={acikGorevler}
          bugun={bugunGun}
          projeler={projeHaritasi}
          hata={hata}
          onTamamla={tamamla}
          onYenidenAc={yenidenAc}
          onGorevEkle={() => {
            setTumAcik(false);
            setEkleAcik(true);
          }}
          onKapat={() => setTumAcik(false)}
        />
      ) : null}

      {ekleAcik ? (
        <GorevEkleDiyalogu
          projeler={projeler}
          onKapat={() => setEkleAcik(false)}
        />
      ) : null}
    </section>
  );
}

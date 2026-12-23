import { Map as Harita, type JumpToOptions } from 'maplibre-gl';
import type { MotorSecenekleri } from './arayuz';
import type { Etkiler } from './kanca';
import type { Sahne } from './veri';
import { stil } from './stil';
import { simge } from './simge';

export function yuzey(
  o: MotorSecenekleri,
  ilk: Sahne,
  kamera: JumpToOptions,
  sag: boolean,
  hata: () => void,
) {
  const kap = document.createElement('div');
  kap.className = 'atlas-yuzey';
  if (sag || o.kip === 'onizleme') kap.style.pointerEvents = 'none';
  o.kap.append(kap);
  let harita: Harita;
  try {
    harita = new Harita({
      container: kap,
      style: stil(ilk),
      ...kamera,
      interactive: !sag && o.kip !== 'onizleme',
      attributionControl: false,
      minZoom: 0,
      maxZoom: 12,
      pixelRatio: Math.min(2, window.devicePixelRatio || 1),
      fadeDuration: 0,
      renderWorldCopies: false,
    });
  } catch (e) {
    kap.remove();
    throw e;
  }
  harita.setMissingStyleImageResolver((id) => {
    if (id.startsWith('atlas-') && !harita.hasImage(id))
      harita.addImage(
        id,
        simge(id),
        id.startsWith('atlas-baslik')
          ? { pixelRatio: 2, stretchX: [[16, 24]], stretchY: [[16, 24]] }
          : { pixelRatio: 2 },
      );
  });
  harita.on('error', (e) => {
    if (import.meta.env.DEV) console.warn(e.error);
    hata();
  });
  let hazir = false,
    kirli = false,
    animasyon = false;
  let guncel = ilk,
    bekleyen = ilk;
  let etkiler: Etkiler | undefined;
  let gecis: AbortController | undefined;
  let soluyor = false;
  function iptal() {
    gecis?.abort();
    gecis = undefined;
    soluyor = false;
  }
  harita.on('movestart', iptal);
  function dondur(eskiYil: number, canli: boolean) {
    const tuval = harita.getCanvas();
    const onceki = document.createElement('canvas');
    onceki.width = tuval.width;
    onceki.height = tuval.height;
    const c = onceki.getContext('2d');
    if (!c) return;
    c.drawImage(tuval, 0, 0);
    kap.append(onceki);
    gecis = new AbortController();
    const sinyal = gecis.signal;
    async function bitir() {
      soluyor = true;
      try {
        if (canli && etkiler?.suluboya)
          await etkiler.suluboya({ onceki, eskiYil, yeniYil: guncel.yil, sinyal });
        else if (canli) await onceki.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 280 }).finished;
      } catch {
        if (!sinyal.aborted) hata();
      } finally {
        if (!sinyal.aborted) iptal();
      }
    }
    harita.once('idle', bitir);
    sinyal.addEventListener(
      'abort',
      () => {
        harita.off('idle', bitir);
        onceki.remove();
      },
      { once: true },
    );
  }

  // WebGL tamponu yalnızca çizim anında okunur. Aynı karedeki değişiklikler
  // tek bir stil farkına dönüşür. Yeni dilim hazır olana kadar son kare kalır.
  function uygula() {
    if (!hazir || !kirli) return;
    kirli = false;
    const eski = guncel.yil;
    guncel = bekleyen;
    if (eski !== guncel.yil && !harita.isMoving()) {
      // Yükleme sırasında son tam kareyi koru, solma başladıysa yeni kareyi al.
      if (soluyor) iptal();
      if (!gecis) dondur(eski, animasyon && !o.azaltilmisHareket);
    }
    animasyon = false;
    harita.setStyle(stil(guncel));
  }
  harita.on('load', () => {
    hazir = true;
    harita.triggerRepaint();
  });
  harita.on('render', uygula);
  return {
    harita,
    kap,
    ayarla(s: Sahne, canli = false, e?: Etkiler) {
      bekleyen = s;
      etkiler = e;
      if (s.yil !== guncel.yil && canli) animasyon = true;
      if (!kirli) {
        kirli = true;
        harita.triggerRepaint();
      }
    },
    yokEt() {
      iptal();
      harita.remove();
      kap.remove();
    },
  };
}

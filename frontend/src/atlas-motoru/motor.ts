import { addProtocol, setWorkerUrl, LngLatBounds, type Map as Harita } from 'maplibre-gl';
// Hazır işçi modülünü olduğu gibi sun. Yeniden derlemek katman dizinini bozuyor.
import worker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { Protocol } from 'pmtiles';
import 'maplibre-gl/dist/maplibre-gl.css';
import '@fontsource/literata/400-italic.css';
import './motor.css';
import type { AtlasMotoru, Kadraj, MotorOlayi, MotorSecenekleri } from './arayuz';
import { lngLat, zoom, yakinlik, type Sahne } from './veri';
import { etkileriKur } from './kanca';
import { yuzey } from './yuzey';

addProtocol('pmtiles', new Protocol().tile);
setWorkerUrl(worker);

function kamera(k: Kadraj) {
  return { center: lngLat(k.merkez), zoom: zoom(k.yakinlik), pitch: k.egim ?? 0, bearing: k.yon ?? 0 };
}
function kadraj(h: Harita): Kadraj {
  return {
    merkez: lngLat(h.getCenter().wrap().toArray()),
    yakinlik: yakinlik(h.getZoom()),
    egim: h.getPitch(),
    yon: h.getBearing(),
  };
}

export function kur(o: MotorSecenekleri, bildir: (olay: MotorOlayi) => void): Omit<AtlasMotoru, 'dinle'> {
  let sahne: Sahne = {
    dizin: o.dizin,
    yil: o.baslangic.yil,
    tema: o.tema,
    kayitlar: [],
    secim: { kayit: null, vurgulananDonem: null },
    katman: {
      siyasi: true,
      kabartma: true,
      sehirler: true,
      baglantilar: true,
      guzergahlar: true,
      olay: true,
      kisi: true,
      kurum: true,
      yer: true,
    },
  };
  let bekleyenOdak: { id: string; secenek?: Parameters<AtlasMotoru['kaydaOdaklan']>[1] } | undefined;
  let karsilastirma: Parameters<AtlasMotoru['karsilastir']>[0] = null;
  let sag: ReturnType<typeof yuzey> | undefined;
  const hata = () => bildir({ tur: 'hata', mesaj: 'Haritanın bir bölümü yüklenemedi.' });
  const sol = yuzey(o, sahne, kamera(o.baslangic.kadraj), false, hata);
  const h = sol.harita;
  const etkiler = etkileriKur?.(h, o, () => sahne);
  h.once('load', () => bildir({ tur: 'hazir' }));
  h.on('move', () => sag?.harita.jumpTo(kamera(kadraj(h))));
  h.on('moveend', () => {
    sagProjeksiyonu();
    bildir({ tur: 'kadraj-degisti', kadraj: kadraj(h) });
  });
  // Karşılaştırmanın sağ yüzeyi soldakiyle aynı projeksiyonda (küre ya da düz) çizilmeli.
  function sagProjeksiyonu() {
    if (!sag) return;
    const p = h.getProjection();
    if (JSON.stringify(sag.harita.getProjection()) === JSON.stringify(p)) return;
    try {
      sag.harita.setProjection(p ?? { type: 'mercator' });
    } catch {
      // Sağ yüzeyin stili henüz ayrıştırılmadı; style.load olayında yeniden denenir.
    }
  }
  function guncelle(canli = false) {
    sol.ayarla({ ...sahne, yil: karsilastirma?.solYil ?? sahne.yil }, canli, etkiler);
    if (karsilastirma) sag?.ayarla({ ...sahne, yil: karsilastirma.sagYil });
  }
  function sagda(x: number) {
    return karsilastirma && x >= sol.kap.clientWidth * karsilastirma.perde;
  }
  let zaman: number | undefined;
  let basildi = false;
  function dur() {
    window.clearTimeout(zaman);
  }
  const tuval = h.getCanvas();
  if (o.kip !== 'onizleme') {
    h.on('click', ({ point, lngLat: p }) => {
      if (basildi) return;
      const hedef = sagda(point.x) && sag ? sag.harita : h;
      if (!hedef.getLayer('nokta')) return;
      const id = hedef.queryRenderedFeatures(
        [
          [point.x - 10, point.y - 10],
          [point.x + 10, point.y + 10],
        ],
        { layers: ['odak', 'nokta', 'odak-ad', 'nokta-ad'] },
      )[0]?.properties.id;
      if (id) bildir({ tur: 'kayit-secildi', kayit: id });
      else bildir({ tur: 'bos-alan', koordinat: lngLat(p.wrap().toArray()) });
    });
    let x = 0,
      y = 0;
    tuval.addEventListener('pointerdown', (e) => {
      dur();
      basildi = false;
      if (!e.isPrimary || e.button !== 0 || o.kip !== 'tam') return;
      x = e.clientX;
      y = e.clientY;
      zaman = window.setTimeout(() => {
        basildi = true;
        const kutu = tuval.getBoundingClientRect();
        const a = x - kutu.left;
        const yil = sagda(a) ? karsilastirma!.sagYil : (karsilastirma?.solYil ?? sahne.yil);
        bildir({
          tur: 'sinir-bildir-istegi',
          yil,
          koordinat: lngLat(
            h
              .unproject([a, y - kutu.top])
              .wrap()
              .toArray(),
          ),
        });
      }, 600);
    });
    tuval.addEventListener('pointermove', (e) => {
      if (Math.hypot(e.clientX - x, e.clientY - y) > 8) dur();
    });
    for (const ad of ['pointerup', 'pointercancel', 'pointerleave']) tuval.addEventListener(ad, dur);
    tuval.addEventListener('contextmenu', (e) => e.preventDefault());
    h.on('movestart', dur);
  }

  return {
    kayitlariAyarla(kayitlar) {
      sahne = { ...sahne, kayitlar };
      guncelle();
      // Derin bağlantıda P6, React listeyi iletmeden önce odak isteyebilir.
      if (bekleyenOdak && kayitlar.length) this.kaydaOdaklan(bekleyenOdak.id, bekleyenOdak.secenek);
    },
    secimAyarla(secim) {
      sahne = { ...sahne, secim };
      guncelle();
    },
    temaAyarla(tema) {
      sahne = { ...sahne, tema };
      guncelle();
    },
    katmanlariAyarla(k) {
      sahne = { ...sahne, katman: { ...sahne.katman, ...k } };
      guncelle();
    },
    yilAyarla(yil, a) {
      if (sahne.yil === yil) return;
      sahne = { ...sahne, yil };
      if (!karsilastirma) guncelle(a?.animasyon ?? true);
    },
    kadrajaGit(k, a) {
      bekleyenOdak = undefined;
      if (etkiler?.kadrajaGit) etkiler.kadrajaGit(k, a);
      else if (o.azaltilmisHareket || a?.ucus === false) h.jumpTo(kamera(k));
      else h.flyTo({ ...kamera(k), maxDuration: 1800 });
    },
    kaydaOdaklan(id, a) {
      const k = sahne.kayitlar.find((a) => a.id === id);
      bekleyenOdak = sahne.kayitlar.length ? undefined : { id, secenek: a };
      if (!k) return;
      const sinir = new LngLatBounds();
      if (k.koordinat) sinir.extend(lngLat(k.koordinat));
      for (const a of [...k.konumlar, ...k.guzergah]) sinir.extend(lngLat(a.koordinat));
      if (sinir.isEmpty()) return;
      const { clientWidth: g, clientHeight: y } = sol.kap;
      const p = Math.min(72, Math.min(g, y) * 0.2);
      // Paneller haritanın bir kısmını örtüyorsa kayıt açık kalan alana yerleştirilir.
      const ekSol = Math.min(a?.bosluk?.sol ?? 0, g * 0.5);
      const ekAlt = Math.min(a?.bosluk?.alt ?? 0, y * 0.55);
      const padding = { top: p, right: p, left: p + ekSol, bottom: p + ekAlt };
      h.fitBounds(sinir, { padding, maxZoom: 7, animate: !o.azaltilmisHareket });
    },
    karsilastir(a) {
      const eski = karsilastirma;
      if (!a) {
        karsilastirma = null;
        sag?.yokEt();
        sag = undefined;
        if (eski) guncelle();
        return;
      }
      try {
        if (!sag) {
          sag = yuzey(o, { ...sahne, yil: a.sagYil }, kamera(kadraj(h)), true, hata);
          sag.harita.on('style.load', sagProjeksiyonu);
          sagProjeksiyonu();
        }
      } catch {
        hata();
        return;
      }
      karsilastirma = a;
      sag.kap.style.clipPath = 'inset(0 0 0 ' + a.perde * 100 + '%)';
      if (eski?.solYil !== a.solYil) sol.ayarla({ ...sahne, yil: a.solYil });
      if (eski && eski.sagYil !== a.sagYil) sag.ayarla({ ...sahne, yil: a.sagYil });
    },
    izSur(a) {
      etkiler?.izSur?.(a);
    },
    mercek(a) {
      etkiler?.mercek?.(a);
    },
    okuyucuVerisi(okuyucu) {
      sahne = { ...sahne, okuyucu, yil: okuyucu.donem ?? sahne.yil };
      guncelle();
    },

    yokEt() {
      dur();
      etkiler?.yokEt?.();
      sag?.yokEt();
      sol.yokEt();
    },
  };
}

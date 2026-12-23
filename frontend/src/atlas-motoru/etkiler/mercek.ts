import type { JumpToOptions, Map as Harita } from 'maplibre-gl';
import type { AtlasMotoru, MotorSecenekleri, Tema } from '../arayuz';
import { yakinlik, type Sahne } from '../veri';
import { yuzey } from '../yuzey';
import { projeksiyonBelirtimi } from './kure';
import { sinirla } from './suluboya';

export const MERCEK_MIN_YARICAP = 84;
export const MERCEK_MAX_YARICAP = 152;

export function mercekYaricapi(genislik: number, yukseklik: number): number {
  const taban = Math.min(Math.max(0, genislik), Math.max(0, yukseklik));
  if (taban <= 0) return MERCEK_MIN_YARICAP;
  return Math.round(sinirla(taban * 0.22, MERCEK_MIN_YARICAP, MERCEK_MAX_YARICAP));
}

export function mercekYili(mevcutYil: number, yilFarki: number): number {
  return Math.round(mevcutYil - yilFarki);
}

/** Astronomik yılı (0 = MÖ 1, -1 = MÖ 2) Türkçe yıl metnine çevirir. */
export function yilBicimle(yil: number): string {
  const y = Math.round(yil);
  return y <= 0 ? `MÖ ${1 - y}` : String(y);
}

export function mercekKonumu(
  [x, y]: [number, number],
  genislik: number,
  yukseklik: number,
): [number, number] {
  if (genislik <= 0 || yukseklik <= 0) return [x, y];
  return [sinirla(x, 0, genislik), sinirla(y, 0, yukseklik)];
}

export function mercekMaskesi(x: number, y: number, yaricap: number): string {
  return `radial-gradient(circle ${yaricap}px at ${x}px ${y}px, #000 0%, #000 72%, rgba(0, 0, 0, 0.56) 87%, transparent 100%)`;
}

function kameraAl(h: Harita): JumpToOptions {
  return {
    center: h.getCenter().wrap().toArray() as [number, number],
    zoom: h.getZoom(),
    pitch: h.getPitch(),
    bearing: h.getBearing(),
  };
}

export function mercekKur(harita: Harita, secenek: MotorSecenekleri, sahne: () => Readonly<Sahne>) {
  let ikinci: ReturnType<typeof yuzey> | undefined;
  let cerceve: HTMLDivElement | undefined;
  let etiket: HTMLSpanElement | undefined;
  let aktifAyar: Parameters<AtlasMotoru['mercek']>[0] = null;
  let sonYil: number | undefined;
  let sonTema: Tema | undefined;

  function projeksiyonEsitle() {
    if (!ikinci) return;
    const h2 = ikinci.harita;
    if (typeof h2.setProjection !== 'function') return;
    try {
      const mevcut = typeof harita.getProjection === 'function' ? harita.getProjection() : undefined;
      h2.setProjection(mevcut ?? projeksiyonBelirtimi(secenek.azaltilmisHareket, yakinlik(harita.getZoom())));
    } catch {
      // Stil henüz hazır değilse bir sonraki style.load olayında uygulanır.
    }
  }

  const kameraEsitle = () => {
    if (!ikinci) return;
    ikinci.harita.jumpTo(kameraAl(harita));
    if (secenek.azaltilmisHareket) projeksiyonEsitle();
  };

  function konumuGuncelle() {
    if (!aktifAyar || !ikinci || !cerceve || !etiket) return;
    const genislik = secenek.kap.clientWidth;
    const yukseklik = secenek.kap.clientHeight;
    const r = mercekYaricapi(genislik, yukseklik);
    const [x, y] = mercekKonumu(aktifAyar.ekranNoktasi, genislik, yukseklik);
    const maske = mercekMaskesi(x, y, r);

    ikinci.kap.style.maskImage = maske;
    ikinci.kap.style.webkitMaskImage = maske;

    const cap = r * 2;
    cerceve.style.width = `${cap}px`;
    cerceve.style.height = `${cap}px`;
    cerceve.style.transform = `translate3d(${x - r}px, ${y - r}px, 0)`;
    cerceve.classList.toggle('atlas-mercek-alta', y - r < 36);
  }

  function sahneyiEsitle() {
    if (!aktifAyar || !ikinci || !cerceve || !etiket) return;
    const s = sahne();
    const hedefYil = mercekYili(s.yil, aktifAyar.yilFarki);
    if (hedefYil !== sonYil || s.tema !== sonTema) {
      ikinci.ayarla({ ...s, yil: hedefYil });
      sonYil = hedefYil;
      sonTema = s.tema;
    }
    cerceve.classList.toggle('atlas-mercek-koyu', s.tema === 'koyu');
    etiket.textContent = yilBicimle(hedefYil);
  }

  function kapat() {
    aktifAyar = null;
    sonYil = undefined;
    sonTema = undefined;
    if (typeof harita.off === 'function') {
      harita.off('move', kameraEsitle);
      harita.off('styledata', sahneyiEsitle);
    }
    ikinci?.yokEt();
    ikinci = undefined;
    cerceve?.remove();
    cerceve = undefined;
    etiket = undefined;
  }

  const mercek: AtlasMotoru['mercek'] = (ayar) => {
    if (!ayar) {
      kapat();
      return;
    }
    aktifAyar = ayar;
    const s = sahne();
    const hedefYil = mercekYili(s.yil, ayar.yilFarki);

    if (!ikinci) {
      try {
        ikinci = yuzey(secenek, { ...s, yil: hedefYil }, kameraAl(harita), true, () => {});
      } catch {
        kapat();
        return;
      }
      sonYil = hedefYil;
      sonTema = s.tema;
      ikinci.kap.classList.add('atlas-mercek-yuzey');
      if (secenek.azaltilmisHareket) ikinci.kap.classList.add('atlas-mercek-dura');
      ikinci.harita.on('load', projeksiyonEsitle);
      ikinci.harita.on('style.load', projeksiyonEsitle);

      cerceve = document.createElement('div');
      cerceve.className = 'atlas-mercek-cerceve';
      if (secenek.azaltilmisHareket) cerceve.classList.add('atlas-mercek-dura');
      if (s.tema === 'koyu') cerceve.classList.add('atlas-mercek-koyu');

      etiket = document.createElement('span');
      etiket.className = 'atlas-mercek-etiket';
      etiket.textContent = yilBicimle(hedefYil);
      cerceve.append(etiket);
      secenek.kap.append(cerceve);

      harita.on('move', kameraEsitle);
      harita.on('styledata', sahneyiEsitle);
    } else {
      sahneyiEsitle();
    }

    konumuGuncelle();
  };

  return { mercek, yokEt: kapat };
}

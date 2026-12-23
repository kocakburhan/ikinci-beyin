/**
 * Maskotun kendi kendine yaptığı küçük hareketler: göz kırpma, baş eğme, yukarı bakma,
 * zıplama, gözlük parıltısı, tüy silkeleme. Her biri kökteki bir veri özniteliğiyle
 * tetiklenir; hareketin kendisi maskot.css'tedir. React yeniden çizilmez.
 */

type Eylem = { ad: string; sure: number; agirlik: number };

const KEMIKLI_EYLEMLER: Eylem[] = [
  { ad: 'egil-sol', sure: 1700, agirlik: 3 },
  { ad: 'egil-sag', sure: 1700, agirlik: 3 },
  { ad: 'yukari', sure: 1500, agirlik: 2 },
  { ad: 'merak', sure: 1900, agirlik: 2 },
  { ad: 'zipla', sure: 900, agirlik: 1.5 },
  { ad: 'pirilti', sure: 1000, agirlik: 2.5 },
  { ad: 'silkin', sure: 900, agirlik: 1.5 },
  { ad: 'kipir', sure: 1200, agirlik: 1 },
];

const POZ_EYLEMLERI: Eylem[] = [
  { ad: 'zipla', sure: 900, agirlik: 1 },
  { ad: 'sallan', sure: 1600, agirlik: 2 },
  { ad: 'kipir', sure: 1200, agirlik: 1.5 },
];

/** Uyurken ya da bir işe dalmışken daha seyrek hareket eder. */
const SEYREK: ReadonlySet<string> = new Set(['uyuyor', 'okuyor', 'yaziyor', 'arastiriyor']);

function sec(eylemler: Eylem[]): Eylem {
  const toplam = eylemler.reduce((t, e) => t + e.agirlik, 0);
  let kalan = Math.random() * toplam;
  for (const eylem of eylemler) {
    kalan -= eylem.agirlik;
    if (kalan <= 0) return eylem;
  }
  return eylemler[0];
}

function aralik(en: number, cok: number) {
  return en + Math.random() * (cok - en);
}

/** Aynı animasyonu art arda yeniden başlatabilmek için özniteliği önce silip sonra yazar. */
function tetikle(kok: HTMLElement, oznitelik: string, deger: string) {
  kok.removeAttribute(oznitelik);
  void kok.offsetWidth;
  kok.setAttribute(oznitelik, deger);
}

export interface DavranisSecenekleri {
  hal: string;
  kemikli: boolean;
}

export function davranisiBaslat(kok: HTMLElement, { hal, kemikli }: DavranisSecenekleri): () => void {
  if (typeof window === 'undefined') return () => {};
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return () => {};

  const zamanlayicilar = new Set<number>();
  let gorunur = true;
  const sonra = (ms: number, is: () => void) => {
    const z = window.setTimeout(() => {
      zamanlayicilar.delete(z);
      is();
    }, ms);
    zamanlayicilar.add(z);
  };

  const gozlemci =
    typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((girdiler) => {
          gorunur = girdiler.some((g) => g.isIntersecting);
        })
      : null;
  gozlemci?.observe(kok);
  const etkin = () => gorunur && !document.hidden;

  // Göz kırpma: 2–6 saniyede bir, bazen çift.
  const kirp = () => {
    if (kemikli && etkin()) {
      tetikle(kok, 'data-kirp', Math.random() < 0.22 ? '2' : '1');
      sonra(520, () => kok.removeAttribute('data-kirp'));
    }
    sonra(aralik(2200, 6000), kirp);
  };

  // Küçük eylemler: birkaç saniyede bir rastgele biri.
  const seyrek = SEYREK.has(hal);
  const eylemler = kemikli ? KEMIKLI_EYLEMLER : POZ_EYLEMLERI;
  const eyle = () => {
    if (etkin() && !kok.hasAttribute('data-durt')) {
      const eylem = sec(eylemler);
      tetikle(kok, 'data-eylem', eylem.ad);
      sonra(eylem.sure, () => kok.removeAttribute('data-eylem'));
    }
    sonra(seyrek ? aralik(6500, 12000) : aralik(3200, 7500), eyle);
  };

  // Dokununca kıkırdar, bir kalp uçurur.
  const durt = () => {
    tetikle(kok, 'data-durt', String(1 + Math.floor(Math.random() * 3)));
    sonra(1100, () => kok.removeAttribute('data-durt'));
  };
  kok.addEventListener('pointerdown', durt);

  sonra(aralik(600, 2400), kirp);
  sonra(aralik(1400, 3600), eyle);

  return () => {
    for (const z of zamanlayicilar) window.clearTimeout(z);
    zamanlayicilar.clear();
    gozlemci?.disconnect();
    kok.removeEventListener('pointerdown', durt);
    kok.removeAttribute('data-kirp');
    kok.removeAttribute('data-eylem');
    kok.removeAttribute('data-durt');
  };
}

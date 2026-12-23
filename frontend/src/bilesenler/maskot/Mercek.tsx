import { useEffect, useRef } from 'react';

const BUYUTME = 1.7;

/**
 * Civcivin önünde gezinen büyüteç. Camın içinde arkadaki civciv gerçekten büyümüş görünür:
 * aynı çizim, camın merkezine göre büyütülerek camın dairesine kırpılır.
 */
export function Mercek({ id, kucuk }: { id: string; kucuk: boolean }) {
  const r = kucuk ? 74 : 60;
  const kirpRef = useRef<SVGCircleElement>(null);
  const icerikRef = useRef<SVGGElement>(null);
  const camRef = useRef<SVGGElement>(null);
  const buldumRef = useRef<SVGGElement>(null);

  useEffect(() => {
    const kirp = kirpRef.current;
    const icerik = icerikRef.current;
    const cam = camRef.current;
    const buldum = buldumRef.current;
    if (!kirp || !icerik || !cam || !buldum) return;
    const sakin = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const yerlestir = (x: number, y: number, egim: number) => {
      kirp.setAttribute('cx', x.toFixed(1));
      kirp.setAttribute('cy', y.toFixed(1));
      icerik.setAttribute(
        'transform',
        `translate(${(x * (1 - BUYUTME)).toFixed(1)} ${(y * (1 - BUYUTME)).toFixed(1)}) scale(${BUYUTME})`,
      );
      cam.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${egim.toFixed(1)})`);
    };

    if (sakin) {
      yerlestir(300, 190, 0);
      return;
    }

    let kare = 0;
    let baslangic = performance.now();
    let duraklamaSonu = 0;
    let sonrakiBuldum = baslangic + 4200 + Math.random() * 3000;
    let gecen = 0;

    const dongu = (simdi: number) => {
      kare = requestAnimationFrame(dongu);
      if (document.hidden) {
        baslangic = simdi - gecen;
        return;
      }
      if (simdi < duraklamaSonu) {
        baslangic = simdi - gecen;
        return;
      }
      gecen = simdi - baslangic;
      const t = gecen / 1000;
      // Lissajous eğrisi: yüzden göğse, bir yandan öbür yana yavaşça gezinir.
      const x = 262 + 120 * Math.sin(t * 0.9);
      const y = 230 + 70 * Math.sin(t * 1.43 + 0.6);
      const egim = 10 * Math.cos(t * 0.9);
      yerlestir(x, y, egim);
      if (simdi > sonrakiBuldum) {
        // Arada bir durur, bir şey bulmuş gibi parlar.
        duraklamaSonu = simdi + 900;
        sonrakiBuldum = simdi + 5200 + Math.random() * 4000;
        buldum.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
        const ic = buldum.firstElementChild;
        ic?.classList.remove('m-buldum--oynat');
        void buldum.getBoundingClientRect();
        ic?.classList.add('m-buldum--oynat');
      }
    };
    kare = requestAnimationFrame(dongu);
    return () => cancelAnimationFrame(kare);
  }, []);

  return (
    <g className="m-mercek">
      <defs>
        <clipPath id={`${id}-mercek`}>
          <circle ref={kirpRef} cx="300" cy="190" r={r} />
        </clipPath>
        <linearGradient id={`${id}-cerceve`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#F3D58A" />
          <stop offset="0.5" stopColor="#C9A24A" />
          <stop offset="1" stopColor="#8A6A20" />
        </linearGradient>
        <linearGradient id={`${id}-sap`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="var(--maskot-dizustu-ust)" />
          <stop offset="1" stopColor="var(--maskot-dizustu-alt)" />
        </linearGradient>
      </defs>
      {/* Camın içi: büyütülmüş civciv */}
      <g clipPath={`url(#${id}-mercek)`}>
        <g ref={icerikRef}>
          <use href={`#${id}-civciv`} />
        </g>
      </g>
      <g ref={camRef} transform="translate(300 190)">
        <g transform={`rotate(40) translate(${r + 6} -13)`}>
          <rect x="0" y="0" width="22" height="26" rx="4" fill="#C9A24A" />
          <rect x="18" y="-2" width={r * 1.5} height="30" rx="14" fill={`url(#${id}-sap)`} />
          <rect x="26" y="3" width={r * 1.2} height="6" rx="3" fill="#fff" opacity="0.25" />
        </g>
        <circle r={r} fill="#DDF0FF" opacity="0.14" />
        <circle r={r} fill="none" stroke={`url(#${id}-cerceve)`} strokeWidth="13" />
        <circle r={r - 7} fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="2" />
        <path d={`M${-r * 0.62} ${-r * 0.2} A${r * 0.66} ${r * 0.66} 0 0 1 ${-r * 0.15} ${-r * 0.64}`} stroke="#fff" strokeOpacity="0.8" strokeWidth="7" fill="none" strokeLinecap="round" />
      </g>
      <g ref={buldumRef} transform="translate(300 190)">
        <g className="m-buldum">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <line key={i} x1="0" y1={-r - 10} x2="0" y2={-r - 32} transform={`rotate(${i * 45})`} />
          ))}
        </g>
      </g>
    </g>
  );
}

import { hierarchy, tree, type HierarchyPointLink, type HierarchyPointNode } from 'd3-hierarchy';
import { useMemo, type KeyboardEvent } from 'react';
import { SatirIciMetin } from '../SatirIciOgeler';
import type { SoyAgaciBlokProps, SoyAgaciKisi } from '../tipler';
import './SoyAgaciBlok.css';

interface AgacVeriDugumu {
  id: string;
  sanal?: boolean;
  kisi?: SoyAgaciKisi;
  cocuklar: AgacVeriDugumu[];
}

const DUGUM_GENISLIK = 164;
const DUGUM_YUKSEKLIK = 48;
const YATAY_BOSLUK = 26;
const DIKEY_BOSLUK = 54;
const KENAR_BOSLUK = 32;

function donguOlustururMu(
  kisiId: string,
  ebeveynId: string,
  ebeveynHaritasi: Map<string, string | undefined>,
): boolean {
  const gorulen = new Set<string>([kisiId]);
  let guncel: string | undefined = ebeveynId;
  while (guncel) {
    if (gorulen.has(guncel)) return true;
    gorulen.add(guncel);
    guncel = ebeveynHaritasi.get(guncel);
  }
  return false;
}

function ormanOlustur(kisiler: SoyAgaciKisi[]): {
  sanalKok: AgacVeriDugumu;
  kokSayisi: number;
} {
  // Tekil kimlik haritası (yinelenen id varsa ilkini koru)
  const dugumHaritasi = new Map<string, AgacVeriDugumu>();
  const ebeveynHaritasi = new Map<string, string | undefined>();
  const tekilKisiler: SoyAgaciKisi[] = [];

  for (const kisi of kisiler) {
    if (dugumHaritasi.has(kisi.id)) continue;
    tekilKisiler.push(kisi);
    dugumHaritasi.set(kisi.id, { id: kisi.id, kisi, cocuklar: [] });
    ebeveynHaritasi.set(kisi.id, kisi.ebeveyn);
  }

  const kokler: AgacVeriDugumu[] = [];

  for (const kisi of tekilKisiler) {
    const dugum = dugumHaritasi.get(kisi.id)!;
    const ebeveynId = kisi.ebeveyn;
    if (
      ebeveynId &&
      ebeveynId !== kisi.id &&
      dugumHaritasi.has(ebeveynId) &&
      !donguOlustururMu(kisi.id, ebeveynId, ebeveynHaritasi)
    ) {
      dugumHaritasi.get(ebeveynId)!.cocuklar.push(dugum);
    } else {
      kokler.push(dugum);
    }
  }

  return {
    sanalKok: { id: '__sanal_kok__', sanal: true, cocuklar: kokler },
    kokSayisi: kokler.length,
  };
}

function metniKisalt(metin: string, enCok = 22): string {
  return metin.length > enCok ? `${metin.slice(0, enCok - 1)}…` : metin;
}

export function SoyAgaciBlok({ veri, ...geriCagrilar }: SoyAgaciBlokProps) {
  const { sayfaVarMi, onWikiBaglanti } = geriCagrilar;

  const yerlesim = useMemo(() => {
    const { sanalKok, kokSayisi } = ormanOlustur(veri.kisiler);
    const hiyerarsi = hierarchy<AgacVeriDugumu>(sanalKok, (d) =>
      d.cocuklar.length > 0 ? d.cocuklar : null,
    );

    const agacYerlesimi = tree<AgacVeriDugumu>().nodeSize([
      DUGUM_GENISLIK + YATAY_BOSLUK,
      DUGUM_YUKSEKLIK + DIKEY_BOSLUK,
    ]);

    const yerlesmisKok = agacYerlesimi(hiyerarsi);

    // Sanal kökü dışla (depth >= 1 gerçek kişiler)
    const dugumler: HierarchyPointNode<AgacVeriDugumu>[] = yerlesmisKok
      .descendants()
      .filter((d) => !d.data.sanal);

    const baglantilar: HierarchyPointLink<AgacVeriDugumu>[] = yerlesmisKok
      .links()
      .filter((l) => !l.source.data.sanal && !l.target.data.sanal);

    if (dugumler.length === 0) {
      return {
        dugumler: [],
        baglantilar: [],
        kokSayisi: 0,
        genislik: 320,
        yukseklik: 120,
        kaydirX: 0,
        kaydirY: 0,
      };
    }

    const xs = dugumler.map((d) => d.x);
    const ys = dugumler.map((d) => d.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);

    const genislik = Math.max(
      340,
      Math.ceil(maxX - minX + DUGUM_GENISLIK + KENAR_BOSLUK * 2),
    );
    const yukseklik = Math.max(
      120,
      Math.ceil(maxY - minY + DUGUM_YUKSEKLIK + KENAR_BOSLUK * 2),
    );

    const icerikGenislik = maxX - minX + DUGUM_GENISLIK;
    const yatayOrtaFark = (genislik - icerikGenislik) / 2;
    const kaydirX = yatayOrtaFark - minX + DUGUM_GENISLIK / 2;
    const kaydirY = KENAR_BOSLUK - minY + DUGUM_YUKSEKLIK / 2;

    return {
      dugumler,
      baglantilar,
      kokSayisi,
      genislik,
      yukseklik,
      kaydirX,
      kaydirY,
    };
  }, [veri.kisiler]);

  const dugumTikla = (id: string) => {
    onWikiBaglanti?.(id);
  };

  const dugumKlavye = (e: KeyboardEvent<SVGGElement>, id: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onWikiBaglanti?.(id);
    }
  };

  const kisiSayisiEtiket = `${veri.kisiler.length} kişi`;
  const kisiAdHaritasi = useMemo(
    () => new Map(veri.kisiler.map((k) => [k.id, k.ad])),
    [veri.kisiler],
  );

  const ariaEtiketi = veri.baslik
    ? `Soy ağacı: ${veri.baslik}, ${kisiSayisiEtiket}`
    : `Soy ağacı, ${kisiSayisiEtiket}`;

  return (
    <section
      className="ib-blok-kart ib-soy"
      data-blok-tur="soy-agaci"
      aria-label={veri.baslik ?? 'Soy ağacı'}
    >
      <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-2">
          {veri.baslik && (
            <h3 className="ib-blok-baslik" style={{ margin: 0 }}>
              {veri.baslik}
            </h3>
          )}
          <span className="text-xs font-semibold" style={{ color: 'var(--oku-ikincil)' }}>
            {kisiSayisiEtiket}
          </span>
        </div>
        {yerlesim.kokSayisi > 1 && (
          <span
            className="text-xs font-semibold"
            data-soy-kok-sayisi={yerlesim.kokSayisi}
            style={{ color: 'var(--oku-ikincil)' }}
          >
            {yerlesim.kokSayisi} kol
          </span>
        )}
      </div>

      <div className="ib-soy-kaydir">
        <svg
          className="ib-soy-svg"
          width={yerlesim.genislik}
          height={yerlesim.yukseklik}
          viewBox={`0 0 ${yerlesim.genislik} ${yerlesim.yukseklik}`}
          role="img"
          aria-label={ariaEtiketi}
        >
          <g transform={`translate(${yerlesim.kaydirX}, ${yerlesim.kaydirY})`}>
            {/* Ebeveyn-çocuk bağlantıları */}
            {yerlesim.baglantilar.map((bag, i) => {
              const x1 = bag.source.x;
              const y1 = bag.source.y + DUGUM_YUKSEKLIK / 2;
              const x2 = bag.target.x;
              const y2 = bag.target.y - DUGUM_YUKSEKLIK / 2;
              const ortaY = (y1 + y2) / 2;
              const d = `M ${x1} ${y1} C ${x1} ${ortaY}, ${x2} ${ortaY}, ${x2} ${y2}`;

              return (
                <path
                  key={`${bag.source.data.id}-${bag.target.data.id}-${i}`}
                  data-soy-baglanti="true"
                  d={d}
                  fill="none"
                  stroke="var(--soy-dal)"
                  strokeWidth={2}
                />
              );
            })}

            {/* Kişi düğümleri */}
            {yerlesim.dugumler.map((dugum) => {
              const kisi = dugum.data.kisi;
              if (!kisi) return null;

              const vurgulu = Boolean(kisi.vurgu);
              const wikiVar = Boolean(sayfaVarMi && sayfaVarMi(kisi.id));
              const tiklanabilir = wikiVar;
              const kokMu = dugum.depth === 1;

              return (
                <g
                  key={kisi.id}
                  data-soy-dugum="true"
                  data-kisi-id={kisi.id}
                  data-soy-kok={kokMu ? 'true' : undefined}
                  data-vurgu={vurgulu ? 'true' : undefined}
                  data-wiki-bagli={wikiVar ? 'true' : undefined}
                  className={tiklanabilir ? 'ib-soy-dugum-buton' : undefined}
                  role={tiklanabilir ? 'button' : undefined}
                  tabIndex={tiklanabilir ? 0 : undefined}
                  aria-label={tiklanabilir ? `${kisi.ad} sayfasını aç` : kisi.ad}
                  transform={`translate(${dugum.x}, ${dugum.y})`}
                  onClick={tiklanabilir ? () => dugumTikla(kisi.id) : undefined}
                  onKeyDown={tiklanabilir ? (e) => dugumKlavye(e, kisi.id) : undefined}
                >
                  <title>{kisi.ad}</title>
                  <rect
                    x={-DUGUM_GENISLIK / 2}
                    y={-DUGUM_YUKSEKLIK / 2}
                    width={DUGUM_GENISLIK}
                    height={DUGUM_YUKSEKLIK}
                    rx={12}
                    fill={vurgulu ? 'var(--soy-vurgu-zemin)' : 'var(--soy-kart-zemin)'}
                    stroke={vurgulu ? 'var(--soy-vurgu)' : 'var(--soy-kart-cizgi)'}
                    strokeWidth={vurgulu ? 2 : 1.2}
                  />
                  <text
                    x={0}
                    y={4}
                    textAnchor="middle"
                    fontSize={13}
                    fontWeight={vurgulu ? 800 : 700}
                    fill={vurgulu ? 'var(--soy-vurgu-metin)' : 'var(--soy-metin)'}
                    textDecoration={wikiVar ? 'underline' : undefined}
                    fontFamily="var(--font-arayuz, 'Nunito', system-ui, sans-serif)"
                  >
                    {metniKisalt(kisi.ad)}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      {/* Ekran okuyucu için gizli kişi ve soy ilişkisi listesi */}
      <ul className="ib-soy-sr" data-soy-ozet="true">
        {veri.kisiler.map((kisi) => {
          const ebeveynAd = kisi.ebeveyn ? kisiAdHaritasi.get(kisi.ebeveyn) : undefined;
          return (
            <li key={kisi.id}>
              {kisi.ad}
              {ebeveynAd ? ` (ebeveyni: ${ebeveynAd})` : ' (kök)'}
              {kisi.vurgu ? ' (vurgulu)' : ''}
            </li>
          );
        })}
      </ul>

      {veri.kaynak && (
        <div className="ib-blok-kaynak">
          <SatirIciMetin metin={veri.kaynak} {...geriCagrilar} />
        </div>
      )}
    </section>
  );
}

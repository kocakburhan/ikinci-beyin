import { toJsxRuntime, type Components } from 'hast-util-to-jsx-runtime';
import { Fragment, useMemo, type ReactNode } from 'react';
import { jsx, jsxs } from 'react/jsx-runtime';
import { satirIciAgacUret } from './isle';
import type { SatirIciGeriCagrilar } from './tipler';

export interface WikiBaglantiProps {
  id: string;
  metin: string;
  varMi: boolean;
  onTikla?: (id: string) => void;
}

export function WikiBaglanti({ id, metin, varMi, onTikla }: WikiBaglantiProps) {
  return (
    <button
      type="button"
      className="ib-wiki-baglanti"
      data-wiki-id={id}
      data-eksik={varMi ? undefined : 'true'}
      title={varMi ? metin : `${metin} (henüz sayfa yok)`}
      onClick={() => onTikla?.(id)}
    >
      {metin}
    </button>
  );
}

export interface AtifCipiProps {
  citekey: string;
  konum?: string;
  etiket: string;
  onTikla?: (atif: { citekey: string; konum?: string }) => void;
}

export function AtifCipi({ citekey, konum, etiket, onTikla }: AtifCipiProps) {
  const gorunen = konum ? `${etiket}, ${konum}` : etiket;
  return (
    <button
      type="button"
      className="ib-atif-cipi"
      data-citekey={citekey}
      data-konum={konum}
      onClick={() => onTikla?.({ citekey, konum })}
    >
      {gorunen}
    </button>
  );
}

export function GenelBilgiCipi() {
  return (
    <span className="ib-genel-cipi" data-genel="true">
      genel bilgi · doğrulanmadı
    </span>
  );
}

export function satirIciBilesenleriOlustur(geriCagrilar: SatirIciGeriCagrilar) {
  const { sayfaVarMi, atifEtiketi, onWikiBaglanti, onAtif } = geriCagrilar;

  return {
    'ib-wiki': (props: Record<string, unknown>) => {
      const id = String(props['data-wiki-id'] ?? '');
      const metin = String(props['data-wiki-metin'] ?? id);
      const varMi = sayfaVarMi ? sayfaVarMi(id) : true;
      return <WikiBaglanti id={id} metin={metin} varMi={varMi} onTikla={onWikiBaglanti} />;
    },
    'ib-atif': (props: Record<string, unknown>) => {
      const citekey = String(props['data-citekey'] ?? '');
      const konumHam = props['data-konum'];
      const konum = typeof konumHam === 'string' && konumHam.length > 0 ? konumHam : undefined;
      const etiket = atifEtiketi ? atifEtiketi(citekey) : citekey;
      return <AtifCipi citekey={citekey} konum={konum} etiket={etiket} onTikla={onAtif} />;
    },
    'ib-genel': () => <GenelBilgiCipi />,
  };
}

export interface SatirIciMetinProps extends SatirIciGeriCagrilar {
  metin: string;
}

/**
 * YAML blok alanlarındaki metinlerde wiki bağlantısı ve atıfları
 * aynı satır içi eklentilerle güvenli şekilde işler.
 */
export function SatirIciMetin({
  metin,
  sayfaVarMi,
  atifEtiketi,
  onWikiBaglanti,
  onAtif,
}: SatirIciMetinProps) {
  const icerik = useMemo(() => {
    const hast = satirIciAgacUret(metin);
    const bilesenler = {
      ...satirIciBilesenleriOlustur({ sayfaVarMi, atifEtiketi, onWikiBaglanti, onAtif }),
      // Tek paragraflık metni gereksiz <p> sarmalaması olmadan satır içi çiz
      p: ({ children }: { children?: ReactNode }) => <>{children}</>,
    };

    return toJsxRuntime(hast, {
      Fragment,
      jsx,
      jsxs,
      components: bilesenler as unknown as Partial<Components>,
    });
  }, [metin, sayfaVarMi, atifEtiketi, onWikiBaglanti, onAtif]);

  return <>{icerik}</>;
}

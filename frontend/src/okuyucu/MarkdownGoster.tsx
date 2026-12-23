import { toJsxRuntime, type Components } from 'hast-util-to-jsx-runtime';
import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { AnchorHTMLAttributes } from 'react';
import { jsx, jsxs } from 'react/jsx-runtime';
import { useInRouterContext, useNavigate } from 'react-router';
import { atifAdresiniOlustur } from '../sayfalar/ansiklopedi/yardimcilar';
import { AdimAdimBlok } from './bloklar/AdimAdimBlok';
import { BlokUyari } from './bloklar/BlokUyari';
import { HafizaIpucuBlok } from './bloklar/HafizaIpucuBlok';
import { HaritaBlok } from './bloklar/HaritaBlok';
import { HtmlBlok } from './bloklar/HtmlBlok';
import { KarsilastirmaBlok } from './bloklar/KarsilastirmaBlok';
import { KendiniTestEtBlok } from './bloklar/KendiniTestEtBlok';
import { NedenSonucBlok } from './bloklar/NedenSonucBlok';
import { SoyAgaciBlok } from './bloklar/SoyAgaciBlok';
import { ZamanCizelgesiBlok } from './bloklar/ZamanCizelgesiBlok';
import { isleVeAgacUret, type DahiliIslemeSonucu } from './isle';
import './okuyucu.css';
import { AtifCipi, GenelBilgiCipi, WikiBaglanti } from './SatirIciOgeler';
import type {
  AtifBilgisi,
  BlokKaydi,
  MarkdownGosterProps,
  OkumaTemasi,
  SatirIciGeriCagrilar,
} from './tipler';
import { useAtifEtiketleri } from './useAtifEtiketleri';

const ATIF_GRUP_DESEN = /\[(@[^[\]]+)\]/g;
const TEK_ATIF_DESEN = /^@([a-zA-Z0-9._-]+)(?:\s*,\s*(.+))?$/;

function hastAtifIceriyorMu(dugum: unknown): boolean {
  if (!dugum || typeof dugum !== 'object') return false;
  const nesne = dugum as { type?: string; tagName?: string; children?: unknown[] };
  if (nesne.type === 'element' && nesne.tagName === 'ib-atif') return true;
  if (Array.isArray(nesne.children)) {
    for (const cocuk of nesne.children) {
      if (hastAtifIceriyorMu(cocuk)) return true;
    }
  }
  return false;
}

function metindeKaynakAtifiVarMi(metin: string): boolean {
  if (!metin.includes('[@')) return false;
  ATIF_GRUP_DESEN.lastIndex = 0;
  let eslesme: RegExpExecArray | null;
  while ((eslesme = ATIF_GRUP_DESEN.exec(metin)) !== null) {
    const parcalar = eslesme[1].split(';').map((p) => p.trim());
    if (parcalar.length === 0) continue;
    let hepsiGecerli = true;
    let kaynakAtifiVar = false;
    for (const parca of parcalar) {
      const tek = TEK_ATIF_DESEN.exec(parca);
      if (!tek) {
        hepsiGecerli = false;
        break;
      }
      const citekey = tek[1];
      const konum = tek[2]?.trim() || undefined;
      if (!(citekey === 'genel' && !konum)) {
        kaynakAtifiVar = true;
      }
    }
    if (hepsiGecerli && kaynakAtifiVar) return true;
  }
  return false;
}

function degerdeKaynakAtifiVarMi(deger: unknown): boolean {
  if (typeof deger === 'string') return metindeKaynakAtifiVarMi(deger);
  if (Array.isArray(deger)) return deger.some(degerdeKaynakAtifiVarMi);
  if (deger && typeof deger === 'object') {
    return Object.values(deger).some(degerdeKaynakAtifiVarMi);
  }
  return false;
}

function islenmisteAtifVarMi(islenmis: DahiliIslemeSonucu): boolean {
  if (hastAtifIceriyorMu(islenmis.hast)) return true;
  for (const blok of islenmis.bloklar) {
    if (!blok.gecerli || blok.tur === 'html') continue;
    if (degerdeKaynakAtifiVarMi(blok.veri)) return true;
  }
  return false;
}

function uygulamaTemasiKoyuMu(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.dataset.tema === 'koyu';
}

function useEtkinOkumaTemasi(verilenTema?: OkumaTemasi): OkumaTemasi {
  const [uygulamaKoyu, setUygulamaKoyu] = useState<boolean>(() => uygulamaTemasiKoyuMu());

  useEffect(() => {
    if (verilenTema || typeof document === 'undefined') return;
    setUygulamaKoyu(uygulamaTemasiKoyuMu());

    if (typeof MutationObserver === 'undefined') return;
    const gozlemci = new MutationObserver(() => {
      setUygulamaKoyu(uygulamaTemasiKoyuMu());
    });
    gozlemci.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-tema'],
    });
    return () => gozlemci.disconnect();
  }, [verilenTema]);

  if (verilenTema) return verilenTema;
  return uygulamaKoyu ? 'koyu' : 'acik';
}

function BlokCiz({
  kayit,
  geriCagrilar,
}: {
  kayit: BlokKaydi;
  geriCagrilar: SatirIciGeriCagrilar;
}) {
  if (!kayit.gecerli) {
    return <BlokUyari tur={kayit.tur} baslik={kayit.baslik} hata={kayit.hata} />;
  }

  switch (kayit.tur) {
    case 'karsilastirma':
      return <KarsilastirmaBlok veri={kayit.veri} {...geriCagrilar} />;
    case 'neden-sonuc':
      return <NedenSonucBlok veri={kayit.veri} {...geriCagrilar} />;
    case 'adim-adim':
      return <AdimAdimBlok veri={kayit.veri} {...geriCagrilar} />;
    case 'kendini-test-et':
      return <KendiniTestEtBlok veri={kayit.veri} {...geriCagrilar} />;
    case 'hafiza-ipucu':
      return <HafizaIpucuBlok veri={kayit.veri} {...geriCagrilar} />;
    case 'html':
      return <HtmlBlok veri={kayit.veri} />;
    case 'harita':
      return <HaritaBlok veri={kayit.veri} {...geriCagrilar} />;
    case 'zaman-cizelgesi':
      return <ZamanCizelgesiBlok veri={kayit.veri} {...geriCagrilar} />;
    case 'soy-agaci':
      return <SoyAgaciBlok veri={kayit.veri} {...geriCagrilar} />;
  }
}

const SatirIciBaglam = createContext<SatirIciGeriCagrilar>({});
const BlokHaritasiBaglam = createContext<Map<string, BlokKaydi>>(new Map());

function BaglamliWiki(props: Record<string, unknown>) {
  const { sayfaVarMi, onWikiBaglanti } = useContext(SatirIciBaglam);
  const id = String(props['data-wiki-id'] ?? '');
  const metin = String(props['data-wiki-metin'] ?? id);
  const varMi = sayfaVarMi ? sayfaVarMi(id) : true;
  return <WikiBaglanti id={id} metin={metin} varMi={varMi} onTikla={onWikiBaglanti} />;
}

function BaglamliAtif(props: Record<string, unknown>) {
  const { atifEtiketi, onAtif } = useContext(SatirIciBaglam);
  const citekey = String(props['data-citekey'] ?? '');
  const konumHam = props['data-konum'];
  const konum = typeof konumHam === 'string' && konumHam.length > 0 ? konumHam : undefined;
  const etiket = atifEtiketi ? atifEtiketi(citekey) : citekey;
  return <AtifCipi citekey={citekey} konum={konum} etiket={etiket} onTikla={onAtif} />;
}

function BaglamliGenel() {
  return <GenelBilgiCipi />;
}

function BaglamliBlok(props: Record<string, unknown>) {
  const geriCagrilar = useContext(SatirIciBaglam);
  const blokHaritasi = useContext(BlokHaritasiBaglam);
  const kimlik = String(props['data-blok-kimlik'] ?? '');
  const kayit = blokHaritasi.get(kimlik);
  if (!kayit) return null;
  return <BlokCiz kayit={kayit} geriCagrilar={geriCagrilar} />;
}

type BaglantiOzellikleri = AnchorHTMLAttributes<HTMLAnchorElement> & { node?: unknown };

function disBaglantiMi(href: string): boolean {
  return /^(https?:)?\/\//i.test(href) || /^(mailto|tel):/i.test(href);
}

function IcBaglanti({ href, onClick, ...ozellikler }: BaglantiOzellikleri & { href: string }) {
  const navigate = useNavigate();
  return (
    <a
      {...ozellikler}
      href={href}
      onClick={(olay) => {
        onClick?.(olay);
        if (olay.defaultPrevented || olay.button !== 0) return;
        if (olay.metaKey || olay.ctrlKey || olay.shiftKey || olay.altKey) return;
        olay.preventDefault();
        void navigate(href);
      }}
    />
  );
}

/**
 * Metindeki bağlantılar: dış siteler yeni sekmede açılır (uygulamadan çıkılmaz),
 * uygulama içi adresler sayfa yenilenmeden açılır; indirme ve /api adresleri olduğu gibi kalır.
 */
function OkuyucuBaglantisi({ node: _node, ...ozellikler }: BaglantiOzellikleri) {
  const routerIcinde = useInRouterContext();
  const href = typeof ozellikler.href === 'string' ? ozellikler.href : '';
  if (href && disBaglantiMi(href)) {
    return <a {...ozellikler} target="_blank" rel="noopener noreferrer" />;
  }
  if (
    routerIcinde &&
    href.startsWith('/') &&
    !href.startsWith('/api/') &&
    ozellikler.download === undefined
  ) {
    return <IcBaglanti {...ozellikler} href={href} />;
  }
  return <a {...ozellikler} />;
}

const OKUYUCU_BILESENLERI = {
  a: OkuyucuBaglantisi,
  'ib-wiki': BaglamliWiki,
  'ib-atif': BaglamliAtif,
  'ib-genel': BaglamliGenel,
  'ib-blok': BaglamliBlok,
} as unknown as Partial<Components>;

function MarkdownGosterIcerik({
  metin,
  okumaTemasi,
  sayfaVarMi,
  atifEtiketi,
  onWikiBaglanti,
  onAtif,
  onCevap,
  className = '',
  gomulu = false,
}: MarkdownGosterProps) {
  const etkinTema = useEtkinOkumaTemasi(okumaTemasi);

  const islenmis = useMemo(() => isleVeAgacUret(metin), [metin]);
  const atifVar = useMemo(() => islenmisteAtifVarMi(islenmis), [islenmis]);
  const varsayilanAtifEtiketi = useAtifEtiketleri(!atifEtiketi && atifVar);
  const etkinAtifEtiketi = atifEtiketi ?? varsayilanAtifEtiketi;

  const blokHaritasi = useMemo(() => {
    const harita = new Map<string, BlokKaydi>();
    for (const blok of islenmis.bloklar) {
      harita.set(blok.kimlik, blok);
    }
    return harita;
  }, [islenmis.bloklar]);

  const geriCagrilar = useMemo<SatirIciGeriCagrilar>(
    () => ({
      sayfaVarMi,
      atifEtiketi: etkinAtifEtiketi,
      onWikiBaglanti,
      onAtif,
      onCevap,
    }),
    [sayfaVarMi, etkinAtifEtiketi, onWikiBaglanti, onAtif, onCevap],
  );

  const icerik = useMemo(
    () =>
      toJsxRuntime(islenmis.hast, {
        Fragment,
        jsx,
        jsxs,
        components: OKUYUCU_BILESENLERI,
      }),
    [islenmis.hast],
  );

  return (
    <SatirIciBaglam.Provider value={geriCagrilar}>
      <BlokHaritasiBaglam.Provider value={blokHaritasi}>
        <div
          className={`ib-okuyucu ${gomulu ? 'ib-gomulu ' : ''}${className}`.trim()}
          data-okuma-tema={etkinTema}
        >
          {icerik}
        </div>
      </BlokHaritasiBaglam.Provider>
    </SatirIciBaglam.Provider>
  );
}

function MarkdownGosterRouterli(props: MarkdownGosterProps) {
  const navigate = useNavigate();
  const varsayilanOnAtif = useCallback(
    (atif: AtifBilgisi) => {
      navigate(atifAdresiniOlustur(atif));
    },
    [navigate],
  );
  return <MarkdownGosterIcerik {...props} onAtif={props.onAtif ?? varsayilanOnAtif} />;
}

export function MarkdownGoster(props: MarkdownGosterProps) {
  const routerIcinde = useInRouterContext();
  if (routerIcinde && !props.onAtif) {
    return <MarkdownGosterRouterli {...props} />;
  }
  return <MarkdownGosterIcerik {...props} />;
}

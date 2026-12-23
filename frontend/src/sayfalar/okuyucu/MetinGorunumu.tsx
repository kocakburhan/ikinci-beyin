import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { MarkdownGoster, type OkumaTemasi } from '../../okuyucu';
import { SohbeteSorDiyalogu } from '../../sohbeteTasi/SohbeteSorDiyalogu';
import { kartOlustur, kanitEkle } from './api';
import { KartaCevirDiyalogu, KanitaEkleDiyalogu } from './SecimDiyalog';
import type { KaynakSayfasi, KaynakVurgusu, VurguEkleIstegi, VurguRengi } from './tipler';
import { VurguCubugu, type SecimTaslagi } from './VurguCubugu';
import {
  kaynakAtfiOlustur,
  secimBaglamiCikar,
  vurguSayfaIndeksiBul,
  vurgulariTemizle,
  vurgulariUygula,
} from './vurguKonum';

const PENCERE_YARICAP = 1;

export interface MetinGorunumuProps {
  citekey?: string;
  kaynakBasligi?: string;
  sayfalar: KaynakSayfasi[];
  aktifIndeks: number;
  onAktifIndeksDegisti: (indeks: number) => void;
  onSayfaMetniIste?: (sayfa: KaynakSayfasi) => void;
  okumaTemasi?: OkumaTemasi;
  yaziBoyutu: number;
  vurgular?: KaynakVurgusu[];
  odakVurguId?: string | null;
  onOdakTamamlandi?: () => void;
  vurguMesgul?: boolean;
  onVurguEkle?: (veri: VurguEkleIstegi) => Promise<KaynakVurgusu | void> | void;
  onNotluVurguBaslat?: (secim: SecimTaslagi) => void;
  onVurguSec?: (vurgu: KaynakVurgusu) => void;
  onBulunamayanlarDegisti?: (sayfaIndeks: number, bulunamayanlar: string[]) => void;
}

interface MetinSayfasiProps {
  sayfa: KaynakSayfasi;
  aktifMi: boolean;
  okumaTemasi?: OkumaTemasi;
  sayfaVurgulari: KaynakVurgusu[];
  odakVurguId?: string | null;
  onOdakTamamlandi?: () => void;
  onOdaklan: () => void;
  onVurguSec?: (vurgu: KaynakVurgusu) => void;
  onBulunamayanlarDegisti?: (sayfaIndeks: number, bulunamayanlar: string[]) => void;
}

function MetinSayfasi({
  sayfa,
  aktifMi,
  okumaTemasi,
  sayfaVurgulari,
  odakVurguId,
  onOdakTamamlandi,
  onOdaklan,
  onVurguSec,
  onBulunamayanlarDegisti,
}: MetinSayfasiProps) {
  const metinRef = useRef<HTMLDivElement | null>(null);
  const vurguHaritasi = useMemo(() => {
    const harita = new Map<string, KaynakVurgusu>();
    for (const v of sayfaVurgulari) {
      harita.set(v.id, v);
    }
    return harita;
  }, [sayfaVurgulari]);

  const notluVurgular = useMemo(
    () => sayfaVurgulari.filter((v) => Boolean(v.not_metni)),
    [sayfaVurgulari],
  );

  useLayoutEffect(() => {
    const el = metinRef.current;
    if (!el || sayfa.metin === undefined || sayfa.metin.trim() === '') return;

    const sonuc = vurgulariUygula(el, sayfaVurgulari);
    onBulunamayanlarDegisti?.(sayfa.indeks, Array.from(sonuc.bulunamayanlar));

    return () => {
      vurgulariTemizle(el);
    };
  }, [sayfa.indeks, sayfa.metin, sayfaVurgulari, okumaTemasi, onBulunamayanlarDegisti]);

  useEffect(() => {
    if (!odakVurguId || !metinRef.current) return;
    if (!vurguHaritasi.has(odakVurguId)) return;

    const isaretler = metinRef.current.querySelectorAll<HTMLElement>(
      `mark[data-vurgu-id="${CSS.escape(odakVurguId)}"]`,
    );
    if (isaretler.length === 0) return;

    if (typeof isaretler[0].scrollIntoView === 'function') {
      isaretler[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    for (const isaret of isaretler) {
      isaret.classList.add('ib-vurgu--odak');
    }
    const zamanlayici = window.setTimeout(() => {
      for (const isaret of isaretler) {
        isaret.classList.remove('ib-vurgu--odak');
      }
      onOdakTamamlandi?.();
    }, 1800);

    return () => {
      window.clearTimeout(zamanlayici);
      for (const isaret of isaretler) {
        isaret.classList.remove('ib-vurgu--odak');
      }
    };
  }, [odakVurguId, vurguHaritasi, sayfa.metin, onOdakTamamlandi]);

  const vurguTetikle = useCallback(
    (hedef: EventTarget | null) => {
      if (!onVurguSec || !(hedef instanceof Element)) return;
      const mark = hedef.closest<HTMLElement>('mark[data-vurgu-id]');
      if (!mark) return;
      const vid = mark.dataset.vurguId;
      if (!vid) return;
      const vurgu = vurguHaritasi.get(vid);
      if (vurgu) {
        onVurguSec(vurgu);
      }
    },
    [onVurguSec, vurguHaritasi],
  );

  const tiklandi = useCallback(
    (e: MouseEvent<HTMLDivElement>) => {
      const secim = window.getSelection();
      if (secim && !secim.isCollapsed && secim.toString().trim().length > 0) {
        return;
      }
      vurguTetikle(e.target);
    },
    [vurguTetikle],
  );

  const tusBasildi = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        const hedef = e.target;
        if (hedef instanceof Element && hedef.closest('mark[data-vurgu-id]')) {
          e.preventDefault();
          vurguTetikle(hedef);
        }
      }
    },
    [vurguTetikle],
  );

  const notluDuzen = notluVurgular.length > 0 && sayfa.metin !== undefined && sayfa.metin.trim() !== '';

  return (
    <section
      aria-label={sayfa.etiket}
      data-sayfa-indeks={sayfa.indeks}
      data-aktif-sayfa={aktifMi ? 'evet' : 'hayir'}
      className={`overflow-hidden rounded-[var(--yaricap-kart)] border bg-yuzey transition-colors ${
        aktifMi ? 'border-bordo' : 'border-cizgi'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ince-cizgi bg-zemin px-4 py-2.5 sm:px-6">
        <span className="text-xs font-bold tracking-wide text-bordo">
          {sayfa.etiket}
        </span>
        {!aktifMi && (
          <button
            type="button"
            onClick={onOdaklan}
            className="min-h-[44px] cursor-pointer rounded-[var(--yaricap-dugme-kucuk)] border border-cizgi bg-yuzey px-3 py-1 text-xs font-semibold text-metin hover:border-bordo"
          >
            Bu sayfaya odaklan
          </button>
        )}
      </div>

      {sayfa.metin === undefined ? (
        <div
          role="status"
          aria-live="polite"
          className="px-6 py-8 text-sm text-ikincil"
        >
          Sayfa yükleniyor…
        </div>
      ) : sayfa.metin.trim() === '' ? (
        <div className="px-6 py-8 text-sm italic text-ikincil">
          Bu sayfada metin bulunmuyor.
        </div>
      ) : (
        <div className={notluDuzen ? 'kaynak-sayfa-duzeni--notlu' : undefined}>
          <div
            ref={metinRef}
            data-vurgu-alan={sayfa.indeks}
            data-sayfa-isaret={sayfa.hamIsaret ?? ''}
            onClick={tiklandi}
            onKeyDown={tusBasildi}
          >
            <MarkdownGoster
              metin={sayfa.metin}
              okumaTemasi={okumaTemasi}
              className="px-4 py-5 sm:px-7 sm:py-6"
            />
          </div>

          {notluDuzen && (
            <aside aria-label="Kenar notları" className="kaynak-kenar-notlari">
              <div className="text-[11px] font-extrabold tracking-wide text-ikincil uppercase">
                Kenar notları
              </div>
              {notluVurgular.map((v) => {
                const kisaAlinti =
                  v.alinti.length > 48 ? `${v.alinti.slice(0, 48)}…` : v.alinti;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => onVurguSec?.(v)}
                    className={`kaynak-kenar-notu-kart kaynak-kenar-notu-kart--${v.renk} min-h-[44px] w-full cursor-pointer rounded-[var(--yaricap-dugme-kucuk)] border border-cizgi bg-yuzey p-3 text-left transition-colors hover:border-bordo`}
                  >
                    <span className="block text-[11px] italic text-ikincil">
                      “{kisaAlinti}”
                    </span>
                    <span className="mt-1 block whitespace-pre-wrap text-xs font-semibold text-metin">
                      {v.not_metni}
                    </span>
                  </button>
                );
              })}
            </aside>
          )}
        </div>
      )}
    </section>
  );
}

function dugumdenVurguAlani(dugum: Node | null): HTMLElement | null {
  if (!dugum) return null;
  const el = dugum instanceof Element ? dugum : dugum.parentElement;
  return el ? el.closest<HTMLElement>('[data-vurgu-alan]') : null;
}

export function MetinGorunumu({
  citekey,
  kaynakBasligi,
  sayfalar,
  aktifIndeks,
  onAktifIndeksDegisti,
  onSayfaMetniIste,
  okumaTemasi,
  yaziBoyutu,
  vurgular = [],
  odakVurguId = null,
  onOdakTamamlandi,
  vurguMesgul = false,
  onVurguEkle,
  onNotluVurguBaslat,
  onVurguSec,
  onBulunamayanlarDegisti,
}: MetinGorunumuProps) {
  const kapsayiciRef = useRef<HTMLDivElement | null>(null);
  const [secim, setSecim] = useState<SecimTaslagi | null>(null);
  const [aktifDiyalog, setAktifDiyalog] = useState<{
    tur: 'sohbet' | 'kart' | 'kanit';
    secim: SecimTaslagi;
  } | null>(null);
  const [bildirim, setBildirim] = useState<string | null>(null);
  const secimAraclariAktif = Boolean(onVurguEkle || onNotluVurguBaslat || citekey);

  const guvenliIndeks =
    sayfalar.length > 0 ? Math.min(Math.max(0, aktifIndeks), sayfalar.length - 1) : 0;
  const pencereBas = Math.max(0, guvenliIndeks - PENCERE_YARICAP);
  const pencereSon = Math.min(sayfalar.length - 1, guvenliIndeks + PENCERE_YARICAP);
  const gorunurSayfalar = sayfalar.slice(pencereBas, pencereSon + 1);

  const sayfaVurguHaritasi = useMemo(() => {
    const harita = new Map<number, KaynakVurgusu[]>();
    for (const v of vurgular) {
      const idx = vurguSayfaIndeksiBul(v, sayfalar);
      if (idx === -1) continue;
      const liste = harita.get(idx) ?? [];
      liste.push(v);
      harita.set(idx, liste);
    }
    return harita;
  }, [vurgular, sayfalar]);

  useEffect(() => {
    if (!onSayfaMetniIste) return;
    for (const sayfa of gorunurSayfalar) {
      if (sayfa.metin === undefined) {
        onSayfaMetniIste(sayfa);
      }
    }
  }, [gorunurSayfalar, onSayfaMetniIste]);

  const secimiOlc = useCallback(() => {
    if (!secimAraclariAktif) return;
    const kapsayici = kapsayiciRef.current;
    if (!kapsayici) return;

    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      setSecim(null);
      return;
    }

    const range = sel.getRangeAt(0);
    const basAlan = dugumdenVurguAlani(range.startContainer);
    const sonAlan = dugumdenVurguAlani(range.endContainer);

    if (!basAlan || !sonAlan || basAlan !== sonAlan || !kapsayici.contains(basAlan)) {
      setSecim(null);
      return;
    }

    const baglam = secimBaglamiCikar(basAlan, range);
    if (!baglam) {
      setSecim(null);
      return;
    }

    const dikdortgenler =
      typeof range.getClientRects === 'function' ? Array.from(range.getClientRects()) : [];
    const sonDikdortgen =
      [...dikdortgenler].reverse().find((r) => r.width > 0 || r.height > 0) ??
      (typeof range.getBoundingClientRect === 'function'
        ? range.getBoundingClientRect()
        : null);

    const sol =
      sonDikdortgen && (sonDikdortgen.width > 0 || sonDikdortgen.height > 0)
        ? sonDikdortgen.left + sonDikdortgen.width / 2
        : 240;
    const ust =
      sonDikdortgen && (sonDikdortgen.width > 0 || sonDikdortgen.height > 0)
        ? sonDikdortgen.bottom + 12
        : 200;

    setSecim({
      alinti: baglam.alinti,
      sayfa: basAlan.dataset.sayfaIsaret || null,
      onek: baglam.onek,
      sonek: baglam.sonek,
      sol,
      ust,
    });
  }, [secimAraclariAktif]);

  useEffect(() => {
    if (!secimAraclariAktif) return;
    let zamanlayici: number | undefined;

    const gecikmeliOlc = () => {
      if (zamanlayici !== undefined) {
        window.clearTimeout(zamanlayici);
      }
      zamanlayici = window.setTimeout(secimiOlc, 80);
    };

    const hemenOlc = () => {
      if (zamanlayici !== undefined) {
        window.clearTimeout(zamanlayici);
      }
      secimiOlc();
    };

    document.addEventListener('selectionchange', gecikmeliOlc);
    document.addEventListener('mouseup', hemenOlc);
    document.addEventListener('touchend', gecikmeliOlc);

    return () => {
      if (zamanlayici !== undefined) {
        window.clearTimeout(zamanlayici);
      }
      document.removeEventListener('selectionchange', gecikmeliOlc);
      document.removeEventListener('mouseup', hemenOlc);
      document.removeEventListener('touchend', gecikmeliOlc);
    };
  }, [secimiOlc, secimAraclariAktif]);

  const secimiTemizle = useCallback(() => {
    setSecim(null);
    window.getSelection()?.removeAllRanges();
  }, []);

  const hizliVurgula = useCallback(
    (renk: VurguRengi) => {
      if (!secim || !onVurguEkle) return;
      const gonderilecek: VurguEkleIstegi = {
        alinti: secim.alinti,
        sayfa: secim.sayfa,
        renk,
        onek: secim.onek || null,
        sonek: secim.sonek || null,
      };
      secimiTemizle();
      void onVurguEkle(gonderilecek);
    },
    [secim, onVurguEkle, secimiTemizle],
  );

  const notluBaslat = useCallback(() => {
    if (!secim || !onNotluVurguBaslat) return;
    const taslak = secim;
    secimiTemizle();
    onNotluVurguBaslat(taslak);
  }, [secim, onNotluVurguBaslat, secimiTemizle]);

  const kaynakSatiri = useCallback(
    (s: SecimTaslagi): string => {
      const baslik = kaynakBasligi?.trim() || citekey || 'Kaynak';
      return s.sayfa ? `Kaynak: ${baslik} · ${s.sayfa}` : `Kaynak: ${baslik}`;
    },
    [citekey, kaynakBasligi],
  );

  const diyaloguAc = useCallback(
    (tur: 'sohbet' | 'kart' | 'kanit') => {
      if (!secim) return;
      const taslak = secim;
      secimiTemizle();
      setAktifDiyalog({ tur, secim: taslak });
    },
    [secim, secimiTemizle],
  );

  const kartKaydet = useCallback(
    async (veri: { projeId: string; soru: string; cevap: string; konuId: string | null }) => {
      if (!citekey) throw new Error('Kaynak bilgisi eksik.');
      if (!aktifDiyalog) throw new Error('Alıntı bulunamadı.');
      await kartOlustur(veri.projeId, {
        soru: veri.soru,
        cevap: veri.cevap,
        konu_id: veri.konuId,
        kaynak: kaynakAtfiOlustur(citekey, aktifDiyalog.secim.sayfa),
      });
      setBildirim('Kart eklendi.');
    },
    [aktifDiyalog, citekey],
  );

  const kanitiEkle = useCallback(
    async (projeId: string, aciklama: string) => {
      if (!citekey) throw new Error('Kaynak bilgisi eksik.');
      if (!aktifDiyalog) throw new Error('Alıntı bulunamadı.');
      const alinan = aktifDiyalog.secim;
      // Kanıtın vurgu kimliği gerekir; aynı alıntı zaten vurgulanmışsa onu,
      // değilse sarı vurgu oluşturup onu kullanırız.
      let vurguId = vurgular.find(
        (v) => v.alinti === alinan.alinti && (v.sayfa ?? null) === (alinan.sayfa ?? null),
      )?.id;
      if (!vurguId) {
        if (!onVurguEkle) throw new Error('Vurgu oluşturulamadı.');
        const yeni = await onVurguEkle({
          alinti: alinan.alinti,
          sayfa: alinan.sayfa,
          renk: 'sari',
          onek: alinan.onek || null,
          sonek: alinan.sonek || null,
        });
        vurguId = (yeni as KaynakVurgusu | undefined)?.id;
      }
      if (!vurguId) throw new Error('Vurgu oluşturulamadı.');
      const yanit = await kanitEkle(projeId, {
        citekey,
        vurgu_id: vurguId,
        aciklama: aciklama || undefined,
      });
      setBildirim(
        (yanit as { zaten_var?: boolean } | undefined)?.zaten_var
          ? 'Bu alıntı bu yazıma zaten ekliydi.'
          : 'Kanıt yazıma eklendi.',
      );
      return yanit;
    },
    [aktifDiyalog, citekey, onVurguEkle, vurgular],
  );

  if (sayfalar.length === 0) {
    return (
      <div className="rounded-[var(--yaricap-kart)] border border-cizgi bg-yuzey px-6 py-8 text-center text-[15px] text-ikincil">
        Bu kaynak için görüntülenecek metin bulunmuyor.
      </div>
    );
  }

  const oncekiVar = guvenliIndeks > 0;
  const sonrakiVar = guvenliIndeks < sayfalar.length - 1;

  return (
    <div
      ref={kapsayiciRef}
      className="kaynak-okuyucu-metin flex flex-col gap-4"
      style={{ '--kaynak-yazi-boyutu': `${yaziBoyutu}px` } as CSSProperties}
    >
      {bildirim && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-[var(--yaricap-dugme)] border border-cizgi bg-toz-pembe px-4 py-2 text-xs font-semibold text-toz-pembe-metin"
        >
          <span>{bildirim}</span>
          <button
            type="button"
            onClick={() => setBildirim(null)}
            aria-label="Bildirimi kapat"
            className="min-h-[36px] cursor-pointer text-xs font-bold text-toz-pembe-metin"
          >
            Kapat
          </button>
        </div>
      )}

      {secim && (
        <VurguCubugu
          secim={secim}
          mesgul={vurguMesgul}
          onVurgula={hizliVurgula}
          onNotEkle={notluBaslat}
          onKapat={secimiTemizle}
          onSohbetteSor={citekey ? () => diyaloguAc('sohbet') : undefined}
          onKartaCevir={citekey ? () => diyaloguAc('kart') : undefined}
          onKanitaEkle={citekey ? () => diyaloguAc('kanit') : undefined}
        />
      )}

      {aktifDiyalog?.tur === 'sohbet' ? (
        <SohbeteSorDiyalogu
          metin={aktifDiyalog.secim.alinti}
          etiket={kaynakSatiri(aktifDiyalog.secim)}
          onKapat={() => setAktifDiyalog(null)}
        />
      ) : null}

      {aktifDiyalog?.tur === 'kart' ? (
        <KartaCevirDiyalogu
          secim={aktifDiyalog.secim}
          onKapat={() => setAktifDiyalog(null)}
          onKaydet={kartKaydet}
        />
      ) : null}

      {aktifDiyalog?.tur === 'kanit' ? (
        <KanitaEkleDiyalogu
          secim={aktifDiyalog.secim}
          onKapat={() => setAktifDiyalog(null)}
          onEkle={kanitiEkle}
        />
      ) : null}

      {pencereBas > 0 && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => onAktifIndeksDegisti(guvenliIndeks - 1)}
            className="min-h-[44px] cursor-pointer rounded-[var(--yaricap-dugme)] border border-cizgi bg-yuzey px-4 py-2 text-sm font-semibold text-metin hover:border-bordo"
          >
            Önceki sayfaya geç ({sayfalar[guvenliIndeks - 1]?.kisaEtiket})
          </button>
        </div>
      )}

      {gorunurSayfalar.map((sayfa) => (
        <MetinSayfasi
          key={sayfa.indeks}
          sayfa={sayfa}
          aktifMi={sayfa.indeks === guvenliIndeks}
          okumaTemasi={okumaTemasi}
          sayfaVurgulari={sayfaVurguHaritasi.get(sayfa.indeks) ?? []}
          odakVurguId={odakVurguId}
          onOdakTamamlandi={onOdakTamamlandi}
          onOdaklan={() => onAktifIndeksDegisti(sayfa.indeks)}
          onVurguSec={onVurguSec}
          onBulunamayanlarDegisti={onBulunamayanlarDegisti}
        />
      ))}

      <nav
        aria-label="Metin sayfa gezinmesi"
        className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--yaricap-kart)] border border-cizgi bg-yuzey px-4 py-3"
      >
        <button
          type="button"
          disabled={!oncekiVar}
          onClick={() => onAktifIndeksDegisti(guvenliIndeks - 1)}
          className="min-h-[44px] cursor-pointer rounded-[var(--yaricap-dugme)] border border-cizgi bg-yuzey px-4 py-2 text-sm font-semibold text-metin disabled:opacity-40"
        >
          ← Önceki sayfa
        </button>

        <span className="text-sm font-semibold text-ikincil">
          {sayfalar[guvenliIndeks]?.kisaEtiket} · {guvenliIndeks + 1} / {sayfalar.length}
        </span>

        <button
          type="button"
          disabled={!sonrakiVar}
          onClick={() => onAktifIndeksDegisti(guvenliIndeks + 1)}
          className="min-h-[44px] cursor-pointer rounded-[var(--yaricap-dugme)] border border-cizgi bg-yuzey px-4 py-2 text-sm font-semibold text-metin disabled:opacity-40"
        >
          Sonraki sayfa →
        </button>
      </nav>
    </div>
  );
}

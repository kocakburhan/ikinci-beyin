import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Maskot } from '../../bilesenler';
import { useKonusmaTanima } from '../sinav/useKonusmaTanima';
import { bicimlendir, type Bicim, type Duzenleme, type Secim } from './editorAraclari';
import { Metin } from './Metin';
import { DenetimOzeti } from './DenetimOzeti';
import { KanitlarPaneli, kanitAtfi } from './KanitlarPaneli';
import type { Bolum, Denetim, Kanit, Koken, YazimProjesi } from './api';

const kokenler: Record<Koken, string> = { kullanici: 'Sen', ai: 'YZ · onaylı', karma: 'Karma' };
const n = new Intl.NumberFormat('tr-TR');
const METIN_SINIRI = 600_000;
const GECMIS_SINIRI = 40;
const haritaKalemi = /^\s*(?:(?:[-+*]|\d+[.)])(?:[ \t]+¶\d+)?|¶\d+)[ \t]+(.+)$/;
/** Ajanın haritaya yanlışlıkla yazdığı paragraf kimliği (ör. "**p:8f4a1c:**") kullanıcıya gösterilmez. */
const paragrafKimligi = /^(?:\*\*)?p:[0-9a-f]{4,}:?(?:\*\*)?:?\s*/;

export function BolumEditoru({ bolum, proje, taslak, plan, denetim, sohbetYolu, degistir, kaydet, durum }: {
  bolum: Bolum;
  proje: YazimProjesi;
  taslak: string;
  plan?: ReactNode;
  denetim?: Denetim | null;
  sohbetYolu?: string;
  degistir: (metin: string) => void;
  kaydet: () => void;
  durum: { bekliyor: boolean; mesaj: string; hata: string; mutlu: boolean; yenile: () => void };
}) {
  const [onizleme, setOnizleme] = useState(false);
  const [kaynakId, setKaynakId] = useState('');
  const [sorgu, setSorgu] = useState('');
  const [sayfa, setSayfa] = useState('');
  const [atifAcik, setAtifAcik] = useState(false);
  const [klavyePayi, setKlavyePayi] = useState<number>();
  const sesKonumu = useRef<Secim | null>(null);
  const gecmis = useRef<{ geri: Duzenleme[]; ileri: Duzenleme[] }>({ geri: [], ileri: [] });
  const secim = useRef<Secim>({ bas: 0, son: 0 });
  const yeniSecim = useRef<Secim | null>(null);
  const gitmeHedefi = useRef<Secim | null>(null);
  const oncekiSurum = useRef(bolum.surum);
  const aracAlani = useRef<HTMLDivElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const kirli = taslak !== bolum.metin;
  const kaynaklar = proje.kaynaklar.filter((kaynak) => (
    kaynak.citekey === kaynakId ||
    `${kaynak.baslik} ${kaynak.citekey}`.toLocaleLowerCase('tr').includes(sorgu.toLocaleLowerCase('tr').trim())
  ));
  const atifEklenebilir = kaynakId && (!sayfa.trim() || /^[\p{L}\p{N} ,–-]+$/u.test(sayfa.trim()));
  const haritaSatirlari = bolum.harita.split('\n').filter((satir) => satir.trim());
  const haritaOzetleri = haritaSatirlari.map((satir) =>
    haritaKalemi.exec(satir)?.[1]?.replace(paragrafKimligi, ''),
  );
  const haritaEslesiyor = haritaOzetleri.length === bolum.paragraflar.length && haritaOzetleri.every(Boolean);

  useLayoutEffect(() => {
    if (oncekiSurum.current !== bolum.surum) {
      gecmis.current = { geri: [], ileri: [] };
      oncekiSurum.current = bolum.surum;
    }
    if (yeniSecim.current && editor.current) {
      const { bas, son } = yeniSecim.current;
      editor.current.setSelectionRange(bas, son);
      secim.current = yeniSecim.current;
      yeniSecim.current = null;
    }
    if (gitmeHedefi.current && editor.current && !onizleme) {
      const hedef = gitmeHedefi.current;
      editor.current.focus();
      editor.current.setSelectionRange(hedef.bas, hedef.son);
      secim.current = hedef;
      gitmeHedefi.current = null;
    }
  }, [taslak, bolum.surum, onizleme]);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport || onizleme) return;
    let klavyesizYukseklik = Math.max(document.documentElement.clientHeight, viewport.height);
    function yenile() {
      if (!viewport) return;
      const yukseklik = document.documentElement.clientHeight;
      const odak = document.activeElement;
      const metinAlani = odak === editor.current ||
        (odak instanceof HTMLInputElement && aracAlani.current?.contains(odak));
      if (!metinAlani) klavyesizYukseklik = yukseklik;
      setKlavyePayi(metinAlani && viewport.scale === 1 && klavyesizYukseklik - viewport.height > 120
        ? Math.max(0, yukseklik - viewport.height - viewport.offsetTop) : undefined);
    }
    function yonDegisti() {
      klavyesizYukseklik = Math.max(document.documentElement.clientHeight, viewport?.height ?? 0);
      yenile();
    }
    viewport.addEventListener('resize', yenile);
    viewport.addEventListener('scroll', yenile);
    window.addEventListener('orientationchange', yonDegisti);
    document.addEventListener('focusin', yenile);
    function odaktanCik() { queueMicrotask(yenile); }
    document.addEventListener('focusout', odaktanCik);
    return () => {
      viewport.removeEventListener('resize', yenile);
      viewport.removeEventListener('scroll', yenile);
      window.removeEventListener('orientationchange', yonDegisti);
      document.removeEventListener('focusin', yenile);
      document.removeEventListener('focusout', odaktanCik);
    };
  }, [onizleme]);

  const ses = useKonusmaTanima((yazi) => {
    const konum = sesKonumu.current;
    if (!konum) return;
    const once = konum.bas > 0 && /[\p{L}\p{N}]/u.test(taslak[konum.bas - 1]) ? ' ' : '';
    const sonra = konum.son < taslak.length && /[\p{L}\p{N}]/u.test(taslak[konum.son]) ? ' ' : '';
    const ek = once + yazi + sonra;
    if (taslak.length - (konum.son - konum.bas) + ek.length > METIN_SINIRI) {
      sesiIptalEt();
      return;
    }
    sesKonumu.current = arayaYaz(ek, konum, true);
  });

  function secimiOku() {
    return editor.current
      ? { bas: editor.current.selectionStart, son: editor.current.selectionEnd }
      : secim.current;
  }

  function sesiIptalEt() {
    if (!sesKonumu.current) return;
    sesKonumu.current = null;
    ses.durdur();
  }

  function secimiUygula(sonuc: Duzenleme, odakla = true) {
    if (odakla) editor.current?.focus();
    if (sonuc.metin === taslak) {
      editor.current?.setSelectionRange(sonuc.bas, sonuc.son);
      secim.current = sonuc;
    } else {
      yeniSecim.current = sonuc;
      degistir(sonuc.metin);
    }
  }

  function metniDuzenle(metin: string, onceki: Secim, sonraki?: Secim, dikte = false) {
    if (metin.length > METIN_SINIRI) return;
    if (metin !== taslak) {
      if (!dikte) sesiIptalEt();
      const { geri, ileri } = gecmis.current;
      geri.push({ metin: taslak, ...onceki });
      if (geri.length > GECMIS_SINIRI) geri.shift();
      ileri.length = 0;
    }
    if (sonraki) secimiUygula({ metin, ...sonraki }, !dikte);
    else degistir(metin);
  }

  function gecmisteGit(geriAl: boolean) {
    const { geri, ileri } = gecmis.current;
    const sonuc = (geriAl ? geri : ileri).pop();
    if (!sonuc) return;
    sesiIptalEt();
    (geriAl ? ileri : geri).push({ metin: taslak, ...secimiOku() });
    secimiUygula(sonuc);
  }

  function bicimUygula(bicim: Bicim) {
    const onceki = secimiOku();
    const sonuc = bicimlendir(taslak, onceki, bicim);
    metniDuzenle(sonuc.metin, onceki, sonuc);
  }

  function arayaYaz(yazi: string, onceki: Secim, dikte = false) {
    const konum = onceki.bas + yazi.length;
    const sonraki = { bas: konum, son: konum };
    metniDuzenle(taslak.slice(0, onceki.bas) + yazi + taslak.slice(onceki.son), onceki, sonraki, dikte);
    return sonraki;
  }

  function atifEkle() {
    if (!atifEklenebilir) return;
    arayaYaz(`[@${kaynakId}${sayfa.trim() ? `, s. ${sayfa.trim()}` : ''}]`, secimiOku());
    setAtifAcik(false);
  }

  function satiriGoster(satir: number) {
    const satirlar = taslak.split('\n');
    const indeks = Math.min(Math.max(satir, 1), satirlar.length) - 1;
    let bas = 0;
    for (let i = 0; i < indeks; i += 1) bas += satirlar[i].length + 1;
    const hedef = { bas, son: bas + satirlar[indeks].length };
    gitmeHedefi.current = hedef;
    if (onizleme) {
      setOnizleme(false);
    } else if (editor.current) {
      editor.current.focus();
      editor.current.setSelectionRange(hedef.bas, hedef.son);
      secim.current = hedef;
      gitmeHedefi.current = null;
    }
  }

  function kanitiEkle(kanit: Kanit) {
    if (durum.bekliyor) return;
    // İç tırnak ve satır sonu, alıntının sınırını ve atıf denetimini bozmasın.
    const alinti = kanit.alinti?.replace(/["“”]/g, "'").replace(/\s+/g, ' ').trim();
    const metin = alinti ? `“${alinti}” ${kanitAtfi(kanit)}` : kanitAtfi(kanit);
    setOnizleme(false);
    arayaYaz(metin, secimiOku());
  }

  function sesleYaz() {
    if (ses.dinliyor) sesiIptalEt();
    else {
      sesKonumu.current = secimiOku();
      ses.baslat();
    }
  }

  function kisayol(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.nativeEvent.isComposing) return;
    const tus = event.key.toLowerCase();
    if (tus === 'z') gecmisteGit(!event.shiftKey);
    else if (event.shiftKey && tus === 'k') setAtifAcik((acik) => !acik);
    else if (!event.shiftKey && tus === 'b') bicimUygula('kalin');
    else if (!event.shiftKey && (tus === 'i' || event.code === 'KeyI')) bicimUygula('italik');
    else if (!event.shiftKey && tus === 's') {
      if (kirli && !durum.bekliyor) {
        sesiIptalEt();
        kaydet();
      }
    } else return;
    event.preventDefault();
  }

  return (
    <>
      <div className="yazim-baslik">
        <h1>Bölüm {bolum.sira} · {bolum.baslik}</h1>
        <span>{n.format(bolum.kelime)}{bolum.hedef_kelime ? ` / ${n.format(bolum.hedef_kelime)}` : ''} kelime</span>
      </div>
      <section className="yazim-kart yazim-harita">
        <h2>Bölüm haritası</h2>
        {bolum.harita && !haritaEslesiyor && <Metin metin={bolum.harita} wiki={proje.wiki} />}
        {bolum.paragraflar.length > 0 && (
          <ol>
            {bolum.paragraflar.map((paragraf, i) => (
              <li key={`${paragraf.id ?? ''}-${i}`}>
                <b>¶{i + 1}</b>
                {haritaEslesiyor ? (
                  <Metin metin={haritaOzetleri[i] ?? paragraf.ozet} wiki={proje.wiki} />
                ) : <span>{paragraf.ozet}</span>}
                <span className="yazim-koken" data-koken={paragraf.koken ?? 'belirsiz'}
                  title="Bu paragrafı kimin yazdığını gösterir; yapay zekâ kullanım beyanı buradan hazırlanır.">
                  {paragraf.koken ? kokenler[paragraf.koken] : 'Kökeni belirsiz'}
                </span>
              </li>
            ))}
          </ol>
        )}
        {!bolum.harita && !bolum.paragraflar.length && <p>Bu bölümde henüz paragraf yok.</p>}
      </section>
      {plan}
      {denetim && (
        <DenetimOzeti
          key={bolum.surum}
          denetim={denetim}
          sohbetYolu={sohbetYolu}
          satiriGoster={satiriGoster}
        />
      )}
      <section className="yazim-kart yazim-editor" id="yazim-bolum-metni">
        <div className="yazim-satir yazim-ust">
          <h2>Bölüm metni</h2>
          <button type="button" aria-pressed={onizleme} onClick={() => { sesiIptalEt(); setKlavyePayi(undefined); setOnizleme(!onizleme); }}>
            {onizleme ? 'Düzenle' : 'Önizle'}
          </button>
        </div>
        {onizleme ? <Metin metin={taslak} wiki={proje.wiki} /> : (
          <>
            <textarea
              ref={editor}
              aria-label="Bölüm metni"
              value={taslak}
              maxLength={METIN_SINIRI}
              onSelect={() => { secim.current = secimiOku(); }}
              onChange={(event) => {
                metniDuzenle(event.target.value, secim.current);
                secim.current = secimiOku();
              }}
              onKeyDown={kisayol}
              disabled={durum.bekliyor}
              rows={14}
            />
            <div ref={aracAlani} className="yazim-arac-alani"
              data-klavye={klavyePayi !== undefined ? 'acik' : undefined}
              style={klavyePayi === undefined ? undefined : { bottom: klavyePayi }}>
              <div className="yazim-araclar" role="group" aria-label="Yazım araçları"
                onPointerDown={(e) => {
                  if (e.target instanceof Element && e.target.closest('button')) e.preventDefault();
                }}>
                <button type="button" title="Atıf ekle (Ctrl/Cmd+Shift+K)" aria-keyshortcuts="Control+Shift+K Meta+Shift+K"
                  aria-expanded={atifAcik} disabled={durum.bekliyor}
                  onClick={() => setAtifAcik(!atifAcik)}>Atıf ekle</button>
                <button type="button" title="Kalın (Ctrl/Cmd+B)" aria-keyshortcuts="Control+B Meta+B"
                  disabled={durum.bekliyor} onClick={() => bicimUygula('kalin')}>Kalın</button>
                <button type="button" title="İtalik (Ctrl/Cmd+I)" aria-keyshortcuts="Control+I Meta+I"
                  disabled={durum.bekliyor} onClick={() => bicimUygula('italik')}>İtalik</button>
                <button type="button" disabled={durum.bekliyor} onClick={() => bicimUygula('baslik')}>Başlık</button>
                <button type="button" disabled={durum.bekliyor} onClick={() => bicimUygula('alinti')}>Alıntı</button>
                <button type="button" title="Geri al (Ctrl/Cmd+Z)" aria-keyshortcuts="Control+Z Meta+Z"
                  disabled={durum.bekliyor || oncekiSurum.current !== bolum.surum || !gecmis.current.geri.length}
                  onClick={() => gecmisteGit(true)}>Geri al</button>
                <button type="button" title="Yinele (Ctrl/Cmd+Shift+Z)" aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z"
                  disabled={durum.bekliyor || oncekiSurum.current !== bolum.surum || !gecmis.current.ileri.length}
                  onClick={() => gecmisteGit(false)}>Yinele</button>
                {ses.destekli && <button type="button" aria-pressed={ses.dinliyor} disabled={durum.bekliyor}
                  onClick={sesleYaz}>{ses.dinliyor ? 'Dinlemeyi bitir' : 'Sesle yaz'}</button>}
              </div>
              {atifAcik && (proje.kaynaklar.length ? (
                <div className="yazim-satir">
                  <label>Kaynak ara<input type="search" value={sorgu} onChange={(e) => setSorgu(e.target.value)} /></label>
                  <label>Kaynak
                    <select value={kaynakId} onChange={(e) => setKaynakId(e.target.value)}>
                      <option value="">Kaynak seç</option>
                      {kaynaklar.map((k) => <option key={k.citekey} value={k.citekey}>{k.baslik}</option>)}
                    </select>
                  </label>
                  <label>Sayfa<input value={sayfa} onChange={(e) => setSayfa(e.target.value)} maxLength={60} /></label>
                  <button type="button" onClick={atifEkle} disabled={!atifEklenebilir || durum.bekliyor}>Metne ekle</button>
                </div>
              ) : <p>Önce kaynakçaya bir kaynak ekle.</p>)}
              {ses.hata && <p role="alert">{ses.hata}</p>}
            </div>
          </>
        )}
        <div className="yazim-satir yazim-editor-alt">
          {kirli && <button type="button" disabled={durum.bekliyor} onClick={() => metniDuzenle(bolum.metin, secimiOku())}>Düzenlemeyi geri al</button>}
          <button className="yazim-birincil" type="button" onClick={() => { sesiIptalEt(); kaydet(); }} disabled={!kirli || durum.bekliyor}>
            {durum.bekliyor ? 'Kaydediliyor…' : 'Kaydet'}
          </button>
          {durum.mesaj && durum.mutlu && <Maskot hal="mutlu" boyut={40} dekoratif />}
        </div>
        {durum.mesaj && <p role="status">{durum.mesaj}</p>}
        {durum.hata && <div role="alert">
          <p>{durum.hata}</p>
          <button type="button" onClick={durum.yenile}>Bölümü yeniden aç</button>
        </div>}
      </section>
      <KanitlarPaneli projeId={proje.id} ekle={kanitiEkle} devreDisi={durum.bekliyor} />
    </>
  );
}

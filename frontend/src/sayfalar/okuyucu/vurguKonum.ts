import { sayfaSorgusunuBul } from './sayfaIsaretleri';
import type { KaynakSayfasi, KaynakVurgusu, VurguRengi } from './tipler';

export interface VurguRenkBilgisi {
  deger: VurguRengi;
  ad: string;
  dugmeEtiketi: string;
}

export const VURGU_RENKLERI: readonly VurguRenkBilgisi[] = [
  { deger: 'pembe', ad: 'Toz pembe', dugmeEtiketi: 'Pembe vurgula' },
  { deger: 'fistik', ad: 'Fıstık', dugmeEtiketi: 'Fıstık vurgula' },
  { deger: 'seftali', ad: 'Şeftali', dugmeEtiketi: 'Şeftali vurgula' },
  { deger: 'sari', ad: 'Sarı', dugmeEtiketi: 'Sarı vurgula' },
] as const;

/** Kaynak atfı: `[@citekey, s. X]` (ya da `pdf 3`); sayfa yoksa yalnızca `[@citekey]`. */
export function kaynakAtfiOlustur(citekey: string, sayfa: string | null | undefined): string {
  const temiz = sayfa?.trim();
  if (!temiz) return `[@${citekey}]`;
  // Sayfa "s. 45", "pdf 3", "slayt 2" ya da "00:12:34" olarak kayıtlıdır; tür korunur.
  const etiketli = /^(s\.|pdf\b|slayt\b|\d+:\d{2})/i.test(temiz);
  return `[@${citekey}, ${etiketli ? temiz : `s. ${temiz}`}]`;
}

export interface MetinAraligi {
  bas: number;
  son: number;
}

function boslukNormallestir(metin: string): string {
  return metin.replace(/\s+/g, ' ').trim();
}

function normallestirilmisHarita(metin: string): {
  norm: string;
  basHarita: number[];
  sonHarita: number[];
} {
  let norm = '';
  const basHarita: number[] = [];
  const sonHarita: number[] = [];
  let i = 0;

  while (i < metin.length) {
    if (/\s/.test(metin[i])) {
      const bas = i;
      while (i < metin.length && /\s/.test(metin[i])) {
        i += 1;
      }
      if (norm.length > 0 && i < metin.length) {
        norm += ' ';
        basHarita.push(bas);
        sonHarita.push(i);
      }
    } else {
      norm += metin[i];
      basHarita.push(i);
      sonHarita.push(i + 1);
      i += 1;
    }
  }

  return { norm, basHarita, sonHarita };
}

function sonekEslestirmePuani(metin: string, arananSonek: string): number {
  const a = boslukNormallestir(metin);
  const b = boslukNormallestir(arananSonek);
  if (!a || !b) return 0;
  let puan = 0;
  const sinir = Math.min(a.length, b.length);
  for (let i = 1; i <= sinir; i += 1) {
    if (a[a.length - i] === b[b.length - i]) {
      puan += 1;
    } else {
      break;
    }
  }
  return puan;
}

function onekEslestirmePuani(metin: string, arananOnek: string): number {
  const a = boslukNormallestir(metin);
  const b = boslukNormallestir(arananOnek);
  if (!a || !b) return 0;
  let puan = 0;
  const sinir = Math.min(a.length, b.length);
  for (let i = 0; i < sinir; i += 1) {
    if (a[i] === b[i]) {
      puan += 1;
    } else {
      break;
    }
  }
  return puan;
}

function enIyiAdayiSec(
  tamMetin: string,
  adaylar: MetinAraligi[],
  onek?: string | null,
  sonek?: string | null,
): MetinAraligi | null {
  if (adaylar.length === 0) return null;
  if (adaylar.length === 1) return adaylar[0];

  let enIyi = adaylar[0];
  let enYuksekPuan = -1;

  for (const aday of adaylar) {
    const onceki = tamMetin.slice(Math.max(0, aday.bas - 60), aday.bas);
    const sonraki = tamMetin.slice(aday.son, Math.min(tamMetin.length, aday.son + 60));
    const puan =
      (onek ? sonekEslestirmePuani(onceki, onek) : 0) +
      (sonek ? onekEslestirmePuani(sonraki, sonek) : 0);
    if (puan > enYuksekPuan) {
      enYuksekPuan = puan;
      enIyi = aday;
    }
  }

  return enIyi;
}

/**
 * Verilen düz metin içinde alıntının karakter aralığını bulur.
 * Birden çok eşleşme varsa önek/sonek bağlamıyla en uygun olanı seçer.
 */
export function metindeKonumBul(
  tamMetin: string,
  alinti: string,
  onek?: string | null,
  sonek?: string | null,
): MetinAraligi | null {
  if (!tamMetin || !alinti.trim()) return null;

  // 1. Önce birebir eşleşme dene.
  const birebirAdaylar: MetinAraligi[] = [];
  let aramaBas = 0;
  while (aramaBas <= tamMetin.length) {
    const idx = tamMetin.indexOf(alinti, aramaBas);
    if (idx === -1) break;
    birebirAdaylar.push({ bas: idx, son: idx + alinti.length });
    aramaBas = idx + Math.max(1, alinti.length);
  }
  if (birebirAdaylar.length > 0) {
    return enIyiAdayiSec(tamMetin, birebirAdaylar, onek, sonek);
  }

  // 2. Satır sonu / boşluk farkları için boşluk-normalleştirilmiş eşleşme dene.
  const normAlinti = boslukNormallestir(alinti);
  if (!normAlinti) return null;

  const { norm, basHarita, sonHarita } = normallestirilmisHarita(tamMetin);
  const normAdaylar: MetinAraligi[] = [];
  let normBas = 0;
  while (normBas <= norm.length) {
    const idx = norm.indexOf(normAlinti, normBas);
    if (idx === -1) break;
    const origBas = basHarita[idx];
    const origSon = sonHarita[idx + normAlinti.length - 1];
    if (origBas !== undefined && origSon !== undefined) {
      normAdaylar.push({ bas: origBas, son: origSon });
    }
    normBas = idx + Math.max(1, normAlinti.length);
  }

  return enIyiAdayiSec(tamMetin, normAdaylar, onek, sonek);
}

/**
 * DOM seçiminin önek ve sonek bağlamını çıkarır.
 */
export function secimBaglamiCikar(
  kok: HTMLElement,
  range: Range,
  baglamUzunlugu = 30,
): { alinti: string; onek: string; sonek: string } | null {
  const alinti = range.toString().trim();
  if (!alinti) return null;

  try {
    const oncekiAralik = document.createRange();
    oncekiAralik.selectNodeContents(kok);
    oncekiAralik.setEnd(range.startContainer, range.startOffset);
    const oncekiMetin = oncekiAralik.toString();

    const sonrakiAralik = document.createRange();
    sonrakiAralik.selectNodeContents(kok);
    sonrakiAralik.setStart(range.endContainer, range.endOffset);
    const sonrakiMetin = sonrakiAralik.toString();

    return {
      alinti,
      onek: boslukNormallestir(oncekiMetin).slice(-baglamUzunlugu),
      sonek: boslukNormallestir(sonrakiMetin).slice(0, baglamUzunlugu),
    };
  } catch {
    return { alinti, onek: '', sonek: '' };
  }
}

export function vurgulariTemizle(kok: HTMLElement): void {
  const isaretler = kok.querySelectorAll('mark[data-vurgu-id]');
  const ebeveynler = new Set<Node>();
  for (const isaret of isaretler) {
    const ebeveyn = isaret.parentNode;
    if (!ebeveyn) continue;
    ebeveynler.add(ebeveyn);
    while (isaret.firstChild) {
      ebeveyn.insertBefore(isaret.firstChild, isaret);
    }
    ebeveyn.removeChild(isaret);
  }
  for (const ebeveyn of ebeveynler) {
    ebeveyn.normalize();
  }
}

interface MetinDugumuDilimi {
  dugum: Text;
  bas: number;
  son: number;
}

function metinDugumleriniTopla(kok: HTMLElement): {
  tamMetin: string;
  dilimler: MetinDugumuDilimi[];
} {
  const dilimler: MetinDugumuDilimi[] = [];
  let tamMetin = '';
  const gezgin = document.createTreeWalker(kok, NodeFilter.SHOW_TEXT);
  let dugum = gezgin.nextNode() as Text | null;
  while (dugum) {
    const deger = dugum.nodeValue ?? '';
    if (deger.length > 0) {
      const bas = tamMetin.length;
      tamMetin += deger;
      dilimler.push({ dugum, bas, son: tamMetin.length });
    }
    dugum = gezgin.nextNode() as Text | null;
  }
  return { tamMetin, dilimler };
}

function dugumAraliginiSar(
  dilimler: MetinDugumuDilimi[],
  bas: number,
  son: number,
  vurgu: KaynakVurgusu,
): void {
  const kisa = vurgu.alinti.length > 50 ? `${vurgu.alinti.slice(0, 50)}…` : vurgu.alinti;
  const etiket = `Vurgu: ${kisa}${vurgu.not_metni ? ' (notlu)' : ''}`;
  const sinif = `ib-vurgu ib-vurgu--${vurgu.renk}${vurgu.not_metni ? ' ib-vurgu--notlu' : ''}`;

  // Tersten sararak aynı metin düğümündeki önceki konumları bozmuyoruz.
  for (let i = dilimler.length - 1; i >= 0; i -= 1) {
    const dilim = dilimler[i];
    if (dilim.son <= bas || dilim.bas >= son) continue;

    const yerelBas = Math.max(0, bas - dilim.bas);
    const yerelSon = Math.min(dilim.dugum.length, son - dilim.bas);
    if (yerelBas >= yerelSon) continue;

    let hedefDugum = dilim.dugum;
    if (yerelSon < hedefDugum.length) {
      hedefDugum.splitText(yerelSon);
    }
    if (yerelBas > 0) {
      hedefDugum = hedefDugum.splitText(yerelBas);
    }

    const mark = document.createElement('mark');
    mark.className = sinif;
    mark.dataset.vurguId = vurgu.id;
    mark.setAttribute('role', 'button');
    mark.setAttribute('tabindex', '0');
    mark.setAttribute('aria-label', etiket);
    hedefDugum.parentNode?.insertBefore(mark, hedefDugum);
    mark.appendChild(hedefDugum);
  }
}

export interface VurguUygulamaSonucu {
  bulunanlar: Set<string>;
  bulunamayanlar: Set<string>;
  ustKonumlar: Map<string, number>;
}

/**
 * Sayfa DOM'unda verilen vurguları bulup `<mark>` ile işaretler.
 */
export function vurgulariUygula(
  kok: HTMLElement,
  vurgular: KaynakVurgusu[],
): VurguUygulamaSonucu {
  vurgulariTemizle(kok);

  const bulunanlar = new Set<string>();
  const bulunamayanlar = new Set<string>();
  const ustKonumlar = new Map<string, number>();

  if (vurgular.length === 0) {
    return { bulunanlar, bulunamayanlar, ustKonumlar };
  }

  const { tamMetin, dilimler } = metinDugumleriniTopla(kok);
  const adaylar: Array<{ vurgu: KaynakVurgusu; bas: number; son: number }> = [];

  for (const vurgu of vurgular) {
    const konum = metindeKonumBul(tamMetin, vurgu.alinti, vurgu.onek, vurgu.sonek);
    if (!konum) {
      bulunamayanlar.add(vurgu.id);
    } else {
      bulunanlar.add(vurgu.id);
      adaylar.push({ vurgu, bas: konum.bas, son: konum.son });
    }
  }

  // Çakışmaları önlemek için başlangıca göre sırala ve örtüşmeyen aralıkları seç.
  adaylar.sort((a, b) => a.bas - b.bas || a.son - b.son);
  const cizilecekler: Array<{ vurgu: KaynakVurgusu; bas: number; son: number }> = [];
  let sonBitis = 0;
  for (const aday of adaylar) {
    const bas = Math.max(aday.bas, sonBitis);
    if (bas < aday.son) {
      cizilecekler.push({ vurgu: aday.vurgu, bas, son: aday.son });
      sonBitis = aday.son;
    }
  }

  // Sondan başa doğru sar ki önceki düğüm ofsetleri geçerli kalsın.
  for (let i = cizilecekler.length - 1; i >= 0; i -= 1) {
    const item = cizilecekler[i];
    dugumAraliginiSar(dilimler, item.bas, item.son, item.vurgu);
  }

  // Kenar notu hizalaması için ilk <mark> konumunu hesapla.
  const kokDikdortgen = kok.getBoundingClientRect();
  for (const vid of bulunanlar) {
    const ilk = kok.querySelector<HTMLElement>(`mark[data-vurgu-id="${CSS.escape(vid)}"]`);
    if (ilk) {
      const rect = ilk.getBoundingClientRect();
      ustKonumlar.set(vid, Math.max(0, Math.round(rect.top - kokDikdortgen.top)));
    }
  }

  return { bulunanlar, bulunamayanlar, ustKonumlar };
}

export function vurguSayfaIndeksiBul(
  vurgu: KaynakVurgusu,
  sayfalar: KaynakSayfasi[],
): number {
  if (sayfalar.length === 0) return -1;
  if (vurgu.sayfa) {
    return sayfaSorgusunuBul(sayfalar, vurgu.sayfa);
  }
  if (sayfalar.length === 1 && !sayfalar[0].hamIsaret) {
    return 0;
  }
  return -1;
}

export function vurgulariSayfaSirala(
  vurgular: KaynakVurgusu[],
  sayfalar: KaynakSayfasi[],
): Array<{ vurgu: KaynakVurgusu; sayfaIndeks: number }> {
  return vurgular
    .map((vurgu, sira) => ({
      vurgu,
      sayfaIndeks: vurguSayfaIndeksiBul(vurgu, sayfalar),
      sira,
    }))
    .sort((a, b) => {
      const aBulundu = a.sayfaIndeks !== -1;
      const bBulundu = b.sayfaIndeks !== -1;
      if (aBulundu && bBulundu && a.sayfaIndeks !== b.sayfaIndeks) {
        return a.sayfaIndeks - b.sayfaIndeks;
      }
      if (aBulundu !== bBulundu) {
        return aBulundu ? -1 : 1;
      }
      return a.sira - b.sira;
    })
    .map(({ vurgu, sayfaIndeks }) => ({ vurgu, sayfaIndeks }));
}

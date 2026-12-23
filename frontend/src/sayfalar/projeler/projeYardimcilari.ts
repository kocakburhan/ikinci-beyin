import type { ProjeTuru } from '../../api';
import type { CipTonu } from '../../bilesenler';

export const PROJE_TURLERI: ProjeTuru[] = [
  'ders',
  'arastirma',
  'yazim',
  'icerik',
  'genel',
];

export const PROJE_TURU_ETIKETLERI: Record<ProjeTuru, string> = {
  ders: 'Ders',
  arastirma: 'Araştırma',
  yazim: 'Yazım',
  icerik: 'İçerik',
  genel: 'Genel',
};

export const PROJE_TURU_CIP_TONU: Record<ProjeTuru, CipTonu> = {
  ders: 'pembe',
  arastirma: 'yesil',
  yazim: 'pembe',
  icerik: 'seftali',
  genel: 'sade',
};

export const PROJE_TURU_SERIT_RENGI: Record<ProjeTuru, string> = {
  ders: '#F4C2CE',
  arastirma: '#A6D08A',
  yazim: '#B85C74',
  icerik: '#F6C9A0',
  genel: '#D8C7CC',
};

const TURKCE_HARF_HARITASI: Record<string, string> = {
  ç: 'c',
  Ç: 'c',
  ğ: 'g',
  Ğ: 'g',
  ı: 'i',
  I: 'i',
  i: 'i',
  İ: 'i',
  ö: 'o',
  Ö: 'o',
  ş: 's',
  Ş: 's',
  ü: 'u',
  Ü: 'u',
  â: 'a',
  Â: 'a',
  î: 'i',
  Î: 'i',
  û: 'u',
  Û: 'u',
};

export const PROJE_KIMLIK_DESENI = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * SEMA §1 kuralına göre proje adından ASCII proje kimliği (id) önerir.
 */
export function projeKimligiOner(ad: string): string {
  const donusturulmus = Array.from(ad)
    .map((harf) => TURKCE_HARF_HARITASI[harf] ?? harf)
    .join('')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  return donusturulmus
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}

export function tarihiBicimle(unixSaniye: number): string {
  try {
    return new Intl.DateTimeFormat('tr-TR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(unixSaniye * 1000));
  } catch {
    return '';
  }
}

// --- Projeler yenilemesi (docs/PROJELER.md) ---

/** Tür simgesi (projeIkonlari.tsx adları), demodaki klasör simgeleri. */
export const PROJE_TURU_SIMGESI = {
  ders: 'graduation-cap',
  arastirma: 'telescope',
  yazim: 'feather',
  icerik: 'clapperboard',
  genel: 'layers',
} as const satisfies Record<ProjeTuru, string>;

/** Tür rengi CSS değişkeni (proje-belirtec.css). Kartta `--renk` olarak verilir. */
export const PROJE_TURU_RENGI: Record<ProjeTuru, string> = {
  ders: 'var(--pj-tur-ders)',
  arastirma: 'var(--pj-tur-arastirma)',
  yazim: 'var(--pj-tur-yazim)',
  icerik: 'var(--pj-tur-icerik)',
  genel: 'var(--pj-tur-genel)',
};

/** Türe özgü çalışma aracı: var olan sayfalara bağlantı. Araştırma ve Genel'de yok. */
export const PROJE_OZEL_ARACI: Partial<Record<ProjeTuru, { ad: string; yol: string }>> = {
  ders: { ad: 'Sınav modu', yol: 'sinav' },
  yazim: { ad: 'Yazım masası', yol: 'yazim' },
  icerik: { ad: 'İçerik serisi', yol: 'icerik' },
};

/**
 * Türkçe ve aksan duyarsız arama anahtarı: "Tımar", "TIMAR", "timar" ve "tîmar" aynı olur.
 * Harf dışı karakterler tek boşluğa iner.
 */
export function aramaAnahtari(metin: string): string {
  return Array.from(metin)
    .map((harf) => TURKCE_HARF_HARITASI[harf] ?? harf)
    .join('')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

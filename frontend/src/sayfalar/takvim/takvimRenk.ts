/**
 * Takvimde proje ve kendiliğinden gelen öğe tonları. Renk tek başına ayırt edici
 * değildir: tonun yanında her zaman proje adı (ve gerekiyorsa simgesi) gösterilir.
 */
import type { CSSProperties } from 'react';
import type { KendiligindenOge, Proje } from '../../api';

export type TakvimTonu = 'mor' | 'mavi' | 'yesil' | 'amber' | 'gul' | 'notr';

/** Demodaki proje sırası: mor, mavi, yeşil, amber, gül. */
const SIRA: readonly TakvimTonu[] = ['mor', 'mavi', 'yesil', 'amber', 'gul'];

/**
 * Projenin tonu. Projeler oluşturulma sırasına göre (eşitlikte kimlik) sırayla
 * tonlara dağıtılır; böylece aynı proje her ekranda ve her açılışta aynı renkte kalır.
 * Projesiz öğe ya da bulunamayan proje 'notr' olur.
 */
export function projeTonu(projeId: string | null | undefined, projeler: readonly Proje[]): TakvimTonu {
  if (!projeId) return 'notr';
  const sirali = [...projeler].sort((a, b) => a.olusturuldu - b.olusturuldu || a.id.localeCompare(b.id));
  const i = sirali.findIndex((p) => p.id === projeId);
  return i < 0 ? 'notr' : SIRA[i % SIRA.length];
}

/** Kendiliğinden gelenler: sınav gül (bordo), teslim amber (şeftali), yayın yeşil (fıstık). */
export function kendiligindenTonu(tur: KendiligindenOge['tur']): TakvimTonu {
  return tur === 'sinav' ? 'gul' : tur === 'teslim' ? 'amber' : 'yesil';
}

/** Bileşen stiline verilecek `--c` değişkeni: style={tonStili(ton)}. */
export function tonStili(ton: TakvimTonu): CSSProperties {
  return { '--c': `var(--tk-ton-${ton})` } as CSSProperties;
}

export function projeAdi(projeId: string | null | undefined, projeler: readonly Proje[]): string | null {
  if (!projeId) return null;
  return projeler.find((p) => p.id === projeId)?.ad ?? null;
}

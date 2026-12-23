/**
 * Sohbete özel yazı taslağı. Yalnız bu sekmenin belleğinde tutulur (sayfa yenilenince silinir);
 * sohbetler arasında geçerken yazılan metin yanlış sohbete taşınmaz.
 */
const taslaklar = new Map<number, string>();

export function taslakAl(sohbetId: number | null): string {
  return sohbetId === null ? '' : (taslaklar.get(sohbetId) ?? '');
}

export function taslakKaydet(sohbetId: number | null, metin: string): void {
  if (sohbetId === null) return;
  if (metin) taslaklar.set(sohbetId, metin);
  else taslaklar.delete(sohbetId);
}

/** Testler için: bütün taslakları siler. */
export function taslaklariTemizle(): void {
  taslaklar.clear();
}

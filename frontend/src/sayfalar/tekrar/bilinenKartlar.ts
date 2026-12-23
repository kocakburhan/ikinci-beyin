/**
 * Bugün "İyi" ya da "Kolay" denen kartlar. Ekrandan çıkıp yeniden girince de
 * hatırlanır; gün değişince kendiliğinden sıfırlanır.
 */
const ANAHTAR = 'tekrar-bugun-bilinen';

function bugun(): string {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function oku(): Set<string> {
  try {
    const veri = JSON.parse(window.localStorage.getItem(ANAHTAR) ?? 'null') as
      | { gun?: string; kartlar?: string[] }
      | null;
    return new Set(veri?.gun === bugun() && Array.isArray(veri.kartlar) ? veri.kartlar : []);
  } catch {
    return new Set();
  }
}

function yaz(kartlar: Set<string>): void {
  try {
    window.localStorage.setItem(ANAHTAR, JSON.stringify({ gun: bugun(), kartlar: [...kartlar] }));
  } catch {
    // Depolama yoksa yalnızca sunucunun sıralaması geçerlidir.
  }
}

export const bilinenKartlar = {
  oku,
  ekle(kart: string): void {
    yaz(oku().add(kart));
  },
  cikar(kart: string): void {
    const kartlar = oku();
    if (kartlar.delete(kart)) yaz(kartlar);
  },
};

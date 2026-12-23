function ayniGunMu(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** Sıfırlanma zamanını (unix saniye) tr-TR yenilenme metnine çevirir. */
export function yenilenmeMetni(sifirlanma: number | null | undefined, simdi: Date = new Date()): string | null {
  if (typeof sifirlanma !== 'number' || !Number.isFinite(sifirlanma)) return null;
  const hedef = new Date(sifirlanma * 1000);
  const saat = new Intl.DateTimeFormat('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(hedef);

  if (ayniGunMu(hedef, simdi)) {
    return `Yenilenme: bugün ${saat}`;
  }

  const tarih = new Intl.DateTimeFormat('tr-TR', {
    day: 'numeric',
    month: 'long',
    weekday: 'long',
  }).format(hedef);
  return `Yenilenme: ${tarih} ${saat}`;
}

export function yuzdeSinirla(deger: number): number {
  return Math.max(0, Math.min(100, Math.round(deger)));
}

/** Kalan kota yüzdesine göre yatay çubuk rengini döndürür. */
export function kotaCubukRengi(yuzde: number): string {
  const sinirli = yuzdeSinirla(yuzde);
  if (sinirli < 10) return 'bg-bordo';
  if (sinirli < 20) return 'bg-seftali-metin';
  return 'bg-fistik';
}

/**
 * Sohbet mesajlarının saat ve gün etiketleri (İstanbul saatiyle).
 * Zamanlar Unix saniyesidir (backend `mesaj.zaman`).
 */

const ISTANBUL = 'Europe/Istanbul';

const saatBicimi = new Intl.DateTimeFormat('tr-TR', {
  timeZone: ISTANBUL,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const gunParcalari = new Intl.DateTimeFormat('en-CA', {
  timeZone: ISTANBUL,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const haftaGunuBicimi = new Intl.DateTimeFormat('tr-TR', { timeZone: ISTANBUL, weekday: 'long' });
const uzunTarihBicimi = new Intl.DateTimeFormat('tr-TR', {
  timeZone: ISTANBUL,
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** '14:32' */
export function mesajSaati(zaman: number): string {
  return saatBicimi.format(new Date(zaman * 1000));
}

/** İstanbul'a göre gün anahtarı: '2026-12-19'. */
export function mesajGunu(zaman: number): string {
  return gunParcalari.format(new Date(zaman * 1000));
}

function gunSirasi(anahtar: string): number {
  const [yil, ay, gun] = anahtar.split('-').map(Number);
  return Math.round(Date.UTC(yil, ay - 1, gun) / 86_400_000);
}

/** 'Bugün', 'Dün', son 7 gün içindeyse haftanın günü, daha eskiyse '12 Aralık 2026'. */
export function mesajGunEtiketi(zaman: number, simdi: number = Date.now() / 1000): string {
  const fark = gunSirasi(mesajGunu(simdi)) - gunSirasi(mesajGunu(zaman));
  if (fark === 0) return 'Bugün';
  if (fark === 1) return 'Dün';
  const tarih = new Date(zaman * 1000);
  if (fark > 1 && fark < 7) {
    const gun = haftaGunuBicimi.format(tarih);
    return gun.charAt(0).toLocaleUpperCase('tr-TR') + gun.slice(1);
  }
  return uzunTarihBicimi.format(tarih);
}

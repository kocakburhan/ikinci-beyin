/**
 * Takvim için yerel (Europe/Istanbul) gün ve saat yardımcıları.
 * Günler 'YYYY-AA-GG', saatler 'SS:DD' metinleridir; hesaplar UTC gün sayısıyla yapılır.
 */

export const GUN_ADLARI = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'] as const;
export const KISA_GUN_ADLARI = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'] as const;
export const AY_ADLARI = [
  'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
  'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık',
] as const;

const GUN_DESENI = /^(\d{4})-(\d{2})-(\d{2})$/;
const SAAT_DESENI = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function gecerliGun(gun: string): boolean {
  const e = GUN_DESENI.exec(gun);
  if (!e) return false;
  const t = new Date(Date.UTC(+e[1], +e[2] - 1, +e[3]));
  return t.getUTCFullYear() === +e[1] && t.getUTCMonth() === +e[2] - 1 && t.getUTCDate() === +e[3];
}

export function gecerliSaat(saat: string): boolean {
  return SAAT_DESENI.test(saat);
}

function utc(gun: string): Date {
  const e = GUN_DESENI.exec(gun);
  if (!e) throw new Error(`Geçersiz gün: ${gun}`);
  return new Date(Date.UTC(+e[1], +e[2] - 1, +e[3]));
}

function metin(t: Date): string {
  return t.toISOString().slice(0, 10);
}

/** İstanbul'a göre bugünün günü. */
export function bugun(simdi: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(simdi);
}

/** İstanbul'a göre şu anki saat ('SS:DD'). */
export function simdikiSaat(simdi: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(simdi);
}

export function gunEkle(gun: string, adet: number): string {
  const t = utc(gun);
  t.setUTCDate(t.getUTCDate() + adet);
  return metin(t);
}

/** b - a gün sayısı. */
export function gunFarki(a: string, b: string): number {
  return Math.round((utc(b).getTime() - utc(a).getTime()) / 86_400_000);
}

/** Pazartesi 0 … Pazar 6. */
export function haftaninGunu(gun: string): number {
  return (utc(gun).getUTCDay() + 6) % 7;
}

export function haftaBasi(gun: string): string {
  return gunEkle(gun, -haftaninGunu(gun));
}

export function haftaGunleri(gun: string): string[] {
  const bas = haftaBasi(gun);
  return Array.from({ length: 7 }, (_, i) => gunEkle(bas, i));
}

export function ayBasi(gun: string): string {
  return `${gun.slice(0, 7)}-01`;
}

export function aySonu(gun: string): string {
  const t = utc(ayBasi(gun));
  t.setUTCMonth(t.getUTCMonth() + 1);
  t.setUTCDate(0);
  return metin(t);
}

export function ayEkle(gun: string, adet: number): string {
  const t = utc(ayBasi(gun));
  t.setUTCMonth(t.getUTCMonth() + adet);
  return metin(t);
}

/** Ay ızgarası: ayın ilk gününü içeren haftanın Pazartesisinden başlayan 42 gün. */
export function ayIzgarasi(gun: string): string[] {
  const bas = haftaBasi(ayBasi(gun));
  return Array.from({ length: 42 }, (_, i) => gunEkle(bas, i));
}

export function saatDakika(saat: string): number {
  const e = SAAT_DESENI.exec(saat);
  if (!e) throw new Error(`Geçersiz saat: ${saat}`);
  return +e[1] * 60 + +e[2];
}

/** Dakikayı 'SS:DD'ye çevirir (0..1439'a sarar). */
export function dakikaSaat(dakika: number): string {
  const d = ((Math.round(dakika) % 1440) + 1440) % 1440;
  return `${String(Math.floor(d / 60)).padStart(2, '0')}:${String(d % 60).padStart(2, '0')}`;
}

/** "14 Aralık" ya da yıl farklıysa "14 Aralık 2027". */
export function kisaTarih(gun: string, referans?: string): string {
  const t = utc(gun);
  const yil = t.getUTCFullYear();
  const ek = referans && referans.slice(0, 4) !== String(yil) ? ` ${yil}` : '';
  return `${t.getUTCDate()} ${AY_ADLARI[t.getUTCMonth()]}${ek}`;
}

/** "14 Aralık Pazartesi". */
export function uzunTarih(gun: string, referans?: string): string {
  return `${kisaTarih(gun, referans)} ${GUN_ADLARI[haftaninGunu(gun)]}`;
}

/** Bugüne göre: "Bugün", "Yarın", "Dün", hafta içindeyse gün adı, değilse kısa tarih. */
export function goreliGun(gun: string, bugunGun: string): string {
  const fark = gunFarki(bugunGun, gun);
  if (fark === 0) return 'Bugün';
  if (fark === 1) return 'Yarın';
  if (fark === -1) return 'Dün';
  if (fark > 1 && fark < 7) return GUN_ADLARI[haftaninGunu(gun)];
  return kisaTarih(gun, bugunGun);
}

/** "45 dk", "2 sa", "4 sa 30 dk". */
export function sureMetni(dakika: number): string {
  const d = Math.max(0, Math.round(dakika));
  const sa = Math.floor(d / 60);
  const dk = d % 60;
  if (sa === 0) return `${dk} dk`;
  return dk === 0 ? `${sa} sa` : `${sa} sa ${dk} dk`;
}

/** "Aralık 2026". */
export function ayBasligi(gun: string): string {
  const t = utc(gun);
  return `${AY_ADLARI[t.getUTCMonth()]} ${t.getUTCFullYear()}`;
}

/**
 * Dar çiplerde önemli kısım önce görünsün: "Osmanlı Tarihi II · Vize" → "Vize · Osmanlı Tarihi II".
 * Yalnızca sınav çipleri için; erişilebilir ad tam başlık olarak kalır.
 */
export function kendiligindenKisaEtiket(tur: string, baslik: string): string {
  if (tur !== 'sinav') return baslik;
  const ayrac = baslik.lastIndexOf(' · ');
  if (ayrac <= 0) return baslik;
  return `${baslik.slice(ayrac + 3)} · ${baslik.slice(0, ayrac)}`;
}

import type { SonDegerlendirme } from './tipler';

const ISTANBUL = 'Europe/Istanbul';
const GUN_BICIMI = new Intl.DateTimeFormat('en-CA', {
  timeZone: ISTANBUL,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const AY_GUN = new Intl.DateTimeFormat('tr-TR', { timeZone: 'UTC', day: 'numeric', month: 'long' });
const AY_GUN_YIL = new Intl.DateTimeFormat('tr-TR', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const SAAT = new Intl.DateTimeFormat('tr-TR', { timeZone: ISTANBUL, hour: '2-digit', minute: '2-digit' });

/** Verilen anın İstanbul yerel tarihi (YYYY-AA-GG). */
export function istanbulGunu(an: Date | number = Date.now()): string {
  return GUN_BICIMI.format(typeof an === 'number' ? new Date(an) : an);
}

function gunTarihi(gun: string): Date {
  return new Date(`${gun}T00:00:00Z`);
}

export function gunEkle(gun: string, fark: number): string {
  const t = gunTarihi(gun);
  t.setUTCDate(t.getUTCDate() + fark);
  return t.toISOString().slice(0, 10);
}

/** "bugün", "yarın" ya da "21 Aralık" (başka yılsa yıl ile). Yalnızca gerçek yerel tarihe göre. */
export function gunAdi(gun: string, bugun: string = istanbulGunu()): string {
  if (gun === bugun) return 'bugün';
  if (gun === gunEkle(bugun, 1)) return 'yarın';
  const t = gunTarihi(gun);
  return gun.slice(0, 4) === bugun.slice(0, 4) ? AY_GUN.format(t) : AY_GUN_YIL.format(t);
}

export function buyukHarfle(metin: string): string {
  return metin ? metin.charAt(0).toLocaleUpperCase('tr-TR') + metin.slice(1) : metin;
}

export function saatMetni(unixSn: number): string {
  return SAAT.format(new Date(unixSn * 1000));
}

/** Gelecek vade için sade metin: "bugün 18:30", "yarın", "21 Aralık". */
export function vadeMetni(unixSn: number, bugun: string = istanbulGunu()): string {
  const gun = istanbulGunu(unixSn * 1000);
  return gun === bugun ? `bugün ${saatMetni(unixSn)}` : gunAdi(gun, bugun);
}

const SAYILAR = ['', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz', 'on'];

function sayiYazisi(n: number): string {
  return SAYILAR[n] ?? String(n);
}

export const DERECE_ADLARI = ['Unuttum', 'Zor', 'İyi', 'Kolay'] as const;

/**
 * "Son kart" açıklaması. Yalnızca sunucunun verdiği gerçek geçmişe ve vadeye dayanır;
 * modelin iç hesabı hakkında iddia içermez.
 */
export function sonKartGerekcesi(son: SonDegerlendirme, bugun: string = istanbulGunu()): string[] {
  const satirlar: string[] = [];
  const gecmis = son.gecmis;
  const tarih = gunAdi(son.sonraki_gun, bugun);
  if (son.derece === 1) {
    satirlar.push('Bu değerlendirmede cevabı hatırlayamadın.');
    satirlar.push(`Kart ${tarih === 'yarın' || tarih === 'bugün' ? tarih : `${tarih} günü`} yeniden sorulacak. İstersen şimdi kısa bir alıştırma yapabilirsin; alıştırma bu tarihi değiştirmez.`);
    return satirlar;
  }
  let ardisik = 0;
  for (let i = gecmis.length - 1; i >= 0; i -= 1) {
    if (gecmis[i].derece >= 2) ardisik += 1;
    else break;
  }
  if (gecmis.length <= 1) satirlar.push('Bu kartı ilk kez değerlendirdin.');
  else if (ardisik >= 2) satirlar.push(`Bu kartı son ${sayiYazisi(ardisik)} değerlendirmende hatırladın.`);
  else satirlar.push('Bu kez hatırladın; bir önceki değerlendirmede hatırlayamamıştın.');
  if (son.derece === 2) satirlar.push('“Zor” seçimi, sonraki tekrarı “İyi”ye göre öne çeker.');
  if (son.derece === 4) satirlar.push('“Kolay” seçimi, sonraki tekrarı “İyi”ye göre ileri atar.');
  satirlar.push(`Bir sonraki tekrar ${tarih}.`);
  return satirlar;
}

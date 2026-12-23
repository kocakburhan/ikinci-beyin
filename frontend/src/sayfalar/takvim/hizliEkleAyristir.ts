import type { Proje, TekrarTuru } from '../../api';
import type { HizliEkleSonucu } from './tipler';
import {
  gecerliGun,
  GUN_ADLARI,
  gunEkle,
  haftaBasi,
  haftaninGunu,
  kisaTarih,
  sureMetni,
} from './tarih';

interface Aralik {
  bas: number;
  son: number;
}

interface ParcaKaydi {
  bas: number;
  tur: 'gun' | 'saat' | 'sure' | 'tekrar' | 'proje';
  metin: string;
}

const TEK_KARAKTER_HARITA: Record<string, string> = {
  I: 'ı',
  İ: 'i',
  Ç: 'ç',
  Ğ: 'ğ',
  Ö: 'ö',
  Ş: 'ş',
  Ü: 'ü',
  Â: 'a',
  â: 'a',
  Î: 'i',
  î: 'i',
  Û: 'u',
  û: 'u',
};

/** 1-to-1 uzunluğu koruyan Türkçe küçük harf + şapka sadeleştirme. */
function turkceKucuk(metin: string): string {
  let sonuc = '';
  for (let i = 0; i < metin.length; i++) {
    const ch = metin[i];
    if (ch in TEK_KARAKTER_HARITA) {
      sonuc += TEK_KARAKTER_HARITA[ch];
    } else if (ch >= 'A' && ch <= 'Z') {
      sonuc += ch.toLowerCase();
    } else {
      sonuc += ch;
    }
  }
  return sonuc;
}

/** Proje kimliği / adı eşleştirmesi için sadeleştirme. */
function projeSadelestir(metin: string): string {
  return turkceKucuk(metin.normalize('NFC'))
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const GUN_HARITASI: Record<string, number> = {
  pazartesi: 0,
  pzt: 0,
  salı: 1,
  sali: 1,
  sal: 1,
  çarşamba: 2,
  carsamba: 2,
  çar: 2,
  car: 2,
  perşembe: 3,
  persembe: 3,
  per: 3,
  cuma: 4,
  cum: 4,
  cumartesi: 5,
  cmt: 5,
  pazar: 6,
  paz: 6,
};

const GUN_DESEN_PARCA =
  'pazartesi|çarşamba|carsamba|perşembe|persembe|cumartesi|pazar|cuma|salı|sali|pzt|sal|çar|car|per|cum|cmt|paz';

const AY_HARITASI: Record<string, number> = {
  ocak: 1,
  oca: 1,
  şubat: 2,
  subat: 2,
  şub: 2,
  sub: 2,
  mart: 3,
  mar: 3,
  nisan: 4,
  nis: 4,
  mayıs: 5,
  mayis: 5,
  may: 5,
  haziran: 6,
  haz: 6,
  temmuz: 7,
  tem: 7,
  ağustos: 8,
  agustos: 8,
  ağu: 8,
  agu: 8,
  eylül: 9,
  eylul: 9,
  eyl: 9,
  ekim: 10,
  eki: 10,
  kasım: 11,
  kasim: 11,
  kas: 11,
  aralık: 12,
  aralik: 12,
  ara: 12,
};

const AY_DESEN_PARCA =
  'haziran|temmuz|ağustos|agustos|aralık|aralik|şubat|subat|nisan|mayıs|mayis|eylül|eylul|kasım|kasim|ocak|mart|ekim|oca|şub|sub|mar|nis|may|haz|tem|ağu|agu|eyl|eki|kas|ara';

function kelimeKarakteriMi(ch: string | undefined): boolean {
  if (!ch) return false;
  return /[\p{L}\p{N}]/u.test(ch);
}

function sinirUygunMu(metin: string, bas: number, son: number): boolean {
  return !kelimeKarakteriMi(metin[bas - 1]) && !kelimeKarakteriMi(metin[son]);
}

function cakisiyorMu(araliklar: Aralik[], bas: number, son: number): boolean {
  return araliklar.some((a) => bas < a.son && son > a.bas);
}

function ikiHane(n: number): string {
  return String(n).padStart(2, '0');
}

function saatBicimle(saat: number, dakika: number): string | null {
  if (saat < 0 || saat > 23 || dakika < 0 || dakika > 59) return null;
  return `${ikiHane(saat)}:${ikiHane(dakika)}`;
}

function tarihOlustur(yil: number, ay: number, gunNo: number): string | null {
  const aday = `${String(yil).padStart(4, '0')}-${ikiHane(ay)}-${ikiHane(gunNo)}`;
  return gecerliGun(aday) ? aday : null;
}

function yilsizTarihCoz(ay: number, gunNo: number, bugun: string): string | null {
  const buYil = Number(bugun.slice(0, 4));
  const buYilTarih = tarihOlustur(buYil, ay, gunNo);
  if (buYilTarih) {
    if (buYilTarih < bugun) {
      return tarihOlustur(buYil + 1, ay, gunNo) ?? buYilTarih;
    }
    return buYilTarih;
  }
  // 29 Şubat gibi bu yıl olmayan ama sonraki yılda olabilecek gün
  for (let ek = 1; ek <= 4; ek++) {
    const sonraki = tarihOlustur(buYil + ek, ay, gunNo);
    if (sonraki) return sonraki;
  }
  return null;
}

function gunEtiketi(gun: string, bugun: string): string {
  return `${GUN_ADLARI[haftaninGunu(gun)]} ${kisaTarih(gun, bugun)}`;
}

function sonrakiHaftaGunu(gunIdx: number, bugun: string): string {
  const bugunIdx = haftaninGunu(bugun);
  const fark = (gunIdx - bugunIdx + 7) % 7;
  return gunEkle(bugun, fark);
}

function projeEsle(etiket: string, projeler: Proje[]): Proje | null {
  const aranan = projeSadelestir(etiket);
  if (!aranan) return null;

  const sirali = [
    ...projeler.filter((p) => !p.arsivli),
    ...projeler.filter((p) => p.arsivli),
  ];

  // 1. Tam eşleşme (id veya ad)
  for (const p of sirali) {
    if (projeSadelestir(p.id) === aranan || projeSadelestir(p.ad) === aranan) {
      return p;
    }
  }
  // 2. Tire sınırında ön ek eşleşmesi (ör. #osmanli -> osmanli-tarihi-2)
  for (const p of sirali) {
    const sId = projeSadelestir(p.id);
    const sAd = projeSadelestir(p.ad);
    if (sId.startsWith(`${aranan}-`) || sAd.startsWith(`${aranan}-`)) {
      return p;
    }
  }
  // 3. Başlangıç eşleşmesi (en az 3 karakter)
  if (aranan.length >= 3) {
    for (const p of sirali) {
      const sId = projeSadelestir(p.id);
      const sAd = projeSadelestir(p.ad);
      if (sId.startsWith(aranan) || sAd.startsWith(aranan)) {
        return p;
      }
    }
  }
  return null;
}

/**
 * Türkçe tek satırı ayrıştırır: "perşembe 14:00 hocayla görüşme 1 saat #osmanli".
 * bugun: referans gün (YYYY-AA-GG). Anlaşılmayan kısım başlıkta kalır.
 */
export function hizliEkleAyristir(metin: string, bugun: string, projeler: Proje[]): HizliEkleSonucu {
  const temiz = metin.normalize('NFC');
  const kucuk = turkceKucuk(temiz);

  const kullanilan: Aralik[] = [];
  const parcalar: ParcaKaydi[] = [];

  let hedefOnEki = false;
  let gun: string | null = null;
  let saat: string | null = null;
  let bitisSaati: string | null = null;
  let sure: number | null = null;
  let tekrar: TekrarTuru | null = null;
  let proje: string | null = null;

  const isaretle = (bas: number, son: number) => {
    kullanilan.push({ bas, son });
  };

  // 1. "hedef:" ön eki
  const hedefEs = /^\s*hedef\s*:/u.exec(kucuk);
  if (hedefEs) {
    hedefOnEki = true;
    isaretle(0, hedefEs[0].length);
  }

  // 2. Proje "#etiket"
  const etiketRe = /#([\p{L}\p{N}_-]+)/gu;
  let es: RegExpExecArray | null;
  while ((es = etiketRe.exec(temiz)) !== null) {
    const bas = es.index;
    const son = bas + es[0].length;
    if (cakisiyorMu(kullanilan, bas, son)) continue;
    if (bas > 0 && kelimeKarakteriMi(temiz[bas - 1])) continue;
    const bulunan = projeEsle(es[1], projeler);
    if (bulunan) {
      proje = bulunan.id;
      isaretle(bas, son);
      parcalar.push({ bas, tur: 'proje', metin: `#${turkceKucuk(es[1])}` });
      break;
    }
  }

  // 3. Tekrar kalıpları
  const tekrarKaliplari: Array<{
    re: RegExp;
    coz: (m: RegExpExecArray) => { tekrar: TekrarTuru; metin: string; gun?: string } | null;
  }> = [
    {
      re: new RegExp(`her\\s+(${GUN_DESEN_PARCA})`, 'gu'),
      coz: (m) => {
        const idx = GUN_HARITASI[m[1]];
        if (idx === undefined) return null;
        const gunAdi = GUN_ADLARI[idx].toLocaleLowerCase('tr-TR');
        return {
          tekrar: 'haftalik',
          metin: `Her ${gunAdi}`,
          gun: sonrakiHaftaGunu(idx, bugun),
        };
      },
    },
    {
      re: /(?:iki|2)\s+haftada\s+bir/gu,
      coz: () => ({ tekrar: 'iki-haftalik', metin: 'İki haftada bir' }),
    },
    {
      re: /her\s+gün/gu,
      coz: () => ({ tekrar: 'gunluk', metin: 'Her gün' }),
    },
    {
      re: /her\s+hafta/gu,
      coz: () => ({ tekrar: 'haftalik', metin: 'Her hafta' }),
    },
    {
      re: /her\s+ay/gu,
      coz: () => ({ tekrar: 'aylik', metin: 'Her ay' }),
    },
  ];

  for (const kalip of tekrarKaliplari) {
    if (tekrar) break;
    while ((es = kalip.re.exec(kucuk)) !== null) {
      const bas = es.index;
      const son = bas + es[0].length;
      if (cakisiyorMu(kullanilan, bas, son) || !sinirUygunMu(kucuk, bas, son)) continue;
      const cozum = kalip.coz(es);
      if (cozum) {
        tekrar = cozum.tekrar;
        if (cozum.gun) gun = cozum.gun;
        isaretle(bas, son);
        parcalar.push({ bas, tur: 'tekrar', metin: cozum.metin });
        break;
      }
    }
  }

  // 4. Saat aralığı ("10:00-12:00", "10.00 - 12.30", "10:00–12:00")
  const aralikRe = /(?:saat\s+)?(\d{1,2})[:.](\d{2})\s*[-–]\s*(\d{1,2})[:.](\d{2})/gu;
  while ((es = aralikRe.exec(kucuk)) !== null) {
    const bas = es.index;
    const son = bas + es[0].length;
    if (cakisiyorMu(kullanilan, bas, son) || !sinirUygunMu(kucuk, bas, son)) continue;
    const bSaat = saatBicimle(Number(es[1]), Number(es[2]));
    const sSaat = saatBicimle(Number(es[3]), Number(es[4]));
    if (bSaat && sSaat) {
      saat = bSaat;
      bitisSaati = sSaat;
      isaretle(bas, son);
      parcalar.push({ bas, tur: 'saat', metin: `${bSaat}–${sSaat}` });
      break;
    }
  }

  // 5. Süre ("1 sa 30 dk", "1,5 saat", "2 saat", "90 dk", "45 dakika")
  const sureKaliplari: Array<{
    re: RegExp;
    coz: (m: RegExpExecArray) => number | null;
  }> = [
    {
      re: /(\d{1,2})\s*(?:saat|sa)\s*(\d{1,3})\s*(?:dakika|dak|dk)/gu,
      coz: (m) => Number(m[1]) * 60 + Number(m[2]),
    },
    {
      re: /(\d{1,2}[.,]\d+)\s*(?:saat|sa)/gu,
      coz: (m) => Math.round(Number(m[1].replace(',', '.')) * 60),
    },
    {
      re: /(\d{1,2})\s*(?:saat|sa)/gu,
      coz: (m) => Number(m[1]) * 60,
    },
    {
      re: /(\d{1,4})\s*(?:dakika|dak|dk)/gu,
      coz: (m) => Number(m[1]),
    },
  ];

  for (const kalip of sureKaliplari) {
    if (sure !== null) break;
    while ((es = kalip.re.exec(kucuk)) !== null) {
      const bas = es.index;
      const son = bas + es[0].length;
      if (cakisiyorMu(kullanilan, bas, son) || !sinirUygunMu(kucuk, bas, son)) continue;
      const dk = kalip.coz(es);
      if (dk !== null && dk > 0 && dk <= 1440) {
        sure = dk;
        isaretle(bas, son);
        parcalar.push({ bas, tur: 'sure', metin: sureMetni(dk) });
        break;
      }
    }
  }

  // 6. Tek saat ("saat 14", "saat 14:30", "14:00", "14.30", "14'te", "14’de", "14:30'da")
  if (!saat) {
    // 6a. "saat HH[:.MM]['te/'da]"
    const saatOnEkRe = /saat\s+(\d{1,2})(?:[:.](\d{2}))?(?:['’](?:da|de|ta|te))?/gu;
    while ((es = saatOnEkRe.exec(kucuk)) !== null) {
      const bas = es.index;
      const son = bas + es[0].length;
      if (cakisiyorMu(kullanilan, bas, son) || !sinirUygunMu(kucuk, bas, son)) continue;
      const bSaat = saatBicimle(Number(es[1]), es[2] ? Number(es[2]) : 0);
      if (bSaat) {
        saat = bSaat;
        isaretle(bas, son);
        parcalar.push({ bas, tur: 'saat', metin: bSaat });
        break;
      }
    }
  }

  if (!saat) {
    // 6b. "HH:MM['da/'te]" (iki nokta her zaman saattir)
    const ikiNoktaSaatRe = /(\d{1,2}):(\d{2})(?:['’](?:da|de|ta|te))?/gu;
    while ((es = ikiNoktaSaatRe.exec(kucuk)) !== null) {
      const bas = es.index;
      const son = bas + es[0].length;
      if (cakisiyorMu(kullanilan, bas, son) || !sinirUygunMu(kucuk, bas, son)) continue;
      const bSaat = saatBicimle(Number(es[1]), Number(es[2]));
      if (bSaat) {
        saat = bSaat;
        isaretle(bas, son);
        parcalar.push({ bas, tur: 'saat', metin: bSaat });
        break;
      }
    }
  }

  if (!saat) {
    // 6c. "HH.MM['da/'te]" — tarih (GG.AA veya GG.AA.YYYY) ile çakışmayacak şekilde
    const noktaSaatRe = /(\d{1,2})\.(\d{2})(?:(['’](?:da|de|ta|te)))?/gu;
    while ((es = noktaSaatRe.exec(kucuk)) !== null) {
      const bas = es.index;
      const son = bas + es[0].length;
      if (cakisiyorMu(kullanilan, bas, son) || !sinirUygunMu(kucuk, bas, son)) continue;
      // Devamında .YYYY varsa bu tarihtir (ör. 12.01.2027)
      if (kucuk[son] === '.' && /\d/.test(kucuk[son + 1] ?? '')) continue;
      const h = Number(es[1]);
      const m = Number(es[2]);
      const ekVar = Boolean(es[3]);
      // Ay olamayacak (m === 0 veya m > 12) ya da saat eki varsa saat kabul et
      const saatMi = m === 0 || m > 12 || ekVar;
      if (!saatMi) continue;
      const bSaat = saatBicimle(h, m);
      if (bSaat) {
        saat = bSaat;
        isaretle(bas, son);
        parcalar.push({ bas, tur: 'saat', metin: bSaat });
        break;
      }
    }
  }

  if (!saat) {
    // 6d. "14'te", "14’de", "9'da"
    const ekliSaatRe = /(\d{1,2})['’](?:da|de|ta|te)/gu;
    while ((es = ekliSaatRe.exec(kucuk)) !== null) {
      const bas = es.index;
      const son = bas + es[0].length;
      if (cakisiyorMu(kullanilan, bas, son) || !sinirUygunMu(kucuk, bas, son)) continue;
      const bSaat = saatBicimle(Number(es[1]), 0);
      if (bSaat) {
        saat = bSaat;
        isaretle(bas, son);
        parcalar.push({ bas, tur: 'saat', metin: bSaat });
        break;
      }
    }
  }

  // 7. Tarih / Gün kalıpları
  const gunBelirle = (bulunanGun: string, bas: number, son: number) => {
    gun = bulunanGun;
    isaretle(bas, son);
    parcalar.push({ bas, tur: 'gun', metin: gunEtiketi(bulunanGun, bugun) });
  };

  if (!gun) {
    // 7a. "12 ocak 2027" veya "12 ocak"
    const ayAdliRe = new RegExp(`(\\d{1,2})\\s+(${AY_DESEN_PARCA})(?:\\s+(\\d{4}))?`, 'gu');
    while ((es = ayAdliRe.exec(kucuk)) !== null) {
      const bas = es.index;
      const son = bas + es[0].length;
      if (cakisiyorMu(kullanilan, bas, son) || !sinirUygunMu(kucuk, bas, son)) continue;
      const gunNo = Number(es[1]);
      const ayNo = AY_HARITASI[es[2]];
      const yil = es[3] ? Number(es[3]) : null;
      const aday = yil ? tarihOlustur(yil, ayNo, gunNo) : yilsizTarihCoz(ayNo, gunNo, bugun);
      if (aday) {
        gunBelirle(aday, bas, son);
        break;
      }
    }
  }

  if (!gun) {
    // 7b. "12.01.2027", "12/01/2027", "12.01", "12/01"
    const sayisalTarihRe = /(\d{1,2})([./])(\d{1,2})(?:\2(\d{4}))?/gu;
    while ((es = sayisalTarihRe.exec(kucuk)) !== null) {
      const bas = es.index;
      const son = bas + es[0].length;
      if (cakisiyorMu(kullanilan, bas, son) || !sinirUygunMu(kucuk, bas, son)) continue;
      const gunNo = Number(es[1]);
      const ayNo = Number(es[3]);
      if (ayNo < 1 || ayNo > 12 || gunNo < 1 || gunNo > 31) continue;
      const yil = es[4] ? Number(es[4]) : null;
      const aday = yil ? tarihOlustur(yil, ayNo, gunNo) : yilsizTarihCoz(ayNo, gunNo, bugun);
      if (aday) {
        gunBelirle(aday, bas, son);
        break;
      }
    }
  }

  if (!gun) {
    // 7c. "haftaya <gün>"
    const haftayaRe = new RegExp(`haftaya\\s+(${GUN_DESEN_PARCA})`, 'gu');
    while ((es = haftayaRe.exec(kucuk)) !== null) {
      const bas = es.index;
      const son = bas + es[0].length;
      if (cakisiyorMu(kullanilan, bas, son) || !sinirUygunMu(kucuk, bas, son)) continue;
      const gunIdx = GUN_HARITASI[es[1]];
      if (gunIdx !== undefined) {
        const gelecekHaftaBasi = gunEkle(haftaBasi(bugun), 7);
        gunBelirle(gunEkle(gelecekHaftaBasi, gunIdx), bas, son);
        break;
      }
    }
  }

  if (!gun) {
    // 7d. "yarından sonra", "öbür gün", "yarın", "bugün"
    const goreliKaliplar: Array<{ re: RegExp; fark: number }> = [
      { re: /yarından\s+sonra/gu, fark: 2 },
      { re: /öbür\s+gün/gu, fark: 2 },
      { re: /yarın/gu, fark: 1 },
      { re: /bugün/gu, fark: 0 },
    ];
    for (const k of goreliKaliplar) {
      if (gun) break;
      while ((es = k.re.exec(kucuk)) !== null) {
        const bas = es.index;
        const son = bas + es[0].length;
        if (cakisiyorMu(kullanilan, bas, son) || !sinirUygunMu(kucuk, bas, son)) continue;
        gunBelirle(gunEkle(bugun, k.fark), bas, son);
        break;
      }
    }
  }

  if (!gun) {
    // 7e. Tek başına gün adı ("perşembe", "pzt", ...) — bugün o günse BUGÜN
    const gunRe = new RegExp(`(${GUN_DESEN_PARCA})`, 'gu');
    while ((es = gunRe.exec(kucuk)) !== null) {
      const bas = es.index;
      const son = bas + es[0].length;
      if (cakisiyorMu(kullanilan, bas, son) || !sinirUygunMu(kucuk, bas, son)) continue;
      const gunIdx = GUN_HARITASI[es[1]];
      if (gunIdx !== undefined) {
        gunBelirle(sonrakiHaftaGunu(gunIdx, bugun), bas, son);
        break;
      }
    }
  }

  // Başlıktan kullanılan parçaları çıkar
  const siraliKullanilan = [...kullanilan].sort((a, b) => a.bas - b.bas);
  let baslik = '';
  let imlec = 0;
  for (const a of siraliKullanilan) {
    if (a.bas > imlec) {
      baslik += temiz.slice(imlec, a.bas);
    }
    if (a.son > imlec) {
      imlec = a.son;
    }
  }
  if (imlec < temiz.length) {
    baslik += temiz.slice(imlec);
  }
  baslik = baslik.replace(/\s+/g, ' ').trim();

  // Parçaları metindeki sırasına göre diz
  parcalar.sort((a, b) => a.bas - b.bas);

  // Tür belirleme
  const tur = hedefOnEki
    ? 'hedef'
    : bitisSaati !== null || tekrar !== null
      ? 'etkinlik'
      : 'gorev';

  return {
    tur,
    baslik,
    gun,
    saat,
    bitisSaati,
    sure,
    tekrar,
    proje,
    parcalar: parcalar.map(({ tur: pTur, metin: pMetin }) => ({ tur: pTur, metin: pMetin })),
  };
}

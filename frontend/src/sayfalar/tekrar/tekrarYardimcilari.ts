import type { KartKonusu, KartSebebi, YaklasanSinav } from './tipler';

/** Saniyeyi "10 dk", "1 gün", "2 ay" gibi sade etikete çevirir. */
export function aralikEtiketi(saniye: number | undefined): string {
  if (saniye === undefined || !Number.isFinite(saniye)) return '';
  if (saniye < 3600) return `${Math.max(1, Math.round(saniye / 60))} dk`;
  if (saniye < 86400) return `${Math.round(saniye / 3600)} sa`;
  const gun = saniye / 86400;
  if (gun < 30) return `${Math.round(gun)} gün`;
  if (gun < 365) return `${Math.round(gun / 30)} ay`;
  const yil = Math.round((gun / 365) * 10) / 10;
  return `${String(yil).replace('.', ',')} yıl`;
}

const SEBEP_ETIKETLERI: Record<KartSebebi, string | null> = {
  sinav: 'Sınavında çıkabilir',
  zayif: 'Zayıf konun',
  unutulmak_uzere: 'Unutmak üzeresin',
  yeni: 'Yeni',
  tekrar: null,
};

export function sebepEtiketi(sebep: KartSebebi | undefined): string | null {
  return sebep ? SEBEP_ETIKETLERI[sebep] : null;
}

const SINAV_YONELME: Record<string, string> = {
  vize: 'Vizeye',
  final: 'Finale',
  quiz: "Quiz'e",
  butunleme: 'Bütünlemeye',
  'bütünleme': 'Bütünlemeye',
  mazeret: 'Mazerete',
  sinav: 'Sınava',
  'ara-sinav': 'Ara sınava',
  'ara sinav': 'Ara sınava',
  ara_sinav: 'Ara sınava',
  'kisa-sinav': 'Kısa sınava',
  'kısa-sinav': 'Kısa sınava',
  'kisa sinav': 'Kısa sınava',
  'kısa sınav': 'Kısa sınava',
};

function yonelmeEki(kelime: string): string {
  const kucuk = kelime.toLocaleLowerCase('tr-TR');
  const sonHarf = [...kucuk].reverse().find((h) => 'aeıioöuüâîû'.includes(h)) ?? 'e';
  const ince = 'eiöü'.includes(sonHarf);
  const unlu = 'aeıioöuüâîû'.includes(kucuk.slice(-1));
  const ek = ince ? 'e' : 'a';
  return unlu ? `y${ek}` : ek;
}

/** Yaklaşan sınavı "Vizeye 5 gün" biçiminde yazar. */
export function yaklasanSinavMetni(sinav: Pick<YaklasanSinav, 'tur' | 'kalan_gun'>): string {
  const ham = sinav.tur?.trim() ?? '';
  const anahtar = ham.toLocaleLowerCase('tr-TR');
  let yonelme = SINAV_YONELME[anahtar];
  if (!yonelme) {
    const parcalar = ham.split(/\s+/).filter(Boolean);
    const son = parcalar[parcalar.length - 1] ?? ham;
    const govde = parcalar.slice(0, -1).join(' ');
    const sonYaz = son ? son.charAt(0).toLocaleUpperCase('tr-TR') + son.slice(1) : 'Sınava';
    yonelme = `${govde ? `${govde} ` : ''}${sonYaz}${son ? yonelmeEki(son) : ''}`;
  }
  if (!Number.isFinite(sinav.kalan_gun)) return yonelme;
  return sinav.kalan_gun === 0 ? `${yonelme} bugün` : `${yonelme} ${sinav.kalan_gun} gün`;
}

/** `wiki/<klasor>/<dosya>.md` yolundan ansiklopedi adresi üretir. */
export function konuAdresi(konu: KartKonusu): string | null {
  if (!konu.yol) return null;
  const esles = /^wiki\/([^/]+)\/([^/]+)\.md$/.exec(konu.yol);
  if (!esles) return null;
  return `/ansiklopedi/${encodeURIComponent(esles[1])}/${encodeURIComponent(esles[2])}`;
}

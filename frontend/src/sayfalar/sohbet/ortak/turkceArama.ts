/**
 * Türkçe arama için metni katlar: Türkçe kurallarıyla küçük harfe çevirir ve işaretleri atar.
 * "Tımar" → "timar", "İSLAHAT" → "islahat", "Şeyhülislâm" → "seyhulislam".
 * Katlama karakter sayısını korur; bu yüzden katlanmış metindeki konum özgün metinde de geçerlidir.
 */
export function turkceKatla(metin: string): string {
  let sonuc = '';
  for (const harf of metin.toLocaleLowerCase('tr-TR')) {
    const katli = KATLAMA[harf] ?? harf.normalize('NFD').replace(/[̀-ͯ]/g, '');
    // Tek karakterli sonucu koru (konum eşlemesi bozulmasın).
    sonuc += katli.length === 1 ? katli : harf;
  }
  return sonuc;
}

const KATLAMA: Record<string, string> = {
  ı: 'i',
  i: 'i',
  ş: 's',
  ğ: 'g',
  ü: 'u',
  ö: 'o',
  ç: 'c',
  â: 'a',
  î: 'i',
  û: 'u',
};

/** Sorgu boş değilse metinde (katlanmış olarak) geçip geçmediğini söyler. */
export function turkceIceriyor(metin: string, sorgu: string): boolean {
  const s = turkceKatla(sorgu.trim());
  if (!s) return true;
  return turkceKatla(metin).includes(s);
}

/** Metinde sorgunun bütün geçişlerinin [başlangıç, bitiş) konumları (özgün metne göre). */
export function turkceEslesmeler(metin: string, sorgu: string): Array<[number, number]> {
  const s = turkceKatla(sorgu.trim());
  if (!s) return [];
  const katli = turkceKatla(metin);
  const sonuc: Array<[number, number]> = [];
  let i = katli.indexOf(s);
  while (i !== -1) {
    sonuc.push([i, i + s.length]);
    i = katli.indexOf(s, i + s.length);
  }
  return sonuc;
}

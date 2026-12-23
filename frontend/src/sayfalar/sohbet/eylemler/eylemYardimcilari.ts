/**
 * Mesaj eylemleri (Alıntıla, Dönüştür) için saf metin yardımcıları.
 */

const EN_FAZLA_ALINTI_UZUNLUGU = 1500;

/**
 * Verilen metni Markdown alıntı bloğuna (`> ...`) dönüştürür.
 * Çok uzunsa 1500 karakterde kesip sonuna `…` ekler.
 * Yazma alanına eklendiğinde altına doğrudan yazılabilmesi için
 * sonunda boş bir satır bırakır.
 */
export function alintiMetniOlustur(metin: string): string {
  const duzgun = metin.replace(/\r\n?/g, '\n');
  if (!duzgun.trim()) {
    return '';
  }

  const kesilmis =
    duzgun.length > EN_FAZLA_ALINTI_UZUNLUGU
      ? `${duzgun.slice(0, EN_FAZLA_ALINTI_UZUNLUGU)}…`
      : duzgun;

  const alintili = kesilmis
    .split('\n')
    .map((satir) => `> ${satir}`)
    .join('\n');

  return `${alintili}\n\n`;
}

export type DonusturTuru = 'not' | 'kart';

/**
 * Seçilen ders ve dönüşüm türüne göre kullanıcının yazma alanına
 * eklenecek, düzenlenebilir Türkçe istek metni üretir.
 *
 * Kurallar `vault-sablonu/.agents/SEMA.md` ve `vault-sablonu/AGENTS.md`
 * ile uyumludur; kullanıcıya teknik terim gösterilmez.
 */
export function donusturIstegiOlustur(
  tur: DonusturTuru,
  proje: { id: string; ad: string },
  yanit: string,
): string {
  const dersAdi = proje.ad.trim() || proje.id;

  const yonerge =
    tur === 'not'
      ? `"${dersAdi}" dersine bu yanıttan bir çalışma notu ekle. Uygun bir başlıkla dersin notlar bölümünde yeni bir taslak not oluştur, yanıttaki kaynak atıflarını koru ve ilgili kaynakları nota bağla.`
      : `"${dersAdi}" dersine bu yanıttan tekrar kartları ekle (soru–cevap). Her kartta soru, kısa cevap, ilgili konu ve kaynak atfı yer alsın; dersin kartlarına yeni kartlar olarak ekle, var olan kartları ve tekrar geçmişini değiştirme.`;

  const alinti = alintiMetniOlustur(yanit);
  if (!alinti) {
    return yonerge;
  }

  return `${yonerge}\n\n${alinti}`;
}

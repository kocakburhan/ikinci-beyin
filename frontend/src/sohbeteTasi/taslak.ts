/**
 * "Sohbette sor" taslağı (sözleşme §9).
 * Seçilen metin sohbet kutusuna gönderilmeden taslak olarak düşer:
 * `> alıntı` satırları + kaynak satırı + boş satır; imleç sonda kalır.
 * Taslak `sessionStorage` içinde `sohbet-taslagi:<id>` anahtarıyla tutulur
 * ve sohbet kutusu açılışta bir kez alıp siler.
 */

export function sohbetTaslagiAnahtari(sohbetId: number): string {
  return `sohbet-taslagi:${sohbetId}`;
}

export interface SohbetTaslagiIstegi {
  metin: string;
  etiket: string;
}

export function sohbetTaslagiOlustur(istek: SohbetTaslagiIstegi): string {
  const temizMetin = istek.metin.replace(/\r\n?/g, '\n').trim();
  const satirlar = temizMetin
    ? temizMetin.split('\n').map((satir) => (satir ? `> ${satir}` : '>'))
    : [];
  const etiket = istek.etiket.trim();
  if (etiket) satirlar.push(etiket);
  // Son satır boş kalır; imleç bu boş satırda, metnin sonunda olur.
  return `${satirlar.join('\n')}\n`;
}

export function taslagiKaydet(sohbetId: number, metin: string): void {
  try {
    window.sessionStorage.setItem(sohbetTaslagiAnahtari(sohbetId), metin);
  } catch {
    // Depolama erişimi yoksa taslak sessizce düşer.
  }
}

/** Taslağı bir kez alır ve siler; yoksa boş metin döner. */
export function taslagiBirKezAl(sohbetId: number | null): string {
  if (sohbetId === null) return '';
  const anahtar = sohbetTaslagiAnahtari(sohbetId);
  try {
    const deger = window.sessionStorage.getItem(anahtar);
    if (deger !== null) window.sessionStorage.removeItem(anahtar);
    return deger ?? '';
  } catch {
    return '';
  }
}

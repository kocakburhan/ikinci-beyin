import { istek } from '../../api/istemci';
import type { KendiniTestCevabi } from '../../okuyucu/tipler';

function yeniIstekId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Ansiklopedi maddesinde kendini test cevabını kaydeder.
 * Hata sessizdir: okuma deneyimi cevap kaydından etkilenmez.
 */
export async function kendiniTestGonder(
  konuId: string,
  cevap: KendiniTestCevabi,
): Promise<void> {
  const konu_id = konuId.trim();
  if (!konu_id) return;
  try {
    await istek<void>('/api/kendini-test', {
      yontem: 'POST',
      govde: {
        istek_id: yeniIstekId(),
        konu_id,
        soru: cevap.soru,
        dogru: cevap.dogru,
      },
    });
  } catch {
    // Sessiz: bağlantı ya da sunucu hatası okumayı bölmez.
  }
}

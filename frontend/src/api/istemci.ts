export class ApiHatasi extends Error {
  readonly durum: number;
  readonly kod: string;
  readonly mesaj: string;
  readonly beklemeSaniyesi?: number;

  constructor(durum: number, kod: string, mesaj: string, beklemeSaniyesi?: number) {
    super(mesaj);
    this.name = 'ApiHatasi';
    this.durum = durum;
    this.kod = kod;
    this.mesaj = mesaj;
    this.beklemeSaniyesi = beklemeSaniyesi;
  }
}

type YetkisizDinleyicisi = () => void;

let yetkisizDinleyicisi: YetkisizDinleyicisi | null = null;

/**
 * 401 yanıtı alındığında çağrılacak dinleyiciyi kaydeder.
 */
export function yetkisizDinleyicisiAyarla(dinleyici: YetkisizDinleyicisi | null): void {
  yetkisizDinleyicisi = dinleyici;
}

const DURUM_DEGISTIRMEYEN_YONTEMLER = new Set(['GET', 'HEAD', 'OPTIONS']);

export interface IstekSecenekleri {
  yontem?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  govde?: unknown;
  yetkisizBildir?: boolean;
  signal?: AbortSignal;
}

function beklemeSuresiniOku(yanit: Response): number | undefined {
  const ham = yanit.headers.get('Retry-After');
  if (!ham) return undefined;
  const sayi = Number.parseInt(ham, 10);
  return Number.isFinite(sayi) && sayi > 0 ? sayi : undefined;
}

/**
 * Backend API'sine tip güvenli, çerez ve CSRF başlıklı istek gönderir.
 */
export async function istek<T>(yol: string, secenekler: IstekSecenekleri = {}): Promise<T> {
  const yontem = secenekler.yontem ?? 'GET';
  const basliklar: Record<string, string> = {};

  if (!DURUM_DEGISTIRMEYEN_YONTEMLER.has(yontem)) {
    basliklar['X-Beyin'] = '1';
  }
  if (secenekler.govde !== undefined) {
    basliklar['Content-Type'] = 'application/json';
  }

  let yanit: Response;
  try {
    yanit = await fetch(yol, {
      method: yontem,
      credentials: 'include',
      headers: basliklar,
      body: secenekler.govde !== undefined ? JSON.stringify(secenekler.govde) : undefined,
      signal: secenekler.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new ApiHatasi(0, 'baglanti_hatasi', 'Sunucuya bağlanılamadı. Lütfen tekrar deneyin.');
  }

  if (!yanit.ok) {
    let kod = 'istek_basarisiz';
    let mesaj = 'İstek tamamlanamadı.';
    try {
      const veri = (await yanit.json()) as { hata?: unknown; mesaj?: unknown };
      if (typeof veri.hata === 'string' && veri.hata) {
        kod = veri.hata;
      }
      if (typeof veri.mesaj === 'string' && veri.mesaj) {
        mesaj = veri.mesaj;
      }
    } catch {
      // JSON gövdesi yoksa varsayılan Türkçe mesaj korunur.
    }

    if (yanit.status === 401 && secenekler.yetkisizBildir !== false) {
      yetkisizDinleyicisi?.();
    }

    throw new ApiHatasi(yanit.status, kod, mesaj, beklemeSuresiniOku(yanit));
  }

  if (yanit.status === 204) {
    return undefined as T;
  }

  return (await yanit.json()) as T;
}

import { useCallback, useSyncExternalStore } from 'react';

export type KayitTuru = 'kaynak' | 'wiki';

export interface KayitlarSonucu {
  kayitlar: ReadonlySet<string>;
  degistir: (id: string) => void;
}

const KAYIT_ANAHTAR_ONEKI = 'ikinci-beyin-kayitlar';
const KAYIT_TURLERI: readonly KayitTuru[] = ['kaynak', 'wiki'];
const BOS_SET: ReadonlySet<string> = new Set();

type Dinleyici = () => void;

const dinleyiciler: Record<KayitTuru, Set<Dinleyici>> = {
  kaynak: new Set(),
  wiki: new Set(),
};

const bellekSetleri: Record<KayitTuru, ReadonlySet<string>> = {
  kaynak: BOS_SET,
  wiki: BOS_SET,
};

// `undefined` değeri bellekteki durumun henüz localStorage ile eşitlenmediğini gösterir.
const sonOkunanHam: Record<KayitTuru, string | null | undefined> = {
  kaynak: undefined,
  wiki: undefined,
};

let depolamaDinleyicisiBagli = false;

export function kayitDepolamaAnahtari(tur: KayitTuru): string {
  return `${KAYIT_ANAHTAR_ONEKI}:${tur}`;
}

function depolamayaEris(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function kimlikleriAyristir(ham: string | null): ReadonlySet<string> {
  if (!ham) return BOS_SET;
  try {
    const veri = JSON.parse(ham) as unknown;
    if (!Array.isArray(veri)) return BOS_SET;
    const temiz = veri.filter(
      (oge): oge is string => typeof oge === 'string' && oge.trim().length > 0,
    );
    return temiz.length > 0 ? new Set(temiz) : BOS_SET;
  } catch {
    return BOS_SET;
  }
}

function depolamadanEsitle(tur: KayitTuru): void {
  const depolama = depolamayaEris();
  if (!depolama) return;

  try {
    const ham = depolama.getItem(kayitDepolamaAnahtari(tur));
    if (ham !== sonOkunanHam[tur]) {
      sonOkunanHam[tur] = ham;
      bellekSetleri[tur] = kimlikleriAyristir(ham);
    }
  } catch {
    // Depolama erişimi engellendiyse bellekteki son durumu koru.
  }
}

function dinleyicileriBildir(tur: KayitTuru): void {
  for (const dinle of dinleyiciler[tur]) {
    dinle();
  }
}

function depolamaOlayiniIsle(olay: StorageEvent): void {
  if (
    olay.storageArea &&
    typeof window !== 'undefined' &&
    olay.storageArea !== window.localStorage
  ) {
    return;
  }

  if (olay.key === null) {
    for (const tur of KAYIT_TURLERI) {
      sonOkunanHam[tur] = null;
      if (bellekSetleri[tur].size > 0) {
        bellekSetleri[tur] = BOS_SET;
        dinleyicileriBildir(tur);
      }
    }
    return;
  }

  for (const tur of KAYIT_TURLERI) {
    if (olay.key === kayitDepolamaAnahtari(tur)) {
      if (olay.newValue === sonOkunanHam[tur]) {
        return;
      }
      sonOkunanHam[tur] = olay.newValue;
      bellekSetleri[tur] = kimlikleriAyristir(olay.newValue);
      dinleyicileriBildir(tur);
      return;
    }
  }
}

function toplamDinleyiciSayisi(): number {
  return dinleyiciler.kaynak.size + dinleyiciler.wiki.size;
}

function depolamaDinleyicisiniGuncelle(): void {
  if (typeof window === 'undefined') return;

  const toplam = toplamDinleyiciSayisi();
  if (toplam > 0 && !depolamaDinleyicisiBagli) {
    window.addEventListener('storage', depolamaOlayiniIsle);
    depolamaDinleyicisiBagli = true;
  } else if (toplam === 0 && depolamaDinleyicisiBagli) {
    window.removeEventListener('storage', depolamaOlayiniIsle);
    depolamaDinleyicisiBagli = false;
  }
}

function anlikGoruntuyuAl(tur: KayitTuru): ReadonlySet<string> {
  if (dinleyiciler[tur].size === 0) {
    depolamadanEsitle(tur);
  }
  return bellekSetleri[tur];
}

function aboneOl(tur: KayitTuru, dinle: Dinleyici): () => void {
  if (dinleyiciler[tur].size === 0) {
    depolamadanEsitle(tur);
  }
  dinleyiciler[tur].add(dinle);
  depolamaDinleyicisiniGuncelle();

  return () => {
    dinleyiciler[tur].delete(dinle);
    depolamaDinleyicisiniGuncelle();
  };
}

function kayitDegistir(tur: KayitTuru, id: string): void {
  if (typeof id !== 'string' || id.trim().length === 0) {
    return;
  }

  const mevcut = anlikGoruntuyuAl(tur);
  const yeni = new Set(mevcut);
  if (yeni.has(id)) {
    yeni.delete(id);
  } else {
    yeni.add(id);
  }

  bellekSetleri[tur] = yeni;

  const seri = JSON.stringify([...yeni]);
  const depolama = depolamayaEris();
  if (depolama) {
    try {
      depolama.setItem(kayitDepolamaAnahtari(tur), seri);
      sonOkunanHam[tur] = seri;
    } catch {
      sonOkunanHam[tur] = undefined;
    }
  } else {
    sonOkunanHam[tur] = undefined;
  }

  dinleyicileriBildir(tur);
}

/**
 * Cihaza özel kaynak veya wiki yer imi/favori kimliklerini localStorage'da
 * ayrı ad alanlarıyla saklar ve aynı sayfa ile sekmeler arasında eşzamanlı tutar.
 */
export function useKayitlar(tur: KayitTuru): KayitlarSonucu {
  const abone = useCallback((dinle: Dinleyici) => aboneOl(tur, dinle), [tur]);
  const goruntu = useCallback(() => anlikGoruntuyuAl(tur), [tur]);
  const kayitlar = useSyncExternalStore(abone, goruntu, () => BOS_SET);
  const degistir = useCallback((id: string) => kayitDegistir(tur, id), [tur]);

  return { kayitlar, degistir };
}

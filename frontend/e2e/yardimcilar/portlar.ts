// İşçi i'nin test sunucusu: web = BEYIN_E2E_WEB_PORT + i, API = BEYIN_E2E_API_PORT + i.

export function iSayisi(): number {
  return Number(process.env.BEYIN_E2E_ISCI ?? 1);
}

export function webPortu(i: number): number {
  return Number(process.env.BEYIN_E2E_WEB_PORT ?? 4173) + i;
}

export function apiPortu(i: number): number {
  return Number(process.env.BEYIN_E2E_API_PORT ?? 8173) + i;
}

export function webAdresi(i: number): string {
  return `http://localhost:${webPortu(i)}`;
}

/** Bu Playwright işçisinin sunucu sırası (işçi süreci dışında 0). */
export function isciSirasi(): number {
  const sira = Number(process.env.TEST_PARALLEL_INDEX ?? 0);
  if (sira >= iSayisi()) {
    throw new Error(
      `İşçi sırası ${sira} için test sunucusu yok; işçi sayısını --workers yerine BEYIN_E2E_ISCI ile verin.`,
    );
  }
  return sira;
}

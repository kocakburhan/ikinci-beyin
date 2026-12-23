import { test as temel, expect } from '@playwright/test';
import { kontrol } from './kontrol';
import { isciSirasi, webAdresi } from './portlar';

export const test = temel.extend<{ girisli: boolean; temizOrtam: void }>({
  girisli: [true, { option: true }],
  // Her işçi kendi test sunucusuna (ayrı API, vault ve veritabanı) bağlanır.
  baseURL: async ({}, use) => {
    await use(webAdresi(isciSirasi()));
  },
  temizOrtam: [async ({ girisli }, use) => {
    await kontrol(`sifirla?oturumlu=${girisli}`);
    await use();
  }, { auto: true }],
  storageState: async ({ girisli }, use) => {
    const durum = process.env[`BEYIN_E2E_OTURUM_${isciSirasi()}`];
    if (girisli && !durum) throw new Error('E2E çalışma oturumu hazırlanmadı.');
    await use(girisli ? JSON.parse(durum!) : { cookies: [], origins: [] });
  },
});

export { expect };

import { randomBytes } from 'node:crypto';
import { availableParallelism } from 'node:os';
import { defineConfig } from '@playwright/test';
import { apiPortu, iSayisi, webAdresi, webPortu } from './e2e/yardimcilar/portlar';

process.env.BEYIN_E2E_KONTROL_ANAHTARI ??= randomBytes(32).toString('hex');
process.env.BEYIN_E2E_WEB_PORT ??= '4173';
process.env.BEYIN_E2E_API_PORT ??= '8173';
// Her Playwright işçisinin kendi test sunucusu (API + vault + Vite) vardır; testler paralel koşar.
// Varsayılan: 4 çekirdeğe bir işçi, en çok 4 (16 çekirdekte 6 işçi uzun akışları zaman aşımına itti).
process.env.BEYIN_E2E_ISCI ??= String(Math.max(1, Math.min(4, Math.floor(availableParallelism() / 4))));
// BEYIN_E2E_TUM_TELEFON=1: akış testleri de telefonda koşar (eski tam matris).
const tumTelefon = !!process.env.BEYIN_E2E_TUM_TELEFON;

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/yardimcilar/kurulum.ts',
  workers: iSayisi(),
  fullyParallel: true,
  retries: 0,
  forbidOnly: !!process.env.CI,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  use: {
    baseURL: webAdresi(0),
    browserName: 'chromium',
    timezoneId: 'Europe/Istanbul',
    locale: 'tr-TR',
    colorScheme: 'light',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    actionTimeout: 10_000,
    navigationTimeout: 15_000,
  },
  projects: [
    // Akış testleri bir kez, tablette koşar.
    { name: 'tablet', use: { viewport: { width: 1280, height: 800 } } },
    // Telefonda yalnızca düzen/görünüm testleri (@telefon etiketli) koşar.
    {
      name: 'telefon',
      grep: tumTelefon ? undefined : /@telefon/,
      use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
    },
  ],
  webServer: Array.from({ length: iSayisi() }, (_, i) => ({
    command: 'bash ../backend/e2e_baslat.sh',
    url: `${webAdresi(i)}/api/saglik`,
    env: { BEYIN_E2E_WEB_PORT: String(webPortu(i)), BEYIN_E2E_API_PORT: String(apiPortu(i)) },
    reuseExistingServer: false,
    gracefulShutdown: { signal: 'SIGTERM' as const, timeout: 5000 },
    timeout: 60_000,
  })),
});

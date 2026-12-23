import type { Page, TestInfo } from '@playwright/test';
import { expect } from './fixture';
import path from 'node:path';

export const SOHBET_SENARYOSU = new URL('../senaryolar/sohbet-genel.json', import.meta.url);

export async function mesajGonderVeBekle(page: Page, mesaj: string) {
  await page.getByRole('textbox', { name: 'Mesaj', exact: true }).fill(mesaj);
  await page.getByRole('button', { name: 'Gönder', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Gönder', exact: true })).toBeVisible({
    timeout: 15_000,
  });
}

export async function ekranGoruntusuAl(
  page: Page,
  testInfo: TestInfo,
  ad: string,
) {
  const proje = testInfo.project.name;
  const dosyaYolu = path.join(
    process.cwd(),
    'test-results',
    'sohbet-goruntuler',
    `${ad}-${proje}.png`,
  );
  await page.screenshot({ path: dosyaYolu, fullPage: true });
}

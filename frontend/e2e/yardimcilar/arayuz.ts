import type { Page } from '@playwright/test';

export async function ayarlariAc(page: Page) {
  const dahaFazla = page.getByRole('button', { name: /^Daha fazla/ });
  if (await dahaFazla.isVisible()) await dahaFazla.click();
  await page.getByRole('link', { name: 'Ayarlar', exact: true }).click();
}

export async function temaSec(page: Page, secim: 'Açık' | 'Koyu' | 'Cihaza uy') {
  await ayarlariAc(page);
  await page.getByRole('radiogroup', { name: 'Tema' })
    .getByRole('radio', { name: new RegExp(`^${secim}(?: ✓)?$`) }).click();
}

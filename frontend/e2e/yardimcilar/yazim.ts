import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import type { Page, TestInfo } from '@playwright/test';
import { expect } from './fixture';

export async function sohbetAcVeGonder(
  page: Page,
  projeId: string,
  sohbetAdi: string,
  mesaj: string,
  secenekler: { onayla?: boolean; degisiklikBekle?: boolean } = {},
) {
  const { onayla = true, degisiklikBekle = true } = secenekler;
  await page.goto(`/projeler/${encodeURIComponent(projeId)}`);
  await page.getByRole('button', { name: 'Yeni sohbet', exact: true }).click();
  await page.getByRole('textbox', { name: 'Sohbet adı' }).fill(sohbetAdi);
  await page.getByRole('button', { name: 'Sohbeti aç' }).click();
  await expect(page.getByRole('heading', { name: sohbetAdi })).toBeVisible();
  await sohbetteGonder(page, mesaj, { onayla, degisiklikBekle });
}

export async function sohbetteGonder(
  page: Page,
  mesaj: string,
  secenekler: { onayla?: boolean; degisiklikBekle?: boolean } = {},
) {
  const { onayla = true, degisiklikBekle = true } = secenekler;
  await page.getByRole('textbox', { name: 'Mesaj', exact: true }).fill(mesaj);
  await page.getByRole('button', { name: 'Gönder', exact: true }).click();
  if (degisiklikBekle) {
    const kart = page.getByRole('region', { name: 'Değişiklik kartı' })
      .filter({ hasText: 'Onayını bekliyor' })
      .last();
    await expect(kart).toBeVisible({ timeout: 15_000 });
    if (onayla) {
      await kart.getByRole('button', { name: 'Onayla', exact: true }).click();
      await expect(
        page.getByRole('region', { name: 'Değişiklik kartı' }).last().getByText('Değişiklikler onaylandı'),
      ).toBeVisible();
    }
    return kart;
  }
  return null;
}

export async function sitemeGit(page: Page) {
  const dahaFazla = page.getByRole('button', { name: /^Daha fazla/ });
  if (await dahaFazla.isVisible()) await dahaFazla.click();
  await page.getByRole('link', { name: 'Sitem', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'example.com' })).toBeVisible();
}

export async function ekranGoruntusuAl(page: Page, testInfo: TestInfo, ad: string) {
  const dizin = path.resolve(process.cwd(), 'test-results', 'yazim-ekranlar');
  await mkdir(dizin, { recursive: true });
  const dosya = path.join(dizin, `${testInfo.project.name}-${ad}.png`);
  await page.screenshot({ path: dosya, fullPage: true });
}

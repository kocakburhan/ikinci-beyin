import type { Page, TestInfo } from '@playwright/test';
import { apiJson } from './api';
import { expect } from './fixture';
import { kontrol } from './kontrol';

export const dersId = 'e2e-calisma';
export const dersAdi = 'Osmanlı Maliye Tarihi';
export const projeAdresi = `/projeler/${dersId}`;
export const sinavAdresi = `${projeAdresi}/sinav`;
export const senaryo = new URL('../senaryolar/calisma-sinav.json', import.meta.url);

export async function sohbetAc(page: Page) {
  await page.goto(projeAdresi);
  await page.getByRole('button', { name: 'Yeni sohbet', exact: true }).click();
  await page.getByRole('textbox', { name: 'Sohbet adı' }).fill('Vize hazırlığı');
  await page.getByRole('button', { name: 'Sohbeti aç' }).click();
  await expect(page.getByRole('heading', { name: 'Vize hazırlığı' })).toBeVisible();
}

export async function degisiklikIste(page: Page, mesaj: string) {
  await page.getByRole('textbox', { name: 'Mesaj', exact: true }).fill(mesaj);
  await page.getByRole('button', { name: 'Gönder', exact: true }).click();
  const kart = page.getByRole('region', { name: 'Değişiklik kartı' })
    .filter({ hasText: 'Onayını bekliyor' });
  await expect(kart).toBeVisible();
  return kart;
}

export async function degisikligiOnayla(page: Page, mesaj: string) {
  const kart = await degisiklikIste(page, mesaj);
  const onaylananlar = page.getByText('Değişiklikler onaylandı', { exact: true });
  const oncekiSayi = await onaylananlar.count();
  await kart.getByRole('button', { name: 'Onayla', exact: true }).click();
  await expect(onaylananlar).toHaveCount(oncekiSayi + 1);
}

export async function sinavIsiniCalistir(page: Page, apiYolu: string, eylem: () => Promise<void>) {
  const yanit = page.waitForResponse((r) =>
    new URL(r.url()).pathname === apiYolu && r.request().method() === 'POST');
  await eylem();
  expect((await yanit).status()).toBe(202);
  await kontrol('isleri-calistir');
}

export async function konuDizininiHazirla(page: Page) {
  // Ansiklopedi izleyicisi işi kuyruğa ekler. E2E sunucusunda sürekli işleyici yoktur.
  await expect.poll(async () => {
    const isler = await page.request.get('/api/isler?durum=bekliyor').then(apiJson<{ tur: string }[]>);
    return isler.some((is) => is.tur === 'wiki_indeksle');
  }, { timeout: 12_000 }).toBe(true);
  await kontrol('isleri-calistir');
  const sayfa = await page.request.get('/api/wiki/sayfa?yol=wiki/kavramlar/timar.md');
  expect(sayfa.status()).toBe(200);
}

export async function ekranGoruntusu(page: Page, bilgi: TestInfo, ad: string) {
  const tema = page.locator('html');
  await expect(tema).toHaveAttribute('data-tema', 'acik');
  await page.screenshot({ path: bilgi.outputPath(`${ad}-acik.png`), fullPage: true, animations: 'disabled' });
  await page.emulateMedia({ colorScheme: 'dark' });
  try {
    await expect(tema).toHaveAttribute('data-tema', 'koyu');
    await page.screenshot({ path: bilgi.outputPath(`${ad}-koyu.png`), fullPage: true, animations: 'disabled' });
  } finally {
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(tema).toHaveAttribute('data-tema', 'acik');
  }
}

import type { APIRequestContext, Page, TestInfo } from '@playwright/test';
import { apiJson } from './api';
import { expect } from './fixture';
import { kontrol } from './kontrol';

export function htmlBelgesi(baslik: string, metin: string, ad: string) {
  return {
    name: ad,
    mimeType: 'text/html',
    buffer: Buffer.from(
      '<!doctype html><html lang="tr"><head><meta charset="utf-8">' +
      `<title>${baslik}</title></head><body><article><p>${metin}</p></article></body></html>`,
    ),
  };
}

export async function ekranGoruntusu(page: Page, bilgi: TestInfo, ad: string) {
  await page.screenshot({ path: bilgi.outputPath(`${ad}.png`), fullPage: true, animations: 'disabled' });
}

export async function yazmaYaniti(page: Page, yol: string | RegExp, tikla: () => Promise<void>) {
  const [yanit] = await Promise.all([
    page.waitForResponse((yanit) => {
      const adres = new URL(yanit.url()).pathname;
      return ['POST', 'PATCH', 'DELETE'].includes(yanit.request().method()) &&
        (typeof yol === 'string' ? adres === yol : yol.test(adres));
    }),
    tikla(),
  ]);
  return yanit;
}

export async function eklemeDiyalogunuAc(page: Page) {
  await page.getByRole('button', { name: 'Kaynak ekle', exact: true }).first().click();
  const diyalog = page.getByRole('dialog', { name: 'Kaynak ekle' });
  await expect(diyalog).toBeVisible();
  return diyalog;
}

export async function projeSohbetineYaz(page: Page, proje: string, mesaj: string, yanit: string) {
  await page.goto(`/projeler/${proje}`);
  await page.getByRole('button', { name: 'Yeni sohbet', exact: true }).click();
  await page.getByRole('textbox', { name: 'Sohbet adı' }).fill('Arşiv çalışması');
  await page.getByRole('button', { name: 'Sohbeti aç' }).click();
  await page.getByRole('textbox', { name: 'Mesaj', exact: true }).fill(mesaj);
  await page.getByRole('button', { name: 'Gönder', exact: true }).click();
  await expect(page.getByText(yanit, { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Değişiklik kartı' })).toBeVisible();
}


// Vault izleyicisi değişiklikleri tarayıp dizin işini kuyruğa ekledikten sonra çalıştır.
export async function aramaDizininiGuncelle(api: APIRequestContext) {
  await expect.poll(async () => {
    const isler = await api.get('/api/isler?durum=bekliyor').then(apiJson<{ tur: string }[]>);
    return isler.map((is) => is.tur);
  }, { timeout: 15_000 }).toContain('wiki_indeksle');
  await kontrol('isleri-calistir');
}

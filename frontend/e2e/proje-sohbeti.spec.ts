import type { Page } from '@playwright/test';
import { expect, test } from './yardimcilar/fixture';
import { senaryoSec } from './yardimcilar/kontrol';
import { projeOlustur } from './yardimcilar/api';

const senaryo = new URL('./senaryolar/proje-sohbeti.json', import.meta.url);
const dosya = '/api/projeler/e2e-tarih/dosya?yol=okuma.md';

async function sohbetAc(page: Page) {
  await page.getByRole('button', { name: 'Yeni sohbet', exact: true }).click();
  await page.getByRole('textbox', { name: 'Sohbet adı' }).fill('Arşiv konuşması');
  await page.getByRole('button', { name: 'Sohbeti aç' }).click();
  await expect(page.getByRole('heading', { name: 'Arşiv konuşması' })).toBeVisible();
}

async function gonder(page: Page, mesaj: string) {
  await page.getByRole('textbox', { name: 'Mesaj', exact: true }).fill(mesaj);
  await page.getByRole('button', { name: 'Gönder', exact: true }).click();
}

test.beforeEach(async () => {
  await senaryoSec(senaryo);
});

test('proje oluşturur, yanıtın akışını görür ve değişiklik kartını onaylar', async ({ page }) => {
  await page.goto('/projeler');
  await page.getByRole('button', { name: 'Yeni proje', exact: true }).first().click();
  const diyalog = page.getByRole('dialog', { name: 'Yeni proje' });
  await diyalog.getByRole('textbox', { name: 'Proje adı' }).fill('E2E Tarih');
  await diyalog.getByRole('group', { name: 'Tür' })
    .getByRole('button', { name: 'Genel', exact: true }).click();
  await diyalog.getByRole('button', { name: 'Projeyi oluştur', exact: true }).click();
  await expect(page).toHaveURL(/\/projeler\/e2e-tarih$/);
  await expect(page.getByRole('heading', { name: 'E2E Tarih' })).toBeVisible();
  await sohbetAc(page);

  await gonder(page, 'Okuma notu hazırla');
  await expect(page.getByText('Okuma notunu hazırladım.', { exact: true })).toBeVisible();
  const kart = page.getByRole('region', { name: 'Değişiklik kartı' });
  await expect(kart).toHaveCount(0);
  await expect(page.getByText('Okuma notunu hazırladım. Proje dosyalarına kaydettim.')).toBeVisible();
  await expect(kart.getByText('Onayını bekliyor')).toBeVisible();
  await kart.getByRole('button', { name: 'Onayla', exact: true }).click();
  await expect(kart.getByText('Değişiklikler onaylandı')).toBeVisible();
  const yanit = await page.request.get(dosya);
  expect(yanit.status()).toBe(200);
  expect(await yanit.text()).toContain('Kasada korunacak tarih notu.');
});

test('değişiklik kartından silmeyi geri alır ve dosya içeriğini kurtarır', async ({ page, request }) => {
  await projeOlustur(request, 'e2e-tarih', 'E2E Tarih');
  await page.goto('/projeler/e2e-tarih');
  await sohbetAc(page);
  await gonder(page, 'Okuma notu hazırla');
  const ilkKart = page.getByRole('region', { name: 'Değişiklik kartı' })
    .filter({ hasText: 'Onayını bekliyor' });
  await ilkKart.getByRole('button', { name: 'Onayla', exact: true }).click();
  const once = await request.get(dosya);
  expect(once.status()).toBe(200);
  const icerik = await once.text();

  await gonder(page, 'Okuma notunu sil');
  const kart = page.getByRole('region', { name: 'Değişiklik kartı' })
    .filter({ hasText: 'Onayını bekliyor' });
  await expect(kart.getByRole('button', { name: 'Geri al', exact: true })).toBeVisible();
  expect((await request.get(dosya)).status()).toBe(404);
  await kart.getByRole('button', { name: 'Geri al', exact: true }).click();
  await kart.getByRole('button', { name: 'Evet, geri al' }).click();
  await expect(page.getByText('Değişiklikler geri alındı')).toBeVisible();
  const sonra = await request.get(dosya);
  expect(sonra.status()).toBe(200);
  expect(await sonra.text()).toBe(icerik);
});

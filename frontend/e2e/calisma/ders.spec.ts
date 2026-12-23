import { projeOlustur } from '../yardimcilar/api';
import {
  degisikligiOnayla, degisiklikIste, dersAdi, dersId, ekranGoruntusu,
  projeAdresi, senaryo, sinavAdresi, sohbetAc,
} from '../yardimcilar/calisma';
import { expect, test } from '../yardimcilar/fixture';
import { senaryoSec } from '../yardimcilar/kontrol';

test.beforeEach(async ({ request }) => {
  await projeOlustur(request, dersId, dersAdi, 'ders');
  await senaryoSec(senaryo);
});

test('çalışma planı ve özet oluşturur, planı günceller ve özet silme kararlarını uygular', async ({ page }, bilgi) => {
  test.setTimeout(60_000);
  await sohbetAc(page);
  const kart = await degisiklikIste(page, 'Vize için çalışma planı ve konu özeti hazırla');
  await ekranGoruntusu(page, bilgi, 'sohbet-degisiklik-onayi');
  await kart.getByRole('button', { name: 'Onayla', exact: true }).click();
  await expect(page.getByText('Değişiklikler onaylandı')).toBeVisible();

  const sohbetAdresi = new URL(page.url()).pathname;
  const plan = page.getByRole('link', { name: 'Vize çalışma planı', exact: true });
  const ozet = page.getByRole('link', { name: 'Tımar ve iltizam özeti', exact: true });
  await page.goto(projeAdresi);
  await expect(plan).toBeVisible();
  await expect(ozet).toBeVisible();
  await ekranGoruntusu(page, bilgi, 'ders-projesi-notlar');
  await plan.click();
  await expect(page.getByText(/Tımarı 25 dakika çalış/)).toBeVisible();
  await ekranGoruntusu(page, bilgi, 'calisma-plani');
  await page.getByRole('link', { name: /Projeye dön/ }).click();
  await ozet.click();
  await expect(page.getByText(/Tımar ve iltizam, vergi gelirlerinin/)).toBeVisible();
  await ekranGoruntusu(page, bilgi, 'konu-ozeti');

  await page.goto(sohbetAdresi);
  await degisikligiOnayla(page, 'Çalışma planını 35 dakikaya güncelle');
  await page.goto(projeAdresi);
  await plan.click();
  await expect(page.getByText(/Tımarı 35 dakika çalış/)).toBeVisible();

  await page.goto(sohbetAdresi);
  const silme = await degisiklikIste(page, 'Tımar özetini kaldır');
  await silme.getByRole('button', { name: 'Geri al', exact: true }).click();
  await silme.getByRole('button', { name: 'Evet, geri al' }).click();
  await expect(page.getByText('Değişiklikler geri alındı')).toBeVisible();
  await page.goto(projeAdresi);
  await ozet.click();
  await expect(page.getByText(/Tımar ve iltizam, vergi gelirlerinin/)).toBeVisible();

  await page.goto(sohbetAdresi);
  await degisikligiOnayla(page, 'Tımar özetini kaldır');
  await page.goto(projeAdresi);
  await expect(plan).toBeVisible();
  await expect(ozet).toHaveCount(0);
});

test('ders kartındaki vizeyi takvimde ilgili gün altında kendiliğinden gösterir', async ({ page }, bilgi) => {
  await page.clock.setFixedTime(new Date('2026-12-10T12:00:00+03:00'));
  const vize = page.getByRole('link', { name: `${dersAdi} · Vize`, exact: true });
  await page.goto('/takvim');
  await page.getByRole('tab', { name: 'Hafta' }).click();
  await expect(page.locator('[data-gun-baslik="2026-12-11"]')).toBeVisible();
  await expect(vize).toHaveCount(0);

  await sohbetAc(page);
  await degisikligiOnayla(page, 'Ders kartına vize tarihini kaydet');
  await page.goto(projeAdresi);
  await page.getByRole('link', { name: 'Ders kartı', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ders kartı' })).toBeVisible();
  await expect(page.getByText('Vergi toplama yetkisini mülkiyetten ayır.')).toBeVisible();
  await ekranGoruntusu(page, bilgi, 'ders-karti');

  await page.goto('/takvim');
  await page.getByRole('tab', { name: 'Hafta' }).click();
  await expect(vize).toBeVisible();
  await expect(vize).toHaveAttribute('href', sinavAdresi);
  // Haftanın tüm gün etkinlikleri, gün başlıklarıyla aynı sırada ayrı hücrelerde yer alır.
  await expect(vize.locator('..')).toHaveClass(/tk-all__hucre/);
  const sira = await vize.locator('..').evaluate((hucre) =>
    Array.from(hucre.parentElement!.children).indexOf(hucre) - 1);
  await expect(page.locator('[data-gun-baslik]').nth(sira)).toHaveAttribute('data-gun-baslik', '2026-12-11');
  await vize.scrollIntoViewIfNeeded();
  await ekranGoruntusu(page, bilgi, 'takvim-vize');
});

import { expect, test } from '../yardimcilar/fixture';
import { senaryoSec } from '../yardimcilar/kontrol';
import { apiJson, projeOlustur } from '../yardimcilar/api';
import { ekranGoruntusuAl, mesajGonderVeBekle, SOHBET_SENARYOSU } from '../yardimcilar/sohbet';
import type { Sohbet } from '../../src/api/tipler';

test.beforeEach(async () => {
  await senaryoSec(SOHBET_SENARYOSU);
});

test('ana sayfa hızlı soru diyaloğu ve kart özetlerini gösterir', async ({
  page,
  request,
}, testInfo) => {
  await projeOlustur(request, 'e2e-tarih', 'E2E Tarih', 'ders');

  // Bir genel sohbet ve bir proje sohbeti oluştur
  await request
    .post('/api/sohbetler', {
      data: { ad: 'Genel Arşiv Notu', harness: 'codex' },
      headers: { 'X-Beyin': '1' },
    })
    .then(apiJson<Sohbet>);

  const projeSohbeti = await request
    .post('/api/projeler/e2e-tarih/sohbetler', {
      data: { ad: 'Tahrir İncelemesi', harness: 'codex' },
      headers: { 'X-Beyin': '1' },
    })
    .then(apiJson<Sohbet>);

  // Onay bekleyen değişiklik kartı oluştur
  await page.goto(`/sohbet/${projeSohbeti.id}`);
  await mesajGonderVeBekle(page, 'Osmanlı arşivleri');
  await expect(page.getByText('Onayını bekliyor')).toBeVisible({ timeout: 10_000 });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Hoş geldin' })).toBeVisible();

  // Kart özetleri
  await expect(page.getByText('1 değişiklik kartı')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Projelerim' })).toBeVisible();
  await expect(page.getByText('E2E Tarih', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sohbetler' })).toBeVisible();
  await expect(page.getByText('Genel Arşiv Notu')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Kaldığın yerler' })).toBeVisible();
  await expect(page.getByText('Tahrir İncelemesi')).toBeVisible();
  await ekranGoruntusuAl(page, testInfo, 'ana-sayfa-dolu');

  // Hızlı soru diyaloğu
  await page.getByRole('button', { name: 'Hızlı soru' }).click();
  const diyalog = page.getByRole('dialog', { name: 'Hızlı soru' });
  await expect(diyalog).toBeVisible();
  await diyalog.getByRole('textbox', { name: 'Soru' }).fill('Hızlı mesaj sorusu');
  await diyalog.getByRole('combobox', { name: 'Hangi projede soralım?' }).selectOption('e2e-tarih');
  await ekranGoruntusuAl(page, testInfo, 'hizli-soru-diyalogu');
  await diyalog.getByRole('button', { name: 'Gönder' }).click();

  await expect(page).toHaveURL(/\/sohbet\/\d+/);
  await expect(page.getByLabel('Mesaj geçmişi').getByText('Hızlı mesaj sorusu')).toBeVisible();
});

test('değişiklikler sayfası sekmeleri, fark görünümü, onaylama ve geri alma', async ({
  page,
  request,
}, testInfo) => {
  await projeOlustur(request, 'e2e-tarih', 'E2E Tarih', 'ders');

  // Boş durum kontrolü
  await page.goto('/degisiklikler');
  await expect(page.getByRole('heading', { name: 'Onay bekleyen değişiklikler' })).toBeVisible();
  await expect(page.getByText('Onay bekleyen değişiklik yok.')).toBeVisible();

  // İki değişiklik oluştur (onay ve geri alma için)
  const sohbet = await request
    .post('/api/projeler/e2e-tarih/sohbetler', {
      data: { ad: 'Değişiklik Testi', harness: 'codex' },
      headers: { 'X-Beyin': '1' },
    })
    .then(apiJson<Sohbet>);

  await page.goto(`/sohbet/${sohbet.id}`);
  await mesajGonderVeBekle(page, 'Osmanlı arşivleri');
  await expect(page.getByText('Onayını bekliyor')).toBeVisible({ timeout: 10_000 });

  await page.goto('/degisiklikler');
  const bekleyenKart = page.getByRole('article', { name: 'Değişiklik kartı' }).first();
  await expect(bekleyenKart).toBeVisible();
  await ekranGoruntusuAl(page, testInfo, 'degisiklikler-bekleyen');

  // Farkı göster / gizle
  await bekleyenKart.getByRole('button', { name: 'Farkı göster' }).click();
  await expect(bekleyenKart.getByRole('button', { name: 'Farkı gizle' })).toBeVisible();
  await ekranGoruntusuAl(page, testInfo, 'degisiklikler-fark');
  await bekleyenKart.getByRole('button', { name: 'Farkı gizle' }).click();

  // Onayla ve Onaylananlar sekmesinde gör
  await bekleyenKart.getByRole('button', { name: 'Onayla', exact: true }).click();
  await expect(page.getByText('Onay bekleyen değişiklik yok.')).toBeVisible();

  await page.getByRole('tab', { name: 'Onaylananlar' }).click();
  await expect(page.getByRole('article', { name: 'Değişiklik kartı' }).first()).toBeVisible();

  // Geri alınanlar sekmesi boş durumu
  await page.getByRole('tab', { name: 'Geri alınanlar' }).click();
  await expect(page.getByText('Henüz geri alınan değişiklik yok.')).toBeVisible();

  // Yeni bir değişiklik üretip geri al
  await page.goto(`/sohbet/${sohbet.id}`);
  await mesajGonderVeBekle(page, 'Arşiv notunu güncelle');
  await expect(page.getByText('Onayını bekliyor')).toBeVisible({ timeout: 10_000 });

  await page.goto('/degisiklikler');
  const ikinciKart = page.getByRole('article', { name: 'Değişiklik kartı' }).first();
  await ikinciKart.getByRole('button', { name: 'Geri al', exact: true }).click();
  await ikinciKart.getByRole('button', { name: 'Evet, geri al' }).click();
  await expect(page.getByText('Onay bekleyen değişiklik yok.')).toBeVisible();

  await page.getByRole('tab', { name: 'Geri alınanlar' }).click();
  await expect(page.getByRole('article', { name: 'Değişiklik kartı' }).first()).toBeVisible();
});

import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, test } from '../yardimcilar/fixture';
import { apiJson, kaynakEkle } from '../yardimcilar/api';

test.describe.configure({ timeout: 60_000 });

async function pdfBelgesi() {
  return {
    name: 'rumeli-defterleri.pdf',
    mimeType: 'application/pdf',
    buffer: await readFile(new URL('./rumeli-defterleri.pdf', import.meta.url)),
  };
}

/**
 * Aktif sayfanın metin alanı içinde belirtilen alt metni gerçek DOM Range ile seçer
 * ve seçimin alt kenar koordinatını döndürür.
 */
async function metinAraligiSec(page: Page, aranan: string): Promise<number> {
  return page.evaluate((metin) => {
    const alan = document.querySelector<HTMLElement>(
      '[data-aktif-sayfa="evet"] [data-vurgu-alan]',
    );
    if (!alan) throw new Error('Aktif sayfa vurgu alanı bulunamadı.');

    const gezgin = document.createTreeWalker(alan, NodeFilter.SHOW_TEXT);
    let dugum = gezgin.nextNode() as Text | null;
    while (dugum) {
      const deger = dugum.nodeValue ?? '';
      const idx = deger.indexOf(metin);
      if (idx !== -1) {
        const range = document.createRange();
        range.setStart(dugum, idx);
        range.setEnd(dugum, idx + metin.length);
        const sel = window.getSelection();
        if (!sel) throw new Error('Seçim nesnesi yok.');
        sel.removeAllRanges();
        sel.addRange(range);
        document.dispatchEvent(new Event('selectionchange'));
        return range.getBoundingClientRect().bottom;
      }
      dugum = gezgin.nextNode() as Text | null;
    }
    throw new Error(`Metin bulunamadı: ${metin}`);
  }, aranan);
}

test('metin seçimiyle vurgular, kenar notu ekler, listeden gider, düzenler ve onaylı siler', { tag: '@telefon' }, async ({
  page,
  request,
}) => {
  const citekey = await kaynakEkle(request, await pdfBelgesi());
  await page.goto(`/okuyucu/kaynak/${citekey}`);

  await expect(page.getByText(/Rumeli tahrir defterleri ve tarih yazimi/)).toBeVisible();

  // 1. Sayfa 1'de metin seç, araç çubuğunun seçimin altında açıldığını doğrula ve Fıstık ile vurgula.
  const secimAlti = await metinAraligiSec(page, 'Rumeli tahrir defterleri');
  const cubuk = page.getByRole('toolbar', { name: 'Vurgulama araç çubuğu' });
  await expect(cubuk).toBeVisible();

  const cubukKutu = await cubuk.boundingBox();
  expect(cubukKutu).not.toBeNull();
  expect(cubukKutu!.y).toBeGreaterThanOrEqual(secimAlti - 2);

  await cubuk.getByRole('button', { name: 'Fıstık vurgula' }).click();

  const ilkMark = page.locator('[data-aktif-sayfa="evet"] mark.ib-vurgu--fistik').first();
  await expect(ilkMark).toBeVisible();
  await expect(ilkMark).toContainText('Rumeli tahrir defterleri');

  // 2. Sayfa 2'ye geç, metin seç ve kenar notlu vurgu ekle.
  const gezinti = page.getByRole('navigation', { name: 'Metin sayfa gezinmesi' });
  await gezinti.getByRole('button', { name: /Sonraki sayfa/ }).click();
  await expect(gezinti).toContainText('2 / 2');
  await expect(page.getByText(/Ikinci sayfada dirlik gelirleri/)).toBeVisible();

  await metinAraligiSec(page, 'dirlik gelirleri');
  await expect(cubuk).toBeVisible();
  await cubuk.getByRole('button', { name: 'Not ekle' }).click();

  const ekleDiyalog = page.getByRole('dialog', { name: 'Vurgu ve kenar notu ekle' });
  await expect(ekleDiyalog).toBeVisible();
  await ekleDiyalog.getByRole('button', { name: 'Şeftali' }).click();
  await ekleDiyalog.getByLabel('Kenar notu').fill('Vize sorusu için dirlik ayrımı önemli.');
  await ekleDiyalog.getByRole('button', { name: 'Kaydet' }).click();
  await expect(ekleDiyalog).toBeHidden();

  const ikinciMark = page.locator('[data-aktif-sayfa="evet"] mark.ib-vurgu--seftali.ib-vurgu--notlu').first();
  await expect(ikinciMark).toBeVisible();

  // Geniş ekranda (tablet) sağ kenar notu görünür; telefonda gizli kalır ve dokununca alt sayfada açılır.
  const genislik = page.viewportSize()?.width ?? 1280;
  const kenarNotlari = page.locator('[data-aktif-sayfa="evet"] aside[aria-label="Kenar notları"]');
  if (genislik >= 1024) {
    await expect(kenarNotlari).toBeVisible();
    await expect(kenarNotlari).toContainText('Vize sorusu için dirlik ayrımı önemli.');
  } else {
    await expect(kenarNotlari).toBeHidden();
  }

  // 3. Sayfa yenilenince vurgular vault'tan geri yüklenir.
  await page.reload();
  await expect(page.getByText(/Rumeli tahrir defterleri ve tarih yazimi/)).toBeVisible();
  // Kitap kaldığı sayfadan açılır; ilk sayfadaki vurgu için başa dönülür.
  await page.getByRole('button', { name: 'Başa dön' }).click();
  await expect(page.locator('[data-aktif-sayfa="evet"] mark.ib-vurgu--fistik')).toBeVisible();

  // 4. Vurgular panelini aç, sayfa sırasıyla listelendiğini doğrula ve 2. sayfadaki vurguya git.
  const vurgularPaneli = page.getByRole('region', { name: 'Vurgular' });
  await vurgularPaneli.getByRole('button', { name: 'Göster' }).click();
  const listeOgeleri = vurgularPaneli.locator('li button');
  await expect(listeOgeleri).toHaveCount(2);
  await expect(listeOgeleri.nth(0)).toContainText('Rumeli tahrir defterleri');
  await expect(listeOgeleri.nth(1)).toContainText('dirlik gelirleri');

  await listeOgeleri.nth(1).click();
  await expect(gezinti).toContainText('2 / 2');

  // 5. Vurguya dokun: notu gör, rengini Sarı yap, notu güncelle, ardından onaylı sil.
  const aktifIkinciMark = page.locator('[data-aktif-sayfa="evet"] mark[data-vurgu-id]').first();
  await expect(aktifIkinciMark).toBeVisible();
  await aktifIkinciMark.click();

  const duzenleDiyalog = page.getByRole('dialog', { name: 'Vurgu ve kenar notu' });
  await expect(duzenleDiyalog).toBeVisible();
  await expect(duzenleDiyalog.getByLabel('Kenar notu')).toHaveValue('Vize sorusu için dirlik ayrımı önemli.');

  await duzenleDiyalog.getByRole('button', { name: 'Sarı' }).click();
  await duzenleDiyalog.getByLabel('Kenar notu').fill('Güncellenmiş dirlik notu.');
  await duzenleDiyalog.getByRole('button', { name: 'Notu kaydet' }).click();
  await expect(duzenleDiyalog).toBeHidden();

  const sariMark = page.locator('[data-aktif-sayfa="evet"] mark.ib-vurgu--sari').first();
  await expect(sariMark).toBeVisible();
  if (genislik >= 1024) {
    await expect(kenarNotlari).toContainText('Güncellenmiş dirlik notu.');
  }

  // Onaylı silme: önce vazgeç, sonra onayla.
  await sariMark.click();
  await expect(duzenleDiyalog).toBeVisible();
  await duzenleDiyalog.getByRole('button', { name: 'Vurguyu sil' }).click();
  const onayKutusu = duzenleDiyalog.getByRole('alertdialog', { name: 'Vurgu silme onayı' });
  await expect(onayKutusu).toBeVisible();
  await onayKutusu.getByRole('button', { name: 'Vazgeç' }).click();
  await expect(onayKutusu).toBeHidden();

  await duzenleDiyalog.getByRole('button', { name: 'Vurguyu sil' }).click();
  await onayKutusu.getByRole('button', { name: 'Evet, sil' }).click();
  await expect(duzenleDiyalog).toBeHidden();
  await expect(page.locator('[data-aktif-sayfa="evet"] mark.ib-vurgu--sari')).toHaveCount(0);

  // API'de yalnızca ilk vurgunun kaldığını doğrula.
  const kalanlar = await request
    .get(`/api/kaynaklar/${citekey}/vurgular`)
    .then(apiJson<Array<{ alinti: string; renk: string }>>);
  expect(kalanlar).toHaveLength(1);
  expect(kalanlar[0].alinti).toContain('Rumeli tahrir defterleri');
  expect(kalanlar[0].renk).toBe('fistik');
});

import { expect, test } from './yardimcilar/fixture';
import { apiJson, kaynakEkle, projeOlustur } from './yardimcilar/api';

test('yerel belgeyle bir projenin kaynaklarını hazırlar', async ({ page, request }) => {
  const proje = await projeOlustur(request, 'e2e-kaynak', 'Kaynak hazırlığı');
  const citekey = await kaynakEkle(request, {
    name: 'arsiv-belgesi.html',
    mimeType: 'text/html',
    buffer: Buffer.from(
      '<!doctype html><html><head><title>Arşiv belgesi</title></head>' +
      '<body><article><p>Bu belge arşivdeki bir okuma notunu içerir.</p></article></body></html>',
    ),
  }, proje.id);
  const kayitlar = await request.get(`/api/projeler/${proje.id}/dosyalar`)
    .then(apiJson<{ kaynaklar: { citekey: string }[] }>);
  expect(kayitlar.kaynaklar.map((kaynak) => kaynak.citekey)).toEqual([citekey]);

  await page.goto('/kutuphane');
  await expect(page.getByRole('button', { name: /^Arşiv belgesi/ })).toBeVisible();
});

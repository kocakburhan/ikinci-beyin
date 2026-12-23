import { expect, test } from '../yardimcilar/fixture';
import { kaynakEkle, projeOlustur } from '../yardimcilar/api';
import { kontrol, senaryoSec } from '../yardimcilar/kontrol';
import { aramaDizininiGuncelle, ekranGoruntusu, htmlBelgesi, projeSohbetineYaz, yazmaYaniti } from '../yardimcilar/kaynak';

test.describe.configure({ timeout: 60_000 });
const senaryo = new URL('../senaryolar/kaynak-ansiklopedi.json', import.meta.url);

test.beforeEach(async ({ request }) => {
  await projeOlustur(request, 'arsiv', 'Arşiv araştırması');
  await kaynakEkle(request, htmlBelgesi(
    'Rumeli kayıtları', 'Tahrir kayıtlarında tımar ve dirlik tahsisi anlatılır.', 'rumeli.html',
  ), 'arsiv');
  await senaryoSec(senaryo);
});

test('taslakları arar ve süzer, sayfalar arasında gezinir ve taslakları onaylar', async ({ page }, bilgi) => {
  await page.goto('/ansiklopedi?gorunum=kart');
  await expect(page.getByText('Ansiklopedide henüz sayfa yok.')).toBeVisible();
  await projeSohbetineYaz(page, 'arsiv', 'Dirlik maddelerini hazırla', 'İki ansiklopedi taslağı hazır.');
  await aramaDizininiGuncelle(page.request);

  await page.goto('/ansiklopedi');
  const harita = page.getByRole('region', { name: 'Bağlantı haritası' });
  await expect(harita).toBeVisible();
  await expect(harita.getByRole('img', { name: /Ansiklopedi bağlantı haritası\..*2 madde/ })).toBeVisible();
  await harita.getByRole('button', { name: 'Madde seç', exact: true }).click();
  await harita.getByRole('region', { name: 'Harita maddeleri erişilebilir listesi' })
    .getByRole('button', { name: /^Dirlik/ }).click();
  const onizleme = harita.getByRole('complementary', { name: 'Dirlik önizlemesi' });
  await expect(onizleme).toBeVisible();
  await harita.getByRole('group', { name: 'Ağ kapsamı' })
    .getByRole('button', { name: 'Yerel ağ', exact: true }).click();
  const ikiAdim = harita.getByRole('button', { name: '2 adım derinlik', exact: true });
  await ikiAdim.click();
  await expect(ikiAdim).toHaveAttribute('aria-pressed', 'true');
  await expect(onizleme.getByRole('link', { name: 'Maddeye git', exact: true })).toBeVisible();
  await ekranGoruntusu(page, bilgi, 'ansiklopedi-harita');

  await page.goto('/ansiklopedi?gorunum=kart');
  const suz = page.getByRole('button', { name: /^Süz( |$)/ });
  const panel = page.getByRole('dialog', { name: 'Süzmeler' });
  const tamam = panel.getByRole('button', { name: 'Tamam' });
  const durum = panel.getByRole('group', { name: 'Durum süzmesi' });
  const dirlik = page.getByRole('heading', { name: 'Dirlik', exact: true }).getByRole('link');
  const timar = page.getByRole('heading', { name: 'Tımar', exact: true }).getByRole('link');
  await suz.click();
  await durum.getByRole('button', { name: /^Onaylı/ }).click();
  await tamam.click();
  await expect(page.getByText('Seçili süzmelerle eşleşen sayfa bulunamadı.')).toBeVisible();
  await suz.click();
  await durum.getByRole('button', { name: /^Taslak/ }).click();
  await panel.getByRole('group', { name: 'Madde türü süzmesi' })
    .getByRole('button', { name: /^Kavramlar/ }).click();
  await panel.getByRole('combobox', { name: 'Projeye göre süz' }).selectOption('arsiv');
  await tamam.click();
  await expect(dirlik).toBeVisible();
  await expect(timar).toBeVisible();
  await ekranGoruntusu(page, bilgi, 'ansiklopedi-taslaklar');

  const arama = page.getByRole('searchbox', { name: 'Ansiklopedide ara' });
  await arama.fill('Gelir tahsisi');
  await expect(dirlik).toBeVisible();
  await expect(timar).toHaveCount(0);
  await dirlik.click();
  await expect(page.getByRole('heading', { name: 'Dirlik', exact: true })).toBeVisible();
  const taslakNotu = page.getByRole('note');
  await expect(taslakNotu).toContainText('Bu sayfa henüz onaylanmadı.');
  await expect(taslakNotu.getByRole('link', { name: 'Değişiklikleri gör', exact: true })).toBeVisible();
  await expect(page.getByText('Diğer adlar:', { exact: true }).locator('..')).toContainText('Gelir tahsisi');
  await ekranGoruntusu(page, bilgi, 'ansiklopedi-ayrinti');
  await page.getByRole('button', { name: 'Tımar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Tımar', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Eksik defter', exact: true }).click();
  await expect(page.getByText('Bu bağlantı için henüz ansiklopedi sayfası oluşturulmadı.')).toBeVisible();
  await page.getByRole('button', { name: 'Kapat', exact: true }).click();
  await expect(page.getByText('Bu bağlantı için henüz ansiklopedi sayfası oluşturulmadı.')).toBeHidden();

  await page.goto('/degisiklikler');
  await page.getByRole('article', { name: 'Değişiklik kartı' })
    .getByRole('button', { name: 'Onayla', exact: true }).click();
  await page.getByRole('tab', { name: /Onaylananlar/ }).click();
  await expect(page.getByRole('article', { name: 'Değişiklik kartı' }).getByText('Onaylandı')).toBeVisible();
  await aramaDizininiGuncelle(page.request);
  await page.goto('/ansiklopedi?gorunum=kart');
  await suz.click();
  await durum.getByRole('button', { name: /^Onaylı/ }).click();
  await tamam.click();
  await expect(dirlik).toBeVisible();
  await expect(timar).toBeVisible();
  await dirlik.click();
  await expect(page.getByRole('heading', { name: 'Dirlik', exact: true })).toBeVisible();
  await expect(page.getByRole('note')).toHaveCount(0);
});

test('reddedilen taslağı listeden kaldırır ve eski bağlantı hata durumunu gösterir', async ({ page }, bilgi) => {
  await projeSohbetineYaz(page, 'arsiv', 'Müsvedde maddeyi hazırla', 'Müsvedde incelemeye hazır.');
  await aramaDizininiGuncelle(page.request);
  await page.goto('/ansiklopedi?gorunum=kart');
  const madde = page.getByRole('heading', { name: 'Zeamet', exact: true }).getByRole('link');
  await expect(madde).toBeVisible();
  const adres = await madde.getAttribute('href');
  expect(adres).toBeTruthy();
  await page.goto('/degisiklikler');
  const kart = page.getByRole('article', { name: 'Değişiklik kartı' });
  await kart.getByRole('button', { name: 'Geri al', exact: true }).click();
  await kart.getByRole('button', { name: 'Evet, geri al' }).click();
  await page.getByRole('tab', { name: /Geri alınanlar/ }).click();
  await expect(kart.getByText('Geri alındı', { exact: true })).toBeVisible();
  await aramaDizininiGuncelle(page.request);

  await page.goto('/ansiklopedi?gorunum=kart');
  await expect(page.getByText('Ansiklopedide henüz sayfa yok.')).toBeVisible();
  await expect(madde).toHaveCount(0);
  await page.goto(adres!);
  await expect(page.getByText(/Aradığınız ansiklopedi sayfası henüz oluşturulmamış/)).toBeVisible();
  await ekranGoruntusu(page, bilgi, 'ansiklopedi-sayfa-yok');
});

test('ansiklopedi sağlık kontrolünü başlatır, bulguyu açar', async ({ page }, bilgi) => {
  await projeSohbetineYaz(page, 'arsiv', 'Dirlik maddelerini hazırla', 'İki ansiklopedi taslağı hazır.');
  await aramaDizininiGuncelle(page.request);
  await page.goto('/ansiklopedi');
  await page.getByRole('link', { name: /Ansiklopedi sağlığı/ }).click();
  await expect(page.getByText('Henüz kontrol yapılmadı.')).toBeVisible();
  const yanit = await yazmaYaniti(page, '/api/bakim/calistir', () =>
    page.getByRole('button', { name: 'Şimdi kontrol et' }).click());
  expect(yanit.status()).toBe(202);
  await expect(page.getByText(/Kontrol sırada|Kontrol sıraya alındı/)).toBeVisible();
  await kontrol('isleri-calistir');
  await expect(page.getByText('Kontrol tamamlandı.')).toBeVisible();
  await expect(page.getByText('2 sayfa kontrol edildi')).toBeVisible();
  await expect(page.getByText('Eksik defter bağlantısı için kaynak kontrolü gerekiyor.')).toBeVisible();
  const kirikBaglantilar = page.getByRole('heading', { name: /Kırık bağlantılar/ });
  await expect(kirikBaglantilar).toBeVisible();
  await ekranGoruntusu(page, bilgi, 'ansiklopedi-sagligi');
  await kirikBaglantilar.locator('..').getByRole('link', { name: 'Tımar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Tımar', exact: true })).toBeVisible();
});

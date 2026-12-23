import { expect, test } from '../yardimcilar/fixture';
import { projeOlustur } from '../yardimcilar/api';
import { temaSec } from '../yardimcilar/arayuz';
import { senaryoSec } from '../yardimcilar/kontrol';
import { ekranGoruntusuAl, sohbetAcVeGonder, sohbetteGonder } from '../yardimcilar/yazim';

const senaryo = new URL('../senaryolar/yazim-masasi.json', import.meta.url);

test.beforeEach(async () => {
  await senaryoSec(senaryo);
});

test('yazım projesi oluşturur, boş durumları ve /yazim/:id yolunu doğrular', async ({ page }) => {
  await page.goto('/projeler');
  await page.getByRole('button', { name: 'Yeni proje', exact: true }).first().click();
  const diyalog = page.getByRole('dialog', { name: 'Yeni proje' });
  await diyalog.getByRole('textbox', { name: 'Proje adı' }).fill('Osmanlı Tımar');
  await diyalog.getByRole('group', { name: 'Tür' }).getByRole('button', { name: 'Yazım' }).click();
  await diyalog.getByRole('button', { name: 'Projeyi oluştur' }).click();

  // Oluşturunca doğrudan proje detayına gidilir.
  await expect(page.getByRole('heading', { name: 'Osmanlı Tımar' })).toBeVisible();

  await page.getByRole('link', { name: /Yazım masası/i }).first().click();
  await expect(page).toHaveURL(/\/projeler\/osmanli-timar\/yazim$/);

  const stilDiyalog = page.getByRole('dialog', { name: 'Atıf stilini seç' });
  await expect(stilDiyalog).toBeVisible();
  await stilDiyalog.getByRole('button', { name: 'Daha sonra' }).click();
  await expect(stilDiyalog).toBeHidden();

  await expect(page.getByText('Yazım projesinin planını ve ilk bölümü oluşturmak için proje sohbetini aç.')).toBeVisible();
  await expect(page.getByText('Henüz kaydedilmiş bir karar yok.')).toBeVisible();
  await expect(page.getByText('Proje kartında bekleyen bir karar yok.')).toBeVisible();

  await page.getByRole('button', { name: 'Proje planı', exact: true }).click();
  await expect(page.getByText('Proje planını sohbetinde oluşturabilirsin.')).toBeVisible();

  await page.getByRole('button', { name: 'Sürümler', exact: true }).click();
  await expect(page.getByText('Sürüm geçmişini görmek için bir bölüm oluştur.')).toBeVisible();

  // Kısa yol /yazim/:id de aynı yazım masasını açar
  await page.goto('/yazim/osmanli-timar');
  await expect(page.getByRole('dialog', { name: 'Atıf stilini seç' })).toBeVisible();
  await page.getByRole('button', { name: 'Daha sonra' }).click();
  await expect(page.getByRole('heading', { name: 'Osmanlı Tımar' })).toBeVisible();

  // Var olmayan yazım projesi hata durumu
  await page.goto('/projeler/olmayan-yazim/yazim');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('link', { name: '← Projeye dön' })).toBeVisible();
});

test('aşamalar, karar defteri, paragraf köken çipleri, düzenleme ve kelime sayısını sınar', async ({ page, request }, testInfo) => {
  await projeOlustur(request, 'osmanli-timar', 'Osmanlı Tımar', 'yazim');
  await sohbetAcVeGonder(page, 'osmanli-timar', 'Yazım sohbeti', 'Yazım projesini kur');

  await page.goto('/projeler/osmanli-timar/yazim');
  const stilDiyalog = page.getByRole('dialog', { name: 'Atıf stilini seç' });
  await expect(stilDiyalog).toBeVisible();
  await stilDiyalog.getByRole('radio', { name: 'İSNAD 2' }).check();
  await stilDiyalog.getByRole('button', { name: 'Atıf stilini kaydet' }).click();
  await expect(stilDiyalog).toBeHidden();

  // Aşamalar ve aktif adım
  const asamalar = page.getByRole('list', { name: 'Aşamalar' });
  await expect(asamalar.locator('li[aria-current="step"]')).toContainText('5 · Yazım');
  await expect(asamalar.locator('li[data-tamam="true"]')).toHaveCount(5);

  // Karar defteri ve sağ panel yardımcıları
  await expect(page.getByRole('heading', { name: 'Karar defteri · 3' })).toBeVisible();
  await page.getByText('Tümünü aç').click();
  await expect(page.getByText('Başbakanlık Osmanlı Arşivi 438 numaralı muhasebe defteri temel alınacak.')).toBeVisible();
  await expect(page.getByText('1530 muhasebe icmal defteri ikinci bölüme dahil edilecek mi?')).toBeVisible();
  await expect(page.getByText('Tahrir Defteri Notları')).toBeVisible();

  // Paragraf köken çipleri: Sen ve YZ · onaylı
  const harita = page.locator('.yazim-harita');
  await expect(harita.locator('.yazim-koken').nth(0)).toHaveText('Sen');
  await expect(harita.locator('.yazim-koken').nth(1)).toHaveText('YZ · onaylı');

  const ilkKelimeMetni = await page.locator('.yazim-baslik span').textContent();
  const ilkKelime = Number((ilkKelimeMetni ?? '').match(/\d+/)?.[0] ?? 0);
  expect(ilkKelime).toBeGreaterThan(20);

  // Açık tema ekran görüntüsü
  await ekranGoruntusuAl(page, testInfo, 'yazim-masasi-acik');

  // Editör araç çubuğu (Kalın, Geri al, Yinele), önizleme, YZ paragrafını düzenleme -> Karma, yeni paragraf -> Sen
  const editor = page.getByRole('textbox', { name: 'Bölüm metni' });
  const mevcutMetin = await editor.inputValue();
  const guncelMetin = mevcutMetin
    .replace('zengin veriler sunar.', 'zengin ve karşılaştırılabilir veriler sunar.')
    + '\n\nBu üçüncü paragraf doğrudan araştırmacı tarafından kaleme alınmıştır.';

  await editor.fill(guncelMetin);
  await expect(page.getByRole('button', { name: 'Düzenlemeyi geri al' })).toBeVisible();

  // Önizleme / Düzenle geçişi
  await page.getByRole('button', { name: 'Önizle', exact: true }).click();
  await expect(page.getByText('doğrudan araştırmacı tarafından kaleme alınmıştır.')).toBeVisible();
  await page.getByRole('button', { name: 'Düzenle', exact: true }).click();

  // Kaydet
  await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await expect(page.getByText('Bölüm kaydedildi.')).toBeVisible();

  // Köken çipleri güncellendi: Sen, Karma, Sen
  await expect(harita.locator('.yazim-koken').nth(0)).toHaveText('Sen');
  await expect(harita.locator('.yazim-koken').nth(1)).toHaveText('Karma');
  await expect(harita.locator('.yazim-koken').nth(2)).toHaveText('Sen');

  // Kelime sayısı arttı
  const yeniKelimeMetni = await page.locator('.yazim-baslik span').textContent();
  const yeniKelime = Number((yeniKelimeMetni ?? '').match(/\d+/)?.[0] ?? 0);
  expect(yeniKelime).toBeGreaterThan(ilkKelime);

  // Bölüm değiştirme
  await page.getByRole('combobox', { name: 'Bölümler' }).selectOption('02-yontem.md');
  await expect(page.getByRole('heading', { name: 'Bölüm 2 · Yöntem ve Kaynaklar' })).toBeVisible();

  // Koyu temada yazım masası ekran görüntüsü
  await page.goto('/');
  await temaSec(page, 'Koyu');
  await page.goto('/projeler/osmanli-timar/yazim');
  await expect(page.getByRole('heading', { name: 'Bölüm 1 · Giriş' })).toBeVisible();
  await ekranGoruntusuAl(page, testInfo, 'yazim-masasi-koyu');
});

test('ortak yazım (paragraf planı ve öneri), eleştiri isteği ve koruma kurallarını sınar', async ({ page, request }) => {
  test.setTimeout(60_000);
  await projeOlustur(request, 'osmanli-timar', 'Osmanlı Tımar', 'yazim');
  await sohbetAcVeGonder(page, 'osmanli-timar', 'Ortak yazım', 'Yazım projesini kur');

  // Atıf stilini İSNAD 2 seç
  await page.goto('/projeler/osmanli-timar/yazim');
  const stilDiyalog = page.getByRole('dialog', { name: 'Atıf stilini seç' });
  await stilDiyalog.getByRole('radio', { name: 'İSNAD 2' }).check();
  await stilDiyalog.getByRole('button', { name: 'Atıf stilini kaydet' }).click();
  await expect(stilDiyalog).toBeHidden();

  // Sohbete geçip paragraf planı ve öneri paragraf iste
  await page.getByRole('link', { name: 'Proje sohbetini aç' }).click();
  await sohbetteGonder(page, 'Paragraf planı ve öneri');

  // Yazım masasına dönüp paragraf planı kartını ve yeni YZ paragrafını doğrula
  await page.goto('/projeler/osmanli-timar/yazim');
  await expect(page.getByRole('heading', { name: 'Sohbetteki paragraf planı' })).toBeVisible();
  await expect(page.getByText('Tımar gelirlerinin kayıt düzeni merkezi denetimi yansıtır.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Planı sohbette onayla' })).toBeVisible();
  const harita = page.locator('.yazim-harita');
  await expect(harita.locator('.yazim-koken')).toHaveCount(3);
  await expect(harita.locator('.yazim-koken').nth(2)).toHaveText('YZ · onaylı');

  // Eleştiri ve atıf denetimi
  await page.getByText('Eleştiri ve atıf denetimi').click();
  await page.getByRole('link', { name: 'Sohbette inceleme iste' }).click();
  await sohbetteGonder(page, 'Eleştiri ve atıf denetimi', { degisiklikBekle: false });
  await expect(page.getByText(/Danışman gözüyle iki öneri/)).toBeVisible();

  // Koruma kuralı 1: Ajan kullanıcının seçtiği atıf stilini (isnad -> apa) değiştiremez
  await sohbetteGonder(page, 'Stil koruma sınaması');
  await page.goto('/projeler/osmanli-timar/yazim');
  await page.getByRole('button', { name: 'Çıktı al', exact: true }).click();
  await expect(page.getByText('Atıf stili · İSNAD 2')).toBeVisible();

  // Koruma kuralı 2: Ajan kullanıcının paragrafını (yazan:kullanici) değiştirdiğinde değişiklik kartından geri alınabilir
  await page.getByRole('link', { name: 'Proje sohbetini aç' }).click();
  const kart = await sohbetteGonder(page, 'Kullanıcı paragrafını değiştir', { onayla: false });
  await expect(kart!).toBeVisible();
  await kart!.getByRole('button', { name: 'Geri al', exact: true }).click();
  await kart!.getByRole('button', { name: 'Evet, geri al' }).click();
  await expect(page.getByText('Değişiklikler geri alındı')).toBeVisible();

  await page.goto('/projeler/osmanli-timar/yazim');
  await expect(page.getByRole('textbox', { name: 'Bölüm metni' }))
    .toHaveValue(/Osmanlı tımar sistemi, klasik dönem boyunca/);
});

test('proje planı, kaynakça içe aktarma, atıf ekleme, sürümler ve beyan taslağını sınar', async ({ page, request }) => {
  await projeOlustur(request, 'osmanli-timar', 'Osmanlı Tımar', 'yazim');
  await sohbetAcVeGonder(page, 'osmanli-timar', 'Plan ve kaynakça', 'Yazım projesini kur');

  await page.goto('/projeler/osmanli-timar/yazim');
  const stilDiyalog = page.getByRole('dialog', { name: 'Atıf stilini seç' });
  await stilDiyalog.getByRole('radio', { name: 'İSNAD 2' }).check();
  await stilDiyalog.getByRole('button', { name: 'Atıf stilini kaydet' }).click();
  await expect(stilDiyalog).toBeHidden();

  // Proje planı sekmesi
  await page.getByRole('button', { name: 'Proje planı', exact: true }).click();
  await expect(page.getByText('XVI. yüzyıl Anadolu tahrir defterlerinde tımar gelirlerinin dağılımı nasıl değişmiştir?')).toBeVisible();
  await expect(page.getByText(/1520-1580 arasında Anadolu eyaletindeki tımar gelirleri/)).toBeVisible();

  // Kaynakça sekmesi: literatür matrisi + bağlı kaynak + geçersiz DOI doğrulama hatası
  await page.getByRole('button', { name: 'Kaynakça', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Literatür matrisi' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Nüfus artışı ve gelir dağılımı' })).toBeVisible();
  await expect(page.getByRole('link', { name: /The Ottoman Empire/ })).toBeVisible();

  await page.getByLabel('Kaynak ekleme yöntemi').selectOption('doi');
  await page.getByLabel('DOI', { exact: true }).fill('gecersiz-doi');
  await page.getByRole('button', { name: 'Künyeyi bul ve ekle', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Geçerli bir DOI girin.');

  // Yazım sekmesine dönüp atıf ekle ve kaydet (sürüm geçmişi oluştur)
  await page.getByRole('button', { name: 'Yazım', exact: true }).click();
  await page.getByRole('button', { name: 'Atıf ekle', exact: true }).click();
  await page.getByRole('combobox', { name: 'Kaynak', exact: true }).selectOption('inalcik1973');
  await page.getByRole('textbox', { name: 'Sayfa', exact: true }).fill('12');
  await page.getByRole('button', { name: 'Metne ekle', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Bölüm metni' })).toHaveValue(/\[@inalcik1973, s\. 12\]/);
  await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await expect(page.getByText('Bölüm kaydedildi.')).toBeVisible();

  // Sürümler sekmesi: karşılaştır ve önceki sürüme dön
  await page.getByRole('button', { name: 'Sürümler', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sürüm geçmişi' })).toBeVisible();
  await page.getByRole('button', { name: 'Karşılaştır', exact: true }).click();
  await expect(page.getByLabel('Sürüm farkı')).toBeVisible();
  await expect(page.getByLabel('Sürüm farkı')).toContainText('inalcik1973');

  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Önceki sürüme dön', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Önceki sürüme dönüldü.' })).toBeVisible();
  await expect(page.getByText(/Bölümün önceki sürümüne dönüldü/)).toBeVisible();

  // Çıktı al sekmesi: beyan taslağı ve geçersiz şablon hata durumu
  await page.getByRole('button', { name: 'Çıktı al', exact: true }).click();
  await page.getByRole('button', { name: 'Beyan taslağını getir', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Yapay zekâ kullanım beyanı taslağı' }))
    .toHaveValue(/paragrafın 1 tanesi yapay zekâ tarafından/);

  await page.getByLabel('Üniversitenin Word şablonunu yükle').setInputFiles({
    name: 'bozuk.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('geçersiz', 'utf-8'),
  });
  await expect(page.getByRole('alert')).toContainText('Geçerli bir Word şablonu seç.');
});

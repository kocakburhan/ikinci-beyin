import type { Page } from '@playwright/test';
import { expect, test } from '../yardimcilar/fixture';
import { projeOlustur } from '../yardimcilar/api';
import { senaryoSec } from '../yardimcilar/kontrol';
import {
  BUGUN_GUN,
  ekranGoruntusuAl,
  etkinlikOlusturApi,
  gorevOlusturApi,
  hedefOlusturApi,
  takvimSaatiniSabitle,
  telefonMu,
} from '../yardimcilar/genel';

const takvimSenaryosu = new URL('../senaryolar/genel-takvim.json', import.meta.url);

function gunEkle(gun: string, adet: number): string {
  const [yil, ay, gunNo] = gun.split('-').map(Number);
  const tarih = new Date(Date.UTC(yil, ay - 1, gunNo + adet));
  return tarih.toISOString().slice(0, 10);
}

function haftaBasi(gun: string): string {
  const [yil, ay, gunNo] = gun.split('-').map(Number);
  const tarih = new Date(Date.UTC(yil, ay - 1, gunNo));
  const haftaninGunu = (tarih.getUTCDay() + 6) % 7;
  return gunEkle(gun, -haftaninGunu);
}

async function sutunNoktasi(
  page: Page,
  gun: string,
  saat: string,
): Promise<{ x: number; y: number }> {
  const sutun = page.locator(`[data-hafta-gun="${gun}"]`);
  await expect(sutun).toBeVisible();
  const kutu = await sutun.boundingBox();
  expect(kutu).not.toBeNull();
  const [saatNo, dakikaNo] = saat.split(':').map(Number);
  const saatDk = saatNo * 60 + dakikaNo;
  return {
    x: kutu!.x + kutu!.width / 2,
    y: kutu!.y + (saatDk / 1440) * kutu!.height,
  };
}

async function haftaSonrakiTikla(page: Page, telefon: boolean): Promise<void> {
  const mevcutTarih = new URL(page.url()).searchParams.get('tarih');
  if (!mevcutTarih) throw new Error('Adreste tarih parametresi yok.');
  const yeniTarih = gunEkle(mevcutTarih, telefon ? 3 : 7);
  const beklenenIlkGun = telefon ? yeniTarih : haftaBasi(yeniTarih);
  await page.getByRole('button', { name: 'Sonraki', exact: true }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get('tarih')).toBe(yeniTarih);
  await expect
    .poll(() => page.locator('[data-hafta-gun]').first().getAttribute('data-hafta-gun'))
    .toBe(beklenenIlkGun);
}

async function haftaGununeGit(page: Page, telefon: boolean, hedefGun: string): Promise<void> {
  const sutun = page.locator(`[data-hafta-gun="${hedefGun}"]`);
  for (let i = 0; i < 14; i += 1) {
    if ((await sutun.count()) > 0) {
      await expect(sutun).toBeVisible();
      return;
    }
    await haftaSonrakiTikla(page, telefon);
  }
  await expect(sutun).toBeVisible();
}

async function planlanacaklarBolumu(page: Page, telefon: boolean) {
  if (!telefon) return page.getByRole('region', { name: 'Planlanacaklar' });
  await page.getByRole('button', { name: 'Planlanacaklar', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Günü planla' });
  await expect(dialog).toBeVisible();
  return dialog.getByRole('region', { name: 'Planlanacaklar' });
}

test('görünümler arasında geçiş ve ileri-geri tarih gezinme çalışır', { tag: '@telefon' }, async ({ page }, testInfo) => {
  await takvimSaatiniSabitle(page);
  await page.goto('/takvim');

  const telefon = telefonMu(testInfo);
  const sekmeler = page.getByRole('tablist', { name: 'Takvim görünümleri' });

  // Varsayılan görünüm: telefonda Gün, tablette Hafta
  await expect(
    sekmeler.getByRole('tab', { name: telefon ? 'Gün' : 'Hafta' }),
  ).toHaveAttribute('aria-selected', 'true');

  // Gün görünümü + ileri/geri/Bugün gezinme
  await sekmeler.getByRole('tab', { name: 'Gün' }).click();
  await expect(page.getByRole('heading', { level: 2, name: /10 Aralık/ })).toBeVisible();
  await ekranGoruntusuAl(page, testInfo, 'takvim-bugun');

  await page.getByRole('button', { name: 'Sonraki' }).click();
  await expect(page.getByRole('heading', { level: 2, name: /11 Aralık/ })).toBeVisible();
  await page.getByRole('button', { name: 'Önceki' }).click();
  await page.getByRole('button', { name: 'Önceki' }).click();
  await expect(page.getByRole('heading', { level: 2, name: /9 Aralık/ })).toBeVisible();
  await page.getByRole('button', { name: 'Bugün', exact: true }).click();
  await expect(page.getByRole('heading', { level: 2, name: /10 Aralık/ })).toBeVisible();

  // Hafta görünümü + ileri/geri/Bugün
  await sekmeler.getByRole('tab', { name: 'Hafta' }).click();
  await expect(page.getByRole('heading', { level: 2, name: '7–13 Aralık' })).toBeVisible();
  await ekranGoruntusuAl(page, testInfo, 'takvim-hafta');

  if (telefon) {
    const gunBasliklari = page.getByRole('row').getByRole('button');
    await expect(gunBasliklari.first()).toContainText('10');
    await page.getByRole('button', { name: 'Sonraki' }).click();
    await expect(gunBasliklari.first()).toContainText('13');
    await expect(page.getByRole('heading', { level: 2, name: '7–13 Aralık' })).toBeVisible();
    await page.getByRole('button', { name: 'Önceki' }).click();
    await expect(gunBasliklari.first()).toContainText('10');
    await expect(page.getByRole('heading', { level: 2, name: '7–13 Aralık' })).toBeVisible();
  } else {
    await page.getByRole('button', { name: 'Sonraki' }).click();
    await expect(page.getByRole('heading', { level: 2, name: '14–20 Aralık' })).toBeVisible();
    await page.getByRole('button', { name: 'Önceki' }).click();
    await expect(page.getByRole('heading', { level: 2, name: '7–13 Aralık' })).toBeVisible();
  }

  // Ay görünümü + ileri/geri/Bugün
  await sekmeler.getByRole('tab', { name: 'Ay' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Aralık 2026' })).toBeVisible();
  await ekranGoruntusuAl(page, testInfo, 'takvim-ay');

  await page.getByRole('button', { name: 'Sonraki' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Ocak 2027' })).toBeVisible();
  await page.getByRole('button', { name: 'Bugün', exact: true }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Aralık 2026' })).toBeVisible();

  // Görevler ve Hedefler sekmeleri (tarih gezinme gizli)
  await sekmeler.getByRole('tab', { name: 'Görevler' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Görevler' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sonraki' })).toHaveCount(0);

  await sekmeler.getByRole('tab', { name: 'Hedefler' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Hedefler' })).toBeVisible();
});

test('ayrıntılı düzenleyici ile görev, adımlar, süzgeçler, geciken taşıma ve silme çalışır', async ({
  page,
  request,
}, testInfo) => {
  await projeOlustur(request, 'osmanli-ii', 'Osmanlı Tarihi II', 'ders');
  // Geciken görev ve tarihsiz görev önkoşulu
  await gorevOlusturApi(request, {
    baslik: 'Geciken kaynak taraması',
    gun: '2026-12-08',
    proje: 'osmanli-ii',
  });
  await gorevOlusturApi(request, {
    baslik: 'Kütüphane fişlerini düzenle',
  });

  await takvimSaatiniSabitle(page);
  await page.goto('/takvim?gorunum=gorevler&tarih=2026-12-10');
  const icerik = page.getByRole('region', { name: 'Takvim içeriği' });

  // Ayrıntılı düzenleyiciyi aç ve boş başlık hatasını gör
  await icerik.getByRole('button', { name: 'Görev ekle', exact: true }).click();
  const duzenleyici = page.getByRole('dialog', { name: 'Yeni görev' });
  await expect(duzenleyici).toBeVisible();
  await duzenleyici.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await expect(duzenleyici.getByRole('alert')).toHaveText('Başlık boş olamaz.');

  // Görev + adımlar ekle
  await duzenleyici.getByLabel('Başlık').fill('Mohaç bölümünü oku');
  await duzenleyici.getByLabel('Açıklama').fill('İnalcık s. 100-140.');
  await duzenleyici.getByLabel('Yeni adım').fill('İlk 20 sayfa');
  await duzenleyici.getByRole('button', { name: 'Adım ekle' }).click();
  await duzenleyici.getByLabel('Yeni adım').fill('Not çıkar');
  await duzenleyici.getByRole('button', { name: 'Adım ekle' }).click();
  await duzenleyici.getByLabel('Yeni adım').fill('Silinecek adım');
  await duzenleyici.getByRole('button', { name: 'Adım ekle' }).click();
  await duzenleyici.getByRole('button', { name: 'Adımı sil: Silinecek adım' }).click();
  await duzenleyici.getByLabel('Adımı tamamla: İlk 20 sayfa').check();

  await duzenleyici.getByLabel('Gün', { exact: true }).fill(BUGUN_GUN);
  await duzenleyici.getByLabel('Saat', { exact: true }).fill('11:00');
  await duzenleyici.getByRole('button', { name: '60 dk', exact: true }).click();
  await duzenleyici.getByLabel('Proje', { exact: true }).selectOption('osmanli-ii');
  await duzenleyici.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await expect(duzenleyici).toHaveCount(0);

  // Görevler görünümünde adım oranı (1/2) ve proje çipi görünür
  await expect(icerik.getByRole('button', { name: 'Mohaç bölümünü oku', exact: true })).toBeVisible();
  await expect(icerik.getByText('1/2')).toBeVisible();
  await ekranGoruntusuAl(page, testInfo, 'takvim-gorevler');

  // Süzgeçler ve gruplama
  const suzgecler = page.getByRole('tablist', { name: 'Görev süzgeçleri' });
  await suzgecler.getByRole('tab', { name: 'Geciken', exact: true }).click();
  await expect(icerik.getByText('Geciken kaynak taraması')).toBeVisible();
  await expect(icerik.getByRole('button', { name: 'Mohaç bölümünü oku', exact: true })).toHaveCount(0);

  await suzgecler.getByRole('tab', { name: 'Tarihsiz', exact: true }).click();
  await expect(icerik.getByText('Kütüphane fişlerini düzenle')).toBeVisible();
  await expect(icerik.getByRole('button', { name: 'Mohaç bölümünü oku', exact: true })).toHaveCount(0);

  await suzgecler.getByRole('tab', { name: 'Bugün', exact: true }).click();
  await expect(icerik.getByRole('button', { name: 'Mohaç bölümünü oku', exact: true })).toBeVisible();

  await suzgecler.getByRole('tab', { name: 'Tümü', exact: true }).click();
  await page.getByLabel('Proje süzgeci').selectOption('osmanli-ii');
  await expect(icerik.getByRole('button', { name: 'Mohaç bölümünü oku', exact: true })).toBeVisible();
  await expect(icerik.getByText('Kütüphane fişlerini düzenle')).toHaveCount(0);
  await page.getByLabel('Proje süzgeci').selectOption('');

  await page.getByRole('button', { name: 'Projeye göre' }).click();
  await expect(icerik.getByRole('heading', { name: 'Osmanlı Tarihi II' })).toBeVisible();
  await expect(icerik.getByRole('heading', { name: 'Projesiz' })).toBeVisible();
  await page.getByRole('button', { name: 'Tarihe göre' }).click();

  // Görevi düzenle ve sonra sil
  await icerik.getByRole('button', { name: 'Mohaç bölümünü oku', exact: true }).click();
  const duzenleDiyalog = page.getByRole('dialog', { name: 'Görevi düzenle' });
  await duzenleDiyalog.getByLabel('Başlık').fill('Mohaç bölümünü derinlemesine oku');
  await duzenleDiyalog.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await expect(duzenleDiyalog).toHaveCount(0);
  await expect(
    icerik.getByRole('button', { name: 'Mohaç bölümünü derinlemesine oku', exact: true }),
  ).toBeVisible();

  await icerik
    .getByRole('button', { name: 'Mohaç bölümünü derinlemesine oku', exact: true })
    .click();
  await expect(duzenleDiyalog).toBeVisible();
  await duzenleDiyalog.getByRole('button', { name: 'Sil', exact: true }).click();
  await duzenleDiyalog.getByRole('alertdialog', { name: 'Silme onayı' }).getByRole('button', { name: 'Evet, sil' }).click();
  await expect(duzenleDiyalog).toHaveCount(0);
  await expect(
    icerik.getByRole('button', { name: 'Mohaç bölümünü derinlemesine oku', exact: true }),
  ).toHaveCount(0);

  // Gün görünümünde geciken görevi "Bugüne al" ile bugüne taşı
  await page.getByRole('tablist', { name: 'Takvim görünümleri' }).getByRole('tab', { name: 'Gün' }).click();
  const gecikenBolum = page.getByRole('region', { name: 'Gecikenler' });
  await expect(gecikenBolum.getByText('Geciken kaynak taraması')).toBeVisible();
  await gecikenBolum.getByRole('button', { name: 'Bugüne al' }).click();
  await expect(
    page.getByRole('region', { name: 'Günün akışı' }).getByText('Geciken kaynak taraması'),
  ).toBeVisible();
});

test('tekrarlanan etkinlik oluşturma, bu gün düzenleme ve bu/tümü kapsamıyla silme çalışır', { tag: '@telefon' }, async ({
  page,
}, testInfo) => {
  const telefon = telefonMu(testInfo);
  await takvimSaatiniSabitle(page);
  await page.goto('/takvim?gorunum=hafta&tarih=2026-12-10');

  // Hızlı ekle -> Ayrıntılı -> Etkinlik oluştur (haftalık tekrarlı)
  await page.getByRole('button', { name: 'Yeni ekle', exact: true }).click();
  const hizli = page.getByRole('dialog', { name: 'Hızlı ekle' });
  await hizli.getByRole('button', { name: 'Etkinlik', exact: true }).click();
  await hizli.getByRole('button', { name: 'Ayrıntılı düzenle', exact: true }).click();

  const duzenleyici = page.getByRole('dialog', { name: 'Yeni etkinlik' });
  await expect(duzenleyici).toBeVisible();
  await duzenleyici.getByLabel('Başlık').fill('Osmanlı Tarihi II Dersi');
  const tumGun = duzenleyici.getByRole('switch', { name: 'Tüm gün' });
  await expect(tumGun).toHaveAttribute('aria-checked', 'true');
  await tumGun.click();
  await expect(tumGun).toHaveAttribute('aria-checked', 'false');
  await duzenleyici.getByLabel('Gün', { exact: true }).fill('2026-12-10');
  await duzenleyici.getByLabel('Başlangıç').fill('10:00');
  await duzenleyici.getByLabel('Bitiş').fill('12:00');
  await duzenleyici.getByLabel('Tekrar', { exact: true }).selectOption('haftalik');
  await duzenleyici.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await expect(duzenleyici).toHaveCount(0);

  // Bu haftada Perşembe gününde görünür
  const persembe = page.locator('[data-hafta-gun="2026-12-10"]');
  await expect(persembe.getByRole('button', { name: /Osmanlı Tarihi II Dersi/ })).toBeVisible();

  // Yalnızca bu günü düzenle ("Yalnızca bu gün" kapsamı)
  await persembe.getByRole('button', { name: /Osmanlı Tarihi II Dersi/ }).click();
  const duzenleDiyalog = page.getByRole('dialog', { name: 'Etkinliği düzenle' });
  await duzenleDiyalog.getByLabel('Başlık').fill('Osmanlı Tarihi II — Konuk Hoca');
  await duzenleDiyalog.getByRole('button', { name: 'Kaydet', exact: true }).click();

  const kapsamKaydet = duzenleDiyalog.getByRole('alertdialog', { name: 'Tekrarlı etkinlik kapsamı' });
  await expect(kapsamKaydet).toBeVisible();
  await kapsamKaydet.getByRole('button', { name: 'Yalnızca bu gün' }).click();
  await expect(duzenleDiyalog).toHaveCount(0);
  await expect(persembe.getByRole('button', { name: /Osmanlı Tarihi II — Konuk Hoca/ })).toBeVisible();

  // Sonraki haftada orijinal başlık korunmuş olmalı
  await haftaGununeGit(page, telefon, '2026-12-17');
  const sonrakiPersembe = page.locator('[data-hafta-gun="2026-12-17"]');
  await expect(sonrakiPersembe.getByRole('button', { name: /Osmanlı Tarihi II Dersi/ })).toBeVisible();

  // Sonraki haftadan yalnızca o günü sil ("Yalnızca bu gün")
  await sonrakiPersembe.getByRole('button', { name: /Osmanlı Tarihi II Dersi/ }).click();
  await expect(duzenleDiyalog).toBeVisible();
  await duzenleDiyalog.getByRole('button', { name: 'Sil', exact: true }).click();
  const kapsamSil = duzenleDiyalog.getByRole('alertdialog', { name: 'Tekrarlı etkinlik silme kapsamı' });
  await expect(kapsamSil).toBeVisible();
  await kapsamSil.getByRole('button', { name: 'Yalnızca bu gün' }).click();
  await expect(duzenleDiyalog).toHaveCount(0);
  await expect(sonrakiPersembe.getByRole('button', { name: /Osmanlı Tarihi II Dersi/ })).toHaveCount(0);

  // İki hafta sonrasına git ve "Tümü" ile tüm seriyi sil
  await haftaGununeGit(page, telefon, '2026-12-24');
  const ucuncuPersembe = page.locator('[data-hafta-gun="2026-12-24"]');
  await expect(ucuncuPersembe.getByRole('button', { name: /Osmanlı Tarihi II Dersi/ })).toBeVisible();
  await ucuncuPersembe.getByRole('button', { name: /Osmanlı Tarihi II Dersi/ }).click();
  await duzenleDiyalog.getByRole('button', { name: 'Sil', exact: true }).click();
  await duzenleDiyalog
    .getByRole('alertdialog', { name: 'Tekrarlı etkinlik silme kapsamı' })
    .getByRole('button', { name: 'Tümü' })
    .click();
  await expect(duzenleDiyalog).toHaveCount(0);
  await expect(ucuncuPersembe.getByRole('button', { name: /Osmanlı Tarihi II Dersi/ })).toHaveCount(0);
});

test('hedef oluşturma, elle ilerleme, görev bağlı ilerleme, bırakma ve silme çalışır', async ({
  page,
  request,
}, testInfo) => {
  const gorevHedefi = await hedefOlusturApi(request, {
    baslik: 'Vize konuları tamamlansın',
    donem: 'hafta',
    baslangic: '2026-12-07',
    bitis: '2026-12-13',
    olcu: 'gorev',
  });
  await gorevOlusturApi(request, {
    baslik: 'Vize 1. hafta tekrarı',
    gun: BUGUN_GUN,
    hedef: gorevHedefi.id,
  });
  await gorevOlusturApi(request, {
    baslik: 'Vize 2. hafta tekrarı',
    gun: BUGUN_GUN,
    hedef: gorevHedefi.id,
  });

  await takvimSaatiniSabitle(page);
  await page.goto('/takvim?gorunum=hedefler&tarih=2026-12-10');

  // Elle ölçülü yeni hedef oluştur
  await page.getByRole('button', { name: '+ Hedef', exact: true }).click();
  const duzenleyici = page.getByRole('dialog', { name: 'Yeni hedef' });
  await duzenleyici.getByLabel('Başlık').fill('10 makale özeti');
  await duzenleyici.getByLabel('Ölçü').selectOption('elle');
  await duzenleyici.getByLabel('Hedef (adet)').fill('10');
  await duzenleyici.getByLabel('İlerleme (adet)').fill('2');
  await duzenleyici.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await expect(duzenleyici).toHaveCount(0);

  await expect(page.getByText('10 makale özeti')).toBeVisible();
  await expect(page.getByText('2 / 10')).toBeVisible();
  await ekranGoruntusuAl(page, testInfo, 'takvim-hedefler');

  // + ve - düğmeleriyle elle ilerleme güncelle
  await page.getByRole('button', { name: 'İlerlemeyi artır' }).click();
  await expect(page.getByText('3 / 10')).toBeVisible();
  await expect(page.getByRole('progressbar', { name: '10 makale özeti ilerleme' })).toHaveAttribute(
    'aria-valuenow',
    '30',
  );
  await page.getByRole('button', { name: 'İlerlemeyi azalt' }).click();
  await expect(page.getByText('2 / 10')).toBeVisible();

  // Görev ölçülü hedefte bağlı görevleri açıp birini tamamla -> 1/2 görev
  await expect(page.getByText('0/2 görev')).toBeVisible();
  await page.getByRole('button', { name: /Bağlı görevler \(2\)/ }).click();
  await page.getByRole('checkbox', { name: 'Vize 1. hafta tekrarı tamamla' }).click();
  await expect(page.getByText('1/2 görev')).toBeVisible();

  // "10 makale özeti" hedefini Bırak -> Biten / bırakılan bölümüne geçer
  const makaleKarti = page.getByRole('heading', { name: '10 makale özeti' }).locator('..');
  await makaleKarti.getByRole('button', { name: 'Bırak', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Biten / bırakılan' })).toBeVisible();

  // Düzenleyiciden hedefi sil
  await page.getByRole('heading', { name: '10 makale özeti' }).click();
  const duzenleDiyalog = page.getByRole('dialog', { name: 'Hedefi düzenle' });
  await duzenleDiyalog.getByRole('button', { name: 'Sil', exact: true }).click();
  await duzenleDiyalog.getByRole('alertdialog', { name: 'Silme onayı' }).getByRole('button', { name: 'Evet, sil' }).click();
  await expect(page.getByRole('heading', { name: '10 makale özeti' })).toHaveCount(0);
});

test('tablette hafta ve ay görünümlerinde görev sürükle-bırak çalışır', async ({
  page,
  request,
}, testInfo) => {
  test.skip(telefonMu(testInfo), 'Sürükle-bırak tablet görünümünde sınanır.');

  await gorevOlusturApi(request, {
    baslik: 'Sürüklenen okuma',
    gun: '2026-12-10',
    saat: '10:00',
    sure: 60,
  });
  await etkinlikOlusturApi(request, {
    baslik: 'Seminer günü',
    tarih: '2026-12-10',
    baslangic: '14:00',
    bitis: '15:00',
  });

  await takvimSaatiniSabitle(page);
  await page.goto('/takvim?gorunum=hafta&tarih=2026-12-10');

  // Hafta görünümünde Perşembe'den Cuma'ya sürükle
  const persembe = page.locator('[data-hafta-gun="2026-12-10"]');
  const cuma = page.locator('[data-hafta-gun="2026-12-11"]');
  const blok = persembe.getByRole('button', { name: /Sürüklenen okuma/ });
  await expect(blok).toBeVisible();

  const blokKutu = await blok.boundingBox();
  const cumaKutu = await cuma.boundingBox();
  expect(blokKutu).not.toBeNull();
  expect(cumaKutu).not.toBeNull();

  await page.mouse.move(blokKutu!.x + blokKutu!.width / 2, blokKutu!.y + blokKutu!.height / 2);
  await page.mouse.down();
  await page.mouse.move(cumaKutu!.x + cumaKutu!.width / 2, blokKutu!.y + blokKutu!.height / 2, {
    steps: 10,
  });
  await page.mouse.up();

  await expect(cuma.getByRole('button', { name: /Sürüklenen okuma/ })).toBeVisible();
  await expect(persembe.getByRole('button', { name: /Sürüklenen okuma/ })).toHaveCount(0);

  // Ay görünümüne geç, güne dokunup detayı gör ve görevi Cumartesi'ye sürükle
  await page.getByRole('tablist', { name: 'Takvim görünümleri' }).getByRole('tab', { name: 'Ay' }).click();
  const cumaHucre = page.locator('[data-ay-gun="2026-12-11"]');
  const cumartesiHucre = page.locator('[data-ay-gun="2026-12-12"]');
  await expect(
    cumaHucre.getByRole('button', { name: /^(\d\d:\d\d )?Sürüklenen okuma$/ }),
  ).toBeVisible();

  const ayOge = cumaHucre.getByRole('button', { name: /^(\d\d:\d\d )?Sürüklenen okuma$/ });
  const ayOgeKutu = await ayOge.boundingBox();
  const cmtKutu = await cumartesiHucre.boundingBox();
  expect(ayOgeKutu).not.toBeNull();
  expect(cmtKutu).not.toBeNull();

  await page.mouse.move(ayOgeKutu!.x + ayOgeKutu!.width / 2, ayOgeKutu!.y + ayOgeKutu!.height / 2);
  await page.mouse.down();
  await page.mouse.move(cmtKutu!.x + cmtKutu!.width / 2, cmtKutu!.y + cmtKutu!.height / 2, {
    steps: 10,
  });
  await page.mouse.up();

  await expect(
    cumartesiHucre.getByRole('button', { name: /^(\d\d:\d\d )?Sürüklenen okuma$/ }),
  ).toBeVisible();
});

test('takvim sohbeti öneri yazar, öneriler tekil ve toplu onaylanıp reddedilir', { tag: '@telefon' }, async ({
  page,
}, testInfo) => {
  await senaryoSec(takvimSenaryosu);
  await takvimSaatiniSabitle(page);
  await page.goto('/takvim?gorunum=hafta&tarih=2026-12-10');

  const telefon = telefonMu(testInfo);
  await page.getByRole('button', { name: 'Takvim asistanı', exact: true }).click();
  const asistanDiyalogu = page.getByRole('dialog', { name: 'Takvim asistanı' });
  const asistanDugmesi = page.getByRole('button', {
    name: 'Bu haftayı planla',
    exact: true,
  });
  await expect(asistanDugmesi).toBeVisible();
  if ((await asistanDiyalogu.count()) > 0) {
    await ekranGoruntusuAl(page, testInfo, 'takvim-sohbet-alt-sayfa');
  }

  // Hazır çipe dokun -> sahte model 3 öneri yazar
  await asistanDugmesi.click();
  await expect(page.getByText(/Bu hafta için üç öneri hazırladım/)).toBeVisible();

  // "3 öneri bekliyor" çipi görünür; Asistan panelini kapatınca ana içerik engelsiz kalır
  const oneriCipi = page.getByRole('button', { name: '3 öneri bekliyor' });
  await expect(oneriCipi).toBeVisible();
  const asistanKapat = page.getByRole('button', { name: 'Asistanı kapat', exact: true });
  await asistanKapat.click();
  await expect(asistanKapat).toHaveCount(0);
  await oneriCipi.click();

  const panel = page.getByRole('dialog', { name: 'Bekleyen öneriler' });
  await expect(panel).toBeVisible();
  await expect(panel.getByText('Tımar kayıtlarını özetle')).toBeVisible();
  await expect(panel.getByText('Arşiv okuma oturumu')).toBeVisible();
  await expect(panel.getByText('4 arşiv belgesi çözümle')).toBeVisible();
  await ekranGoruntusuAl(page, testInfo, 'takvim-oneri-paneli');

  // Birini tekil onayla (Tımar kayıtlarını özetle)
  const gorevKarti = panel.locator('article').filter({ hasText: 'Tımar kayıtlarını özetle' });
  await gorevKarti.getByRole('button', { name: '✓ Ekle' }).click();
  await expect(panel.getByText('Tımar kayıtlarını özetle')).toHaveCount(0);

  // Birini tekil reddet (Arşiv okuma oturumu)
  const etkinlikKarti = panel.locator('article').filter({ hasText: 'Arşiv okuma oturumu' });
  await etkinlikKarti.getByRole('button', { name: '✕ İstemiyorum' }).click();
  await expect(panel.getByText('Arşiv okuma oturumu')).toHaveCount(0);

  // Kalanı toplu onayla ("Hepsini ekle")
  await panel.getByRole('button', { name: 'Hepsini ekle' }).click();
  await expect(panel.getByText('Şu an bekleyen öneri yok.')).toBeVisible();
  await panel.getByRole('button', { name: 'Öneri panelini kapat' }).click();
  await expect(page.getByRole('button', { name: /öneri bekliyor/ })).toHaveCount(0);

  // Onaylanan görev takvimde kalıcı, reddedilen etkinlik yok
  const persembe = page.locator('[data-hafta-gun="2026-12-10"]');
  await expect(persembe.getByRole('button', { name: /Tımar kayıtlarını özetle/ })).toBeVisible();
  await expect(persembe.getByRole('button', { name: /Arşiv okuma oturumu/ })).toHaveCount(0);
});

test('odak sayacı başlatılır, başka sayfada ve yenilemede sürer, küçültülür ve bitirilir', async ({
  page,
  request,
}, testInfo) => {
  await gorevOlusturApi(request, {
    baslik: 'Tanzimat fermanı notu',
    gun: BUGUN_GUN,
    sure: 45,
  });

  await takvimSaatiniSabitle(page);
  await page.goto('/takvim?gorunum=bugun&tarih=2026-12-10');

  await page
    .getByRole('region', { name: 'Günün akışı' })
    .getByRole('button', { name: 'Odaklan', exact: true })
    .click();
  const odakBandi = page.getByRole('region', { name: 'Odak sayacı' });
  await expect(odakBandi).toBeVisible();
  await expect(odakBandi).toContainText('Tanzimat fermanı notu');
  await ekranGoruntusuAl(page, testInfo, 'odak-bandi');

  // Odak penceresi: Duraklat ve Devam et
  await page.getByRole('button', { name: /Odak oturumu .*pencereyi aç/ }).click();
  const odakPenceresi = page.getByRole('dialog', { name: 'Odak oturumu' });
  await expect(odakPenceresi).toBeVisible();
  await expect(odakPenceresi).toContainText('Tanzimat fermanı notu');
  await odakPenceresi.getByRole('button', { name: 'Duraklat', exact: true }).click();
  await expect(odakPenceresi.getByText('Duraklatıldı')).toBeVisible();
  await odakPenceresi.getByRole('button', { name: 'Devam et', exact: true }).click();
  await expect(odakPenceresi.getByRole('button', { name: 'Duraklat', exact: true })).toBeVisible();
  await odakPenceresi.getByRole('button', { name: 'Kapat', exact: true }).click();
  await expect(odakPenceresi).toHaveCount(0);

  // Başka sayfaya geçince ve sayfa yenilenince sürer
  await page.goto('/projeler');
  await expect(odakBandi).toBeVisible();
  await expect(odakBandi).toContainText('Tanzimat fermanı notu');
  await page.reload();
  await expect(odakBandi).toBeVisible();

  // Küçült ve tekrar genişlet
  await odakBandi.getByRole('button', { name: 'Küçült' }).click();
  const kucukDugme = page.getByRole('button', { name: /Odak sayacı .*, genişlet/ });
  await expect(kucukDugme).toBeVisible();
  await kucukDugme.click();
  await expect(odakBandi).toBeVisible();

  // Bitir -> not yaz -> Bitir -> Görev tamamlandı mı? Evet
  await odakBandi.getByRole('button', { name: 'Bitir', exact: true }).click();
  await odakBandi.getByLabel(/Kısa bir not eklemek ister misin/).fill('İlk iki sayfa özetlendi');
  await odakBandi.getByRole('button', { name: 'Bitir', exact: true }).click();
  await expect(odakBandi).toContainText('“Tanzimat fermanı notu” görevi tamamlandı mı?');
  await odakBandi.getByRole('button', { name: 'Evet', exact: true }).click();
  await expect(odakBandi).toHaveCount(0);

  // Görev tamamlanmış olarak işaretlenmiş olmalı
  await page.goto('/takvim?gorunum=gorevler&tarih=2026-12-10');
  await page.getByRole('tablist', { name: 'Görev süzgeçleri' }).getByRole('tab', { name: 'Biten', exact: true }).click();
  await expect(
    page.getByRole('region', { name: 'Takvim içeriği' }).getByRole('button', {
      name: 'Tanzimat fermanı notu',
      exact: true,
    }),
  ).toBeVisible();
});

test('Planlanacaklar tutamacından hafta çizelgesine sürükleme ve Geri al tablette çalışır', async ({
  page,
  request,
}, testInfo) => {
  test.skip(telefonMu(testInfo), 'Sürükleme tablet görünümünde sınanır.');

  await gorevOlusturApi(request, {
    baslik: 'Sürüklenecek tarihsiz görev',
    sure: 60,
  });
  await takvimSaatiniSabitle(page);
  await page.goto('/takvim?gorunum=hafta&tarih=2026-12-10');

  const planlanacaklar = page.getByRole('region', { name: 'Planlanacaklar' });
  const tutamac = planlanacaklar.getByRole('button', {
    name: 'Takvime yerleştir',
    exact: true,
  });
  await expect(tutamac).toBeVisible();
  const tutamacKutu = await tutamac.boundingBox();
  expect(tutamacKutu).not.toBeNull();
  const hedef = await sutunNoktasi(page, '2026-12-11', '14:00');

  await page.mouse.move(
    tutamacKutu!.x + tutamacKutu!.width / 2,
    tutamacKutu!.y + tutamacKutu!.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(hedef.x, hedef.y, { steps: 12 });
  await page.mouse.up();

  const cuma = page.locator('[data-hafta-gun="2026-12-11"]');
  const blok = cuma.getByRole('button', { name: /Sürüklenecek tarihsiz görev/ });
  await expect(blok).toBeVisible();
  await expect(blok).toContainText('14:00');
  await expect(
    page.getByRole('status').filter({ hasText: 'için boş bir saate dokun.' }),
  ).toHaveCount(0);
  await expect(
    planlanacaklar.getByRole('button', { name: 'Sürüklenecek tarihsiz görev', exact: true }),
  ).toHaveCount(0);

  await page.getByRole('button', { name: 'Geri al', exact: true }).click();
  await expect(
    cuma.getByRole('button', { name: /Sürüklenecek tarihsiz görev/ }),
  ).toHaveCount(0);
  await expect(
    planlanacaklar.getByRole('button', { name: 'Sürüklenecek tarihsiz görev', exact: true }),
  ).toBeVisible();
});

test('saat seçme modu boş hücreye dokununca görevi yerleştirir', { tag: '@telefon' }, async ({
  page,
  request,
}, testInfo) => {
  await gorevOlusturApi(request, {
    baslik: 'Saat seçilecek görev',
    sure: 60,
  });
  await takvimSaatiniSabitle(page);
  await page.goto('/takvim?gorunum=hafta&tarih=2026-12-10');

  const telefon = telefonMu(testInfo);
  const planlanacaklar = await planlanacaklarBolumu(page, telefon);
  await planlanacaklar.getByRole('button', { name: 'Saat seç', exact: true }).click();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Saat seçilecek görev için boş bir saate dokun.' })
      .first(),
  ).toBeVisible();

  const hedef = await sutunNoktasi(page, '2026-12-11', '14:00');
  if (telefon) await page.touchscreen.tap(hedef.x, hedef.y);
  else await page.mouse.click(hedef.x, hedef.y);

  const cuma = page.locator('[data-hafta-gun="2026-12-11"]');
  const blok = cuma.getByRole('button', { name: /Saat seçilecek görev/ });
  await expect(blok).toBeVisible();
  await expect(blok).toContainText('14:00');
});

test('boşluklara yerleştir yalnızca seçilen önerileri uygular', { tag: '@telefon' }, async ({
  page,
  request,
}, testInfo) => {
  await gorevOlusturApi(request, { baslik: 'Birinci plan görevi', sure: 60 });
  await gorevOlusturApi(request, { baslik: 'İkinci plan görevi', sure: 45 });
  await takvimSaatiniSabitle(page);
  await page.goto('/takvim?gorunum=hafta&tarih=2026-12-10');

  const telefon = telefonMu(testInfo);
  const planlanacaklar = await planlanacaklarBolumu(page, telefon);
  await planlanacaklar
    .getByRole('button', { name: 'Boşluklara yerleştir', exact: true })
    .click();

  const oneri = page.getByRole('dialog', { name: 'Plan önerisi' });
  await expect(oneri).toBeVisible();
  const birinciKutu = oneri.getByRole('checkbox', { name: /Birinci plan görevi/ });
  const ikinciKutu = oneri.getByRole('checkbox', { name: /İkinci plan görevi/ });
  await expect(birinciKutu).toBeChecked();
  await expect(ikinciKutu).toBeChecked();
  await ikinciKutu.uncheck();
  await expect(ikinciKutu).not.toBeChecked();
  await oneri.getByRole('button', { name: 'Seçilenleri planla', exact: true }).click();
  await expect(oneri).toHaveCount(0);

  const icerik = page.getByRole('region', { name: 'Takvim içeriği' });
  await expect(icerik.getByRole('button', { name: /Birinci plan görevi/ })).toBeVisible();
  await expect(icerik.getByRole('button', { name: /İkinci plan görevi/ })).toHaveCount(0);

  if (telefon) {
    const kalan = await planlanacaklarBolumu(page, telefon);
    await expect(
      kalan.getByRole('button', { name: 'İkinci plan görevi', exact: true }),
    ).toBeVisible();
    await expect(
      kalan.getByRole('button', { name: 'Birinci plan görevi', exact: true }),
    ).toHaveCount(0);
    const planlaDiyalogu = page.getByRole('dialog', { name: 'Günü planla' });
    await planlaDiyalogu.getByRole('button', { name: 'Kapat', exact: true }).click();
    await expect(planlaDiyalogu).toHaveCount(0);
  } else {
    await expect(
      planlanacaklar.getByRole('button', { name: 'İkinci plan görevi', exact: true }),
    ).toBeVisible();
    await expect(
      planlanacaklar.getByRole('button', { name: 'Birinci plan görevi', exact: true }),
    ).toHaveCount(0);
  }
});

test('düzenleyicide seçilen hatırlatma kaydedilir ve yeniden açınca korunur', async ({
  page,
  request,
}) => {
  await gorevOlusturApi(request, {
    baslik: 'Hatırlatmalı okuma',
    gun: BUGUN_GUN,
    saat: '11:00',
    sure: 45,
  });
  await takvimSaatiniSabitle(page);
  await page.goto('/takvim?gorunum=gorevler&tarih=2026-12-10');

  const icerik = page.getByRole('region', { name: 'Takvim içeriği' });
  await icerik.getByRole('button', { name: 'Hatırlatmalı okuma', exact: true }).click();
  const duzenleyici = page.getByRole('dialog', { name: 'Görevi düzenle' });
  const hatirlat = duzenleyici.getByLabel('Hatırlat', { exact: true });
  await expect(hatirlat).toBeEnabled();
  await hatirlat.selectOption({ label: '1 sa önce' });
  await duzenleyici.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await expect(duzenleyici).toHaveCount(0);

  await page.reload();
  await icerik.getByRole('button', { name: 'Hatırlatmalı okuma', exact: true }).click();
  const yeniden = page.getByRole('dialog', { name: 'Görevi düzenle' });
  const yenidenHatirlat = yeniden.getByLabel('Hatırlat', { exact: true });
  await expect(yenidenHatirlat).toHaveValue('60');
  await expect(yenidenHatirlat.locator('option:checked')).toHaveText('1 sa önce');
});

test('zil paneli yaklaşan hatırlatmayı listeler', async ({ page, request }) => {
  await gorevOlusturApi(request, {
    baslik: 'Zil paneli görevi',
    gun: BUGUN_GUN,
    saat: '12:00',
    sure: 60,
    hatirlat: 60,
  });
  await takvimSaatiniSabitle(page);
  await page.goto('/takvim?gorunum=hafta&tarih=2026-12-10');

  await page.getByRole('button', { name: 'Hatırlatıcılar', exact: true }).click();
  const zil = page.getByRole('dialog', { name: 'Hatırlatıcılar' });
  await expect(zil).toBeVisible();
  await expect(zil.getByText('Zil paneli görevi', { exact: true })).toBeVisible();
  await expect(zil.getByText('Bugün 11:00 · 1 sa önce', { exact: true })).toBeVisible();
  await expect(zil.getByRole('button', { name: 'Aç', exact: true })).toBeVisible();
});

test('telefonda hafta görünümü 3 gün gösterir ve ileri geri 3 gün kaydırır', { tag: '@telefon' }, async ({
  page,
}, testInfo) => {
  test.skip(!telefonMu(testInfo), 'Dar hafta görünümü telefon genişliğinde sınanır.');

  await takvimSaatiniSabitle(page);
  await page.goto('/takvim?gorunum=hafta&tarih=2026-12-10');

  const icerik = page.getByRole('region', { name: 'Takvim içeriği' });
  const gunBasliklari = icerik.getByRole('row').getByRole('button');
  await expect(gunBasliklari).toHaveCount(3);
  await expect(gunBasliklari.nth(0)).toContainText('Per');
  await expect(gunBasliklari.nth(0)).toContainText('10');
  await expect(gunBasliklari.nth(1)).toContainText('Cum');
  await expect(gunBasliklari.nth(1)).toContainText('11');
  await expect(gunBasliklari.nth(2)).toContainText('Cmt');
  await expect(gunBasliklari.nth(2)).toContainText('12');
  await expect(page.locator('[data-hafta-gun]')).toHaveCount(3);

  await page.getByRole('button', { name: 'Sonraki', exact: true }).click();
  await expect(gunBasliklari).toHaveCount(3);
  await expect(gunBasliklari.nth(0)).toContainText('Paz');
  await expect(gunBasliklari.nth(0)).toContainText('13');
  await expect(gunBasliklari.nth(1)).toContainText('Pzt');
  await expect(gunBasliklari.nth(1)).toContainText('14');
  await expect(gunBasliklari.nth(2)).toContainText('Sal');
  await expect(gunBasliklari.nth(2)).toContainText('15');

  await page.getByRole('button', { name: 'Önceki', exact: true }).click();
  await expect(gunBasliklari).toHaveCount(3);
  await expect(gunBasliklari.nth(0)).toContainText('Per');
  await expect(gunBasliklari.nth(0)).toContainText('10');
});

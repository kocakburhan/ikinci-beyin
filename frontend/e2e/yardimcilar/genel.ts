import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { APIRequestContext, Page, TestInfo } from '@playwright/test';
import { apiJson } from './api';
import { kontrol } from './kontrol';
import type {
  EtkinlikGirdisi,
  GorevGirdisi,
  HedefGirdisi,
  Sohbet,
  TakvimEtkinligi,
  TakvimGorevi,
  TakvimHedefi,
} from '../../src/api/tipler';

const yazmaBasliklari = { 'X-Beyin': '1' };

/** 10 Aralık 2026 Perşembe 10:00 (Europe/Istanbul). */
export const SABIT_ZAMAN = new Date('2026-12-10T10:00:00+03:00');
export const BUGUN_GUN = '2026-12-10';

export function telefonMu(testInfo: TestInfo): boolean {
  return testInfo.project.name === 'telefon';
}

// Tarayıcı saati sabitlenir, sunucu saati de aynı ana kaydırılır: takvim "bugün"ü sunucudan da hesaplar.
export async function takvimSaatiniSabitle(page: Page, zaman: Date = SABIT_ZAMAN): Promise<void> {
  await page.clock.setFixedTime(zaman);
  await kontrol('saat', { zaman: zaman.toISOString() });
}

/**
 * Arayüz incelemesi için test-results/genel-ekranlar/ altına tam sayfa ekran görüntüsü alır.
 */
export async function ekranGoruntusuAl(
  page: Page,
  testInfo: TestInfo,
  ad: string,
): Promise<string> {
  const dosya = join(
    process.cwd(),
    'test-results',
    'genel-ekranlar',
    `${testInfo.project.name}-${ad}.png`,
  );
  await mkdir(dirname(dosya), { recursive: true });
  await page.screenshot({ path: dosya, fullPage: true });
  return dosya;
}

export function sohbetOlusturApi(api: APIRequestContext, projeId: string, ad: string) {
  return api
    .post(`/api/projeler/${encodeURIComponent(projeId)}/sohbetler`, {
      data: { ad },
      headers: yazmaBasliklari,
    })
    .then(apiJson<Sohbet>);
}

export function gorevOlusturApi(api: APIRequestContext, girdi: GorevGirdisi) {
  return api
    .post('/api/takvim/gorevler', { data: girdi, headers: yazmaBasliklari })
    .then(apiJson<TakvimGorevi>);
}

export function etkinlikOlusturApi(api: APIRequestContext, girdi: EtkinlikGirdisi) {
  return api
    .post('/api/takvim/etkinlikler', { data: girdi, headers: yazmaBasliklari })
    .then(apiJson<TakvimEtkinligi>);
}

export function hedefOlusturApi(api: APIRequestContext, girdi: HedefGirdisi) {
  return api
    .post('/api/takvim/hedefler', { data: girdi, headers: yazmaBasliklari })
    .then(apiJson<TakvimHedefi>);
}

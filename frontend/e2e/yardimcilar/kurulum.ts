import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, request } from '@playwright/test';
import { kontrol } from './kontrol';
import { iSayisi, webAdresi } from './portlar';

// Her işçinin test sunucusunda bir çalışma oturumu açılır ve o sunucunun boş-oturumlu kopyası saklanır.
async function oturumAc(sira: number) {
  const istemci = await request.newContext({
    baseURL: webAdresi(sira),
    extraHTTPHeaders: { 'X-Beyin': '1' },
  });
  try {
    const { kod } = await kontrol<{ kod: string }>('eslestirme', undefined, sira);
    const yanit = await istemci.post('/api/giris/eslestir', {
      data: { kod, cihaz_adi: 'E2E çalışma oturumu' },
    });
    if (!yanit.ok()) throw new Error(`E2E oturumu açılamadı (${yanit.status()}).`);
    await kontrol('oturumu-sakla', undefined, sira);
    const durum = await istemci.storageState();
    process.env[`BEYIN_E2E_OTURUM_${sira}`] = JSON.stringify(durum);
    return durum;
  } finally {
    await istemci.dispose();
  }
}

// App.tsx'teki tembel (lazy) sayfa modülleri: /src/... adresleri.
function sayfaModulleri(): string[] {
  const kok = join(process.cwd(), 'src');
  const kaynak = readFileSync(join(kok, 'App.tsx'), 'utf-8');
  return [...kaynak.matchAll(/lazy\(\s*\(\)\s*=>\s*import\('\.\/([^']+)'\)/g)].flatMap(([, yol]) => {
    const dosya = ['.tsx', '.ts', '/index.tsx', '/index.ts'].map((u) => yol + u)
      .find((d) => existsSync(join(kok, d)));
    return dosya ? [`/src/${dosya}`] : [];
  });
}

// Vite geliştirme sunucusu modülleri ilk istekte dönüştürür. Paralel koşunun başında
// soğuk sunucuların ilk testleri zaman aşımına uğratmaması için her sunucu önceden ısıtılır.
async function sunucuyuIsit(tarayici: import('@playwright/test').Browser, sira: number,
  durum: Awaited<ReturnType<typeof oturumAc>>, moduller: string[]) {
  const baglam = await tarayici.newContext({ baseURL: webAdresi(sira), storageState: durum });
  try {
    const sayfa = await baglam.newPage();
    await sayfa.goto('/', { timeout: 120_000 });
    await sayfa.evaluate(
      (adresler) => Promise.all(adresler.map((a) => import(/* @vite-ignore */ a))),
      moduller,
    );
  } finally {
    await baglam.close();
  }
}

export default async function kurulum() {
  const durumlar = await Promise.all(Array.from({ length: iSayisi() }, (_, i) => oturumAc(i)));
  const moduller = sayfaModulleri();
  const tarayici = await chromium.launch();
  try {
    await Promise.all(durumlar.map((durum, i) => sunucuyuIsit(tarayici, i, durum, moduller)));
  } finally {
    await tarayici.close();
  }
}

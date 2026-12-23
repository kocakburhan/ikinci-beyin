import { expect, test } from './yardimcilar/fixture';

// Gerçek cihaz ölçümünün yerine geçmez; işlemci yavaşlatılmış öykünmede ön ölçümdür.
// Hedef (TARIH-ATLASI-PLANI): sürükleme karelerinin %95'i 33 ms altında.
test.skip(!process.env.ATLAS_PERF, 'Yalnızca ATLAS_PERF=1 ile çalışır.');
if (process.env.ATLAS_PERF_ARGS) {
  test.use({ launchOptions: { args: process.env.ATLAS_PERF_ARGS.split(' ') } });
}

test('atlas sürüklemede kare süreleri', async ({ page }, info) => {
  await page.goto('/atlas');
  const tuval = page.locator('canvas.maplibregl-canvas');
  await expect(tuval).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(4000);
  const gl = await page.evaluate(() => {
    const c = document.createElement('canvas').getContext('webgl2');
    const e = c?.getExtension('WEBGL_debug_renderer_info');
    return e ? String(c!.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'bilinmiyor';
  });

  const cdp = await page.context().newCDPSession(page);
  const yavaslatma = Number(process.env.ATLAS_PERF_CPU ?? 4);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: yavaslatma });

  await page.evaluate(() => {
    const w = window as unknown as { __kareler: number[]; __olc: boolean };
    w.__kareler = [];
    w.__olc = true;
    let onceki = performance.now();
    const dongu = (t: number) => {
      w.__kareler.push(t - onceki);
      onceki = t;
      if (w.__olc) requestAnimationFrame(dongu);
    };
    requestAnimationFrame(dongu);
  });

  const kutu = (await tuval.boundingBox())!;
  const cx = kutu.x + kutu.width / 2;
  const cy = kutu.y + kutu.height / 2;
  for (let tur = 0; tur < 4; tur++) {
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    for (let i = 1; i <= 40; i++) {
      await page.mouse.move(cx + (tur % 2 ? -1 : 1) * i * 6, cy + i * 2);
    }
    await page.mouse.up();
    await page.mouse.wheel(0, tur % 2 ? 300 : -300);
    await page.waitForTimeout(300);
  }

  const kareler = await page.evaluate(() => {
    const w = window as unknown as { __kareler: number[]; __olc: boolean };
    w.__olc = false;
    return w.__kareler.slice(2);
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });

  const sirali = [...kareler].sort((a, b) => a - b);
  const p95 = sirali[Math.floor(sirali.length * 0.95)];
  const alti = kareler.filter((k) => k < 33).length / kareler.length;
  const ozet = `${info.project.name}: ${kareler.length} kare, CPU x${yavaslatma}, p95=${p95.toFixed(1)} ms, GL=${gl}, %${(alti * 100).toFixed(1)} < 33 ms`;
  console.log('ATLAS_PERF', ozet);
  info.annotations.push({ type: 'atlas-perf', description: ozet });
  expect(kareler.length).toBeGreaterThan(30);
});

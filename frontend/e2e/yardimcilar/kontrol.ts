import { readFile } from 'node:fs/promises';
import { apiPortu, isciSirasi } from './portlar';

export async function kontrol<T = void>(yol: string, veri?: unknown, sira = isciSirasi()): Promise<T> {
  const yanit = await fetch(`http://127.0.0.1:${apiPortu(sira)}/__e2e/${yol}`, {
    method: 'POST',
    headers: {
      'X-E2E-Kontrol': process.env.BEYIN_E2E_KONTROL_ANAHTARI!,
      'Content-Type': 'application/json',
    },
    body: veri === undefined ? undefined : JSON.stringify(veri),
    signal: AbortSignal.timeout(25_000),
  });
  if (!yanit.ok) throw new Error(`E2E kontrolü başarısız: ${yol} (${yanit.status})`);
  return yanit.json();
}

export async function senaryoSec(dosya: URL) {
  await kontrol('senaryo', JSON.parse(await readFile(dosya, 'utf-8')));
}

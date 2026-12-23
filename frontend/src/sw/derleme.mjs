import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const kaynak = readFileSync(new URL('./ozel-sw.js', import.meta.url), 'utf8');
const kimlik = createHash('sha256').update(kaynak).digest('hex').slice(0, 16);
export const ozelSwYolu = `assets/beyin-sw-${kimlik}.js`;

export const ozelSwPlugin = {
  name: 'beyin-ozel-service-worker',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: ozelSwYolu, source: kaynak });
  },
};

import { cp, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import { markdownDosyalari } from './markdown-dosyalari.mjs';

const dosyalar = fileURLToPath(new URL('../dosyalar/', import.meta.url));

export default defineConfig({
  site: 'https://example.com',
  output: 'static',
  trailingSlash: 'always',
  markdown: { processor: unified({ rehypePlugins: [markdownDosyalari] }) },
  build: { inlineStylesheets: 'always' },
  integrations: [{
    name: 'site-dosyalari',
    hooks: {
      async 'astro:build:done'({ dir }) {
        await cp(dosyalar, new URL('dosyalar/', dir), {
          recursive: true,
          filter: async (yol) => !yol.split('/').at(-1).startsWith('.') && !(await stat(yol)).isSocket(),
        });
      },
    },
  }],
});

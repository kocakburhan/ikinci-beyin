/// <reference types="vitest/config" />
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { defineConfig, type PreviewServer } from 'vite';
import { configDefaults } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

import { ozelSwPlugin, ozelSwYolu } from './src/sw/derleme.mjs';

function yerelAtlasVerisi({ middlewares }: Pick<PreviewServer, 'middlewares'>) {
  const dizin = process.env.ATLAS_VERI_DIZINI;
  if (!dizin) return;
  // Üretimdeki Caddy forward_auth gibi: oturum çerezi (yolu /api) yoksa 401.
  middlewares.use('/api/atlas-veri', async (req, res) => {
    if (!/(?:^|;\s*)beyin_oturum=/.test(req.headers.cookie ?? '')) {
      res.writeHead(401).end();
      return;
    }
    try {
      const kok = await realpath(dizin);
      const yol = decodeURIComponent((req.url ?? '').split('?')[0]);
      const dosya = await realpath(join(kok, yol));
      if (!dosya.startsWith(kok + sep) || !/\.(json|pmtiles|pbf)$/.test(dosya)) {
        res.writeHead(404).end();
        return;
      }
      const { size } = await stat(dosya);
      const aralik = req.headers.range;
      const parca = aralik?.match(/^bytes=(\d*)-(\d*)$/);
      const start = parca && !parca[1] ? Math.max(0, size - Number(parca[2])) : Number(parca?.[1] || 0);
      const end = parca?.[1] && parca[2] ? Math.min(size - 1, Number(parca[2])) : size - 1;
      if (aralik && (!parca || start > end)) {
        res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
        return;
      }
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Type', dosya.endsWith('.json') ? 'application/json' : 'application/octet-stream');
      res.setHeader('Content-Length', end - start + 1);
      if (parca) res.writeHead(206, { 'Content-Range': `bytes ${start}-${end}/${size}` });
      if (req.method === 'HEAD') return void res.end();
      const akis = createReadStream(dosya, { start, end });
      res.on('close', () => akis.destroy());
      akis.on('error', () => res.destroy()).pipe(res);
    } catch {
      res.writeHead(404).end();
    }
  });
}

export default defineConfig({
  server: {
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${process.env.BEYIN_E2E_API_PORT ?? '8000'}`,
        changeOrigin: true,
        ws: true,
      },
    },
  },
  plugins: [
    {
      name: 'yerel-atlas-verisi',
      apply: 'serve',
      configureServer: yerelAtlasVerisi,
      configurePreviewServer: yerelAtlasVerisi,
    },
    react(),
    tailwindcss(),
    ozelSwPlugin,
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon-64.png', 'apple-touch-icon.png'],
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,woff2,json,webp,png,svg}'],
        globIgnores: ['assets/beyin-sw-*.js'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api(?:\/|$)/],
        importScripts: [ozelSwYolu],
        cleanupOutdatedCaches: true,
      },
      manifest: {
        name: 'İkinci Beyin',
        short_name: 'Beyin',
        description: 'Tarih çalışmaları, kaynaklar ve notlar için kişisel ikinci beyin.',
        lang: 'tr',
        display: 'standalone',
        theme_color: '#8E2C48',
        background_color: '#FBF4F1',
        start_url: '/',
        share_target: {
          action: '/paylas',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            title: 'title',
            text: 'text',
            url: 'url',
            files: [
              {
                name: 'files',
                accept: [
                  '.pdf',
                  '.pptx',
                  '.docx',
                  '.epub',
                  '.html',
                  '.htm',
                  '.png',
                  '.jpg',
                  '.jpeg',
                  '.tif',
                  '.tiff',
                  '.webp',
                  'application/pdf',
                  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
                  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                  'application/epub+zip',
                  'text/html',
                  'image/png',
                  'image/jpeg',
                  'image/tiff',
                  'image/webp',
                ],
              },
            ],
          },
        },
        icons: [
          { src: '/simge-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/simge-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: '/simge-maskelenebilir-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/kurulum.ts'],
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
});

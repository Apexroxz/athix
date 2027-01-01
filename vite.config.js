import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  build: {
    sourcemap: false,
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      manifest: {
        name: 'Athix',
        short_name: 'Athix',
        description: 'Minimalist offline workout log.',
        theme_color: '#eef0f5',
        background_color: '#eef0f5',
        display: 'standalone',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,json,mjs,woff2,png}'],
        globIgnores: ['version.json', 'download.html', 'privacy-policy.html', 'screenshots/**'],
        navigateFallbackDenylist: [/^\/download\.html/, /^\/privacy-policy\.html/, /^\/screenshots\//],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
    }),
  ],
});

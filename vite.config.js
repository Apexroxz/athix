import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      manifest: {
        name: 'Athix',
        short_name: 'Athix',
        description: 'Minimalist offline workout log.',
        theme_color: '#111110',
        background_color: '#111110',
        display: 'standalone',
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,json,mjs,woff2}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
    }),
  ],
});

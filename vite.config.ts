import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // Polling is needed for file changes to be seen through Docker mounts on Windows.
  server: { watch: { usePolling: true, interval: 300 } },
  build: { chunkSizeWarningLimit: 700 },
  plugins: [
    VitePWA({
      // Never reload by itself in the middle of building; the menu offers the update.
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        id: '/',
        name: 'JoudCraft',
        short_name: 'JoudCraft',
        description: 'لعبة بناء إبداعي تعمل دون إنترنت',
        lang: 'ar',
        dir: 'rtl',
        display: 'fullscreen',
        orientation: 'landscape',
        background_color: '#151719',
        theme_color: '#151719',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,png,webmanifest}'] },
    }),
  ],
});

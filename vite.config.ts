import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// `base: './'` keeps every URL relative, so the same build works on
// GitHub Pages (https://you.github.io/trace-studio/), Netlify, or any folder.
export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      // Our own service worker (src/sw.ts): network-first pages, stale-while-revalidate
      // code, cleanup of old app-shell caches only. Registered by src/lib/sw-register.ts.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectRegister: false,
      includeAssets: ['apple-touch-icon.png', 'favicon.svg'],
      manifest: {
        name: "Evelyn's Trace Studio",
        short_name: 'Trace Studio',
        description: 'Trace drawings, toy photos and pictures on the iPad. Works offline.',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        background_color: '#F5F0E8',
        theme_color: '#F5F0E8',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      injectManifest: {
        // Everything the app needs (code, styles, fonts, icons) is precached,
        // so it opens and works with no connection at all.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
  },
} as never);

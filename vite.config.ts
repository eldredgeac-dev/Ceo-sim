import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// The app lives in app/; it imports the engine and game layer from the repo root.
// base './' keeps every URL relative, so the same build runs on GitHub Pages or any static host.
export default defineConfig({
  root: 'app',
  base: './',
  build: { outDir: '../dist', emptyOutDir: true },
  plugins: [
    react(),
    VitePWA({
      injectRegister: null, // registered by hand in main.tsx, tolerating hosts that refuse it
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'icon-192.png', 'icon-512.png'],
      manifest: {
        name: 'The Street',
        short_name: 'The Street',
        description: 'Run a company quarter by quarter and beat the peers on shareholder return.',
        theme_color: '#13231C',
        background_color: '#EEF2EC',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png}', '**/*-latin-*.woff2'],
      },
    }),
  ],
  server: { port: 5173 },
  preview: { port: 4173 },
});

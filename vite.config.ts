import { execFileSync } from 'node:child_process';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * The version line on the start screen, from the commit being built, so nobody has to keep it up to date.
 * On main the number is the pull request that was merged last; a build from a branch says so instead.
 */
function versionNote(): string {
  try {
    const git = (format: string) => execFileSync('git', ['log', '-1', `--format=${format}`], { encoding: 'utf8' }).trim();
    const pr = git('%s').match(/^Merge pull request #(\d+)|\(#(\d+)\)$/);
    const when = new Date(git('%cI')).toLocaleString('en-US', { timeZone: 'America/Chicago', dateStyle: 'medium', timeStyle: 'short' });
    return `${pr ? `Version ${pr[1] ?? pr[2]}` : `Preview ${git('%h')}`}, updated ${when} CT`;
  } catch {
    return 'Unnumbered version';
  }
}

// The app lives in app/; it imports the engine and game layer from the repo root.
// base './' keeps every URL relative, so the same build runs on GitHub Pages or any static host.
export default defineConfig({
  root: 'app',
  base: './',
  define: { __VERSION_NOTE__: JSON.stringify(versionNote()) },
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

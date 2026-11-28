import { execSync } from 'node:child_process'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Writes /version.json into the build so anything can ask the live site which
// commit it is serving. Cloudflare Pages sets CF_PAGES_COMMIT_SHA during its
// builds; local builds fall back to git.
function versionFile(): Plugin {
  return {
    name: 'version-file',
    apply: 'build',
    generateBundle() {
      let commit = process.env.CF_PAGES_COMMIT_SHA ?? ''
      if (!commit) {
        try {
          commit = execSync('git rev-parse HEAD').toString().trim()
        } catch {
          commit = 'unknown'
        }
      }
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({
          commit,
          branch: process.env.CF_PAGES_BRANCH ?? null,
          builtAt: new Date().toISOString(),
        }),
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    versionFile(),
    VitePWA({
      // 'prompt' rather than 'autoUpdate': the player is told a new version is
      // ready and reloads when they choose, so an update never swaps the
      // bundle out from under a level in progress.
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        id: '/',
        name: 'Chromaflow',
        short_name: 'Chromaflow',
        description:
          'A turn-limited colour flood puzzle. Spread your flow across the board and finish on the target hue.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#080d1c',
        theme_color: '#080d1c',
        categories: ['games', 'puzzle'],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          // Padded so Android launchers can clip it to any shape.
          {
            src: 'icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // The whole game is well under a megabyte and has no backend, so
        // precaching every built file makes it fully playable offline.
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        // The iOS launch images are read by Safari at launch, never by the
        // running app, so precaching them would roughly double the offline
        // payload for files the game itself never requests.
        globIgnores: ['**/splash-*.png'],
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  server: {
    // Honour an assigned PORT so the dev server can move off 5173 when it is
    // already taken. Nothing here is tied to a fixed port - no OAuth callback,
    // webhook or CORS origin - so any free port is fine.
    port: Number(process.env.PORT) || 5173,
  },
})

// The browser never talks to api.qouver.com directly: HTTP traffic goes through
// a same-origin `/api` path (ADR-021) so the session cookie stays first-party.
// - dev: the proxy below strips `/api` before hitting the local API
// - prod/preview: vercel.json rewrites `/api/:path*` to the API origin
// VITE_API_BASE overrides both (e.g. https://api.qouver.com) for checks that do
// not run behind either proxy; `src/api/request.ts` reads it.
// E2E_API_PROXY points the proxy at the API the e2e harness started, so the
// browser flow (including the OIDC stub redirect) stays on one origin.
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { buildInfo } from './build-info.mjs'

const apiProxy = process.env.E2E_API_PROXY ?? 'http://127.0.0.1:8080'

const proxy = {
  '/api': {
    target: apiProxy,
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api/, ''),
  },
  // The session socket upgrades on the API origin; in dev the proxy keeps it
  // on the same port as the rest of the app.
  '/ws': {
    target: apiProxy,
    changeOrigin: true,
    ws: true,
  },
}

const { version: buildVersion, commit: buildCommit } = buildInfo()

export default defineConfig({
  define: {
    __BUILD_VERSION__: JSON.stringify(buildVersion),
    __BUILD_COMMIT__: JSON.stringify(buildCommit),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      // Registration lives in `src/App.tsx` (`useRegisterSW`), so the plugin has
      // nothing to inject. Pinned off instead of left on `auto` so a later
      // registerType change cannot add a second, inline registration script to
      // index.html: the CSP allows `script-src 'self'` and no inline script.
      injectRegister: false,
      // The logo icons come from `globPatterns`, except logo-512 (see
      // `globIgnores`). Letting the plugin add the manifest icons a second time
      // only duplicates the precache entries.
      includeManifestIcons: false,
      workbox: {
        // Precache cap: a build asset over 320 KiB is not precached. Every asset
        // under the cap is, lazy route chunks included. The social-export
        // backgrounds and team photos sit outside globPatterns, so the runtime
        // rules below serve them.
        maximumFileSizeToCacheInBytes: 320 * 1024,
        navigateFallback: '/index.html',
        // The API shares this origin under /api: a navigation there (the OIDC
        // callback) must reach the server, never the cached app shell.
        navigateFallbackDenylist: [/^\/api\//],
        globPatterns: ['**/*.{js,css,html,ico,svg,webmanifest}', 'logo-*.png', 'fonts/*.woff2', 'fonts/*.ttf', '*.ttf'],
        // The manifest body is injected by vite-plugin-pwa itself; ignoring it
        // here keeps one precache entry instead of two. logo-512 is named only
        // by the manifest, so it is runtime-cached on first use instead.
        globIgnores: ['anniv-*.png', 'manifest.webmanifest', 'logo-512.png'],
        runtimeCaching: [
          {
            // Public asset paths only. The cache is origin-wide, so a rule that
            // matched every image would outlive logout and hand one account's
            // image to the next user of a shared tablet (PWA-25). The root
            // export backgrounds are named one by one for the same reason.
            urlPattern: /\/(?:assets\/[^/]+|logo-[^/]+|(?:summary|story)-bg(?:-v2)?|court-bg)\.(?:png|jpe?g|svg|gif|webp)$/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'images-cache',
              expiration: { maxEntries: 50, maxAgeSeconds: 60 * 60 * 24 * 30 },
            },
          },
          {
            // PWA-23: the decorative TTFs are precached too; this is the
            // backstop for a font change that lands between deploys.
            urlPattern: /\.(?:woff2|ttf)$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'fonts-cache',
              expiration: { maxEntries: 12, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
        ],
      },
      manifest: {
        name: 'MAJADU',
        short_name: 'MAJADU',
        description: 'Badminton scheduler & tournament manager',
        // Same ground as `--color-ground` in packages/design-tokens/tokens.css and the `<meta
        // name="theme-color">` in index.html: installers and the browser chrome
        // must not disagree with the app behind them.
        lang: 'en',
        scope: '/',
        theme_color: '#090b0f',
        background_color: '#090b0f',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/logo-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/logo-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
    }),
  ],
  server: { proxy },
  preview: { port: 4174, strictPort: true, proxy },
  build: {
    // Only vendor code is grouped into its own chunks. The 180 KiB maxSize is
    // not a hard limit: the largest vendor chunk is about 198 KiB today, still
    // under the 320 KiB precache cap (maximumFileSizeToCacheInBytes, see the PWA
    // config above). A size-split group for `src/legacy` mixed eagerly and
    // lazily imported modules into one chunk, which dragged the summary modal
    // (and dnd-kit with it) back into the first load.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor', test: /[\\/]node_modules[\\/]/, maxSize: 180 * 1024 },
          ],
        },
      },
    },
  },
})

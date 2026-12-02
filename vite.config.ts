import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))

export default defineConfig({
  build: {
    // A font inlined as a data address would need the content security policy of the container to allow one.
    assetsInlineLimit: file => (file.endsWith('.woff2') ? false : undefined),
  },
  plugins: [
    vue(),
    tailwindcss(),
    // Folio installs as one app: public/manifest.webmanifest, so the plugin writes no manifest. Its service worker keeps
    // the shell of the app for offline use. The data is not its job: the SDK's sync keeps the device copy and the outbox.
    VitePWA({
      manifest: false,
      injectRegister: false,
      // A new version takes over once every window of the app is closed, so a page is never reloaded under someone typing.
      registerType: 'prompt',
      workbox: {
        // One page serves every part, so only what each part needs to start is kept ahead: the page, the main
        // script and style, and the Latin fonts. A part's own chunk (Docs, Slides) is kept the first time
        // it loads, by the /assets/ rule below.
        globPatterns: ['index.html', 'assets/index-*.{js,css}', 'assets/*-latin-*.woff2'],
        globIgnores: ['**/*cyrillic*', '**/*greek*', '**/*vietnamese*'],
        navigateFallback: '/index.html',
        // Documents the build writes (scripts/site.mjs) are never answered by the page.
        navigateFallbackDenylist: [/^\/(config|client)\.json$/, /^\/manifest\.webmanifest$/],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // The part and the Hypersona service to use, so the app can open without a network. Always asked first.
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname === '/config.json',
            handler: 'NetworkFirst',
            options: { cacheName: 'folio-config', networkTimeoutSeconds: 5, cacheableResponse: { statuses: [200] } },
          },
          {
            // Built files carry a hash of their content in their name, so a kept copy never goes stale.
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/assets/'),
            handler: 'CacheFirst',
            options: { cacheName: 'folio-assets', expiration: { maxEntries: 120 }, cacheableResponse: { statuses: [200] } },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': here('./src'),
    },
  },
  server: {
    port: 5180,
    strictPort: true,
  },
  preview: {
    port: 5180,
    strictPort: true,
  },
  test: {
    environment: 'happy-dom',
    environmentOptions: { happyDOM: { url: 'http://localhost:5180/' } },
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['lcov', 'text-summary'],
      reportsDirectory: './coverage',
      include: ['src/**/*.{ts,vue}'],
      exclude: ['src/**/*.test.ts', 'src/generated/**', 'src/test/**', 'src/**/test/**'],
    },
  },
})

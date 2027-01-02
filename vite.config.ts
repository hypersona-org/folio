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
    // What others made keeps its licence notice in the built file: the icons (src/components/icons.ts) and the packages.
    rolldownOptions: {
      output: {
        comments: { legal: true },
        // The library behind a drawing in Docs is some two hundred small files for thirty kinds of drawing. They stand
        // apart, so that the service worker does not keep them all ahead: a page fetches the ones it needs, once.
        chunkFileNames: ({ moduleIds }) => moduleIds.some(id => id.includes('/node_modules/@mermaid-js/')) ? 'assets/drawings/[name]-[hash].js' : 'assets/[name]-[hash].js',
      },
    },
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
        // Every script and style of this build is kept ahead, with the page and the Latin fonts. A page that an
        // older service worker still serves asks for the chunks of its own build (Docs, Slides, the
        // service worker's own helpers), and a release removes those from the server: kept on the device, they
        // still load until the newer build takes over. Fetched from the server instead, they answer 404 with an
        // HTML page, which the browser refuses as a module. Folio's covers are small drawings, so a list or a page
        // shows its own without a network too.
        globPatterns: ['index.html', 'assets/*.{js,css}', 'assets/*-latin-*.woff2', 'covers/*.svg'],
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

/// <reference types="vitest/config" />
import fs from 'node:fs'
import path from 'node:path'
import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

import { APP_DESCRIPTION, APP_NAME } from './src/lib/app.ts'

const base = process.env.BASE_PATH ?? '/'

const APP_VERSION: string = JSON.parse(
  fs.readFileSync(path.resolve(import.meta.dirname, 'package.json'), 'utf8'),
).version

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
  },
  plugins: [
    {
      name: 'app-name',
      transformIndexHtml: (html) =>
        html.replaceAll('%APP_NAME%', APP_NAME).replaceAll('%APP_DESCRIPTION%', APP_DESCRIPTION),
    },
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.svg'],
      // Only the installation reads them, and that is online.
      includeManifestIcons: false,
      manifest: {
        name: APP_NAME,
        short_name: APP_NAME,
        description: APP_DESCRIPTION,
        lang: 'de',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        orientation: 'any',
        background_color: '#000000',
        theme_color: '#000000',
        categories: ['education', 'science'],
        // Without maskable Android puts the icon on a white plate; monochrome is for its themed
        // icons. iOS reads none of these (`apple-touch-icon` in index.html).
        icons: [
          { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon-monochrome-512.png', sizes: '512x512', type: 'image/png', purpose: 'monochrome' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        // KaTeX has about 20 fonts (250 KB). Only those the formulas use are precached, or they would be
        // missing offline after the first visit; a formula with \mathbf, \mathbb … needs its font taken off this list.
        // German and English never hit the unicode-range of Geist's other scripts.
        globIgnores: [
          '**/KaTeX_{AMS,Caligraphic,Fraktur,Main-Bold,Main-Italic,Math-Bold,SansSerif,Script,Typewriter}*',
          '**/geist-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese}-*.woff2',
          '**/geist-mono-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese}-*.woff2',
          'apple-touch-icon.png',
          'icon-*.png',
          'logo.svg',
        ],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/assets/KaTeX_'),
            handler: 'CacheFirst',
            options: { cacheName: 'katex-fonts', expiration: { maxEntries: 40 } },
          },
        ],
      },
    }),
  ],
  build: {
    rolldownOptions: {
      output: {
        // Files of their own, so app updates leave the large libraries in the cache.
        codeSplitting: {
          groups: [
            { name: 'katex', test: /node_modules[\\/]katex[\\/]/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: 'ui', test: /node_modules[\\/](@base-ui|@floating-ui|lucide-react)[\\/]/ },
          ],
        },
      },
    },
  },
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
    // Catches a hang, not a busy machine: the tests count work, not time.
    testTimeout: 60_000,
  },
})

/// <reference types="vitest/config" />
import fs from 'node:fs'
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

import { APP_DESCRIPTION, APP_NAME } from './src/lib/app.ts'

// Für Hosting in einem Unterverzeichnis BASE_PATH=/bandkante/ setzen.
const base = process.env.BASE_PATH ?? '/'

// Steht in den Einstellungen unter „Über“, damit sich jeder Stand unterscheiden lässt; der
// Git-Hook (scripts/bump-version.mjs) erhöht sie bei jedem Commit.
const APP_VERSION: string = JSON.parse(
  fs.readFileSync(path.resolve(import.meta.dirname, 'package.json'), 'utf8'),
).version

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
  },
  plugins: [
    // Name und Beschreibung in index.html aus src/lib/app.ts
    {
      name: 'app-name',
      transformIndexHtml: (html) =>
        html.replaceAll('%APP_NAME%', APP_NAME).replaceAll('%APP_DESCRIPTION%', APP_DESCRIPTION),
    },
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.svg'],
      // Die Symbole des Manifests liest nur die Installation (online), nie die App selbst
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
        // Startbildschirm: der dunkle Grund des OhmTools-Designs
        background_color: '#000000',
        theme_color: '#000000',
        categories: ['education', 'science'],
        // `any` (Windows, Desktop-Browser): das Zeichen ohne Hintergrund mit schwarzem Saum, als
        // SVG und als PNG für Browser ohne SVG-Symbole; ein randloses maskable auf der dunklen
        // Material-Fläche, sonst setzt Android das Symbol auf eine weiße Platte; monochrome für
        // Androids eingefärbte Symbole. iOS liest nichts davon (`apple-touch-icon` in index.html).
        // Die PNGs aus `npm run icons`.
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
        // KaTeX bringt ~20 Schriftschnitte mit (~250 KB): vorab nur die, die in den Formeln
        // vorkommen (Main-Regular, Math-Italic, Size1, Size2, Size4, ~60 KB; Size3 steckt im CSS),
        // sonst fehlten sie offline nach dem ersten Besuch. Die übrigen werden beim ersten Gebrauch
        // gecacht; braucht eine neue Formel einen davon (\mathbf, \mathbb …), hier herausnehmen.
        // Geist bringt weitere Schriftsysteme mit; Deutsch und Englisch treffen ihren
        // `unicode-range` nie, der Browser fragt sie also auch nie an. Die App-Symbole liest nur
        // die Installation.
        globIgnores: [
          '**/KaTeX_{AMS,Caligraphic,Fraktur,Main-Bold,Main-Italic,Math-Bold,SansSerif,Script,Typewriter}*',
          '**/geist-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese}-*.woff2',
          '**/geist-mono-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese}-*.woff2',
          'apple-touch-icon.png',
          'icon-*.png',
          // Die Quelle der Symbole; die App zeichnet ihre eigene Kopie (`Logo`).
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
        // Große Bibliotheken in eigene Dateien, damit sie bei App-Updates im Cache bleiben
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
    // Ein Hänger fällt auf, eine ausgelastete Maschine nicht: die Tests zählen Arbeit, keine Zeit
    testTimeout: 60_000,
  },
})

import { rmSync } from "node:fs";

import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { playwright } from "@vitest/browser-playwright";
import type { Plugin } from "vite";
import { VitePWA, type VitePluginPWAAPI } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";

const pwa = VitePWA({
  outDir: "dist/client",
  injectRegister: null,
  manifest: false,
  workbox: {
    globPatterns: [
      "{index.html,dark.js,favicon.svg,manifest.webmanifest}",
      "assets/*.{js,css}",
      "assets/{KaTeX_*,geist-{latin,extra}-wght-*,geist-mono-{latin,extra}-wght-*}.woff2",
    ],
  },
});

const pluginOfPwa = (name: string) =>
  pwa.find((plugin) => plugin.name === name)!;
delete pluginOfPwa("vite-plugin-pwa:build").closeBundle;

/** Solid writes index.html after the bundles, and the service worker keeps it. */
const afterSolid: Plugin = {
  name: "after-solid",
  apply: "build",
  buildApp: {
    order: "post",
    async handler() {
      await (
        pluginOfPwa("vite-plugin-pwa").api as VitePluginPWAAPI
      ).generateSW();
      // Solid needs it for index.html only, but leaves it where other plugins take part in the build
      rmSync("dist/server", { recursive: true, force: true });
    },
  },
};

export default defineConfig({
  base: process.env.BASE_PATH ?? "/",
  plugins: [
    solid({ start: true, diagnostics: true }),
    tailwindcss(),
    pwa,
    afterSolid,
  ],
  resolve: { tsconfigPaths: true },
  // Bundled apart from @ui-sdk/solid it would exist twice, and its components throw.
  // The tests import the diagnostics late: found only then, they would reload the page.
  optimizeDeps: {
    exclude: ["@ui-sdk/core"],
    include: ["@solidjs/diagnostics"],
  },
  server: { port: 3000 },
  build: {
    target: "esnext",
    // Without it the prefixed names go that this Safari needs.
    cssTarget: ["esnext", "safari17.4"],
    assetsInlineLimit: 0,
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "logic",
          environment: "node",
          include: ["{src,scripts,test}/**/*.test.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "components",
          include: ["src/**/*.test.tsx"],
          setupFiles: ["test/setup.ts"],
          // Catches a hang, not a busy machine.
          testTimeout: 60_000,
          // As long as Playwright's: WebKit may take a second for one picture on a busy machine.
          expect: { poll: { timeout: 5000 } },
          browser: {
            enabled: true,
            headless: true,
            screenshotFailures: false,
            provider: playwright(),
            instances: [
              { browser: "chromium" },
              { browser: "webkit" },
              { browser: "firefox" },
            ],
          },
        },
      },
    ],
  },
});

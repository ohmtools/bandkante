import { defineConfig } from '@playwright/test'

const URL = 'http://localhost:4173'
const CI = !!process.env.CI

const FLOWS = { testIgnore: 'sizes.spec.ts' }

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 2,
  retries: CI ? 1 : 0,
  forbidOnly: CI,
  // A picture is computed and drawn first, on a machine that may be busy.
  expect: { timeout: 10_000 },
  reporter: CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: URL,
    locale: 'de-DE',
    // Each test is a first visit: the service worker would only fetch the whole app a second time.
    serviceWorkers: 'block',
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'desktop', ...FLOWS, use: { viewport: { width: 1440, height: 900 } } },
    { name: 'phone', ...FLOWS, use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
    { name: 'sizes', testMatch: 'sizes.spec.ts' },
  ],
  // Serves dist/: `npm run build` comes first.
  webServer: {
    command: 'npm run preview -- --port 4173 --strictPort',
    url: URL,
    reuseExistingServer: !CI,
  },
})

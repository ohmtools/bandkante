import {
  defineConfig,
  type PlaywrightTestProject,
  type ViewportSize,
} from "@playwright/test";

// The React version, as long as the descriptions are checked against it
const OLD = process.env.OLD;
const PORT = OLD ? 4402 : Number(process.env.PORT ?? 4173);
const DESKTOP: ViewportSize = { width: 1440, height: 900 };
const PHONE: ViewportSize = { width: 390, height: 844 };

// `<area>.desktop.spec.ts` and `<area>.phone.spec.ts` hold what differs, `<area>.once.spec.ts`
// what is the same on every device, `<area>.sizes.spec.ts` sets its own sizes.
const DEVICES: PlaywrightTestProject[] = [
  {
    name: "desktop",
    use: { viewport: DESKTOP },
    testIgnore: ["**/*.phone.spec.ts", "**/*.sizes.spec.ts"],
  },
  {
    name: "phone",
    use: { viewport: PHONE, isMobile: true, hasTouch: true },
    testIgnore: ["**/*.{desktop,once,sizes}.spec.ts"],
  },
  { name: "sizes", testMatch: "**/*.sizes.spec.ts" },
];

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: "de-DE",
    trace: "on-first-retry",
    // Else every test fetches the whole app a second time, for offline use
    serviceWorkers: "block",
  },
  // A picture is computed first, on a machine that may be busy
  expect: { timeout: 10_000 },
  webServer: OLD
    ? undefined
    : {
        command: `bun run serve --host 127.0.0.1 --port ${PORT} --strictPort`,
        url: `http://127.0.0.1:${PORT}`,
        reuseExistingServer: !process.env.CI,
      },
  projects: (["chromium", "webkit"] as const).flatMap((browserName) =>
    DEVICES.map((device) => ({
      ...device,
      name: `${browserName}-${device.name}`,
      use: { browserName, ...device.use },
    })),
  ),
});

import {
  defineConfig,
  type PlaywrightTestProject,
  type ViewportSize,
} from "@playwright/test";

const PORT = Number(process.env.PORT ?? 4173);
const DESKTOP: ViewportSize = { width: 1440, height: 900 };
const PHONE: ViewportSize = { width: 390, height: 844 };

const PHONE_ONLY = "**/phone.spec.ts";
// What is the same on every device needs only one of them
const DESKTOP_ONLY =
  "**/{desktop,installing,links,loading,plot,stored,values}.spec.ts";
const SETS_ITS_OWN_SIZES = "**/sizes.spec.ts";

const DEVICES: PlaywrightTestProject[] = [
  {
    name: "desktop",
    use: { viewport: DESKTOP },
    testIgnore: [PHONE_ONLY, SETS_ITS_OWN_SIZES],
  },
  {
    name: "phone",
    use: { viewport: PHONE, isMobile: true, hasTouch: true },
    testIgnore: [DESKTOP_ONLY, SETS_ITS_OWN_SIZES],
  },
  { name: "sizes", testMatch: SETS_ITS_OWN_SIZES },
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
  webServer: {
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

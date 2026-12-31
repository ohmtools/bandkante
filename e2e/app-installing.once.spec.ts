import sharp from "sharp";
import { expect, test, WITHOUT_MOTION } from "./app";

test.use(WITHOUT_MOTION);

const INSTALL = "Als App installieren";

test("can be installed: name, address and icons", async ({ page, request }) => {
  await page.goto("/");
  const address = (selector: string) =>
    page.locator(selector).evaluate((link: HTMLLinkElement) => link.href);
  const url = await address("link[rel=manifest]");
  const manifest = await (await request.get(url)).json();
  expect(manifest).toMatchObject({
    name: "Bandkante",
    short_name: "Bandkante",
    lang: "de",
    display: "standalone",
  });
  // Another identity would be another app beside the one that is installed already
  const home = new URL("/", page.url()).href;
  expect(new URL(manifest.start_url, url).href).toBe(home);
  expect(new URL(manifest.scope, url).href).toBe(home);
  expect(new URL(manifest.id ?? manifest.start_url, home).href).toBe(home);

  type Icon = { src: string; sizes: string; type: string; purpose?: string };
  const icons: Icon[] = manifest.icons;
  for (const { src, sizes, type } of icons.filter(
    ({ type }) => type === "image/png",
  )) {
    const icon = await request.get(new URL(src, url).href);
    expect(icon.headers()["content-type"]).toBe(type);
    const { width, height } = await sharp(await icon.body()).metadata();
    expect(`${width}x${height}`).toBe(sizes);
  }
  const has = (purpose: string, sizes: string) =>
    icons.some(
      (icon) => (icon.purpose ?? "any") === purpose && icon.sizes === sizes,
    );
  for (const [purpose, sizes] of [
    ["any", "192x192"],
    ["any", "512x512"],
    ["maskable", "512x512"],
    ["monochrome", "512x512"],
  ])
    expect(has(purpose, sizes), `${purpose} ${sizes}`).toBe(true);

  const home180 = await request.get(
    await address("link[rel=apple-touch-icon]"),
  );
  const { width, height } = await sharp(await home180.body()).metadata();
  expect({ width, height }).toEqual({ width: 180, height: 180 });
  // iOS puts black behind what is transparent
  expect((await sharp(await home180.body()).stats()).isOpaque).toBe(true);
});

test("offers to install where the browser can, once", async ({ app, page }) => {
  await app.open();
  const general = await app.settings("Allgemein");
  const install = general.getByRole("button", { name: INSTALL });
  await expect(general.getByText("Installieren", { exact: true })).toHaveCount(
    0,
  );
  const isOwnOfferPrevented = await page.evaluate(() => {
    const offer = Object.assign(
      new Event("beforeinstallprompt", { cancelable: true }),
      {
        prompt: async () => void (document.title = "asked"),
        userChoice: Promise.resolve({ outcome: "dismissed" }),
      },
    );
    window.dispatchEvent(offer);
    return offer.defaultPrevented;
  });
  expect(isOwnOfferPrevented).toBe(true);
  await expect(
    general.getByRole("heading", { name: "Installieren", exact: true }),
  ).toBeVisible();
  await install.click();
  await expect(page).toHaveTitle("asked");
  await expect(install).toHaveCount(0);
});

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";

for (const { what, userAgent, fingers, isInstalled, says } of [
  {
    what: "an iPhone",
    userAgent: IPHONE,
    fingers: 5,
    isInstalled: false,
    says: true,
  },
  {
    what: "an iPad, which calls itself a Mac",
    userAgent: MAC,
    fingers: 5,
    isInstalled: false,
    says: true,
  },
  {
    what: "a Mac",
    userAgent: MAC,
    fingers: 0,
    isInstalled: false,
    says: false,
  },
  {
    what: "an iPhone that has it installed",
    userAgent: IPHONE,
    fingers: 5,
    isInstalled: true,
    says: false,
  },
])
  test.describe(`on ${what}`, () => {
    test.use({ userAgent });
    test(`${says ? "says" : "does not say"} how to install by hand`, async ({
      app,
      page,
    }) => {
      await page.addInitScript(
        ({ fingers, isInstalled }) => {
          Object.defineProperty(navigator, "maxTouchPoints", {
            value: fingers,
          });
          if (!isInstalled) return;
          Object.defineProperty(navigator, "standalone", { value: true });
          const { matchMedia } = window;
          window.matchMedia = (query) =>
            matchMedia.call(
              window,
              query.replace(/\(display-mode: standalone\)/, "(min-width: 0px)"),
            );
        },
        { fingers, isInstalled },
      );
      await app.open();
      await app.settings("Allgemein");
      await expect(page.getByRole("tab", { name: "English" })).toBeVisible();
      for (const step of [
        "In Safari auf „Teilen“ tippen.",
        "„Zum Home-Bildschirm“ wählen.",
      ])
        await expect(page.getByText(step)).toHaveCount(says ? 1 : 0);
    });
  });

test.describe("on a tablet", () => {
  test.use({
    viewport: { width: 834, height: 1194 },
    hasTouch: true,
    isMobile: true,
  });

  test("the button that installs is as high under a finger as on a phone", async ({
    app,
    page,
  }) => {
    await app.open();
    const general = await app.settings("Allgemein");
    await page.evaluate(() =>
      window.dispatchEvent(
        Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
          prompt: async () => {},
          userChoice: Promise.resolve({ outcome: "dismissed" }),
        }),
      ),
    );
    const install = general.getByRole("button", { name: INSTALL });
    await expect(install).toBeVisible();
    expect((await install.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  });
});

test.describe("with a service worker", () => {
  test.use({ serviceWorkers: "allow" });

  test.fail(
    "the licences can still be read once the worker answers",
    async ({ page }) => {
      for (const address of ["/licenses.md", "/LICENSE"]) {
        await page.goto("/");
        await page.evaluate(
          async () => void (await navigator.serviceWorker.ready),
        );
        // A browser may save it instead of showing it.
        const saved = page.waitForEvent("download").then(() => "a file");
        const shown = page
          .goto(address)
          .then((answer) => answer!.headerValue("content-type"));
        expect
          .soft(await Promise.any([saved, shown]), address)
          .not.toContain("text/html");
      }
    },
  );
});

import { readFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import sharp from "sharp";
import { expect, test, WITHOUT_MOTION } from "./app";
import { measurement } from "./app-parts";
import { serve } from "./server";

test.use(WITHOUT_MOTION);

const UPDATE = "Eine neue Version ist da.";
const INSTALL = "Als App installieren";

const ready = (page: Page) =>
  page.evaluate(async () => void (await navigator.serviceWorker.ready));

test.describe("with a service worker", () => {
  test.use({
    serviceWorkers: "allow",
    expectedErrors: /interactive-widget|ERR_FAILED|ERR_INTERNET/,
  });

  test("works offline after the first visit, with its formulas in their fonts", async ({
    app,
    page,
    context,
  }) => {
    await app.open();
    await ready(page);
    await context.setOffline(true);
    await page.reload();
    await app.effect("Gleichgewicht");
    await app.type("Spannung", "0,45");
    await app.effect("Ideale Diode");
    await measurement(app);
    await app.press(app.computed("Diffusionsspannung"));
    await expect(
      page.getByRole("dialog").getByRole("math").first(),
    ).toBeVisible();
    const fonts = await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts]
        .filter(({ status }) => status !== "unloaded")
        .map(({ family, status }) => `${family.replaceAll('"', "")} ${status}`);
    });
    expect(fonts.filter((font) => !font.endsWith(" loaded"))).toEqual([]);
    expect(fonts.some((font) => font.startsWith("KaTeX"))).toBe(true);
  });

  test("a new version waits until the person wants it", async ({
    app,
    page,
    baseURL,
  }) => {
    let isUpdated = false;
    await using server = await serve(baseURL!, {
      added: (path) => (path === "/sw.js" && isUpdated ? "\n// new" : ""),
    });
    await page.goto(server.url);
    await ready(page);
    await page.reload();
    await app.effect("Gleichgewicht");
    isUpdated = true;
    await page.reload();
    await expect(page.getByText(UPDATE, { exact: true })).toBeVisible();
    await app.type("Spannung", "0,45");
    await expect.poll(() => page.url()).toContain("U=0.45");
    await expect(page.getByText(UPDATE, { exact: true })).toBeVisible();

    await Promise.all([
      page.waitForEvent("load"),
      app.press(app.button("Neu laden")),
    ]);
    await expect(app.value("Spannung")).toHaveText("450 mV");
    await expect(page.getByText(UPDATE, { exact: true })).toHaveCount(0);
    expect(
      await page.evaluate(
        async () => !(await navigator.serviceWorker.ready).waiting,
      ),
    ).toBe(true);
  });

  test("a page of an older version can call up the new one", async ({
    page,
    baseURL,
  }) => {
    let isUpdated = false;
    await using server = await serve(baseURL!, {
      added: (path) => (path === "/sw.js" && isUpdated ? "\n// new" : ""),
    });
    await page.goto(server.url);
    await ready(page);
    await page.reload();
    isUpdated = true;
    const takesOver = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      await registration.update();
      while (!registration.waiting)
        await new Promise((resolve) => setTimeout(resolve, 20));
      const { waiting } = registration;
      waiting.postMessage({ type: "SKIP_WAITING" });
      while (waiting.state !== "activated")
        await new Promise((resolve) => setTimeout(resolve, 20));
      return true;
    });
    expect(takesOver).toBe(true);
  });
});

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

test("works under the rules its server sends along", async ({
  app,
  page,
  baseURL,
}) => {
  test.fail(
    !!process.env.OLD,
    "Its build holds small fonts as data, which the new rules do not allow.",
  );
  const configuration = readFileSync(
    path.resolve(import.meta.dirname, "../static-web-server.toml"),
    "utf8",
  );
  const everywhere = configuration.split("[[advanced.headers]]")[1];
  const headers = Object.fromEntries(
    [...everywhere.matchAll(/^([\w-]+) = "(.*)"$/gm)]
      .filter(([, name]) => name !== "source")
      // There is no certificate here
      .map(([, name, value]) => [
        name,
        value.replace("; upgrade-insecure-requests", ""),
      ]),
  );
  expect(headers["Content-Security-Policy"]).toContain("default-src 'self'");
  await using server = await serve(baseURL!, { headers });
  await page.addInitScript(() => {
    addEventListener(
      "securitypolicyviolation",
      ({ violatedDirective, blockedURI }) =>
        console.error("forbidden", violatedDirective, blockedURI),
    );
  });
  await page.goto(server.url);
  await app.effect("Gleichgewicht");
  await app.type("Spannung", "0,45");
  await app.press(app.computed("Barriere"));
  await expect(
    page.getByRole("dialog").getByRole("math").first(),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await app.openPanel("Landkarte der Effekte");
  await expect(page.getByText("Du bist hier")).toBeVisible();
});

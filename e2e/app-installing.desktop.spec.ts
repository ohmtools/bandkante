import { readFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test, WITHOUT_MOTION } from "./app";
import { measurement } from "./app-parts";
import { serve } from "./server";

test.use(WITHOUT_MOTION);

const UPDATE = "Eine neue Version ist da.";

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

  test("another tab stays as it is and offers it, too, in the language shown", async ({
    context,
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
    const other = await context.newPage();
    await other.goto(server.url);
    await other.evaluate(() => (document.body.dataset.old = ""));
    isUpdated = true;
    await page.reload();
    const offer = (page: Page, text: string) =>
      page.getByText(text, { exact: true });
    await expect(offer(other, UPDATE)).toBeVisible();
    await Promise.all([
      page.waitForEvent("load"),
      page.getByRole("button", { name: "Neu laden" }).click(),
    ]);
    await page.evaluate(() => localStorage.setItem("bandkante-locale", "en"));
    await expect(offer(other, "A new version is available.")).toBeVisible();
    await expect(other.locator("body")).toHaveAttribute("data-old");
    await Promise.all([
      other.waitForEvent("load"),
      other.getByRole("button", { name: "Reload" }).click(),
    ]);
    await expect(other.locator("body")).not.toHaveAttribute("data-old");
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
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      await registration.update();
      while (!registration.waiting)
        await new Promise((resolve) => setTimeout(resolve, 20));
      registration.waiting.postMessage({ type: "SKIP_WAITING" });
    });
    // The page loads itself anew meanwhile.
    const isDone = () =>
      page
        .evaluate(async () => {
          const { active, waiting } = await navigator.serviceWorker.ready;
          return !waiting && active?.state === "activated";
        })
        .catch(() => false);
    await expect.poll(isDone).toBe(true);
  });
});

test("works under the rules its server sends along", async ({
  app,
  page,
  baseURL,
}) => {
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

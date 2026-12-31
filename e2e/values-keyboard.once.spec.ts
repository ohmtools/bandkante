import type { Page } from "@playwright/test";
import { type App, expect, frames, test, WITHOUT_MOTION } from "./app";
import { apart, boxOf, link } from "./bench";
import { field } from "./values";

test.use({
  ...WITHOUT_MOTION,
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  isMobile: true,
});

const SEEN = 664 - 291;

/** No browser of a test has an on-screen keyboard: this says what one leaves of the window. */
async function openKeyboard(page: Page, seen = SEEN) {
  await page.evaluate((height) => {
    const viewport = window.visualViewport!;
    Object.defineProperty(viewport, "height", { value: height });
    viewport.dispatchEvent(new Event("resize"));
  }, seen);
  await frames(page);
}

const range = (page: Page) => page.getByText(/^Bereich /);

test("the range and the mistake of a field in the setup stand above the keyboard", async ({
  app,
  page,
}) => {
  await app.open(link("bipolar"));
  await app.press(app.button("Aufbau"));
  const typed = await field(app, "Basis");
  await openKeyboard(page);
  await typed.fill("99999999");
  await expect(range(page)).toContainText("Außerhalb des Bereichs");
  await frames(page);
  const { y, height } = await boxOf(range(page));
  expect(y).toBeGreaterThanOrEqual(0);
  expect(y + height).toBeLessThanOrEqual(SEEN);
});

/** Opens a field that the keyboard lifts, and says how far from it its range is then. */
async function gapOnceLifted(app: App) {
  const { page } = app;
  await app.open(link("junction"));
  const typed = await field(app, "Spannung");
  const before = await boxOf(typed);
  await openKeyboard(page);
  const lifted = await boxOf(typed);
  expect(lifted.y).toBeLessThan(before.y - 50);
  const box = await boxOf(range(page));
  return Math.min(
    Math.abs(box.y - lifted.y - lifted.height),
    Math.abs(lifted.y - box.y - box.height),
  );
}

test("the range goes along with a field that the keyboard lifts", async ({
  app,
}) => {
  expect(await gapOnceLifted(app)).toBeLessThan(6);
});

test("the range goes along with a field that the keyboard lifts, also in a browser without anchors", async ({
  app,
  page,
}) => {
  await page.addInitScript(() =>
    document.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = "input { anchor-name: none !important }";
      document.head.append(style);
    }),
  );
  expect(await gapOnceLifted(app)).toBeLessThan(6);
});

test("740 × 360: the range stands beside its field and above the keyboard", async ({
  app,
  page,
}) => {
  await page.setViewportSize({ width: 740, height: 360 });
  await app.open(link("junction"));
  await app.press(app.button(/^Geschwindigkeit: /));
  const typed = await field(app, "Zeitlupe");
  await openKeyboard(page, 190);
  const box = await boxOf(range(page));
  expect(apart(await boxOf(typed), box)).toBe(true);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(190);
});

import type { Page } from "@playwright/test";
import { expect, frames, test, WITHOUT_MOTION } from "./app";
import { boxOf, link } from "./bench";
import { field } from "./values";

test.use({
  ...WITHOUT_MOTION,
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  isMobile: true,
});

const KEYBOARD = 291;
const SEEN = 664 - KEYBOARD;

/** No browser of a test has an on-screen keyboard: this says what one leaves of the window. */
async function openKeyboard(page: Page) {
  await page.evaluate((height) => {
    const viewport = window.visualViewport!;
    Object.defineProperty(viewport, "height", { value: height });
    viewport.dispatchEvent(new Event("resize"));
  }, SEEN);
  await frames(page);
}

const range = (page: Page) => page.getByText(/^Bereich /);

test.fail(
  "the range and the mistake of a field in the setup stand above the keyboard",
  async ({ app, page }) => {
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
  },
);

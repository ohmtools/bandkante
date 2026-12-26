import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

/** Draws SVG files as PNG files, each `[source, target, "1200x630"]`, clear where they paint nothing. */
export async function draw(pictures) {
  // Else the letters stand on whole pixels, with other gaps between them.
  const browser = await chromium.launch({
    args: ["--font-render-hinting=none"],
  });
  try {
    for (const [source, target, size] of pictures) {
      const [width, height] = size.split("x").map(Number);
      const page = await browser.newPage({ viewport: { width, height } });
      await page.goto(pathToFileURL(source).href);
      await page.screenshot({ path: target, omitBackground: true });
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

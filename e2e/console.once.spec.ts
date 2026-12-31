import { test } from "./app";

test.fail("a message on the console fails a test", async ({ page }) => {
  await page.evaluate(() => console.error("bad"));
});

test.fail(
  "a message on the console fails a test, also in a context of its own",
  async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.evaluate(() => console.error("bad"));
    await context.close();
  },
);

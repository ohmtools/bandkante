import { expect, test, WITHOUT_MOTION } from "./app";
import { chartButton } from "./app-parts";

test.use({
  ...WITHOUT_MOTION,
  expectedErrors: /interactive-widget|Failed to load resource|net::ERR_FAILED/,
});

test("a part whose code did not come leaves the app standing and comes with the connection", async ({
  app,
  page,
}) => {
  let isDown = true;
  const refused = new Set<string>();
  await page.route(
    /assets\/(measurement|map-panel|shadow-list)-[^/]*\.js/,
    (route) => {
      if (!isDown) return route.continue();
      refused.add(
        /assets\/(\w+(?:-[a-z]+)*?)-/.exec(route.request().url())![1],
      );
      return route.abort();
    },
  );
  await app.open();
  await app.button("Schatten verwalten").click();
  await expect.poll(() => refused.size).toBe(2);
  await page.keyboard.press("Escape");
  await expect(app.device).toBeVisible();
  await expect(app.lens).toBeVisible();
  isDown = false;
  await expect(app.button(chartButton)).toBeVisible();
  await app.button("Schatten verwalten").click();
  await expect(page.getByText(/^Noch kein Schatten/)).toBeVisible();
});

import { expect, test } from "./app";

test("a tab has its icon in Safari before 26, too, which draws none from an SVG", async ({
  page,
  request,
}) => {
  await page.goto("./");
  const icons = await page
    .locator("link[rel~=icon]")
    .evaluateAll((links: HTMLLinkElement[]) => links.map(({ href }) => href));
  const types = await Promise.all(
    icons.map(
      async (icon) => (await request.get(icon)).headers()["content-type"],
    ),
  );
  expect(types).toContainEqual(expect.stringMatching(/^image\/png/));
});

test.describe("a browser without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("is told in both languages that the app needs it", async ({ page }) => {
    await page.goto("./");
    // `getByText` passes over what stands in it.
    const said = page.locator("noscript > *");
    await expect(said).toHaveText([
      "Bandkante braucht JavaScript.",
      "Bandkante needs JavaScript.",
    ]);
    for (const sentence of await said.all())
      await expect(sentence).toBeVisible();
  });
});

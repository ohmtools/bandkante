import { expect, test } from "./app";

test("the app draws its first picture", async ({ app }) => {
  await app.open();
  await expect(app.lens).toBeVisible();
});

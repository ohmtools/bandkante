import { expect, test, WITHOUT_MOTION } from "./app";
import { openConstants } from "./app-parts";

test.use(WITHOUT_MOTION);

test("back closes one page after the other, down to the device, and the app stays", async ({
  app,
  page,
}) => {
  await app.open("#sim=junction&U=0.45");
  const measurement = await app.openPanel("Messung");
  const value = app.computed("Größte Feldstärke");
  await app.press(value);
  await app.press(
    page
      .getByRole("dialog")
      .getByRole("button", { name: /Elementarladung/ })
      .first(),
  );
  await expect(openConstants(app)).toBeVisible();
  await page.goBack();
  await expect(openConstants(app)).toHaveCount(0);
  await expect(app.panel("Einstellungen")).toBeVisible();
  await page.goBack();
  await expect(app.panel("Einstellungen")).toHaveCount(0);
  await expect(measurement).toBeVisible();
  await expect(value).toBeFocused();
  await page.goBack();
  await expect(measurement).toHaveCount(0);
  await app.effect("Ideale Diode");
  await expect(app.button("Messung")).toBeFocused();
});

test("Escape goes back page by page, and each gives the focus back to its button", async ({
  app,
  page,
}) => {
  await app.open();
  await app.settings("Konstanten");
  await page.keyboard.press("Escape");
  await expect(app.panel("Konstanten")).toHaveCount(0);
  await expect(app.button(/^Konstanten/)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(app.panel("Einstellungen")).toHaveCount(0);
  await expect(app.button("Einstellungen")).toBeFocused();
});

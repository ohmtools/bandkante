import { changesFrom, expect, frames, picture, test } from "./app";
import { current, prepare, realTime, slowMotion } from "./time";

test.beforeEach(prepare);

test("space pauses, period and comma step", async ({ app }) => {
  await app.open();
  await slowMotion(app, "2M");
  await app.type("Spannung", "0,5");
  await expect(current(app)).not.toHaveText("0 A/cm²");
  const slider = app.slider("Spannung");
  await slider.press(" ");
  await expect(app.button("Weiter")).toBeVisible();
  const paused = await realTime(app);
  await slider.press(".");
  await expect.poll(() => realTime(app)).toBeGreaterThan(paused!);
  await slider.press(",");
  await expect.poll(() => realTime(app)).toBe(paused);
  await slider.press(" ");
  await expect(app.button("Pause")).toBeVisible();
});

test("the particles move by themselves, but not for those who want less motion", async ({
  app,
  page,
}) => {
  await app.open("#sim=crystal&U=2");
  await changesFrom(app.device, await picture(app.device));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await frames(page, 5);
  const still = await picture(app.device);
  await frames(page);
  expect(await picture(app.device)).toBe(still);
});

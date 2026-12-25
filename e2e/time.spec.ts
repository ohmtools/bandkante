import {
  changesFrom,
  drawn,
  expect,
  frames,
  picture,
  returnsTo,
  test,
} from "./app";
import {
  changeInPause,
  current,
  currentNow,
  curve,
  finalCurrent,
  look,
  movesOn,
  pause,
  pixelsOf,
  prepare,
  realTime,
  slowMotion,
  standsStill,
  step,
} from "./time";

test.beforeEach(prepare);

/** Switches the diode on, in slow motion that outlasts the test */
const switchOn = async (app: Parameters<typeof look>[0]) => {
  await app.open();
  await slowMotion(app, "2M");
  await app.type("Spannung", "0,5");
  await expect(current(app)).not.toHaveText("0 A/cm²");
};

test("a process runs, stands still in the pause, goes on after it and comes to its end", async ({
  app,
}) => {
  await switchOn(app);
  await movesOn(app, await look(app));

  await pause(app);
  const paused = await standsStill(app);

  await app.press(app.button("Weiter"));
  await movesOn(app, paused);

  await slowMotion(app, "10k");
  if (!app.phone) await expect.poll(() => realTime(app)).toBeNull();
  await expect(current(app)).toHaveText(await finalCurrent(app));
});

test("steps forward and as many back lead to the same picture", async ({
  app,
}) => {
  await switchOn(app);
  await pause(app);
  const paused = await standsStill(app);
  await step(app, "vor", 3);
  await movesOn(app, paused);
  await step(app, "zurück", 3);
  await expect.poll(() => look(app)).toEqual(paused);
});

test("a step pauses what runs", async ({ app }) => {
  await switchOn(app);
  await step(app, "vor");
  await expect(app.button("Weiter")).toBeVisible();
  await standsStill(app);
});

test("a change in the pause waits at its beginning", async ({ app }) => {
  await app.open();
  await slowMotion(app, "2M");
  await pause(app);
  await changeInPause(app, "Spannung", "0,5");
  await expect(app.value("Spannung")).toHaveText("500 mV");
  await expect(current(app)).toHaveText("0 A/cm²");

  const before = await picture(app.device);
  await step(app, "vor", 2);
  await changesFrom(app.device, before);
  await app.press(app.button("Weiter"));
  await expect.poll(() => currentNow(app)).toBeGreaterThan(0);
});

test("steps back go beyond the beginning of a change and forward again", async ({
  app,
}) => {
  await app.open("#sim=junction&U=0.4");
  await slowMotion(app, "2M");
  await pause(app);
  const before = await picture(app.device);
  await changeInPause(app, "Spannung", "0,5");
  await step(app, "vor");
  await changesFrom(app.device, before);
  await step(app, "zurück");
  await standsStill(app);
  const start = await picture(app.device);
  const text = await current(app).innerText();
  await step(app, "zurück", 3);
  await changesFrom(app.device, start);
  await expect(current(app)).toHaveText(text);
  await step(app, "vor", 3);
  await returnsTo(app.device, start);
});

test("the carriers of another device fade in, the device is there at once", async ({
  app,
}) => {
  await app.open("#sim=crystal");
  const electrons = () => pixelsOf(app.device, "kind-ue-border");
  await expect.poll(electrons).toBeGreaterThan(0);
  await pause(app);
  await app.type("Länge des Stabs", "200");
  await expect.poll(electrons).toBe(0);
  await app.press(app.button("Weiter"));
  await expect.poll(electrons).toBeGreaterThan(0);
});

test("in real time a change is at its end at once", async ({ app }) => {
  await app.open();
  await slowMotion(app, "1");
  await app.type("Spannung", "0,5");
  await expect(current(app)).not.toHaveText("0 A/cm²");
  const text = await current(app).innerText();
  expect(text).toBe(await finalCurrent(app));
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

test("nothing moves where there are no carriers", async ({ app, page }) => {
  await app.open("#sim=crystal&material=SiO2&U=2");
  await drawn(app.device);
  const still = await picture(app.device);
  await frames(page);
  expect(await picture(app.device)).toBe(still);
});

test.describe("with less motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("a change is at its end at once, and the steps still go through it", async ({
    app,
  }) => {
    await app.open("#sim=junction");
    await slowMotion(app, "5k");
    await app.type("Spannung", "0,5");
    await expect(current(app)).not.toHaveText("0 A/cm²");
    const end = await look0(app);
    expect(end.current).toBe(await finalCurrent(app));

    await step(app, "zurück", 5);
    await expect(current(app)).not.toHaveText(end.current);
    if (!app.phone) await expect(curve(app)).toBeVisible();
    await step(app, "vor", 5);
    await expect(current(app)).toHaveText(end.current);
    await returnsTo(app.device, end.device);
    await expect(curve(app)).toHaveCount(0);
  });

  test("“Weiter” jumps to the end", async ({ app }) => {
    await app.open("#sim=junction");
    await slowMotion(app, "5k");
    await app.type("Spannung", "0,5");
    await expect(current(app)).not.toHaveText("0 A/cm²");
    const end = await current(app).innerText();
    await step(app, "zurück", 5);
    await expect(current(app)).not.toHaveText(end);
    await app.press(app.button("Weiter"));
    await expect(current(app)).toHaveText(end);
  });
});

const look0 = async (app: Parameters<typeof look>[0]) => ({
  current: await current(app).innerText(),
  device: await picture(app.device),
});

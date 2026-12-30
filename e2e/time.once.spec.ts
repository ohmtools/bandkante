import {
  type App,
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
  inSpeedPanel,
  look,
  movesOn,
  numberOf,
  pause,
  pixelsOf,
  prepare,
  realTime,
  slowMotion,
  speed,
  standsStill,
  step,
  switchOn,
} from "./time";

test.beforeEach(prepare);

/** The width of the depletion zone below the device, such as "w = 1,46 µm" */
const zoneWidth = async (app: App) =>
  (await app.button(/, Weite der RLZ$/).innerText()).replace(/\s+/g, " ");

/** Sets the lifetime from 10 µs to an end of its slider, 10 ns or 100 µs */
async function lifetime(app: App, key: "Home" | "End") {
  await app.press(app.button(/Lebensdauer, Rekombinationszentren$/));
  const popup = app.page.getByRole("dialog", {
    name: "Rekombinationszentren",
    exact: true,
  });
  await popup.getByRole("slider", { name: "Lebensdauer" }).press(key);
  await app.page.keyboard.press("Escape");
  await expect(popup).toBeHidden();
}

for (const [tau0, ratio] of [
  ["1e-5", "50k"],
  ["1e-7", "5M"],
  ["1e-4", "5k"],
] as const)
  test(`with a lifetime of ${tau0} s a change is shown at 1 : ${ratio}`, async ({
    app,
  }) => {
    await app.open(`#sim=junction&tau0=${tau0}`);
    await app.type("Spannung", "0,4");
    await expect(speed(app)).toHaveText(new RegExp(`^1 : ${ratio}(?!\\w)`));
  });

test("a change during a process never slows the picture down", async ({
  app,
}) => {
  await app.open("#sim=junction");
  await pause(app);
  await changeInPause(app, "Spannung", "0,4");
  await lifetime(app, "Home");
  await app.type("Spannung", "0,5");
  await expect(speed(app)).toContainText("1 : 50k");
  await expect(curve(app)).toBeVisible();
  await app.press(app.button("Weiter"));
  // it stays half as long again as the process lasts
  await expect(curve(app)).toHaveCount(0);
  await app.type("Spannung", "0,4");
  await expect(speed(app)).not.toContainText("1 : 50k");
});

test("a typed ratio stays until the adjustment is switched on again", async ({
  app,
  page,
}) => {
  const auto = page.getByRole("switch", { name: /^Automatisch anpassen/ });
  await app.open("#sim=junction");
  await inSpeedPanel(app, async () => {
    await expect(auto).toBeChecked();
    await app.type("Zeitlupe", "2");
    await expect(auto).not.toBeChecked();
  });
  await app.type("Spannung", "0,4");
  await expect(speed(app)).toContainText("1 : 2");
  await inSpeedPanel(app, async () => {
    await app.press(auto);
    await expect(auto).toBeChecked();
  });
  await app.type("Spannung", "0,5");
  await expect(speed(app)).not.toHaveText(/^1 : 2(?!\w)/);
});

test("each simulation keeps its own speed, over a reload, too, but no link carries it", async ({
  app,
  page,
}) => {
  await app.open("#sim=junction");
  await slowMotion(app, "300k");
  await app.simulation("MOSFET");
  await expect(speed(app)).toContainText("1 : 50M");
  await app.simulation("pn-Übergang");
  await expect(speed(app)).toContainText("1 : 300k");
  await expect(page).toHaveURL(/sim=junction/);
  await page.reload();
  await expect(speed(app)).toContainText("1 : 300k");
  expect(page.url()).not.toMatch(/slow|tempo|300000|3e5|300k/);
  await inSpeedPanel(app, async () => {
    await app.press(app.button("Auf Standard zurücksetzen"));
    await expect(app.button("Auf Standard zurücksetzen")).toHaveCount(0);
  });
  await expect(speed(app)).toContainText("1 : 50k");
});

test("the speed button tells the real time while a process runs", async ({
  app,
}) => {
  await app.open("#sim=junction");
  expect(await realTime(app)).toBeNull();
  await slowMotion(app, "200k");
  await pause(app);
  await changeInPause(app, "Spannung", "0,4");
  await step(app, "vor");
  await expect.poll(() => realTime(app)).toBeCloseTo(0.05 / 200e3, 12);
  await step(app, "vor", 3);
  await expect.poll(() => realTime(app)).toBeCloseTo(0.2 / 200e3, 12);
});

test("the current over time stands there after a change of voltage or light, not of temperature", async ({
  app,
}) => {
  await app.open("#sim=junction&U=0.4&light=0.2");
  await slowMotion(app, "2M");
  await expect(curve(app)).toHaveCount(0);
  await pause(app);
  await changeInPause(app, "Temperatur", "310");
  await step(app, "vor");
  await expect(curve(app)).toHaveCount(0);
  await changeInPause(app, "Licht", "50");
  await step(app, "vor");
  await expect(curve(app)).toBeVisible();
  await app.press(app.button("Weiter"));
  await slowMotion(app, "10k");
  await expect(curve(app)).toHaveCount(0);
});

test("from forward into reverse the charge has to flow off first", async ({
  app,
}) => {
  await app.open("#sim=junction&U=0.6");
  await slowMotion(app, "500k");
  await pause(app);
  await changeInPause(app, "Spannung", "-5");
  // 0.1 µs each: the storage time is about 0.35 µs
  await step(app, "vor");
  await app.effect("Speicherladung");
  await expect.poll(() => currentNow(app)).toBeLessThan(-0.45);
  // forward 0.68 µm, in the end 4 µm
  expect(numberOf(await zoneWidth(app))).toBeLessThan(1e-6);
  await expect(curve(app)).toBeVisible();
  await step(app, "vor", 8);
  await expect.poll(() => currentNow(app)).toBeGreaterThan(-0.4);
  expect(numberOf(await zoneWidth(app))).toBeGreaterThan(1.5e-6);
  await app.press(app.button("Weiter"));
  await slowMotion(app, "10k");
  await app.effect("Sperrbetrieb");
});

test("while charge is stored, only the series resistor limits the reverse current: (U − U_j)/R_V", async ({
  app,
}) => {
  await app.open("#sim=junction&U=0.6");
  await slowMotion(app, "2M");
  await pause(app);
  await changeInPause(app, "Spannung", "-5");
  await step(app, "vor", 4);
  // (−5 V − 0.54 V)/10 Ω·cm²
  await expect.poll(() => currentNow(app)).toBeCloseTo(-0.55, 1.7);
});

test("after the storage time the depletion zone opens as the current decays", async ({
  app,
}) => {
  await app.open("#sim=junction&U=0.6");
  await slowMotion(app, "500k");
  await pause(app);
  await changeInPause(app, "Spannung", "-5");
  await step(app, "vor", 5);
  const widths: number[] = [];
  for (let i = 0; i < 4; i++) {
    await step(app, "vor", 2);
    await standsStill(app);
    widths.push(numberOf(await zoneWidth(app)));
  }
  expect(widths).toEqual([...widths].sort((a, b) => a - b));
  expect(new Set(widths).size).toBe(4);
});

test("switching on, the current rises with the bands and never beyond its end", async ({
  app,
}) => {
  await app.open("#sim=junction&U=0");
  await slowMotion(app, "50k");
  await pause(app);
  await changeInPause(app, "Spannung", "0,6");
  let last = 0;
  for (let i = 0; i < 6; i++) {
    await step(app, "vor", 4);
    await standsStill(app);
    const now = await currentNow(app);
    expect(now).toBeGreaterThanOrEqual(last);
    expect(now).toBeLessThan(0.147);
    last = now;
  }
});

test("a change in the middle of a process goes on from what is shown", async ({
  app,
}) => {
  await app.open("#sim=junction&U=-5");
  await slowMotion(app, "500k");
  await pause(app);
  await changeInPause(app, "Spannung", "-1");
  await step(app, "vor", 20);
  await standsStill(app);
  const shown = await zoneWidth(app);
  await changeInPause(app, "Spannung", "-3");
  expect(await zoneWidth(app)).toBe(shown);
});

test("a slider moved there and back in the pause leaves the picture as it was", async ({
  app,
}) => {
  await app.open("#sim=junction");
  await pause(app);
  const before = await picture(app.device);
  await app.slider("Spannung").press("ArrowUp");
  await app.slider("Spannung").press("ArrowDown");
  await returnsTo(app.device, before);
});

test("after a process that was changed on its way everything moves on", async ({
  app,
}) => {
  await app.open("#sim=junction");
  await slowMotion(app, "2M");
  await app.type("Spannung", "0,5");
  await app.type("Spannung", "0,6");
  await expect(current(app)).not.toHaveText("0 A/cm²");
  await movesOn(app, await look(app));
});

test("the lens of the densities says what one dot stands for", async ({
  app,
  page,
}) => {
  await app.open("#sim=crystal&lens=densities");
  // 9.97·10¹⁵ electrons per cm³, 103 dots
  await expect(
    page.getByText(/1 Punkt ≙ 9,73·10¹³ Elektronen/).first(),
  ).toBeVisible();
  await app.open("#sim=crystal&lens=densities&material=SiO2");
  await expect(page.getByText(/1 Punkt ≙/)).toHaveCount(0);
});

test("in the doped semiconductor most dots are majorities, but a few minorities are there", async ({
  app,
}) => {
  const [electrons, holes] = ["kind-ue-border", "kind-pr-border"].map(
    (token) => () => pixelsOf(app.device, token),
  );
  const seenWith = async (NA: string, ND: string) => {
    await app.open(`#sim=crystal&NA=${NA}&ND=${ND}`);
    await expect.poll(holes).toBeGreaterThan(0);
    await expect.poll(electrons).toBeGreaterThan(0);
    return { electrons: await electrons(), holes: await holes() };
  };
  // A small ring has fewer pixels in its full colour than a dot: each kind is compared with itself.
  const [inP, inN] = [await seenWith("1e16", "0"), await seenWith("0", "1e16")];
  expect(inP.holes).toBeGreaterThan(3 * inN.holes);
  expect(inN.electrons).toBeGreaterThan(3 * inP.electrons);
});

test("no hole runs into the metal, whatever the voltage and the light", async ({
  app,
  page,
}) => {
  const inMetal = (token: string) => pixelsOf(app.device, token, 0.4);
  await app.open("#sim=junction&metal=1&U=0.4&light=0.5");
  await expect
    .poll(() => pixelsOf(app.device, "kind-ue-border"))
    .toBeGreaterThan(0);
  for (let i = 0; i < 10; i++) {
    expect(await inMetal("kind-pr-border")).toBe(0);
    await frames(page, 10);
  }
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
    await expect(curve(app)).toBeVisible();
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

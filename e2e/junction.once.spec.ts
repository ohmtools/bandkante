import { expect, test, WITHOUT_MOTION } from "./app";
import { measurement } from "./app-parts";
import { readAt, surface } from "./bench";
import { junction, mark, MARKS, pickChart, showsHints } from "./junction";

test.use(WITHOUT_MOTION);

const WIDTH_P = "Weite des p-Gebiets";
const WIDTH_N = "Weite des n-Gebiets";

test("The junction starts in equilibrium with a lightly doped n region", async ({
  app,
}) => {
  await app.open(junction());
  await app.effect("Gleichgewicht");
  await expect(app.value("Spannung")).toHaveText("0 V");
  await expect(app.computed("Stromdichte")).toHaveText("0 A/cm²");
  await expect(app.value(WIDTH_P)).toHaveText("300 µm");
  await expect(app.value(WIDTH_N)).toHaveText("300 µm");
  await expect(app.button("w = 1,46 µm, Weite der RLZ")).toBeVisible();
  await app.setup(async () => {
    await expect(app.value("p-Gebiet")).toHaveText("10¹⁸ cm⁻³");
    await expect(app.value("n-Gebiet")).toHaveText("4,5·10¹⁴ cm⁻³");
    await expect(app.value("Licht")).toHaveText("0 %");
    await expect(app.value("Temperatur")).toHaveText("300 K");
    await expect(app.button(/^Si\b.*Material wählen$/)).toBeVisible();
    await expect(app.button(/^10,0 µs/)).toBeVisible();
  });
  const panel = await measurement(app);
  for (const [name, value] of [
    ["Diffusionsspannung", "732 mV"],
    ["Barriere", "732 mV"],
    ["Größte Feldstärke", "10,0 kV/cm"],
  ])
    await expect(
      panel.getByRole("button", { name: `${name}: ${value}`, exact: true }),
    ).toBeVisible();
});

test("A metal instead of the p region takes its doping, width and handle away; back again they are as before", async ({
  app,
}) => {
  await app.open(junction("NA=1e17", "ND=1e16", "U=0.25"));
  await app.setup(async () => {
    await app.pick("p-Gebiet", "Metall");
    await expect(app.button("Metall")).toBeFocused();
    await expect(app.slider("p-Gebiet")).toHaveCount(0);
    await expect(app.slider("n-Gebiet")).toBeVisible();
  });
  await app.effect("Schottky-Diode");
  await expect(app.value(WIDTH_P)).toHaveCount(0);
  await expect(app.slider(`${WIDTH_P} ziehen`)).toHaveCount(0);
  await expect(app.value(WIDTH_N)).toBeVisible();
  await expect(app.slider(`${WIDTH_N} ziehen`)).toBeVisible();

  await app.setup(async () => {
    await app.pick("Metall", "p-Gebiet");
    await expect(app.value("p-Gebiet")).toHaveText("10¹⁷ cm⁻³");
  });
  await app.effect("Rekombination in der RLZ");
  await expect(app.value(WIDTH_P)).toHaveText("300 µm");
});

test("The voltage leads through the cases", async ({ app }) => {
  await app.open(junction());
  for (const [voltage, effect] of [
    ["0,2", "Rekombination in der RLZ"],
    ["0,35", "Ideale Diode"],
    ["0,9", "Starke Injektion"],
    ["-5", "Sperrbetrieb"],
    ["0", "Gleichgewicht"],
  ]) {
    await app.type("Spannung", voltage);
    await app.effect(effect);
  }
});

test("A press on a mark moves the voltage there", async ({ app }) => {
  await app.open(junction("ND=5e17"));
  await app.press(mark(app, MARKS.strong));
  await app.effect("Starke Injektion");
  await app.press(mark(app, MARKS.breakdown));
  await app.effect("Zener-Effekt");
  await expect(app.value("Spannung")).toHaveText("−4,44 V");
});

test("Light turns the diode in reverse into a photo diode, in forward into a solar cell", async ({
  app,
}) => {
  await app.open(junction("U=-2"));
  await app.effect("Sperrbetrieb");
  await app.setup(() => app.type("Licht", "60"));
  await app.effect("Fotodiode");
  await expect(app.computed("Stromdichte")).toHaveText("−0,0160 A/cm²");
  await app.type("Spannung", "0,4");
  await app.effect("Solarzelle");
  await expect(app.computed("Stromdichte")).toHaveText("−0,0153 A/cm²");
  await app.setup(() => app.type("Licht", "0"));
  await app.effect("Ideale Diode");
});

test("A thin n region: more current, named as a short one", async ({ app }) => {
  await app.open(junction("U=0.3"));
  await expect(app.computed("Stromdichte")).toHaveText(/·10⁻⁵ A\/cm²$/);
  await app.type(WIDTH_N, "5");
  await expect(app.computed("Stromdichte")).toHaveText("2,82·10⁻⁴ A/cm²");
  await showsHints(await measurement(app), [
    "Kurzes Bahngebiet",
    "Wärme statt Licht",
  ]);
});

test("Another material moves the end of the voltage and, where it glows, shows the wavelength", async ({
  app,
}) => {
  await app.open(junction("ND=1e16", "U=0.9"));
  await expect(app.button(/^λ = /)).toHaveCount(0);
  await app.setup(() => app.pick(/Material wählen$/, /^GaAs/));
  await app.type("Spannung", "1,3");
  await expect(app.value("Spannung")).toHaveText("1,30 V");
  await expect(app.button("λ = 867 nm, Wellenlänge")).toBeVisible();
  await expect(app.button("λ = 867 nm, Wellenlänge")).toBeInViewport();
});

test("Below the device stand the widths of p, depletion zone and n, side by side", async ({
  app,
}) => {
  for (const link of [["U=0"], ["U=-16"], ["ND=5e17", "U=-5"]]) {
    await app.open(junction(...link));
    const device = (await app.device.boundingBox())!;
    const boxes = [];
    for (const value of [
      app.value(WIDTH_P),
      app.button(/^w = /),
      app.value(WIDTH_N),
    ]) {
      await expect(value).toBeVisible();
      boxes.push((await value.boundingBox())!);
    }
    const [p, w, n] = boxes;
    for (const box of boxes)
      expect(box.y).toBeGreaterThanOrEqual(device.y + device.height - 1);
    expect(p.x).toBeGreaterThanOrEqual(device.x - 1);
    expect(p.x + p.width).toBeLessThanOrEqual(w.x);
    expect(w.x + w.width).toBeLessThanOrEqual(n.x);
    expect(n.x + n.width).toBeLessThanOrEqual(device.x + device.width + 1);
  }
});

test("Every chart can be chosen and describes the operating point", async ({
  app,
}) => {
  await app.open(junction("U=0.4"));
  const panel = await measurement(app);
  for (const [name, description] of [
    [
      "Kapazitäten über U",
      "Kapazitäten über U. C′s = 10,7 nF/cm², C′D = 155 nF/cm²",
    ],
    ["1/Cs² über U", "1/Cs² über U. UD = 732 mV"],
    [
      "CD und gd über f",
      "CD und gd über f. g′d = 18,3 mS/cm², C′D = 155 nF/cm², τ = 8,65 µs",
    ],
    ["Kennlinie", "Kennlinie. U = 400 mV, j = 4,92·10⁻⁴ A/cm²"],
  ] as const) {
    await pickChart(app, name);
    await expect(
      panel.getByRole("img", { name: description, exact: true }),
    ).toBeVisible();
  }
});

test("A press on the device reads there", async ({ app }) => {
  await app.open(junction());
  await readAt(app, 0.8);
  await expect(app.page.getByText(/^n = 4,5·10¹⁴ cm⁻³ · p = /)).toBeVisible();
});

test("With light the area over the device tells how the lamp moves", async ({
  app,
}) => {
  await app.open(junction());
  await expect(surface(app.page)).toHaveAccessibleName(
    "Tippen oder Ziehen im Bauelement setzt den Lesekopf.",
  );
  await app.setup(() => app.type("Licht", "60"));
  await expect(surface(app.page)).toHaveAccessibleName(
    "Tippen oder Ziehen im Bauelement setzt den Lesekopf. Umschalt und Pfeiltasten verschieben die Lampe.",
  );
});

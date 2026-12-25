import {
  changesFrom,
  drawn,
  expect,
  picture,
  test,
  WITHOUT_MOTION,
} from "./app";
import { height, share } from "./crystal";
import {
  chart,
  link,
  measurement,
  MOSFET,
  openAnew,
  row,
  stopped,
} from "./transistors";

test.use(WITHOUT_MOTION);

const mosfet = (given = {}, lens?: string) => link("mosfet", given, lens);

const THRESHOLD = "Schwellspannung: Regler dorthin setzen";
const PINCH_OFF = "Abschnürung (UDSsat): Regler dorthin setzen";

test("the MOSFET starts as an nFET of the enhancement type in saturation", async ({
  app,
  page,
}) => {
  await app.open();
  await app.simulation("MOSFET");
  await app.effect(MOSFET.saturation[1]);
  await expect(app.computed("Drainstrom je µm Weite")).toHaveText("5,62 µA");
  await expect(app.computed("Feldstärke im Oxid")).toHaveText("2,32 MV/cm");
  await expect(app.value("Gate")).toHaveText("1,00 V");
  await expect(app.value("Drain–Source")).toHaveText("1,00 V");
  await expect(app.value("Substrat–Source")).toHaveText("0 V");
  await expect(app.value("Kanallänge")).toHaveText("10,0 µm");
  await expect(
    page.getByText("ψs = 1,15 V · n = 3,35·10¹⁹ cm⁻³ · p = 0,00422 cm⁻³"),
  ).toBeVisible();
  await app.setup(async () => {
    await expect(app.value("Substrat")).toHaveText("10¹⁷ cm⁻³");
    await expect(app.value("Oxid")).toHaveText("2,60 nm");
    await expect(app.value("Temperatur")).toHaveText("300 K");
    await expect(app.button("Typ: nFET")).toBeVisible();
    await expect(app.button("ohne Kanaldotierung")).toBeVisible();
  });
});

test("the measurement lists threshold, saturation voltage, transconductance and gate current", async ({
  app,
}) => {
  for (const [given, shown] of [
    [{}, ["351 mV", "649 mV", "17,3 µS", "0,0365 A/cm²"]],
    [{ type: "pfet" }, ["−351 mV", "−649 mV", /^6,0[67] µS$/, "0,0365 A/cm²"]],
    [{ NK: 1e18, UGS: 0 }, ["−252 mV", "252 mV", "6,61 µS", "0,00666 A/cm²"]],
    // swapped: the threshold of the source stays that without U_DS
    [{ UDS: -0.4 }, ["351 mV", "1,08 V", /^−/, /A\/cm²$/]],
    [{ UGS: 0 }, ["351 mV", "0 V", /S$/, /A\/cm²$/]],
  ] as const) {
    await openAnew(app, mosfet(given));
    const panel = await measurement(app);
    for (const [i, name] of [
      "Schwellspannung",
      "Sättigungsspannung",
      "Steilheit",
      "Gatestromdichte",
    ].entries())
      await expect(row(panel, name)).toHaveText(shown[i]!);
  }
});

test("the pFET shows voltages, current and surface potential with the other sign, its link those of the nFET", async ({
  app,
  page,
}) => {
  await app.open(mosfet());
  await app.setup(async () => {
    await app.press(app.button("Typ: nFET"));
    await expect(app.button("Typ: pFET")).toBeVisible();
  });
  await expect(app.value("Gate")).toHaveText("−1,00 V");
  await expect(app.value("Drain–Source")).toHaveText("−1,00 V");
  await expect(app.computed("Drainstrom je µm Weite")).toHaveText("−1,97 µA");
  await expect(app.computed("Feldstärke im Oxid")).toHaveText("2,32 MV/cm");
  await expect(
    page.getByText("ψs = −1,15 V · n = 0,00422 cm⁻³ · p = 3,35·10¹⁹ cm⁻³"),
  ).toBeVisible();
  await expect(page).toHaveURL(/type=pfet.*UGS=1&UDS=1&/);
  await app.type("Gate", "-1,5");
  await expect(page).toHaveURL(/UGS=1\.5&/);
});

test("gate and drain voltage decide on the case", async ({ app }) => {
  await app.open(mosfet());
  for (const [source, volts, key] of [
    ["Drain–Source", "0,2", "triode"],
    ["Drain–Source", "0,65", "pinch"],
    ["Gate", "0,3", "cutoff"],
    ["Drain–Source", "-0,4", "swapped"],
    ["Gate", "-0,5", "cutoff"],
    ["Drain–Source", "2", "cutoff"],
    ["Gate", "2", "saturation"],
  ] as const) {
    await app.type(source, volts);
    await app.effect(MOSFET[key][1]);
  }
});

test("the marks lead to the threshold and to pinch-off, also with source and drain swapped", async ({
  app,
}) => {
  await app.open(mosfet());
  await app.press(app.button(PINCH_OFF));
  await expect(app.value("Drain–Source")).toHaveText("649 mV");
  await app.effect(MOSFET.pinch[1]);
  await app.press(app.button(THRESHOLD));
  await expect(app.value("Gate")).toHaveText("351 mV");
  // no channel, nothing to pinch off
  await app.type("Gate", "0,2");
  await expect(app.button(PINCH_OFF)).toHaveCount(0);
  // the threshold seen from the drain
  await app.type("Drain–Source", "-0,4");
  await app.press(app.button(THRESHOLD));
  await expect(app.value("Gate")).toHaveText("−85,0 mV");
});

test("channel doping makes the depletion type, which conducts without gate voltage", async ({
  app,
  page,
}) => {
  await app.open(mosfet({ UGS: 0 }));
  await app.effect(MOSFET.cutoff[1]);
  await app.setup(async () => {
    await app.press(app.button("ohne Kanaldotierung"));
    await app.type("Kanaldotierung", "1e18");
    await page.keyboard.press("Escape");
    await expect(app.button("10¹⁸ cm⁻³ Kanaldotierung")).toBeVisible();
  });
  await app.effect(MOSFET.saturation[1]);
  await expect(app.computed("Drainstrom je µm Weite")).toHaveText("862 nA");
});

test("the arrow keys move the cut, and the surface there is read off", async ({
  app,
  page,
}) => {
  const device = page.getByRole("group", {
    name: "Tippen, Ziehen oder Pfeiltasten verschieben den Schnitt.",
  });
  await app.open(mosfet({ UGS: 2 }));
  const read = page.getByText(/^ψs = /);
  const [before, lens] = [await read.innerText(), await picture(app.lens)];
  await device.press("ArrowRight");
  await expect(page).toHaveURL(/cut=0\.51&/);
  await expect(read).not.toHaveText(before);
  await changesFrom(app.lens, lens);
  await device.press("ArrowLeft");
  await expect(read).toHaveText(before);
});

test("the cut goes where one presses, at most to the ends of the channel", async ({
  app,
  page,
}) => {
  const device = page.getByRole("group", { name: /^Tippen, Ziehen oder/ });
  await app.open(mosfet());
  for (const [u, cut] of [
    [0.35, /cut=0\.2(4|5)\d*&/],
    [0.05, /cut=0&/],
    [0.95, /cut=1&/],
  ] as const) {
    const { width, height } = (await device.boundingBox())!;
    const position = { x: width * u, y: height * 0.8 };
    if (app.phone) await device.tap({ position });
    else await device.click({ position });
    await expect(page).toHaveURL(cut);
  }
});

test("the bands bend down below a positive gate, up below a negative one; the pFET the other way", async ({
  app,
}) => {
  /** The conduction band around u; a single column can be too pale to have the colour */
  const band = async (u: number) => {
    const heights = await Promise.all(
      [-3, -2, -1, 0, 1, 2, 3].map((step) =>
        height(app.lens, "foreground", u + step / 200),
      ),
    );
    return heights.map((h) => h || 0).sort((a, b) => a - b)[3]!;
  };
  // the substrate begins at a good sixth of the width
  const deeper = async () =>
    Math.sign((await band(0.255)) - (await band(0.215)));
  for (const [type, UGS, direction] of [
    ["nfet", 1, 1],
    ["nfet", -2, -1],
    ["pfet", 1, -1],
    ["pfet", -2, 1],
  ] as const) {
    await app.open(mosfet({ type, UGS, UDS: 0 }));
    await drawn(app.lens);
    await expect.poll(deeper, `${type}, ${UGS} V`).toBe(direction);
  }
});

test("along the channel the charge has the colour of its carrier, and without a channel lies at 0", async ({
  app,
}) => {
  const line = (token: string) => share(app.lens, token);
  await app.open(mosfet({}, "along"));
  await drawn(app.lens);
  await expect.poll(() => line("kind-ue-border")).toBeGreaterThan(0);
  expect(await line("kind-pr-border")).toBe(0);
  const start = () => height(app.lens, "kind-ue-border", 0.25);
  const end = () => height(app.lens, "kind-ue-border", 0.75);
  expect((await start()) - (await end())).toBeGreaterThan(0.05);

  await app.open(mosfet({ type: "pfet" }, "along"));
  await expect.poll(() => line("kind-pr-border")).toBeGreaterThan(0);
  expect(await line("kind-ue-border")).toBe(0);

  await app.open(mosfet({ UGS: 0 }, "along"));
  await expect.poll(() => line("kind-ue-border")).toBeGreaterThan(0);
  expect(Math.abs((await start()) - (await end()))).toBeLessThan(0.01);
});

test("the charts of the MOSFET and what each one reads out", async ({
  app,
}) => {
  await app.open(mosfet());
  const panel = await measurement(app);
  for (const [name, values, note] of [
    ["Ausgangskennlinien", "UDS = 1,00 V, ID = 5,62 µA", ""],
    [
      "Übertragungskennlinie",
      "Uth = 351 mV, S = 80,2 mV/dec, gm = 17,3 µS",
      "MOSFET 17,3 µS, Bipolartransistor bei gleichem Strom 218 µS (IC/UT).",
    ],
    ["C(V)", /^C′ox = 1,33 µF\/cm²$/, ""],
    [
      "Gate-Kapazität über UDS",
      /^CGS = .*F, CGD = .*F$/,
      /Ciss = .*F, Crss = .*F, Coss = .*F/,
    ],
  ] as const) {
    const shown = await chart(app, name);
    const label = (await shown.getAttribute("aria-label"))!;
    expect(label.slice(name.length + 2)).toMatch(values);
    if (note) await expect(panel.getByText(note)).toBeVisible();
  }
});

test("the substrate diodes stay blocked: U_DS stops at −0.6 V, U_BS at 0.5 V", async ({
  app,
}) => {
  await app.open(mosfet());
  await app.type("Drain–Source", "-1");
  await stopped(app, "Eine Substratdiode käme in Durchlass");
  await expect(app.value("Drain–Source")).toHaveText("−600 mV");
  await app.type("Substrat–Source", "-0,4");
  await app.type("Drain–Source", "-1");
  await expect(app.value("Drain–Source")).toHaveText("−1,00 V");
});

import { drawn, expect, test, WITHOUT_MOTION } from "./app";
import { height, read } from "./crystal";
import {
  BIPOLAR,
  chart,
  link,
  measurement,
  onCard,
  openAnew,
  row,
  stopped,
} from "./transistors";

test.use(WITHOUT_MOTION);

const bipolar = (given = {}, lens?: string) => link("bipolar", given, lens);

test("the bipolar transistor starts as an npn in forward active mode", async ({
  app,
}) => {
  await app.open();
  await app.simulation(app.phone ? "Bipolar" : "Bipolartransistor");
  await app.effect(BIPOLAR.active[1]);
  await expect(app.computed("Emitterstromdichte")).toHaveText("6,45 A/cm²");
  await expect(app.computed("Basisstromdichte")).toHaveText("0,0583 A/cm²");
  await expect(app.computed("Kollektorstromdichte")).toHaveText("6,39 A/cm²");
  await expect(app.value("Basis–Emitter")).toHaveText("650 mV");
  await expect(app.value("Kollektor–Emitter")).toHaveText("5,00 V");
  await expect(app.value("Weite des Emitters")).toHaveText("1,00 µm");
  await expect(app.value("Weite der Basis")).toHaveText("1,00 µm");
  await expect(app.value("Weite des Kollektors")).toHaveText("10,0 µm");
  await app.setup(async () => {
    await expect(app.value("Emitter")).toHaveText("10¹⁹ cm⁻³");
    await expect(app.value("Basis")).toHaveText("10¹⁷ cm⁻³");
    await expect(app.value("Kollektor")).toHaveText("3·10¹⁵ cm⁻³");
    await expect(app.value("Temperatur")).toHaveText("300 K");
    await expect(app.button("Typ: npn")).toBeVisible();
    await expect(app.button(/^1,00 µs Lebensdauer/)).toBeVisible();
  });
});

test("the pnp shows voltages and currents with the other sign, its link those of the npn", async ({
  app,
  page,
}) => {
  await app.open(bipolar());
  await app.setup(async () => {
    await app.press(app.button("Typ: npn"));
    await expect(app.button("Typ: pnp")).toBeVisible();
  });
  await expect(app.value("Basis–Emitter")).toHaveText("−650 mV");
  await expect(app.value("Kollektor–Emitter")).toHaveText("−5,00 V");
  await expect(app.computed("Emitterstromdichte")).toHaveText("−3,18 A/cm²");
  await expect(app.computed("Basisstromdichte")).toHaveText("−0,0721 A/cm²");
  await expect(app.computed("Kollektorstromdichte")).toHaveText("−3,11 A/cm²");
  await expect(page).toHaveURL(/type=pnp.*UBE=0\.65&UCE=5/);
  await app.type("Basis–Emitter", "-0,6");
  await expect(page).toHaveURL(/UBE=0\.6&/);
  await app.effect(BIPOLAR.active[1]);
});

test("the voltages of the two junctions decide on the case", async ({
  app,
}) => {
  await app.open(bipolar());
  for (const [source, volts, key] of [
    ["Kollektor–Emitter", "0,1", "saturation"],
    ["Basis–Emitter", "0", "cutoff"],
    ["Kollektor–Emitter", "-0,65", "inverse"],
    ["Kollektor–Emitter", "0", "equilibrium"],
    ["Basis–Emitter", "0,5", "saturation"],
    ["Kollektor–Emitter", "0,51", "active"],
  ] as const) {
    await app.type(source, volts);
    await app.effect(BIPOLAR[key][1]);
  }
});

test("the mark at U_CE leads to the edge of saturation, and is there only while the emitter injects", async ({
  app,
}) => {
  const mark = app.button(
    "Grenze zur Sättigung (UBC = 0): Regler dorthin setzen",
  );
  await app.open(bipolar({ UBE: 0.7 }));
  await app.press(mark);
  await expect(app.value("Kollektor–Emitter")).toHaveText("700 mV");
  await app.effect(BIPOLAR.saturation[1]);
  await app.type("Basis–Emitter", "0");
  await app.effect(BIPOLAR.cutoff[1]);
  await expect(mark).toHaveCount(0);
});

test("without a current gain the values say so: B, γ and α_T are dashes", async ({
  app,
}) => {
  const values = ["Stromverstärkung", "Emitterwirkungsgrad", "Transportfaktor"];
  for (const [given, shown] of [
    [{}, ["110", "0,991", "1,00"]],
    [{ UBE: 0 }, ["–", "–", "–"]],
    // the collector injects as much back
    [{ UCE: -0.05 }, ["–", "–", "–"]],
    [{ UBE: 0, UCE: -0.65 }, ["–", "–", "–"]],
    // the avalanche turns the base current round
    [{ NB: 5e17, NC: 5e17, UCE: 6.3 }, ["–", "0,931", "0,999"]],
  ] as const) {
    await openAnew(app, bipolar(given));
    const panel = await measurement(app);
    for (const [i, value] of values.entries())
      await expect(row(panel, value)).toHaveText(shown[i]!);
  }
});

test("the note says how many carriers really recombine in the base", async ({
  app,
}) => {
  for (const [given, note] of [
    [
      {},
      "Gezeichnet rekombiniert 1 von 20 der Elektronen, in Wirklichkeit 25 von 100 000.",
    ],
    [
      { type: "pnp" },
      "Gezeichnet rekombiniert 1 von 20 der Löcher, in Wirklichkeit 52 von 100 000.",
    ],
    [
      { WB: 20e-4, tau0: 1e-8 },
      /^Es kommen .* der Elektronen am Kollektor an\.$/,
    ],
  ] as const) {
    await openAnew(app, bipolar(given));
    const panel = await measurement(app);
    await expect(panel.getByText(note)).toBeVisible();
  }
  await openAnew(app, bipolar({ UBE: 0 }));
  const panel = await measurement(app);
  await onCard(panel, [BIPOLAR.cutoff]);
  await expect(panel.getByText(/rekombiniert|am Kollektor an/)).toHaveCount(0);
});

test("the bands of the collector lie lower in an npn and higher in a pnp", async ({
  app,
}) => {
  for (const [type, sign] of [
    ["npn", -1],
    ["pnp", 1],
  ] as const) {
    await app.open(bipolar({ type }));
    await drawn(app.lens);
    await expect
      .poll(async () =>
        Math.sign(
          (await height(app.lens, "foreground", 0.8)) -
            (await height(app.lens, "foreground", 0.1)),
        ),
      )
      .toBe(sign);
  }
});

test("minorities fall across the base to the collector; without U_CE both ends of the base are high", async ({
  app,
}) => {
  const electrons = (u: number) => height(app.lens, "kind-ue-border", u);
  // the height of the lens is some twenty decades
  const drop = async () => (await electrons(0.3)) - (await electrons(0.47));
  await app.open(bipolar({}, "densities"));
  await drawn(app.lens);
  await expect.poll(drop).toBeGreaterThan(0.03);
  await app.open(bipolar({ UCE: 0 }, "densities"));
  await drawn(app.lens);
  await expect.poll(async () => Math.abs(await drop())).toBeLessThan(0.01);
});

test("the read head names densities, field and distance of the Fermi level, for the pnp with the carriers swapped", async ({
  app,
  page,
}) => {
  // deep in the neutral collector
  await app.open(bipolar());
  await read(app, 0.9);
  await expect(
    page.getByText(
      /^n = 3·10¹⁵ cm⁻³ · p = .* cm⁻³ · E = 0 V\/cm · WL\s−\sWFn = 0,257 eV$/,
    ),
  ).toBeVisible();
  await app.open(bipolar({ type: "pnp" }));
  await read(app, 0.9);
  await expect(
    page.getByText(/^n = .* cm⁻³ · p = 3·10¹⁵ cm⁻³ · E = 0 V\/cm/),
  ).toBeVisible();
});

test("a wider base passes less current, a drag of its edge says so at once", async ({
  app,
}) => {
  await app.open(bipolar());
  await app.slider("Weite der Basis ziehen").press("PageUp");
  await expect(app.value("Weite der Basis")).not.toHaveText("1,00 µm");
  await expect(app.computed("Kollektorstromdichte")).not.toHaveText(
    "6,39 A/cm²",
  );
  const current = Number.parseFloat(
    (await app.computed("Kollektorstromdichte").innerText()).replace(",", "."),
  );
  expect(current).toBeLessThan(6.39);
});

test("U_CE stops before the base is punched through, and the message says why", async ({
  app,
}) => {
  await app.open(bipolar({ NB: 1e16, WB: 0.5e-4, UCE: 1 }));
  await app.effect(BIPOLAR.active[1]);
  await app.type("Kollektor–Emitter", "10");
  await stopped(app, "Durchgriff");
  await app.effect(BIPOLAR.active[1]);
  await expect(app.value("Kollektor–Emitter")).not.toHaveText("10,0 V");
  await expect(app.value("Kollektor–Emitter")).not.toHaveText("1,00 V");
});

test("the charts of the transistor and what each one reads out", async ({
  app,
}) => {
  await app.open(bipolar());
  await measurement(app);
  for (const [name, values] of [
    ["Ausgangskennlinien", "UCE = 5,00 V, jC = 6,39 A/cm², Uea = 201 V"],
    [
      "Übertragungskennlinie",
      "UBE = 650 mV, jC = 6,39 A/cm², jB = 0,0583 A/cm²",
    ],
    ["B über IC", "B = 110"],
    ["β über f", "β₀ = 112, fβ = 1,52 MHz, fT = 170 MHz"],
  ] as const)
    await expect(await chart(app, name)).toHaveAccessibleName(
      `${name}. ${values}`,
    );
});

test("where there is no gain the charts of B and β say why", async ({
  app,
}) => {
  for (const [given, note] of [
    [{ UCE: 0 }, "Hier gibt es keine Stromverstärkung."],
    [
      { NB: 5e17, NC: 5e17, UCE: 6.3 },
      "Keine Stromverstärkung: Die Lawine kehrt IB um.",
    ],
  ] as const) {
    await openAnew(app, bipolar(given));
    await measurement(app);
    for (const name of ["B über IC", "β über f"])
      await expect(await chart(app, name)).toHaveAccessibleName(
        `${name}. ${note}`,
      );
  }
});

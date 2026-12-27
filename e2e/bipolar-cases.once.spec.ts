import { expect, test, WITHOUT_MOTION } from "./app";
import { measurement } from "./app-parts";
import { link, openAnew } from "./bench";
import {
  BIPOLAR,
  chart,
  numbersOnCard,
  onCard,
  row,
  stopped,
} from "./transistors";

test.use(WITHOUT_MOTION);

const bipolar = (given = {}, lens?: string) => link("bipolar", given, lens);

const LONG = { WB: 20e-4, tau0: 1e-8, UBE: 0.7 };
const AVALANCHE = { NB: 5e17, NC: 5e17, UCE: 6.3 };

const SHOWN = [
  [{}, "active", ["shortBase", "earlyWeak"]],
  [LONG, "active", ["baseLifetime", "longBase"]],
  [{ UCE: 0.3 }, "saturation", ["shortBase", "profileEnds"]],
  [{ NE: 1e17 }, "active", ["emitterDoping", "shortBase"]],
  [{ NB: 1e15, NC: 1e17, WB: 5e-4 }, "active", ["earlyStrong"]],
  [{ UBE: 0.4 }, "active", ["lowCurrent", "shortBase"]],
  [{ UBE: 0.85 }, "active", ["highCurrent"]],
  [{ T: 400 }, "active", ["temperature"]],
  [{ type: "pnp" }, "active", ["pnp", "shortBase"]],
  [AVALANCHE, "avalanche", []],
  [{ UBE: 0, UCE: -0.65 }, "inverse", ["profileEnds"]],
  [{ UBE: 0 }, "cutoff", ["profileEnds"]],
  [{ UBE: 0, UCE: 0 }, "equilibrium", []],
] as const;

for (const [given, found, hints] of SHOWN)
  test(`the card of the measurement for ${JSON.stringify(given)}: ${[found, ...hints].join(", ")}`, async ({
    app,
  }) => {
    await app.open(bipolar(given));
    await app.effect(BIPOLAR[found][1]);
    const panel = await measurement(app);
    await onCard(
      panel,
      [found, ...hints].map((key) => BIPOLAR[key]),
    );
    const numbered = BIPOLAR[found][0] ? 1 : 0;
    expect(await numbersOnCard(panel)).toBeLessThanOrEqual(numbered + 2);
  });

test("the formula behind j_C uses B only where the collector sends nothing back", async ({
  app,
  page,
}) => {
  const formula = page.getByRole("dialog", {
    name: "Formel zu Kollektorstromdichte",
  });
  for (const [UCE, gain] of [
    [5, true],
    [0.4, true],
    [0.1, false],
    [0.02, false],
    [-1, false],
  ] as const) {
    await app.open(bipolar({ UCE }));
    await app.press(app.computed("Kollektorstromdichte"));
    await expect(formula.getByText("Ergebnis")).toBeVisible();
    await expect(
      formula.getByText("Stromverstärkung", { exact: true }),
    ).toHaveCount(gain ? 1 : 0);
    await expect(
      formula.getByText("Emitterstromdichte", { exact: true }),
    ).toHaveCount(gain ? 0 : 1);
    await page.keyboard.press("Escape");
    await expect(formula).toHaveCount(0);
  }
});

test("the output characteristics start linear, the transfer characteristic logarithmic", async ({
  app,
  page,
}) => {
  const scale = (name: string) => page.getByRole("tab", { name, exact: true });
  await app.open(bipolar());
  await expect(scale("linear")).toHaveAttribute("aria-selected", "true");
  await chart(app, "Übertragungskennlinie");
  await expect(scale("log")).toHaveAttribute("aria-selected", "true");
  for (const name of ["B über IC", "β über f"]) {
    await chart(app, name);
    await expect(scale("linear")).toHaveCount(0);
  }
});

test("a small Early voltage is drawn as a line to the left, on the linear scale only", async ({
  app,
  page,
}) => {
  await app.open(bipolar({ NB: 1e15, NC: 1e17, WB: 5e-4 }));
  const output = await chart(app, "Ausgangskennlinien");
  const guide = output.getByText(/^U_?ea = /);
  await expect(guide).toBeVisible();
  const text = (await guide.textContent())!.replace("_", "");
  expect(await output.getAttribute("aria-label")).toContain(`, ${text}`);
  await app.press(page.getByRole("tab", { name: "log", exact: true }));
  await expect(guide).toHaveCount(0);
  // far to the left it would squeeze all curves
  await app.open(bipolar());
  await expect(output).toHaveAccessibleName(/Uea = 201 V$/);
  await expect(guide).toHaveCount(0);
});

test("the pnp's charts name the voltages and currents that are positive on their axes", async ({
  app,
}) => {
  await app.open(bipolar({ type: "pnp" }));
  const output = await chart(app, "Ausgangskennlinien");
  await expect(output.getByText("Spannung −UCE in V")).toBeVisible();
  await expect(
    output.getByText("Kollektorstromdichte −jC in A/cm²"),
  ).toBeVisible();
  const transfer = await chart(app, "Übertragungskennlinie");
  await expect(transfer.getByText("Spannung −UBE in V")).toBeVisible();
});

test("what the model is not made for is out of reach, each with its reason", async ({
  app,
}) => {
  for (const [given, name, typed, stops, reason] of [
    // as much as the emitter is allowed, more is not
    [{ NE: 1e17 }, "Basis", "3e17", "10¹⁷ cm⁻³", "Der Emitter"],
    [{ NB: 1e18, UCE: 2 }, "Kollektor", "1e18", /cm⁻³$/, "Zener-Effekt"],
    [{ NB: 1e18, UBE: 0 }, "Basis–Emitter", "-5", /^−2,/, "Sperrrichtung"],
    [{}, "Basis–Emitter", "0,9", /^8.. mV$/, "Mehr Strom"],
  ] as const) {
    await openAnew(app, bipolar(given));
    await app.type(name, typed);
    await stopped(app, reason);
    await expect(app.value(name)).toHaveText(stops);
  }
});

test("values of the measurement open formulas with their pages in the notes", async ({
  app,
  page,
}) => {
  await app.open(bipolar());
  const panel = await measurement(app);
  for (const [name, result] of [
    ["Stromverstärkung", "601"],
    ["Emitterwirkungsgrad", "0,999"],
    ["Transportfaktor", "1,00"],
  ] as const) {
    await app.press(row(panel, name));
    const formula = page.getByRole("dialog", { name: `Formel zu ${name}` });
    await expect(formula).toContainText(result);
    await expect(formula.getByText(/^(abgeleitet aus )?S\. /)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(formula).toHaveCount(0);
  }
});

test.describe("in English", () => {
  test.use({ locale: "en-GB" });

  test("transistor, controls, values and charts have English names", async ({
    page,
  }) => {
    await page.goto(`/${bipolar()}`);
    await expect(
      page.getByRole("img", { name: "Effect: Forward active", exact: true }),
    ).toBeVisible();
    for (const name of ["Emitter", "Base", "Collector", "Base–emitter"])
      await expect(
        page.getByRole("slider", { name, exact: true }),
      ).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: "Edge of saturation (UBC = 0): move the slider there",
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("img", { name: /^Output characteristics\. UCE = 5,00 V/ }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Drawn: 1 in 20 of the electrons recombine, in reality 21 in 100 000.",
      ),
    ).toBeVisible();
  });
});

test("the corner of the lens says what is not drawn as it is", async ({
  app,
  page,
}) => {
  const hint = (text: string) =>
    expect(page.getByText(text, { exact: true })).toBeVisible();
  await app.open(bipolar());
  await hint("RLZ gedehnt");
  await app.pickLens("Dichten");
  await hint("Nebenströme übertrieben");
  await app.pickLens("Ströme");
  await hint("Nebenströme übertrieben");
  await app.pickLens("Feld und Ladung");
  await hint("RLZ gedehnt");
  // more than 5 % recombine: nothing is exaggerated
  await app.open(bipolar({ WB: 20e-4, tau0: 1e-8 }, "currents"));
  await hint("RLZ gedehnt");
  await app.open(bipolar({ UBE: 0, UCE: -0.65 }, "currents"));
  await hint("invers: Kollektor injiziert");
});

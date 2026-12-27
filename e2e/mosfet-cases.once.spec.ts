import { expect, test, WITHOUT_MOTION } from "./app";
import { measurement } from "./app-parts";
import { link, openAnew } from "./bench";
import {
  chart,
  MOSFET,
  numbersOnCard,
  onCard,
  row,
  stopped,
} from "./transistors";

test.use(WITHOUT_MOTION);

const mosfet = (given = {}, lens?: string) => link("mosfet", given, lens);

const SHOWN = [
  [{}, "saturation", ["interface"]],
  [{ UDS: 0.2 }, "triode", ["interface"]],
  [{ UDS: 0.65 }, "pinch", ["interface"]],
  [{ UGS: 0.2 }, "cutoff", []],
  [{ UDS: -0.4 }, "swapped", []],
  [{ NA: 1e18, UGS: 1.5 }, "saturation", ["tempCross", "substrate"]],
  [{ dox: 2e-7, UGS: 2 }, "triode", ["oxide"]],
  [{ L: 0.05e-4, UGS: 0.8 }, "saturation", ["shortChannel", "interface"]],
  [{ UBS: -2 }, "saturation", ["bodyEffect", "interface"]],
  [{ UGS: 1.15 }, "saturation", ["tempCross", "interface"]],
  [{ type: "pfet" }, "saturation", ["pfet", "interface"]],
  [{ NK: 1e18, UGS: 0 }, "saturation", ["depletionType", "interface"]],
  [{ cut: 0.9 }, "saturation", ["quasiFermi", "interface"]],
] as const;

for (const [given, found, hints] of SHOWN)
  test(`the card of the measurement for ${JSON.stringify(given)}: ${[found, ...hints].join(", ")}`, async ({
    app,
  }) => {
    await app.open(mosfet(given));
    await app.effect(MOSFET[found][1]);
    const panel = await measurement(app);
    await onCard(
      panel,
      [found, ...hints].map((key) => MOSFET[key]),
    );
    expect(await numbersOnCard(panel)).toBeLessThanOrEqual(3);
  });

test("the depletion type is blamed on the channel doping only", async ({
  app,
}) => {
  // hot and lightly doped, U_th is negative by itself
  await app.open(mosfet({ NA: 1e15, NK: 1e15, T: 450, UGS: 0 }));
  const panel = await measurement(app);
  await expect(row(panel, "Schwellspannung")).toHaveText(/^−/);
  await expect(panel).not.toContainText("Verarmungstyp");
});

test("output characteristics start linear, the transfer characteristic logarithmic", async ({
  app,
  page,
}) => {
  const scale = (name: string) => page.getByRole("tab", { name, exact: true });
  await app.open(mosfet());
  await expect(scale("linear")).toHaveAttribute("aria-selected", "true");
  await chart(app, "Übertragungskennlinie");
  await expect(scale("log")).toHaveAttribute("aria-selected", "true");
  for (const name of ["C(V)", "Gate-Kapazität über UDS"]) {
    await chart(app, name);
    await expect(scale("linear")).toHaveCount(0);
  }
});

test("the line of U_DSsat is named only where it can be seen", async ({
  app,
}) => {
  const panel = app.panel("Messung");
  for (const [given, named] of [
    [{}, 1],
    [{ L: 0.05e-4, UGS: 0.8 }, 1],
    // no channel over the whole family of curves
    [{ UGS: -0.6 }, 0],
  ] as const) {
    await openAnew(app, mosfet(given));
    await chart(app, "Ausgangskennlinien");
    await expect(panel.getByText(/^U_?DSsat$/)).toHaveCount(named);
  }
});

test("the transfer characteristic shows g_m beside I_D on the linear scale only", async ({
  app,
  page,
}) => {
  const panel = app.panel("Messung");
  const gm = panel.getByText("gm · 0,5 V", { exact: true });
  await app.open(mosfet());
  await chart(app, "Übertragungskennlinie");
  await expect(gm).toHaveCount(0);
  await app.press(page.getByRole("tab", { name: "linear", exact: true }));
  await expect(gm).toBeVisible();
});

test("the pFET's charts name the voltages and currents that are positive on their axes", async ({
  app,
}) => {
  await app.open(mosfet({ type: "pfet" }));
  const output = await chart(app, "Ausgangskennlinien");
  await expect(output).toHaveAccessibleName(
    "Ausgangskennlinien. UDS = −1,00 V, ID = −2,81 µA",
  );
  await expect(output.getByText("Spannung −UDS in V")).toBeVisible();
  await expect(
    output.getByText("Drainstrom je Weite −ID in A/µm"),
  ).toBeVisible();
  await expect(
    (await chart(app, "C(V)")).getByText("Spannung −UGB in V"),
  ).toBeVisible();
});

test("oxide and current have their limits, each with its reason", async ({
  app,
}) => {
  for (const [given, name, typed, reason] of [
    [{ dox: 2e-7 }, "Gate", "3", "Das Oxid bräche durch"],
    [{ L: 0.05e-4, UDS: 5, UGS: 0 }, "Gate", "3", "Mehr Strom"],
    [{ UDS: -0.5 }, "Substrat–Source", "0,5", "Eine Substratdiode"],
  ] as const) {
    await openAnew(app, mosfet(given));
    await app.type(name, typed);
    await stopped(app, reason);
  }
});

test("source and drain swapped: the formula of the current counts from the drain", async ({
  app,
  page,
}) => {
  const formula = page.getByRole("dialog", {
    name: "Formel zu Drainstrom je µm Weite",
  });
  for (const UDS of [1, -0.4]) {
    await openAnew(app, mosfet({ UDS }));
    const shown = await app.computed("Drainstrom je µm Weite").innerText();
    await app.press(app.computed("Drainstrom je µm Weite"));
    await expect(formula).toContainText(shown);
  }
});

test.describe("in English", () => {
  test.use({ locale: "en-GB" });

  test("MOSFET, controls, values and charts have English names", async ({
    page,
  }) => {
    await page.goto(`/${mosfet()}`);
    await expect(
      page.getByRole("img", { name: "Effect: Saturation", exact: true }),
    ).toBeVisible();
    for (const name of ["Substrate", "Gate", "Oxide", "Bulk–source"])
      await expect(
        page.getByRole("slider", { name, exact: true }),
      ).toBeVisible();
    for (const name of [
      "Threshold voltage: move the slider there",
      "Pinch-off (UDSsat): move the slider there",
    ])
      await expect(page.getByRole("button", { name })).toBeVisible();
    await expect(
      page.getByRole("group", {
        name: "Tap, drag or the arrow keys move the cut.",
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("img", { name: /^Output characteristics\. UDS = 1,00 V/ }),
    ).toBeVisible();
  });
});

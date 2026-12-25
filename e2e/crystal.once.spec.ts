import charts from "../test/reference/crystal-charts.json" with { type: "json" };
import effects from "../test/reference/crystal-effects.json" with { type: "json" };
import { expect, test, WITHOUT_MOTION } from "./app";
import {
  crystal,
  EFFECTS,
  effectName,
  measurement,
  onCard,
  open,
} from "./crystal";

test.use(WITHOUT_MOTION);

for (const { name, given, expected } of effects.cases)
  test(`${name}: the device is named after the case, the card adds the first two hints`, async ({
    app,
  }) => {
    await open(app, given);
    await app.effect(effectName(expected.case));
    const panel = await measurement(app);
    const there = [expected.case, ...expected.shown];
    for (const key of Object.keys(EFFECTS))
      if (there.includes(key)) {
        await expect(onCard(panel, key)).toBeVisible();
        const [number, title] = EFFECTS[key]!;
        await expect(panel).toContainText(
          new RegExp(`${title}\\s*${number.replace(".", "\\.")}(?!\\d)`),
        );
      } else await expect(onCard(panel, key)).toHaveCount(0);
    const tops = await Promise.all(
      there.map(async (key) => (await onCard(panel, key).boundingBox())!.y),
    );
    expect(tops).toEqual(tops.toSorted((a, b) => a - b));
  });

test("the hints about a long or a short region belong to pure diffusion, not to a voltage", async ({
  app,
}) => {
  test.fail(
    !!process.env.OLD,
    "the old version shows them with a voltage, too, against p. 95–96",
  );
  await open(app, { light: 0.3, tau0: 1e-8, U: 10 });
  await app.effect(effectName("fieldLight"));
  const panel = await measurement(app);
  await expect(onCard(panel, "electronHole")).toBeVisible();
  await expect(onCard(panel, "lifetime")).toBeVisible();
});

test("with more acceptors than donors the card speaks of acceptors and holes", async ({
  app,
}) => {
  await open(app, { ND: 0, NA: 1e15, T: 50 });
  const panel = await measurement(app);
  await expect(onCard(panel, "freezeout")).toBeVisible();
  await expect(
    panel.getByText(/Die Löcher sitzen wieder an ihren Akzeptoren/),
  ).toBeVisible();
});

test("in a p-type crystal the card says that the excess drifts against the field", async ({
  app,
}) => {
  test.fail(
    !!process.env.OLD,
    "the old text says along the field for p, too, against p. 88",
  );
  await open(app, { ND: 0, NA: 1e16, light: 0.1, U: 10 });
  await expect(
    (await measurement(app)).getByText(/gegen die Feldrichtung lang/),
  ).toBeVisible();
});

const CHARTS: Record<string, string> = {
  densityT: "Dichte über T",
  sigmaT: "Leitfähigkeit über T",
  drift: "Driftgeschwindigkeit über Feld",
  mobility: "Beweglichkeit über Dotierung",
  gaps: "Bandlücken im Vergleich",
};

for (const [key, chart] of Object.entries(CHARTS))
  test(`the chart "${chart}" says where the crystal stands`, async ({
    app,
  }) => {
    for (const { name, given, expected } of charts.cases) {
      if (!name.startsWith(`${key}, `)) continue;
      await open(app, given);
      const panel = await measurement(app);
      const choice = panel.getByRole("button", { name: /^Diagramm wählen: / });
      if ((await choice.innerText()) !== chart)
        await app.pick(/^Diagramm wählen: /, chart);
      // Read aloud, a subscript has no mark
      const said = expected.description.de.replaceAll("_", "");
      await expect(
        panel.getByRole("img", { name: said, exact: true }),
      ).toBeVisible();
      const note = panel.getByText("ohne Licht", { exact: true });
      if ("note" in expected && expected.note?.de === "ohne Licht")
        await expect(note).toBeVisible();
      else await expect(note).toHaveCount(0);
    }
  });

test("the crystal has five charts, density over T first", async ({
  app,
  page,
}) => {
  await open(app);
  await measurement(app);
  await app.press(app.button(/^Diagramm wählen: Dichte über T$/));
  await expect(page.getByRole("menu").getByRole("menuitem")).toHaveText(
    Object.values(CHARTS),
  );
});

test("only the bands under a voltage are called not to scale", async ({
  app,
  page,
}) => {
  const hint = page.getByText("nicht maßstäblich");
  await open(app);
  await expect(hint).toBeHidden();
  await app.type("Spannung", "2");
  await expect(hint).toBeVisible();
  await app.pickLens("Dichten");
  await expect(hint).toBeHidden();
});

test("the thermometer has marks only where the case changes with the temperature", async ({
  app,
}) => {
  const freezeEnd = app.button("Ende des Ausfrierens: Regler dorthin setzen");
  const intrinsic = app.button(
    "Beginn der Eigenleitung: Regler dorthin setzen",
  );
  for (const [given, cold, hot] of [
    [{}, true, true],
    [{ ND: 1e13 }, false, true],
    [{ ND: 1e17 }, true, false],
    [{ NA: 1e16 }, false, true],
    [{ ND: 0 }, false, false],
    [{ material: "SiO2" }, false, false],
  ] as const) {
    await open(app, given);
    await expect(freezeEnd).toHaveCount(cold ? 1 : 0);
    await expect(intrinsic).toHaveCount(hot ? 1 : 0);
  }
});

test("the map of effects starts with the donors over T and knows eight pairs", async ({
  app,
  page,
}) => {
  await open(app);
  const map = await app.openPanel("Landkarte der Effekte");
  const axes = map.getByRole("button", { name: "Achsen" });
  await expect(axes).toHaveText("ND über T");
  await app.press(axes);
  await expect(page.getByRole("menu").getByRole("menuitem")).toHaveText([
    "ND über T",
    "NA über T",
    "NA über ND",
    "l über U",
    "hν über Φ",
    "ND über Φ",
    "NA über Φ",
    "τ₀ über Φ",
  ]);
});

test("σ and j open their formulas", async ({ app, page }) => {
  await open(app, { U: 2 });
  for (const name of ["Leitfähigkeit", "Stromdichte"]) {
    const value = await app.computed(name).innerText();
    await app.press(app.computed(name));
    const formula = page.getByRole("dialog", { name: `Formel zu ${name}` });
    await expect(formula).toContainText(value);
    await page.keyboard.press("Escape");
    await expect(formula).toBeHidden();
  }
});

test.describe("in English", () => {
  test.use({ locale: "en-US" });

  test("the crystal speaks English, too", async ({ page }) => {
    const effect = (name: string) =>
      page.getByRole("img", { name: `Effect: ${name}`, exact: true });
    await page.goto(`/${crystal()}`);
    await expect(effect("Extrinsic (saturation) range")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Conductivity: 1,82 S/cm" }),
    ).toBeVisible();
    await expect(
      page.getByRole("img", {
        name: charts.cases[0]!.expected.description.en!.replaceAll("_", ""),
        exact: true,
      }),
    ).toBeVisible();
    await page.goto(`/${crystal({ light: 0.3, U: 2 })}`);
    await expect(effect("Field plus light")).toBeVisible();
  });
});

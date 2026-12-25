import { expect, test, WITHOUT_MOTION } from "./app";
import {
  at,
  calculated,
  closeFormula,
  constant,
  openFormula,
  VALUES,
} from "./values";

test.use(WITHOUT_MOTION);

for (const { device, hash, pages } of VALUES) {
  test(`${device}: Enter on every value opens its formula, with symbols, numbers and the value as the result`, async ({
    app,
  }) => {
    await app.open(hash);
    for (const name of Object.keys(pages)) {
      const text = await calculated(app, name).innerText();
      const formula = await openFormula(app, name, "keyboard");
      await expect(formula, name).toContainText(
        `Ergebnis${text.replace(/^.*= /s, "")}`,
      );
      // The formula, the same with numbers, a symbol for each row
      const rows = await formula.getByRole("listitem").count();
      expect(rows, name).toBeGreaterThan(0);
      await expect(formula.getByRole("math"), name).toHaveCount(2 + rows);
      await closeFormula(app, formula);
    }
  });

  test(`${device}: a formula names the page of its equation`, async ({
    app,
  }) => {
    test.fail(!!process.env.OLD, "the old version names chapters, some wrong");
    await app.open(hash);
    for (const [name, page] of Object.entries(pages)) {
      const formula = await openFormula(app, name, "keyboard");
      await expect(
        formula.getByText(page, { exact: true }),
        name,
      ).toBeVisible();
      await closeFormula(app, formula);
    }
  });
}

test("the formula of a pnp and of a pFET names their own carriers and signs", async ({
  app,
}) => {
  await app.open(at("bipolar", "type=pnp"));
  let formula = await openFormula(app, "Transportfaktor");
  await expect(
    formula.getByRole("listitem").filter({ hasText: "Löcher" }),
  ).not.toHaveCount(0);
  await expect(formula).not.toContainText("Elektronen");
  await closeFormula(app, formula);

  await app.open(at("mosfet", "type=pfet"));
  await expect(calculated(app, "Drainstrom je µm Weite")).toHaveText(/^−/);
  formula = await openFormula(app, "Drainstrom je µm Weite");
  await expect(formula).toContainText("Ergebnis−");
  await expect(
    formula.getByRole("listitem").filter({ hasText: "Drain-Source-Spannung" }),
  ).toContainText(/Parameter\s*−1,00 V/);
});

test("a formula fills in more digits where its terms nearly cancel", async ({
  app,
}) => {
  // j_B is the small rest of j_E − j_C.
  await app.open(at("bipolar"));
  const formula = await openFormula(app, "Basisstromdichte");
  await expect(formula).toContainText("Ergebnis0,0583 A/cm²");
  await expect(formula.getByRole("math").nth(1)).toContainText(
    /6,44\d{2,}.*−.*6,39\d{2,}|6,4\d{3,}.*6,3\d{3,}/s,
  );
});

test("a constant takes a prefix in place of that of its unit, which goes meanwhile", async ({
  app,
}) => {
  await app.open(at("bipolar"));
  const settings = await app.settings("Konstanten");
  const narrowing = await constant(
    app,
    settings,
    "Bipolartransistor",
    "Vorfaktor der Bandlücken-Verengung",
  );
  const row = settings.getByRole("group", {
    name: "Vorfaktor der Bandlücken-Verengung",
    exact: true,
  });
  await expect(narrowing).toHaveValue("18,7");
  await expect(row.getByText("meV", { exact: true })).toBeVisible();
  await narrowing.fill("20m");
  await expect(row.getByText("eV", { exact: true })).toBeVisible();
  await expect(app.page).toHaveURL(/c\.dWgBGN=0\.02(&|$)/);
  await narrowing.press("Tab");
  await expect(narrowing).toHaveValue("20");
  await expect(row.getByText("meV", { exact: true })).toBeVisible();
});

test("a model warning goes with the constant that caused it", async ({
  app,
}) => {
  await app.open(at("crystal", "T=300"));
  const settings = await app.settings("Konstanten");
  const density = await constant(
    app,
    settings,
    "Material",
    "Effektive Zustandsdichte im Leitungsband",
  );
  await density.fill("1e15");
  await expect(settings).toContainText(
    /Voraussetzung verletzt: Die Boltzmann-Näherung gilt nicht mehr: .*Betroffen: Effektive Zustandsdichte im Leitungsband \(Si\)/,
  );
  await density.fill("2,8·10^19");
  await expect(settings).not.toContainText("Voraussetzung verletzt");
});

test("thresholds in the wrong order get a warning, at the changed one only", async ({
  app,
}) => {
  await app.open(at("mosfet"));
  const settings = await app.settings("Konstanten");
  const lower = await constant(
    app,
    settings,
    "Effekt-Erkennung",
    "Abschnürung: untere Grenze",
  );
  await lower.fill("1,05");
  const warning = app.page.getByText(
    "Die Reihenfolge der Schwellen ist vertauscht, ein Fall wird unerreichbar.",
  );
  await expect(warning).toHaveCount(1);
  await expect(
    settings
      .getByRole("group", { name: "Abschnürung: untere Grenze", exact: true })
      .filter({ has: warning }),
  ).toBeVisible();
  await lower.fill("1,04");
  await expect(warning).toHaveCount(0);
});

test.describe("in English", () => {
  test.use({ locale: "en-US" });

  test("numbers stay European, and both a comma and a point are read", async ({
    app,
    page,
  }) => {
    await page.goto(`/${at("junction", "U=0.45")}`);
    const value = page.getByRole("button", { name: /^Voltage: / });
    await expect(value).toHaveText("450 mV");
    for (const typed of ["0.52", "0,52"]) {
      await app.press(value);
      const field = page.getByRole("textbox", { name: "Voltage", exact: true });
      await expect(field).toHaveAccessibleDescription(
        "Range −16,0 V to 1,00 V",
      );
      await field.fill("x");
      await expect(field).toHaveAccessibleDescription(
        /Not a readable number\./,
      );
      await field.fill(typed);
      await field.press("Enter");
      await expect(value).toHaveText("520 mV");
    }
    await app.press(page.getByRole("button", { name: /^Current density: / }));
    const formula = page.getByRole("dialog", {
      name: "Formula for Current density",
    });
    for (const part of ["Substituted", "Result", "Legend"])
      await expect(formula.getByText(part, { exact: true })).toBeVisible();
    await expect(
      formula.getByRole("listitem").filter({ hasText: "Elementary charge" }),
    ).toContainText(/constant\s*1,6·10⁻¹⁹ A·s/);
  });
});

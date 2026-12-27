import { expect, test, WITHOUT_MOTION } from "./app";
import { measurement } from "./app-parts";
import {
  at,
  calculated,
  closeFormula,
  constant,
  field,
  limit,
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
  await expect(formula).toContainText("Ergebnis0,0108 A/cm²");
  await expect(formula.getByRole("math").nth(1)).toContainText(
    /6,48\d{2,}.*−.*6,47\d{2,}/s,
  );
});

test("a constant takes a prefix in place of that of its unit, which goes meanwhile", async ({
  app,
}) => {
  await app.open(at("bipolar"));
  const settings = await app.settings("Konstanten");
  const course = await constant(
    app,
    settings,
    "Bipolartransistor",
    "Temperaturgang der Stromverstärkung",
  );
  const row = settings.getByRole("group", {
    name: "Temperaturgang der Stromverstärkung",
    exact: true,
  });
  await expect(course).toHaveValue("90");
  await expect(row.getByText("meV", { exact: true })).toBeVisible();
  await course.fill("20m");
  await expect(row.getByText("eV", { exact: true })).toBeVisible();
  await expect(app.page).toHaveURL(/c\.dWB=0\.02(&|$)/);
  await course.press("Tab");
  await expect(course).toHaveValue("20");
  await expect(row.getByText("meV", { exact: true })).toBeVisible();
});

test("every assumption that changed constants violate is named with those that did it", async ({
  app,
}) => {
  await app.open(
    at("junction", "T=300", "c.Wg_Si=0.5", "c.NL_Si=1e21", "c.NV_Si=1e21"),
  );
  const settings = await app.settings("Konstanten");
  await expect(settings).toContainText(
    /Voraussetzung verletzt: Die Dotierung überwiegt nicht mehr: .*Betroffen: Bandlücke \(Si\)/,
  );
  await expect(settings).toContainText(
    /Voraussetzung verletzt: Es gibt kaum noch eine Barriere: .*Betroffen: Bandlücke \(Si\), Äquivalente Zustandsdichte im Valenzband \(Si\)/,
  );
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

test("a typed value is taken exactly: comma or point, spaces, any minus, powers of ten and prefixes", async ({
  app,
}) => {
  await app.open(at("junction"));
  for (const [typed, shown] of [
    ["0,45", "450 mV"],
    ["0.4", "400 mV"],
    ["350m", "350 mV"],
    ["35e-2", "350 mV"],
    ["3·10^-1", "300 mV"],
    ["-2,5", "−2,50 V"],
    ["−1 0", "−10,0 V"],
    ["0", "0 V"],
  ]) {
    await app.type("Spannung", typed!);
    await expect(app.value("Spannung"), typed).toHaveText(shown!);
  }
  // In a field in µm the prefix stands for that of the unit.
  for (const [typed, shown] of [
    ["500n", "500 nm"],
    ["20", "20,0 µm"],
    ["0,2m", "200 µm"],
  ]) {
    await app.type("Weite des p-Gebiets", typed!);
    await expect(app.value("Weite des p-Gebiets"), typed).toHaveText(shown!);
  }
});

test("a beginning counts at once, but once the input leaves the range the value from before is back", async ({
  app,
}) => {
  await app.open(at("bipolar", "UBE=0.5"));
  const slider = app.slider("Basis–Emitter");
  const typing = await field(app, "Basis–Emitter");
  await typing.fill("");
  await typing.pressSequentially("0,6");
  await expect(slider).toHaveAttribute("aria-valuetext", "600 mV");
  await typing.pressSequentially("5x");
  await expect(slider).toHaveAttribute("aria-valuetext", "500 mV");
  await expect(typing).toHaveAccessibleDescription(/Keine lesbare Zahl\./);
  await typing.press("Backspace");
  await expect(slider).toHaveAttribute("aria-valuetext", "650 mV");
  await expect(typing).not.toHaveAttribute("aria-invalid", "true");
  await typing.fill("65");
  await expect(slider).toHaveAttribute("aria-valuetext", "500 mV");
  await expect(typing).toHaveAccessibleDescription(
    /Außerhalb des Bereichs, nicht übernommen\./,
  );
  await typing.press("Enter");
  await expect(typing).toBeHidden();
  await expect(app.value("Basis–Emitter")).toHaveText("500 mV");
});

test("the ends can be typed as the field says them, and nothing beyond", async ({
  app,
}) => {
  await app.open(at("junction"));
  for (const [typed, shown] of [
    ["-16", "−16,0 V"],
    ["-16,1", "−16,0 V"],
    ["1", "1,00 V"],
    ["1,01", "1,00 V"],
  ]) {
    await app.type("Spannung", typed!);
    await expect(app.value("Spannung"), typed).toHaveText(shown!);
  }
});

test("pnp and pFET say and take their voltages with the real sign", async ({
  app,
}) => {
  await app.open(at("bipolar", "type=pnp"));
  await expect(app.value("Basis–Emitter")).toHaveText("−650 mV");
  const typing = await field(app, "Basis–Emitter");
  await expect(typing).toHaveAccessibleDescription(
    "Bereich −0,900 V bis 5,00 V",
  );
  await typing.fill("-0,6");
  await typing.press("Enter");
  await expect(app.value("Basis–Emitter")).toHaveText("−600 mV");
  await expect(app.slider("Basis–Emitter")).toHaveAttribute(
    "aria-valuetext",
    "−600 mV",
  );
  await expect(app.page).toHaveURL(/UBE=0\.6(&|$)/);

  await app.open(at("mosfet", "type=pfet"));
  await app.type("Drain–Source", "-0,5");
  await expect(app.value("Drain–Source")).toHaveText("−500 mV");
  await expect(app.page).toHaveURL(/UDS=0\.5(&|$)/);
});

test("0 is no doping where that is possible, elsewhere it is out of range", async ({
  app,
}) => {
  await app.open(at("crystal"));
  await app.setup(async () => {
    const typing = await field(app, "Donatoren");
    await expect(typing).toHaveAccessibleDescription(
      "„ohne“ (0) oder 10¹³ cm⁻³ bis 10¹⁹ cm⁻³",
    );
    await typing.fill("0");
    await typing.press("Enter");
    await expect(app.value("Donatoren")).toHaveText("ohne");
    const slider = app.slider("Donatoren");
    await expect(slider).toHaveAttribute("aria-valuetext", "ohne");
    // The first key leads to the smallest doping, the way back to none.
    await slider.press("ArrowRight");
    await expect(app.value("Donatoren")).toHaveText("10¹³ cm⁻³");
    await slider.press("ArrowLeft");
    await expect(app.value("Donatoren")).toHaveText("ohne");
    await app.type("Temperatur", "0");
    await expect(app.value("Temperatur")).toHaveText("300 K");
  });
});

test("keys there and back return to a typed value, also after a key that had nowhere left to go", async ({
  app,
}) => {
  await app.open(at("junction"));
  await app.setup(async () => {
    const [slider, value] = [app.slider("Licht"), app.value("Licht")];
    await slider.press("End");
    await expect(value).toHaveText("100 %");
    await slider.press("ArrowRight");
    // Shown rounded, like the step after it; the one before is 33 %.
    await app.type("Licht", "33,5");
    await expect(value).toHaveText("34 %");
    await slider.press("ArrowRight");
    await expect(slider).toHaveAttribute("aria-valuetext", "34 %");
    await slider.press("ArrowLeft");
    await expect(value).toHaveText("34 %");
    await slider.press("ArrowLeft");
    await expect(value).toHaveText("33 %");
  });
});

test("ten keys are one Page key, and the way back to 0 V ends at exactly 0 V", async ({
  app,
}) => {
  await app.open(at("crystal"));
  const [slider, value] = [app.slider("Spannung"), app.value("Spannung")];
  for (let i = 0; i < 10; i++) await slider.press("ArrowUp");
  await expect(value).toHaveText("200 mV");
  await slider.press("PageDown");
  await expect(value).toHaveText("0 V");
  await expect(app.computed("Stromdichte")).toHaveText("0 A/cm²");
  await slider.press("PageUp");
  await expect(value).toHaveText("200 mV");
  for (let i = 0; i < 17; i++) await slider.press("ArrowDown");
  for (let i = 0; i < 7; i++) await slider.press("ArrowRight");
  await expect(value).toHaveText("0 V");
});

test("a control stops where the current gets too large, and the message says why", async ({
  app,
}) => {
  await app.open(at("bipolar"));
  await app.slider("Basis–Emitter").press("End");
  await expect(limit(app)).toBeVisible();
  await expect(
    app.page.getByText(/^Mehr Strom verträgt das Bauelement nicht/),
  ).toBeVisible();
  await expect(app.value("Basis–Emitter")).toHaveText("869 mV");
  await expect(app.computed("Emitterstromdichte")).toHaveText(
    /^(10\s000|9\s9[89]0) A/,
  );
});

test("a limit at 0 V is exactly 0 V", async ({ app }) => {
  await app.open(at("mosfet", "UDS=-0.6", "UBS=-1"));
  await app.type("Substrat–Source", "0,5");
  await expect(limit(app)).toBeVisible();
  await expect(
    app.page.getByText(/^Eine Substratdiode käme in Durchlass/),
  ).toBeVisible();
  await expect(app.value("Substrat–Source")).toHaveText("0 V");
});

test("what a limit forbids in a link comes with the voltages it allows", async ({
  app,
}) => {
  await app.open(at("mosfet", "dox=2e-7", "UGS=3"));
  await expect(app.value("Drain–Source")).toHaveText("640 mV");
  await expect(app.slider("Gate")).toHaveAttribute("aria-valuetext", "2,40 V");
  await expect(limit(app)).toHaveCount(0);
});

test("the formula of a value without a number opens, too", async ({ app }) => {
  await app.open(at("bipolar", "UBE=0", "UCE=2"));
  await measurement(app);
  await expect(app.computed("Emitterwirkungsgrad")).toHaveText("–");
  const formula = await openFormula(app, "Emitterwirkungsgrad");
  await expect(formula).toContainText("Ergebnis–");
});

test("fields for a value that were closed are let go: typing often does not fill the memory", async ({
  app,
}) => {
  await app.open(at("junction"));
  await app.page.evaluate(() => {
    const seen: WeakRef<Element>[] = [];
    Object.assign(window, { seen });
    document.addEventListener("focusin", ({ target }) => {
      if (target instanceof HTMLInputElement) seen.push(new WeakRef(target));
    });
  });
  for (let times = 0; times < 25; times++) {
    await app.value("Spannung").press("Enter");
    const field = app.page.getByRole("textbox", { name: "Spannung" });
    await field.press("Escape");
    await expect(app.value("Spannung")).toBeFocused();
  }
  await app.page.requestGC();
  const [opened, kept] = await app.page.evaluate(() => {
    const { seen } = window as unknown as { seen: WeakRef<Element>[] };
    return [seen.length, seen.filter((one) => one.deref()).length];
  });
  expect(opened).toBe(25);
  // The controls used last are remembered.
  expect(kept).toBeLessThan(10);
});

import { expect, test, WITHOUT_MOTION } from "./app";
import {
  at,
  closeFormula,
  constant,
  field,
  formulaOf,
  limit,
  measurement,
  openFormula,
} from "./values";

test.use(WITHOUT_MOTION);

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

test("Esc brings back the value from before typing", async ({ app }) => {
  await app.open(at("junction", "U=-3"));
  const typing = await field(app, "Spannung");
  await typing.fill("0,3");
  await expect(app.computed("Stromdichte")).not.toHaveText(/^−/);
  await typing.press("Escape");
  await expect(typing).toBeHidden();
  await expect(app.value("Spannung")).toHaveText("−3,00 V");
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
  await expect(app.value("Basis–Emitter")).toHaveText("876 mV");
  await expect(app.computed("Emitterstromdichte")).toHaveText(
    /^(10\s000|9\s990) A/,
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
  await expect(app.value("Drain–Source")).toHaveText("679 mV");
  await expect(app.slider("Gate")).toHaveAttribute("aria-valuetext", "2,47 V");
  await expect(limit(app)).toHaveCount(0);
});

test("a constant that forbids the setting moves it; its default brings the setting back", async ({
  app,
}) => {
  await app.open(at("crystal", "U=20"));
  const settings = await app.settings("Konstanten");
  const largest = await constant(
    app,
    settings,
    "Grenzen der Regler",
    "Größte Stromdichte",
  );
  await largest.fill("100");
  await app.closeSettings();
  await expect(app.value("Spannung")).toHaveText("1,65 V");
  await app.press(app.button("Ergebnisse unzuverlässig"));
  await app.press(
    app.page.getByRole("button", { name: /^Zurück zum Standard/ }),
  );
  await expect(largest).toHaveValue(/^10\s000$/);
  await app.closeSettings();
  await expect(app.value("Spannung")).toHaveText("20,0 V");
});

test("a constant says what is wrong with an input and keeps the last value", async ({
  app,
}) => {
  await app.open(at("junction"));
  const settings = await app.settings("Konstanten");
  const gap = await constant(app, settings, "Material", "Bandlücke");
  const row = settings.getByRole("group", { name: "Bandlücke", exact: true });
  await expect(gap).toHaveValue("1,12");
  await gap.fill("viel");
  await expect(gap).toHaveAttribute("aria-invalid", "true");
  await expect(row).toContainText("Keine lesbare Zahl.");
  await gap.fill("1150m");
  await expect(row).not.toContainText("Keine lesbare Zahl.");
  await expect(row).toContainText("geändert");
  await expect(app.page).toHaveURL(/c\.Wg_Si=1\.15(&|$)/);
  await gap.fill("1000");
  await expect(row).toContainText(/Nur Werte von .* bis .*\./);
  await gap.fill("0,4");
  await expect(row).toContainText(
    "Außerhalb des Vertrauensbereichs von 0,5 bis 8 eV: Darunter überwiegt die Eigenleitung jede Dotierung",
  );
  await gap.fill("1,12");
  await expect(row).not.toContainText("geändert");
  await expect(app.page).not.toHaveURL(/c\.Wg_Si/);
});

test("an assumption that a changed constant violates is named with that constant", async ({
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
    /Voraussetzung verletzt: Es gibt kaum noch eine Barriere: .*Betroffen: Bandlücke \(Si\), Effektive Zustandsdichte im Valenzband \(Si\)/,
  );
});

test("a value opens its formula: with the numbers of the setting, the result and what each symbol is", async ({
  app,
}) => {
  await app.open(at("junction", "U=0.45"));
  const result = await app.computed("Stromdichte").innerText();
  const formula = await openFormula(app, "Stromdichte");
  for (const part of ["Eingesetzt", "Ergebnis", "Legende"])
    await expect(formula.getByText(part, { exact: true })).toBeVisible();
  await expect(formula).toContainText(`Ergebnis${result}`);
  const rows = formula.getByRole("listitem");
  await expect(rows).toHaveCount(11);
  await expect(rows.filter({ hasText: "Elementarladung" })).toContainText(
    /Konstante\s*1,6·10⁻¹⁹ A·s/,
  );
  await expect(
    rows.filter({ hasText: "Diffusionskonstante der Löcher" }),
  ).toContainText(/berechnet\s*12,3 cm²\/s/);
  await closeFormula(app, formula);
  await expect(app.computed("Stromdichte")).toBeFocused();
});

test("the formula of a value without a number opens, too", async ({ app }) => {
  await app.open(at("bipolar", "UBE=0", "UCE=2"));
  await measurement(app);
  await expect(app.computed("Emitterwirkungsgrad")).toHaveText("–");
  const formula = await openFormula(app, "Emitterwirkungsgrad");
  await expect(formula).toContainText("Ergebnis–");
});

test("a constant in the legend leads to its field in the settings", async ({
  app,
}) => {
  await app.open(at("junction"));
  await measurement(app);
  const formula = await openFormula(app, "Diffusionsspannung");
  const temperature = formula
    .getByRole("listitem")
    .filter({ hasText: "Eigenleitungsdichte" });
  await expect(temperature.getByRole("button")).toHaveCount(0);
  await closeFormula(app, formula);
  if (app.phone) await app.closePanel("Messung");

  const current = await openFormula(app, "Stromdichte");
  await app.press(current.getByRole("button", { name: /Elementarladung/ }));
  await expect(formulaOf(app, "Stromdichte")).toHaveCount(0);
  const q = app.page.getByRole("textbox", {
    name: "Elementarladung",
    exact: true,
  });
  await expect(q).toBeInViewport();
  await expect(q).toHaveValue("1,60206·10⁻¹⁹");
});

import { expect, test, WITHOUT_MOTION } from "./app";
import { measurement } from "./app-parts";
import {
  at,
  closeFormula,
  field,
  formulaOf,
  limit,
  openFormula,
} from "./values";

test.use(WITHOUT_MOTION);

test("Esc brings back the value from before typing", async ({ app }) => {
  await app.open(at("junction", "U=-3"));
  const typing = await field(app, "Spannung");
  await typing.fill("0,3");
  await expect(app.computed("Stromdichte")).not.toHaveText(/^−/);
  await typing.press("Escape");
  await expect(typing).toBeHidden();
  await expect(app.value("Spannung")).toHaveText("−3,00 V");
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

test("the message of a limit stands where the control is not that reached it", async ({
  app,
  page,
}) => {
  await app.open("#sim=bipolar&UBE=0.7&UCE=9&NB=1e16&WB=5e-5");
  const control = app.slider("Kollektor–Emitter");
  await control.press("End");
  await expect(limit(app)).toBeVisible();
  const { height } = page.viewportSize()!;
  expect((await limit(app).boundingBox())!.y).toBeLessThan(height / 2);
  expect((await control.boundingBox())!.y).toBeGreaterThan(height / 2);
});

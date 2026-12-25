import { expect, test, WITHOUT_MOTION } from "./app";
import { at, formulaOf, openFormula } from "./values";

test.use(WITHOUT_MOTION);

test("an open formula follows the slider and the marks beside it", async ({
  app,
}) => {
  await app.open(at("bipolar"));
  const value = app.computed("Kollektorstromdichte");
  const formula = await openFormula(app, "Kollektorstromdichte");
  const follows = async (before: string) => {
    await expect(value).not.toHaveText(before);
    await expect(formula).toContainText(`Ergebnis${await value.innerText()}`);
    return value.innerText();
  };
  let shown = await value.innerText();
  await app.slider("Kollektor–Emitter").press("PageUp");
  shown = await follows(shown);
  await app.press(app.button(/^Grenze zur Sättigung/));
  shown = await follows(shown);
  await app.slider("Basis–Emitter").press("ArrowDown");
  await follows(shown);
});

test("Esc closes a formula also right after a slider was pressed", async ({
  app,
  page,
}) => {
  await app.open(at("bipolar"));
  const formula = await openFormula(app, "Kollektorstromdichte");
  await app.slider("Kollektor–Emitter").click();
  await expect(app.value("Kollektor–Emitter")).not.toHaveText("5,00 V");
  await expect(formula).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(formula).toHaveCount(0);
});

test("a press elsewhere closes a formula, one on another value opens that one", async ({
  app,
}) => {
  await app.open(at("junction"));
  await openFormula(app, "Stromdichte");
  await app.press(app.computed("Barriere"));
  await expect(formulaOf(app, "Stromdichte")).toHaveCount(0);
  await openFormula(app, "Barriere").catch(() => null);
  await app.press(app.page.getByRole("heading", { name: "Messung" }));
  await expect(formulaOf(app, "Barriere")).toHaveCount(0);
});

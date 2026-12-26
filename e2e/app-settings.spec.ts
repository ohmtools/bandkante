import { type App, expect, test, WITHOUT_MOTION } from "./app";
import {
  CHANGED,
  constantRow,
  constants,
  leaveMeasurement,
  measurement,
  openConstants,
  written,
} from "./app-parts";

test.use(WITHOUT_MOTION);

const diffusionVoltage = async (app: App) => {
  await measurement(app);
  const text = await app.computed("Diffusionsspannung").innerText();
  await leaveMeasurement(app);
  return text;
};

test("the language is switched and kept", async ({ app, page }) => {
  await app.open();
  const general = await app.settings("Allgemein");
  await expect(
    general.getByText("Hell oder dunkel folgt dem Gerät."),
  ).toBeVisible();
  const languages = general.getByRole("tablist", { name: "Sprache" });
  await expect(languages.getByRole("tab")).toHaveText(["Deutsch", "English"]);
  await expect(languages.getByRole("tab", { name: "Deutsch" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await app.press(languages.getByRole("tab", { name: "English" }));
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(
    page.getByRole("img", { name: "Effect: Equilibrium", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Presets", exact: true }),
  ).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test("a changed constant counts everywhere, is announced and can be taken back", async ({
  app,
  page,
}) => {
  await app.open();
  const hint = app.button(CHANGED);
  const before = await diffusionVoltage(app);
  await expect(hint).toHaveCount(0);

  let open = await constants(app, /^Material/);
  const field = constantRow(open, "Bandlücke").field;
  await expect(field).toHaveValue("1,12");
  await field.fill("1,15");
  await expect(
    open.getByRole("button", { name: /^Material\s*geändert$/ }),
  ).toBeVisible();
  await app.closeSettings();
  await expect(hint).toBeVisible();
  expect(await diffusionVoltage(app)).not.toBe(before);

  // The hint leads to the constant
  await app.press(hint);
  open = openConstants(app);
  const { group } = constantRow(open, "Bandlücke");
  await expect(group).toBeFocused();
  await expect(group).toHaveText(/S\. 28\s*· geändert/);
  await expect(constantRow(open, "Bandlücke").field).toHaveValue("1,15");
  await app.press(
    open.getByRole("button", { name: "Alle zurücksetzen", exact: true }),
  );
  const question = page.getByRole("alertdialog");
  await expect(question).toHaveAccessibleName("Alle Konstanten zurücksetzen?");
  await app.press(question.getByRole("button", { name: "Abbrechen" }));
  await expect(constantRow(open, "Bandlücke").field).toHaveValue("1,15");
  await app.press(
    open.getByRole("button", { name: "Alle zurücksetzen", exact: true }),
  );
  await app.press(question.getByRole("button", { name: "Alle zurücksetzen" }));
  await expect(constantRow(open, "Bandlücke").field).toHaveValue("1,12");
  await expect(
    open.getByRole("button", { name: "Alle zurücksetzen", exact: true }),
  ).toBeDisabled();
  await app.closeSettings();
  await expect(hint).toHaveCount(0);
  expect(await diffusionVoltage(app)).toBe(before);
});

test("one constant goes back to its default, and its row has the focus then", async ({
  app,
}) => {
  await app.open("#sim=junction&U=0.1&c.Wg_Si=1.1");
  const open = await constants(app, /^Material/);
  const gap = constantRow(open, "Bandlücke");
  await expect(gap.back).toHaveAccessibleName("Zurück zum Standard (1,12)");
  await app.press(gap.back);
  await expect(gap.field).toHaveValue("1,12");
  await expect(gap.back).toHaveCount(0);
  await expect(gap.group).toBeFocused();
});

test("a constant counts while it is typed; what is no number brings back the last value and says why", async ({
  app,
}) => {
  await app.open();
  const open = await constants(app, /^Material/);
  const { field, group } = constantRow(open, "Bandlücke");
  await field.fill("1,15");
  await written(app.page, /c\.Wg_Si=1\.15/);
  await field.fill("viel");
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toHaveAccessibleDescription(
    /^Keine lesbare Zahl\. Ohne Einheit, zum Beispiel/,
  );
  await field.fill("900");
  await expect(field).toHaveAccessibleDescription(
    /^Nur Werte von .* bis .*\.$/,
  );
  // The last value is the one from before the typing, not the last one on the way
  await expect.poll(() => app.page.url()).not.toContain("c.Wg_Si");
  await field.fill("1,14");
  await expect(group.getByText(/^Nur Werte/)).toHaveCount(0);
  await written(app.page, /c\.Wg_Si=1\.14/);
});

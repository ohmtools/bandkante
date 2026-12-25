import type { Locator } from "@playwright/test";
import { expect, test, WITHOUT_MOTION, type App } from "./app";
import {
  constants,
  goTo,
  leaveMeasurement,
  measurement,
  openConstants,
  store,
  written,
} from "./app-parts";

test.use(WITHOUT_MOTION);

const CHANGED = "Konstanten geändert";
const UNRELIABLE = "Ergebnisse unzuverlässig";

const row = (open: Locator, name: string) => {
  const group = open.getByRole("group", { name, exact: true });
  return {
    group,
    field: group.getByRole("textbox"),
    back: group.getByRole("button", { name: /^Zurück zum Standard/ }),
  };
};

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
  await expect(languages.getByRole("tab")).toHaveText(["English", "Deutsch"]);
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

test("the settings say what the app is, which version, and where its source is", async ({
  app,
}) => {
  await app.open();
  const about = await app.settings("Über");
  await expect(
    about.getByText(/^v\d+\.\d+\.\d+$/).filter({ visible: true }),
  ).toBeVisible();
  await expect(
    about.getByRole("link", { name: "Quellcode auf GitHub" }),
  ).toHaveAttribute("href", "https://github.com/ohmtools/bandkante");
  await expect(
    about.getByText("Rechnet vollständig im Browser, auch offline."),
  ).toBeVisible();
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
  const field = row(open, "Bandlücke").field;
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
  const { group } = row(open, "Bandlücke");
  await expect(group).toBeFocused();
  await expect(group).toHaveText(/S\. 28\s*· geändert/);
  await expect(row(open, "Bandlücke").field).toHaveValue("1,15");
  await app.press(
    open.getByRole("button", { name: "Alle zurücksetzen", exact: true }),
  );
  const question = page.getByRole("alertdialog");
  await expect(question).toHaveAccessibleName("Alle Konstanten zurücksetzen?");
  await app.press(question.getByRole("button", { name: "Abbrechen" }));
  await expect(row(open, "Bandlücke").field).toHaveValue("1,15");
  await app.press(
    open.getByRole("button", { name: "Alle zurücksetzen", exact: true }),
  );
  await app.press(question.getByRole("button", { name: "Alle zurücksetzen" }));
  await expect(row(open, "Bandlücke").field).toHaveValue("1,12");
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
  const gap = row(open, "Bandlücke");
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
  const { field, group } = row(open, "Bandlücke");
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

test("a value outside the range that is trusted is taken and warned about, up to the header", async ({
  app,
}) => {
  await app.open("#sim=junction&U=0.1&c.Wg_Si=0.4");
  await app.press(app.button(UNRELIABLE));
  const open = openConstants(app);
  const { field, group } = row(open, "Bandlücke");
  await expect(group).toBeFocused();
  await expect(field).toHaveAccessibleDescription(
    /Außerhalb des Vertrauensbereichs von .* bis .* eV: /,
  );
  await expect(field).not.toHaveAttribute("aria-invalid", "true");
  await expect(
    open.getByRole("button", { name: /^Material\s*(1 Warnung|\d Warnungen)$/ }),
  ).toBeVisible();
});

test("the groups of the constants; those of a material for the one that is chosen", async ({
  app,
}) => {
  await app.open();
  const open = await constants(app, "Material");
  for (const name of [
    "Naturkonstanten",
    "Material",
    "Transport und Lebensdauer",
    "Durchbruch",
    "Halbleiter",
    "pn-Übergang",
    "Bipolartransistor",
    "MOSFET",
    "Grenzen der Regler",
    "Effekt-Erkennung",
  ])
    await expect(
      open.getByRole("button", { name, exact: true }),
    ).toHaveAttribute("aria-expanded", /true|false/);
  const { field } = row(open, "Bandlücke");
  await expect(field).toHaveValue("1,12");
  await app.press(open.getByRole("button", { name: "Si", exact: true }));
  await app.press(app.entry("GaAs"));
  await expect(field).toHaveValue("1,43");
  await expect(
    open.getByRole("button", { name: "GaAs", exact: true }),
  ).toBeVisible();
});

test("the header button opens the settings without a jump to a constant", async ({
  app,
}) => {
  await app.open("#sim=junction&U=0.1&c.Wg_Si=1.1");
  const open = await app.settings("Allgemein");
  await expect(open.getByRole("textbox")).toHaveCount(0);
});

test("constants of a link count, but do not replace the stored ones", async ({
  app,
  page,
}) => {
  await store(page, { "bandkante:constants": { Wg_Si: 1.15 } });
  await app.open("#sim=junction&U=0.1&c.Wg_Si=1.1");
  const open = await constants(app, /^Material/);
  await expect(row(open, "Bandlücke").field).toHaveValue("1,1");
  await app.closeSettings();
  await app.open();
  await constants(app, /^Material/);
  await expect(row(openConstants(app), "Bandlücke").field).toHaveValue("1,15");
});

test("a limit that a constant sets moves the slider, and the wish comes back with it", async ({
  app,
}) => {
  await app.open("#sim=mosfet&dox=2e-7&UGS=1");
  await app.type("Gate", "2");
  await expect(app.value("Gate")).toHaveText("2,00 V");
  const breakdown = row(
    await constants(app, "Grenzen der Regler"),
    "Durchbruchfeldstärke des Oxids",
  ).field;
  const standard = await breakdown.inputValue();
  await breakdown.fill("5");
  await app.closeSettings();
  await expect(app.value("Gate")).not.toHaveText("2,00 V");
  await constants(app, /^Grenzen der Regler/);
  await breakdown.fill(standard);
  await app.closeSettings();
  await expect(app.value("Gate")).toHaveText("2,00 V");
});

test("constants count in all four simulations", async ({ app }) => {
  await app.open("#sim=junction&U=0.1&c.Wg_Si=1.1");
  for (const simulation of ["crystal", "bipolar", "mosfet"] as const) {
    await goTo(app, simulation);
    await written(
      app.page,
      new RegExp(`^#sim=${simulation}&.*&c\\.Wg_Si=1\\.1$`),
    );
    await expect(app.button(CHANGED)).toBeVisible();
  }
});

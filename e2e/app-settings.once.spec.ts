import { expect, test, WITHOUT_MOTION } from "./app";
import {
  CHANGED,
  constantRow,
  constants,
  goTo,
  openConstants,
  store,
  written,
} from "./app-parts";

test.use(WITHOUT_MOTION);

const UNRELIABLE = "Ergebnisse unzuverlässig";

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

test("a value outside the range that is trusted is taken and warned about, up to the header", async ({
  app,
}) => {
  await app.open("#sim=junction&U=0.1&c.Wg_Si=0.4");
  await app.press(app.button(UNRELIABLE));
  const open = openConstants(app);
  const { field, group } = constantRow(open, "Bandlücke");
  await expect(group).toBeFocused();
  await expect(field).toHaveAccessibleDescription(
    /Außerhalb des Vertrauensbereichs von .* bis .*\seV: /,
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
  const { field } = constantRow(open, "Bandlücke");
  await expect(field).toHaveValue("1,12");
  await app.press(
    open.getByRole("button", { name: "Werte für Si", exact: true }),
  );
  await app.press(app.entry("GaAs"));
  await expect(field).toHaveValue("1,43");
  await expect(
    open.getByRole("button", { name: "Werte für GaAs", exact: true }),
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
  await expect(constantRow(open, "Bandlücke").field).toHaveValue("1,1");
  await app.closeSettings();
  await app.open();
  await constants(app, /^Material/);
  await expect(constantRow(openConstants(app), "Bandlücke").field).toHaveValue(
    "1,15",
  );
});

test("a limit that a constant sets moves the slider, and the wish comes back with it", async ({
  app,
}) => {
  await app.open("#sim=mosfet&dox=2e-7&UGS=1");
  await app.type("Gate", "2");
  await expect(app.value("Gate")).toHaveText("2,00 V");
  const breakdown = constantRow(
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

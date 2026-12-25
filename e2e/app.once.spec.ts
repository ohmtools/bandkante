import type { Page } from "@playwright/test";
import { expect, test, WITHOUT_MOTION } from "./app";
import { constants, shadowList, store } from "./app-parts";

test.use(WITHOUT_MOTION);

const JUNCTION = {
  material: "Si",
  NA: 1e18,
  ND: 4.5e14,
  Wp: 0.03,
  Wn: 0.03,
  tau0: 1e-5,
  metal: false,
  T: 300,
  U: 0.4,
  light: 0,
  hnu: 1.5,
  lamp: 0.5,
};

const expectLanguage = async (page: Page, language: "de" | "en") => {
  await expect(page.locator("html")).toHaveAttribute("lang", language);
  await expect(
    page.getByRole("button", {
      name: language === "de" ? "Voreinstellungen" : "Presets",
      exact: true,
    }),
  ).toBeVisible();
};

test("what an earlier version has stored still counts", async ({
  app,
  page,
}) => {
  await store(page, {
    "bandkante:sim": '"junction"',
    "bandkante:lens": { junction: "field", mosfet: "along" },
    "bandkante:chart": { junction: "caps" },
    "bandkante:constants": { Wg_Si: 1.1 },
    "bandkante:panels": ["measure"],
    "bandkante:panel": "map",
    "bandkante:intro": true,
    "bandkante:shadows": {
      junction: [
        { id: "a", params: JUNCTION, constants: {}, color: "teal" },
        {
          id: "b",
          params: { ...JUNCTION, U: 0 },
          constants: { Wg_Si: 1.1 },
          color: "orange",
        },
      ],
    },
  });
  await app.open();
  await app.effect("Gleichgewicht");
  await expect(app.lens).toHaveAccessibleName("Linse: Feld und Ladung");
  await expect(app.button("Konstanten geändert")).toBeVisible();
  await expect(app.panel("Landkarte der Effekte")).toHaveCount(0);
  await expect(app.button("Diagramm wählen: Kapazitäten über U")).toBeVisible();
  const list = await shadowList(app);
  await expect(list.getByRole("listitem")).toHaveText([
    /400 mV.*andere Konstanten/s,
    /wie jetzt/,
  ]);
  await expect(
    list.getByRole("button", { name: "Farbe ändern: Türkis" }),
  ).toBeVisible();
  await expect(
    list.getByRole("button", { name: "Farbe ändern: Orange" }),
  ).toBeVisible();
});

for (const [what, junk] of [
  ["what is no JSON", '{"cut off'],
  ["null", "null"],
  ["a list", "[1]"],
  ["an object of something else", '{"junction":{"U":"x"},"mosfet":7}'],
])
  test(`starts as new where the storage holds ${what}`, async ({
    app,
    page,
  }) => {
    const keys = [
      ...["constants", "sim", "lens", "chart", "tempo", "shadows", "panels"],
      ...["intro", "width-measure", "width-map", "width-guide"],
    ];
    await store(page, {
      ...Object.fromEntries(keys.map((key) => [`bandkante:${key}`, junk])),
      "bandkante-locale": junk,
    });
    await page.addInitScript(
      (junk) => sessionStorage.setItem("bandkante:params", junk),
      junk,
    );
    await app.open();
    await expectLanguage(page, "de");
    await app.effect("Gleichgewicht");
    await expect(app.lens).toHaveAccessibleName("Linse: Bänder");
    await expect(app.button("Konstanten geändert")).toHaveCount(0);
    await expect(app.button("Diagramm wählen: Kennlinie")).toBeVisible();
    await expect((await shadowList(app)).getByText(/^Noch kein/)).toBeVisible();
  });

test("works where the browser stores nothing, and says that a language does not stay", async ({
  app,
  page,
}) => {
  await page.addInitScript(() => {
    for (const storage of ["localStorage", "sessionStorage"])
      Object.defineProperty(window, storage, {
        get() {
          throw new DOMException("", "SecurityError");
        },
      });
  });
  await app.open("#sim=junction&U=0.45");
  await app.effect("Ideale Diode");
  await app.press(app.button("Schatten"));
  await app.type("Spannung", "0");
  await expect((await shadowList(app)).getByText("450 mV")).toBeVisible();
  await page.keyboard.press("Escape");
  const general = await app.settings("Allgemein");
  await app.press(general.getByRole("tab", { name: "English" }));
  await expect(page.getByText("Sprache nicht gewechselt")).toBeVisible();
  await expect(
    page.getByText("Der Speicher des Browsers ist gesperrt oder voll."),
  ).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
});

for (const [locale, language] of [
  ["en-US", "en"],
  ["de-AT", "de"],
  ["fr-FR", "en"],
] as const)
  test.describe(`on a device in ${locale}`, () => {
    test.use({ locale });
    test(`speaks ${language}`, async ({ app, page }) => {
      await page.goto("/");
      await expectLanguage(page, language);
      expect(app.phone).toBe(false);
    });
  });

test("takes the first of the device’s languages that it speaks", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "languages", {
      value: ["fr-FR", "de-CH", "en-GB"],
    }),
  );
  await page.goto("/");
  await expectLanguage(page, "de");
});

test("a chosen language of an earlier version stays", async ({ page }) => {
  await store(page, { "bandkante-locale": "en" });
  await page.goto("/");
  await expectLanguage(page, "en");
});

test("a language chosen in one tab changes the others", async ({
  app,
  page,
  context,
}) => {
  await app.open();
  const other = await context.newPage();
  await other.goto("/");
  await other
    .getByRole("button", { name: "Einstellungen", exact: true })
    .click();
  await other.getByRole("tab", { name: "English" }).click();
  await expectLanguage(other, "en");
  await expectLanguage(page, "en");
});

test("constants and shadows of one tab are there in the others", async ({
  app,
  context,
}) => {
  await app.open();
  const other = await context.newPage();
  await other.goto("/");
  await expect(
    other.getByRole("button", { name: "Schatten", exact: true }),
  ).toBeEnabled();

  await app.press(app.button("Schatten"));
  await other
    .getByRole("button", { name: "Schatten verwalten", exact: true })
    .click();
  await expect(other.getByText("wie jetzt")).toBeVisible();

  const open = await constants(app, "Material");
  await open
    .getByRole("textbox", { name: "Bandlücke", exact: true })
    .fill("1,1");
  await expect(
    other.getByRole("button", { name: "Konstanten geändert" }),
  ).toBeVisible();
  await expect(other.getByText("andere Konstanten")).toBeVisible();
});

test("light or dark follows the device, also while the app is open", async ({
  app,
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await app.open();
  const ground = () =>
    page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const light = await ground();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(ground).not.toBe(light);
});

test.describe("without the part that sets the formulas", () => {
  test.use({ expectedErrors: /interactive-widget|ERR_FAILED|import|Load/i });

  test("a formula stands there as its source", async ({ app, page }) => {
    await page.route(/katex[^/]*\.js/i, (route) => route.abort());
    await app.open("#sim=junction&U=0.45");
    await app.press(app.computed("Barriere"));
    const formula = page.getByRole("dialog", { name: "Formel zu Barriere" });
    await expect(formula.getByText(/U_D/).first()).toBeVisible();
    await expect(formula.getByText("Ergebnis")).toBeVisible();
  });
});

import { expect, picture, returnsTo, test, WITHOUT_MOTION } from "./app";
import { constants, openConstants, reset, shadowList } from "./app-parts";

test.use(WITHOUT_MOTION);

test("a shared link opens exactly the same state", async ({
  app,
  page,
  browser,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text: string) => void (document.title = text),
      },
    }),
  );
  await app.open("#sim=bipolar&c.Wg_Si=1.1&NB=2e17");
  await app.type("Basis–Emitter", "0,7");
  await app.type("Kollektor–Emitter", "2,5");
  await app.pickLens("Feld und Ladung");
  await app.setup(() => app.press(app.button("Link kopieren")));
  await expect(page.getByText("Link kopiert", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Der Link öffnet genau diesen Zustand.", { exact: true }),
  ).toBeVisible();
  const link = await page.title();
  expect(link).toMatch(
    /^http.*#sim=bipolar&.*UBE=0\.7&UCE=2\.5&lens=field&c\.Wg_Si=1\.1$/,
  );

  // Someone else opens it: nothing is stored there
  const other = await browser.newContext({
    ...test.info().project.use,
    ...WITHOUT_MOTION.contextOptions,
  });
  const opened = await other.newPage();
  await opened.goto(link);
  await expect(
    opened.getByRole("button", {
      name: "Basis–Emitter: 700 mV, Wert eingeben",
    }),
  ).toBeVisible();
  await expect(
    opened.getByRole("button", {
      name: "Kollektor–Emitter: 2,50 V, Wert eingeben",
    }),
  ).toBeVisible();
  await expect(
    opened.getByRole("button", { name: "Konstanten geändert" }),
  ).toBeVisible();
  await returnsTo(
    opened.getByRole("img", { name: "Linse: Feld und Ladung" }),
    await picture(app.lens),
  );
  await other.close();
});

for (const { what, link, opens } of [
  {
    what: "written by hand, with two settings only",
    link: "#sim=junction&U=0.45",
    opens: "&U=0.45&light=0&hnu=1.5&lamp=0.5&lens=bands",
  },
  {
    what: "of the first version, which wrote six digits and an encoded plus",
    link: "#sim=junction&material=Si&NA=1e%2B18&ND=4.5e%2B14&Wp=0.03&Wn=0.03&tau0=0.00001&metal=0&T=300&U=-5&light=0&hnu=1.5&lamp=0.5&lens=field",
    opens: "&U=-5&light=0&hnu=1.5&lamp=0.5&lens=field",
  },
  {
    what: "in another order",
    link: "#lens=densities&U=0.45&sim=junction",
    opens: "&U=0.45&light=0&hnu=1.5&lamp=0.5&lens=densities",
  },
  {
    what: "with values that make no sense, each of which is the one of the start then",
    link: "#sim=junction&U=0.45&NA=-1&ND=viel&T=99999&material=Holz&lens=nah&theme=dark",
    opens: "&U=0.45&light=0&hnu=1.5&lamp=0.5&lens=bands",
  },
  {
    what: "of an unknown simulation, which counts as none",
    link: "#sim=solar&U=0.45",
    opens: "&U=0&light=0&hnu=1.5&lamp=0.5&lens=bands",
  },
  {
    what: "with something else in it",
    link: "#about",
    opens: "&U=0&light=0&hnu=1.5&lamp=0.5&lens=bands",
  },
])
  test(`opens a link ${what}`, async ({ app, page }) => {
    await app.open(link);
    // Written anew, so that whoever copies the address gets the same
    await app.pick("Voreinstellungen", /^Diode in Durchlass/);
    await reset(app);
    await page.goto("about:blank");
    await app.open(link);
    await expect(app.lens).toHaveAccessibleName(
      {
        bands: "Linse: Bänder",
        field: "Linse: Feld und Ladung",
        densities: "Linse: Dichten",
      }[/lens=(\w+)$/.exec(opens)![1]]!,
    );
    const voltage = Number(/U=([^&]+)/.exec(opens)![1]);
    await expect(app.value("Spannung")).toHaveText(
      { 0.45: "450 mV", [-5]: "−5,00 V", 0: "0 V" }[voltage]!,
    );
  });

test("a link that changes a setting counts with its own constants, not with the stored ones", async ({
  app,
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem("bandkante:constants", '{"Wg_Si":1.15}'),
  );
  await app.open("#sim=junction&U=0.45");
  await expect(app.button("Konstanten geändert")).toHaveCount(0);
});

test("a link that changes a constant only counts, too", async ({ app }) => {
  await app.open("#sim=junction&c.Wg_Si=1.1");
  await expect(app.button("Konstanten geändert")).toBeVisible();
});

test("the reset leaves constants, lens and shadows", async ({ app }) => {
  await app.open("#sim=junction&U=0.45&lens=field&c.Wg_Si=1.1");
  await app.press(app.button("Schatten"));
  await reset(app);
  await expect(app.value("Spannung")).toHaveText("0 V");
  await expect(app.lens).toHaveAccessibleName("Linse: Feld und Ladung");
  await expect(app.button("Konstanten geändert")).toBeVisible();
  await expect((await shadowList(app)).getByText("450 mV")).toBeVisible();
});

test("constants in a link that are no numbers, unknown or out of range are left out", async ({
  app,
}) => {
  await app.open(
    "#sim=junction&U=0.45&c.Wg_Si=viel&c.foo=3&c.Wg_Ge=1e9&c.epsr_Si=11.5",
  );
  await constants(app, /^Material/);
  const open = openConstants(app);
  await expect(
    open.getByRole("textbox", { name: "Bandlücke", exact: true }),
  ).toHaveValue("1,12");
  await expect(
    open.getByRole("textbox", { name: "Relative Permittivität", exact: true }),
  ).toHaveValue("11,5");
});

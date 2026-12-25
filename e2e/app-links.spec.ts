import type { Page } from "@playwright/test";
import {
  constants,
  goTo,
  openConstants,
  reset,
  shadowList,
  written,
} from "./app-parts";
import { expect, picture, returnsTo, test, WITHOUT_MOTION } from "./app";

test.use(WITHOUT_MOTION);

const JUNCTION =
  "#sim=junction&material=Si&NA=1e18&ND=4.5e14&Wp=0.03&Wn=0.03&tau0=1e-5&metal=0&T=300";

const copied = (page: Page) =>
  page.evaluate(() => navigator.clipboard.readText());

const address = (page: Page) => expect.poll(() => new URL(page.url()).hash);

/** Counts what the app calls where there is no clipboard, or where it is locked */
const lockClipboard = (page: Page) =>
  page.addInitScript(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: () => Promise.reject(new DOMException("", "NotAllowed")),
      },
    }),
  );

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
    page.getByText("Der Link öffnet genau diesen Zustand."),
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

test("where the browser does not give the clipboard, the link stands in a question to copy it from", async ({
  app,
  page,
}) => {
  await lockClipboard(page);
  await app.open("#sim=junction&U=0.45");
  const asked = new Promise<string[]>((resolve) =>
    page.once("dialog", async (dialog) => {
      resolve([dialog.type(), dialog.message(), dialog.defaultValue()]);
      await dialog.dismiss();
    }),
  );
  await app.setup(async () => {
    await app.press(app.button("Link kopieren"));
    const [type, message, link] = await asked;
    expect([type, message]).toEqual(["prompt", "Link zum Kopieren:"]);
    expect(link).toMatch(/#sim=junction&.*&U=0\.45&/);
  });
  await expect(page.getByText("Link kopiert", { exact: true })).toHaveCount(0);
});

test("the address follows every change, in one form, without a new entry in the history", async ({
  app,
  page,
}) => {
  await app.open("#sim=junction");
  const entries = await page.evaluate(() => history.length);
  await app.type("Spannung", "0,45");
  await address(page).toBe(
    `${JUNCTION}&U=0.45&light=0&hnu=1.5&lamp=0.5&lens=bands`,
  );
  await app.pickLens("Feld und Ladung");
  await address(page).toBe(
    `${JUNCTION}&U=0.45&light=0&hnu=1.5&lamp=0.5&lens=field`,
  );
  await goTo(app, "mosfet");
  await address(page).toBe(
    "#sim=mosfet&type=nfet&NA=1e17&NK=0&dox=2.6e-7&L=1e-3&T=300&UGS=1&UDS=1&UBS=0&cut=0.5&lens=cross",
  );
  expect(await page.evaluate(() => history.length)).toBe(entries);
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

test("a link pasted into the open app counts at once and is not written over", async ({
  app,
  page,
}) => {
  await app.open("#sim=junction&U=0.2");
  await app.type("Spannung", "0,3");
  await written(page, /U=0\.3&/);
  await page.evaluate(() => {
    location.hash = "#sim=mosfet&UGS=1.5&lens=along";
  });
  await expect(app.value("Gate")).toHaveText("1,50 V");
  await expect(app.lens).toHaveAccessibleName("Linse: Längs des Kanals");
  await written(page, /^#sim=mosfet&.*UGS=1\.5/);
  // What was there before stays
  await goTo(app, "junction");
  await expect(app.value("Spannung")).toHaveText("300 mV");
});

test("back in the browser goes from a pasted link to the one before", async ({
  app,
  page,
}) => {
  await app.open("#sim=junction&U=0.2");
  await page.evaluate(() => {
    location.hash = "#sim=junction&U=0.45";
  });
  await expect(app.value("Spannung")).toHaveText("450 mV");
  await page.goBack();
  await expect(app.value("Spannung")).toHaveText("200 mV");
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
  test.fail(
    !!process.env.OLD,
    "It opened such a link with the constants of the device.",
  );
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

test("the copied link is the present state, however short ago it was set", async ({
  app,
  page,
  context,
  browserName,
}) => {
  test.skip(
    browserName === "webkit",
    "WebKit gives no access to its clipboard",
  );
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await app.open("#sim=junction&U=0.2");
  await app.setup(async () => {
    await app.press(app.button("Auf den Ausgangszustand zurücksetzen"));
    await app.press(app.button("Link kopieren"));
  });
  await expect.poll(() => copied(page)).toContain(`${JUNCTION}&U=0&`);
});

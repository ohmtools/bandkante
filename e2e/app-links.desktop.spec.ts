import type { BrowserContext, Page } from "@playwright/test";
import { expect, test, WITHOUT_MOTION } from "./app";
import { address, goTo, written } from "./app-parts";

test.use(WITHOUT_MOTION);

const JUNCTION =
  "#sim=junction&material=Si&NA=1e18&ND=4.5e14&Wp=0.03&Wn=0.03&tau0=1e-5&metal=0&T=300";

/** Not every browser lets a test read the clipboard, but each one pastes. */
async function pasted(context: BrowserContext) {
  const page = await context.newPage();
  await page.setContent("<textarea></textarea>");
  const field = page.getByRole("textbox");
  await field.press("ControlOrMeta+v");
  const text = await field.inputValue();
  await page.close();
  return text;
}

/** Counts what the app calls where there is no clipboard, or where it is locked */
const lockClipboard = (page: Page) =>
  page.addInitScript(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: () => Promise.reject(new DOMException("", "NotAllowed")),
      },
    }),
  );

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

test("the copied link is the present state, however short ago it was set", async ({
  app,
  context,
  browserName,
}) => {
  if (browserName === "chromium")
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await app.open("#sim=junction&U=0.2");
  await app.press(app.button("Auf den Ausgangszustand zurücksetzen"));
  await app.press(app.button("Link kopieren"));
  await expect.poll(() => pasted(context)).toContain(`${JUNCTION}&U=0&`);
});

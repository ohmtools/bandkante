import type { Page } from "@playwright/test";
import { expect, test, WITHOUT_MOTION } from "./app";
import { misplaced, offStyle, settled, violations } from "./look-checks";

export const TOUCH = { isMobile: true, hasTouch: true };
export const PHONES = [
  { width: 360, height: 740 },
  { width: 400, height: 860 },
];
export const SIDEWAYS = { width: 844, height: 390 };
export const IPAD = { width: 834, height: 1194 };
const DESKTOP = { width: 1440, height: 900 };
const SIZES = [
  ...PHONES.map((viewport) => ({ viewport, ...TOUCH })),
  { viewport: SIDEWAYS, ...TOUCH },
  { viewport: IPAD, ...TOUCH },
  { viewport: DESKTOP },
];

const de = {
  effect: /^Effekt: /,
  simulations: "Simulationen",
  tabs: [
    ["Kristall", "Halbleiter"],
    ["pn", "pn-Übergang"],
    ["Bipolar", "Bipolartransistor"],
    ["MOSFET", "MOSFET"],
  ],
  presets: "Voreinstellungen",
  measurement: "Messung",
  map: "Landkarte der Effekte",
  guide: "Anleitung",
  next: "Weiter",
  settings: "Einstellungen",
  constants: /^Konstanten/,
  resetAll: "Alle zurücksetzen",
  material: "Material",
  about: /^Über/,
  source: "Quellcode auf GitHub",
  shadows: "Schatten verwalten",
};
const en: typeof de = {
  effect: /^Effect: /,
  simulations: "Simulations",
  tabs: [
    ["Crystal", "Semiconductor"],
    ["pn", "pn junction"],
    ["Bipolar", "Bipolar transistor"],
    ["MOSFET", "MOSFET"],
  ],
  presets: "Presets",
  measurement: "Measurement",
  map: "Map of effects",
  guide: "Guide",
  next: "Next",
  settings: "Settings",
  constants: /^Constants/,
  resetAll: "Reset all",
  material: "Material",
  about: /^About/,
  source: "Source code on GitHub",
  shadows: "Manage shadows",
};
const LANGUAGES = {
  de: { locale: "de-DE", colorScheme: "light", m: de },
  en: { locale: "en-GB", colorScheme: "dark", m: en },
} as const;

/** A column, a page of its own, or between them a sheet, which is a dialog */
const panelOf = (page: Page, name: string) =>
  page
    .getByRole("region", { name, exact: true })
    .or(page.getByRole("dialog", { name, exact: true }));

/** One look at what is there now; soft, so that a run says everything that is wrong */
async function look(page: Page, { covered = false } = {}) {
  await settled(page);
  expect.soft(await misplaced(page, { covered })).toEqual([]);
  expect.soft(await offStyle(page)).toEqual([]);
  expect.soft(await violations(page)).toEqual([]);
}

/** Everything there is to see, at every size: German and light, or English and dark */
export function everyView(language: keyof typeof LANGUAGES) {
  const { locale, colorScheme, m } = LANGUAGES[language];
  for (const size of SIZES) {
    const { width, height } = size.viewport;
    test.describe(`${width} × ${height}, ${locale}, ${colorScheme}`, () => {
      test.use({ ...size, ...WITHOUT_MOTION, locale, colorScheme });

      const button = (page: Page, name: string | RegExp) =>
        page.getByRole("button", { name, exact: true });
      const device = (page: Page) => page.getByRole("img", { name: m.effect });
      const open = async (page: Page, hash = "") => {
        await page.goto(`/${hash}`);
        await expect(device(page)).toBeVisible();
      };

      test("every simulation", async ({ page }) => {
        await open(page);
        for (const names of m.tabs) {
          await page
            .getByRole("tablist", { name: m.simulations })
            .getByRole("tab", { name: new RegExp(`^(${names.join("|")})$`) })
            .click();
          await expect(device(page)).toBeVisible();
          await look(page);
        }
      });

      test("the measurement and the map", async ({ page }) => {
        await open(page, "#sim=junction&U=0.45");
        for (const name of [m.measurement, m.map]) {
          const panel = panelOf(page, name);
          if (!(await panel.isVisible())) await button(page, name).click();
          await expect(panel).toBeVisible();
          await look(page, { covered: width < 1024 });
          if (width < 1024) await page.keyboard.press("Escape");
        }
      });

      test("the guide", async ({ page }) => {
        await open(page);
        await button(page, m.guide).click();
        const title = page.getByRole("heading", { level: 3 });
        for (let step = 1; step <= 4; step++) {
          // Where it is low the title may give way to the device
          if (height > 600) await expect(title).toBeInViewport({ ratio: 1 });
          await expect(button(page, m.next)).toBeInViewport({ ratio: 1 });
          await expect(device(page)).toBeInViewport({ ratio: 1 });
          await look(page);
          const before = await title.innerText();
          await button(page, m.next).click();
          await expect(title).not.toHaveText(before);
        }
      });

      test("the settings, with a constant that has a warning", async ({
        page,
      }) => {
        await open(page, "#sim=junction&U=0.1&c.Wg_Si=0.4");
        await button(page, m.settings).click();
        await look(page, { covered: true });
        await button(page, m.constants).click();
        await expect(button(page, m.resetAll)).toBeInViewport({ ratio: 1 });
        const group = page.getByRole("button", {
          name: new RegExp(`^${m.material}`),
        });
        if ((await group.getAttribute("aria-expanded")) !== "true")
          await group.click();
        await look(page, { covered: true });
        if (width < 1024) await page.goBack();
        await button(page, m.about).click();
        await expect(page.getByRole("link", { name: m.source })).toBeInViewport(
          { ratio: 1 },
        );
        await look(page, { covered: true });
      });

      test("what opens over the page: presets, shadows and a formula", async ({
        page,
      }) => {
        await open(page, "#sim=junction&U=0.45");
        await button(page, m.presets).click();
        await expect(
          page.getByRole("dialog").or(page.getByRole("menu")).last(),
        ).toBeVisible();
        await look(page, { covered: true });
        await page.keyboard.press("Escape");
        await expect(
          page.getByRole("dialog").or(page.getByRole("menu")),
        ).toHaveCount(0);
        await button(page, m.shadows).click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await look(page, { covered: true });
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await button(page, /^(Stromdichte|Current density): /).click();
        await expect(
          page.getByRole("dialog").getByRole("math").first(),
        ).toBeVisible();
        await look(page, { covered: true });
      });
    });
  }
}

import type { Page } from "@playwright/test";
import { App, expect, test, WITHOUT_MOTION } from "./app";
import { ACTIONS, guide } from "./app-parts";
import { boxOf } from "./bench";
import {
  misplaced,
  offStyle,
  outsideOfLandmarks,
  settled,
  violations,
} from "./look-checks";

const TOUCH = { isMobile: true, hasTouch: true };
const PHONES = [
  { width: 360, height: 740 },
  { width: 400, height: 860 },
];
const SIDEWAYS = { width: 844, height: 390 };
const IPAD = { width: 834, height: 1194 };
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
const LANGUAGES = [
  { locale: "de-DE", colorScheme: "light", m: de },
  { locale: "en-GB", colorScheme: "dark", m: en },
] as const;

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

for (const size of SIZES)
  for (const { locale, colorScheme, m } of LANGUAGES) {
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

test.describe("the header", () => {
  test.use(WITHOUT_MOTION);

  for (const width of [360, 640, 700, 768, 1024, 1112, 1280, 1440, 1920])
    test(`${width} px wide: one row, the name of the app wholly there or not at all`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      const app = new App(page, false);
      // With the hint on changed constants there is the least room
      await app.open("#sim=junction&U=0.1&c.Wg_Si=0.4");
      await settled(page);
      const banner = page.getByRole("banner");
      const { height } = await boxOf(banner.locator("> div").first());
      expect(height).toBeLessThanOrEqual(58);
      const name = banner
        .locator(":not(h1)")
        .getByText("Bandkante", { exact: true });
      if (await name.isVisible()) {
        const cut = await name.evaluate((one) => {
          const range = document.createRange();
          range.selectNodeContents(one);
          return (
            range.getBoundingClientRect().right -
            one.getBoundingClientRect().right
          );
        });
        expect(cut).toBeLessThanOrEqual(1);
      }
      const tabs = page
        .getByRole("tablist", { name: "Simulationen" })
        .getByRole("tab");
      const boxes = [];
      for (const button of [
        ...(width < 640 ? [] : await tabs.all()),
        app.button("Ergebnisse unzuverlässig"),
        ...ACTIONS.map((name) => app.button(name)),
      ]) {
        await expect(button).toBeInViewport({ ratio: 1 });
        boxes.push(await boxOf(button));
      }
      for (const [i, box] of boxes.slice(1).entries())
        expect(box.x).toBeGreaterThanOrEqual(boxes[i].x + boxes[i].width - 0.5);
      expect(new Set(boxes.map(({ y, height }) => y + height / 2)).size).toBe(
        1,
      );
    });
});

test.describe("on a tablet", () => {
  test.use({ viewport: IPAD, ...TOUCH, ...WITHOUT_MOTION });

  test("a panel is a sheet at the right edge, over the device; a tap beside it closes it", async ({
    page,
  }) => {
    const app = new App(page, false);
    await app.open();
    const sheet = page.getByRole("dialog", { name: "Messung", exact: true });
    await expect(sheet).toHaveCount(0);
    await app.press(app.button("Messung"));
    await expect(sheet).toBeVisible();
    await settled(page);
    const { x, width, height } = await boxOf(sheet);
    expect(Math.round(x + width)).toBe(IPAD.width);
    expect(width).toBeGreaterThanOrEqual(379);
    expect(width).toBeLessThan(IPAD.width - 200);
    expect(height).toBeGreaterThan(1000);
    await page.touchscreen.tap(60, 700);
    await expect(sheet).toHaveCount(0);
  });

  test("the guide is a card above the device here, too", async ({ page }) => {
    const app = new App(page, false);
    await app.open();
    const steps = guide(app);
    await steps.open();
    const { y, height } = await boxOf(steps.title);
    expect(y + height).toBeLessThanOrEqual((await boxOf(app.device)).y);
    await expect(app.device).toBeInViewport({ ratio: 1 });
  });
});

test.describe("a phone turned sideways", () => {
  test.use({ viewport: PHONES[1], ...TOUCH, ...WITHOUT_MOTION });

  test("keeps the simulation, its settings and the step of the guide", async ({
    page,
  }) => {
    const app = new App(page, true);
    await app.open();
    const steps = guide(app);
    await steps.open();
    await steps.goTo(3);
    await page.setViewportSize(SIDEWAYS);
    await expect(steps.title).toHaveText(/^Kurzes Bahngebiet/);
    await expect(app.value("Spannung")).toHaveText("300 mV");
    await expect(
      page.getByRole("tab", { name: "pn", exact: true }),
    ).toHaveAttribute("aria-selected", "true");
    await page.setViewportSize(PHONES[1]);
    await expect(steps.title).toHaveText(/^Kurzes Bahngebiet/);
    await expect(app.device).toBeInViewport({ ratio: 1 });
  });
});

test("everything lies in a landmark, so that a screen reader can jump to it", async ({
  page,
}) => {
  test.fail(!!process.env.OLD, "The sources stood outside of all of them.");
  await page.setViewportSize(PHONES[0]);
  await page.goto("/");
  await expect(page.getByRole("img", { name: de.effect })).toBeVisible();
  expect(await outsideOfLandmarks(page)).toEqual([]);
});

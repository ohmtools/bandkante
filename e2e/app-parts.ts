import type { Locator, Page } from "@playwright/test";
import { type App, expect } from "./app";

/** The tabs in their order, by the names they have where there is room and on the phone */
export const TABS = {
  crystal: ["Halbleiter", "Kristall"],
  junction: ["pn-Übergang", "pn"],
  bipolar: ["Bipolartransistor", "Bipolar"],
  mosfet: ["MOSFET", "MOSFET"],
} as const;

export const goTo = (app: App, simulation: keyof typeof TABS) =>
  app.simulation(TABS[simulation][app.phone ? 1 : 0]);

/** What opens from the header, in its order */
export const ACTIONS = [
  "Voreinstellungen",
  "Messung",
  "Landkarte der Effekte",
  "Anleitung",
  "Einstellungen",
] as const;

/** The measurement: open from the start, on the phone a page behind its button */
export async function measurement(app: App) {
  if (app.phone) return app.openPanel("Messung");
  await expect(app.panel("Messung")).toBeVisible();
  return app.panel("Messung");
}

export const leaveMeasurement = async (app: App) => {
  if (app.phone) await app.closePanel("Messung");
};

/** The names of an open menu's entries, in their order; leaves it closed */
export async function entriesOf(app: App, menu: Locator) {
  await app.press(menu);
  const entries = app.entry(/./);
  await expect(entries.first()).toBeVisible();
  const names = await entries.allInnerTexts();
  await app.page.keyboard.press("Escape");
  await expect(entries).toHaveCount(0);
  return names.map((name) => name.replace(/\s+/g, " ").trim());
}

/** How a menu says which entry is the present one */
export const PRESENT = "[aria-current=true], [aria-checked=true]";

/** The guide: a sidebar where there is room beside the device, else a card above it */
export const guide = (app: App) => ({
  title: app.page.getByRole("heading", { level: 3 }),
  next: app.button("Weiter"),
  back: app.button("Zurück"),
  apply: app.button("Einstellen"),
  chart: app.button("Diagramm zeigen"),
  count: app.page.getByText(/^Schritt \d+ von \d+$/),
  async open() {
    await app.press(app.button("Anleitung"));
    await expect(this.title).toBeVisible();
  },
  async goTo(step: number) {
    for (;;) {
      const [, at] = (await this.count.innerText()).match(/(\d+) von/)!;
      if (Number(at) >= step) return;
      await app.press(this.next);
      await expect(this.count).toHaveText(
        new RegExp(`^Schritt ${Number(at) + 1} von`),
      );
    }
  },
});

/** The constants in the settings, with this group open */
export async function constants(app: App, group?: string | RegExp) {
  const open = await app.settings("Konstanten");
  if (group) {
    const head = open.getByRole("button", { name: group });
    if ((await head.getAttribute("aria-expanded")) !== "true")
      await app.press(head);
    await expect(head).toHaveAttribute("aria-expanded", "true");
  }
  return open;
}

/** Where the constants stand when a button elsewhere has opened them */
export const openConstants = (app: App) =>
  app.phone
    ? app.panel("Konstanten")
    : app.page.getByRole("dialog", { name: "Einstellungen" });

export async function shadowList(app: App) {
  await app.press(app.button("Schatten verwalten"));
  const list = app.page.getByRole("dialog", { name: "Schatten verwalten" });
  await expect(list).toBeVisible();
  return list;
}

export const reset = (app: App) =>
  app.setup(() =>
    app.press(app.button("Auf den Ausgangszustand zurücksetzen")),
  );

/** What the settings of the address are, without the `#`, once the app has written them there */
export const written = (page: Page, what: RegExp) =>
  expect.poll(() => decodeURIComponent(new URL(page.url()).hash)).toMatch(what);

/** Puts something into the storage before the app starts for the first time; a reload finds what the app made of it. */
export const store = (page: Page, entries: Record<string, unknown>) =>
  page.addInitScript((entries) => {
    if (sessionStorage.getItem("stored")) return;
    sessionStorage.setItem("stored", "1");
    for (const [key, value] of Object.entries(entries))
      localStorage.setItem(
        key,
        typeof value === "string" ? value : JSON.stringify(value),
      );
  }, entries);

export const address = (page: Page) =>
  expect.poll(() => new URL(page.url()).hash);

export const chartButton = /^Diagramm wählen: /;

export const CHANGED = "Konstanten geändert";

export const constantRow = (open: Locator, name: string) => {
  const group = open.getByRole("group", { name, exact: true });
  return {
    group,
    field: group.getByRole("textbox"),
    back: group.getByRole("button", { name: /^Zurück zum Standard/ }),
  };
};

export const SHADOW_COLOURS = [
  "Grau",
  "Türkis",
  "Grün",
  "Bernstein",
  "Violett",
  "Blau",
  "Orange",
];

export const addShadowAt = async (app: App, voltage: string, shown: string) => {
  await app.type("Spannung", voltage);
  await expect(app.value("Spannung")).toHaveText(shown);
  await app.press(app.button("Schatten"));
};

export const expectLanguage = async (page: Page, language: "de" | "en") => {
  await expect(page.locator("html")).toHaveAttribute("lang", language);
  await expect(
    page.getByRole("button", {
      name: language === "de" ? "Voreinstellungen" : "Presets",
      exact: true,
    }),
  ).toBeVisible();
};

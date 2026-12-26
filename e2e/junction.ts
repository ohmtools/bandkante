import type { Locator } from "@playwright/test";
import { expect, type App } from "./app";
import { anySpace } from "./spaces";

/** The link of a setting of the pn junction, such as "U=0.45", "metal=1" */
export const junction = (...settings: string[]) =>
  `#${["sim=junction", ...settings].join("&")}`;

/** The panel "Messung": open from the start, on the phone a page behind its button */
export async function measurement(app: App) {
  if (app.phone) return app.openPanel("Messung");
  const panel = app.panel("Messung");
  await expect(panel).toBeVisible();
  return panel;
}

/** A text with these parts in this order */
export const inOrder = (...parts: string[]) =>
  anySpace(
    new RegExp(
      parts
        .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .join(".*"),
      "s",
    ),
  );

/** The hints of the junction by how their texts begin */
const HINTS = {
  "Kurzes Bahngebiet": "Viel kürzer als L",
  "Langes Bahngebiet": "Länger als L",
  "Asymmetrischer Übergang": "Die RLZ liegt fast ganz",
  Generationsstrom: "Der Generationsstrom aus der RLZ überwiegt",
  Diffusionsstrom: "Der Diffusionsstrom der Minoritäten",
  Wärme: "Höhere T lässt den Sperrstrom",
  Diffusionskapazität: "In Durchlass dominiert",
  Sperrschichtkapazität: "In Sperrrichtung dominiert",
  Leuchten: "Im direkten Halbleiter",
  "Wärme statt Licht": "Im indirekten Halbleiter",
} as const;

export type Hint = keyof typeof HINTS;

/** Exactly these hints stand on the card, in this order. */
export const showsHints = (panel: Locator, hints: readonly Hint[]) =>
  expect
    .poll(async () => {
      const text = (await panel.textContent()) ?? "";
      return (Object.keys(HINTS) as Hint[])
        .map((hint) => ({ hint, at: text.indexOf(HINTS[hint]) }))
        .filter(({ at }) => at >= 0)
        .sort((a, b) => a.at - b.at)
        .map(({ hint }) => hint);
    }, "hints on the card")
    .toEqual(hints);

export const CHARTS = [
  "Kennlinie",
  "Kapazitäten über U",
  "1/Cs² über U",
  "CD und gd über f",
] as const;

export const pickChart = (app: App, name: (typeof CHARTS)[number]) =>
  app.pick(/^Diagramm wählen: /, name);

/** A mark beside the voltage slider that moves the slider there */
export const mark = (app: App, name: string) =>
  app.button(`${name}: Regler dorthin setzen`);

export const MARKS = {
  breakdown: "Durchbruchspannung",
  ideal: "Beginn der idealen Steigung",
  strong: "Beginn der starken Injektion",
} as const;

/** The area over the device that takes the read head and the lamp */
export const deviceArea = (app: App) =>
  app.page.getByRole("group", {
    name: /^Tippen oder Ziehen im Bauelement setzt den Lesekopf\./,
  });

/** Sets the read head at a share of the width of the device, below the handles' names. */
export async function readAt(app: App, share: number) {
  const area = deviceArea(app);
  const { width, height } = (await area.boundingBox())!;
  const position = { x: share * width, y: 0.6 * height };
  if (app.phone) await area.tap({ position });
  else {
    await area.click({ position });
    // What is under the pointer would be read instead
    await app.page.mouse.move(0, 0);
  }
}
